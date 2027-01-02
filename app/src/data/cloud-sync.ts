/**
 * Zero-config cloud sync for webOS (wire-compatible with Android `cloud_sync.rs`).
 * E2E: gzip + AES-256-GCM locally; the server stores only encrypted blobs,
 * revisions and wrapped master keys. Transport falls back to edge gateways.
 */
import { signal } from '@preact/signals';
import { Gunzip, gzipSync, strFromU8, strToU8 } from 'fflate';
import {
  applyProfileSyncPayload,
  exportProfileSyncPayload,
  mergeProfileSyncPayload,
  SYNC_SCHEMA,
  type ProfileSyncPayload,
} from './profile-sync';
import {
  activeProfileId,
  deleteProfile,
  demoteDefaultProfileTimestamp,
  markProfileRestoreRequested,
  onProfileSwitch,
  profilesRegistry,
  resetProfilesForGroupSwitch,
  type FamilyProfile,
} from '../store/profiles';
import {
  clearSyncDirtyIfVersion,
  getSyncDirtyVersion,
  isSyncDirty,
  markSyncDirty,
  onSyncDirty,
} from './sync-dirty';
import { readSyncPrefs, writeSyncPrefs, type ProfileSyncPrefs } from '../store/sync-prefs';
import {
  enqueueProfileDeletionNotice,
  hasPendingProfileDeletion,
  profileDeletionNotices,
  removeProfileDeletionNotice,
} from '../store/profile-deletions';
import { currentDeviceFingerprint, currentDeviceLabel } from '../core/platform';
import { clearDeviceRemovalNotice, showDeviceRemovalNotice } from '../store/device-removal';
import { postJsonViaNetworkRelay } from '../core/network-relay';
import { t } from '../core/i18n';

export const CLOUD_AUTH_BASE = 'https://sergplayer-auth.sergplayer-cloud.workers.dev';
export const CLOUD_SYNC_BASE = 'https://sergplayer-sync.sergplayer-cloud.workers.dev';
const CLOUD_STATE_KEY = 'asp4.cloud.v1';
const CLOUD_ENABLED_KEY = 'asp4.cloud.enabled.v1';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PBKDF2_ITERS = 100_000;
const ACCESS_MARGIN_MS = 45_000;
const MAX_DECRYPTED_BYTES = 8 * 1024 * 1024;
const MAX_GET_BATCH = 100;
const MAX_PUT_BATCH = 20;

interface CloudProfileMeta {
  revision: number;
  hash: string;
  deleted: boolean;
}

interface CloudState {
  accountId: string;
  deviceId: string;
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  masterKey: string;
  recoveryCode: string;
  lastSyncAt?: number;
  lastError?: string;
  lastViaGateway?: boolean;
  profiles: Record<string, CloudProfileMeta>;
  /** Set when another device removed this device from the family group. */
  removedBy?: string;
  removedAt?: number;
}

export interface CloudStatus {
  enabled: boolean;
  configured: boolean;
  accountId: string;
  recoveryCode: string;
  lastSyncAt?: number;
  lastError?: string;
  lastViaGateway?: boolean;
  dirty: boolean;
}

export const cloudSyncBusy = signal(false);
export const cloudStatus = signal<CloudStatus>({
  enabled: false,
  configured: false,
  accountId: '',
  recoveryCode: '',
  dirty: false,
});

let accountEpoch = 0;
let syncRequested = false;
let activeSyncPromise: Promise<void> | null = null;
let refreshInFlight: Promise<void> | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function b64encode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64decode(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  crypto.getRandomValues(out);
  return out;
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function toBuf(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function subtleCrypto(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) throw new Error(t('cloud.err.noCrypto'));
  return c.subtle;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await subtleCrypto().digest('SHA-256', toBuf(strToU8(value)));
  return hex(new Uint8Array(digest));
}

function normalizeCode(raw: string): string {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateCode(len: number): string {
  let out = '';
  const rnd = randomBytes(len * 2);
  let i = 0;
  while (out.length < len && i < rnd.length) {
    const ch = CODE_ALPHABET[rnd[i] % CODE_ALPHABET.length];
    i++;
    if (out.endsWith(ch)) continue;
    out += ch;
  }
  return out;
}

function generateDigits(len: number): string {
  let out = '';
  const rnd = randomBytes(Math.max(len * 2, len));
  let i = 0;
  while (out.length < len && i < rnd.length) {
    out += String(rnd[i] % 10);
    i++;
  }
  while (out.length < len) out += '0';
  return out;
}

async function deriveKek(code: string, salt: string): Promise<CryptoKey> {
  const baseKey = await subtleCrypto().importKey('raw', toBuf(strToU8(normalizeCode(code))), 'PBKDF2', false, ['deriveKey']);
  return subtleCrypto().deriveKey(
    { name: 'PBKDF2', salt: toBuf(strToU8(salt)), iterations: PBKDF2_ITERS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function aesEncrypt(key: CryptoKey, aad: string, plaintext: Uint8Array): Promise<Uint8Array> {
  const nonce = randomBytes(12);
  const cipher = await subtleCrypto().encrypt(
    { name: 'AES-GCM', iv: toBuf(nonce), additionalData: toBuf(strToU8(aad)), tagLength: 128 },
    key,
    toBuf(plaintext),
  );
  const out = new Uint8Array(12 + cipher.byteLength);
  out.set(nonce, 0);
  out.set(new Uint8Array(cipher), 12);
  return out;
}

async function aesDecrypt(key: CryptoKey, aad: string, data: Uint8Array): Promise<Uint8Array> {
  if (data.length < 28) throw new Error('ciphertext too short');
  const nonce = data.slice(0, 12);
  const cipher = data.slice(12);
  const plain = await subtleCrypto().decrypt(
    { name: 'AES-GCM', iv: toBuf(nonce), additionalData: toBuf(strToU8(aad)), tagLength: 128 },
    key,
    toBuf(cipher),
  );
  return new Uint8Array(plain);
}

function safeGunzip(compressed: Uint8Array, maxBytes: number): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  let overflow = false;
  const gunzip = new Gunzip((chunk) => {
    total += chunk.length;
    if (total > maxBytes) {
      overflow = true;
      throw new Error('decompressed payload too large');
    }
    chunks.push(chunk);
  });
  gunzip.push(compressed, true);
  if (overflow) throw new Error('decompressed payload too large');
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

async function importMasterKey(mkBase64: string): Promise<CryptoKey> {
  const raw = b64decode(mkBase64.trim());
  if (raw.length !== 32) throw new Error('bad master key');
  return subtleCrypto().importKey('raw', toBuf(raw), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function wrapMasterKey(mkBase64: string, code: string, salt: string): Promise<string> {
  const kek = await deriveKek(code, salt);
  const wrapped = await aesEncrypt(kek, 'sp-key', b64decode(mkBase64));
  return b64encode(wrapped);
}

async function unwrapMasterKey(wrappedB64: string, code: string, salt: string): Promise<string> {
  const kek = await deriveKek(code, salt);
  const plain = await aesDecrypt(kek, 'sp-key', b64decode(wrappedB64.trim()));
  if (plain.length !== 32) throw new Error('bad master key');
  return b64encode(plain);
}

async function encryptPayload(mkBase64: string, aad: string, jsonText: string): Promise<string> {
  const key = await importMasterKey(mkBase64);
  const gz = gzipSync(strToU8(jsonText));
  const cipher = await aesEncrypt(key, aad, gz);
  return JSON.stringify({ v: 1, n: '', c: b64encode(cipher) });
}

async function decryptPayload(mkBase64: string, aad: string, blob: string): Promise<string> {
  const env = JSON.parse(blob) as { v?: number; c?: string };
  if (env.v !== 1 || !env.c) throw new Error(t('cloud.err.corruptPayload'));
  const key = await importMasterKey(mkBase64);
  const gz = await aesDecrypt(key, aad, b64decode(env.c));
  const plain = safeGunzip(gz, MAX_DECRYPTED_BYTES);
  return strFromU8(plain);
}

function loadState(): CloudState {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CLOUD_STATE_KEY) : null;
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<CloudState> | null;
    if (!parsed || typeof parsed !== 'object') return defaultState();
    return {
      accountId: String(parsed.accountId || ''),
      deviceId: String(parsed.deviceId || ''),
      accessToken: String(parsed.accessToken || ''),
      refreshToken: String(parsed.refreshToken || ''),
      accessExpiresAt: Number(parsed.accessExpiresAt || 0),
      masterKey: String(parsed.masterKey || ''),
      recoveryCode: String(parsed.recoveryCode || ''),
      lastSyncAt: typeof parsed.lastSyncAt === 'number' ? parsed.lastSyncAt : undefined,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : undefined,
      lastViaGateway: parsed.lastViaGateway === true,
      profiles: parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
      ...(typeof parsed.removedBy === 'string' ? { removedBy: parsed.removedBy } : {}),
      ...(typeof parsed.removedAt === 'number' && Number.isFinite(parsed.removedAt) && parsed.removedAt > 0
        ? { removedAt: parsed.removedAt }
        : {}),
    };
  } catch {
    return defaultState();
  }
}

function defaultState(): CloudState {
  return {
    accountId: '',
    deviceId: '',
    accessToken: '',
    refreshToken: '',
    accessExpiresAt: 0,
    masterKey: '',
    recoveryCode: '',
    profiles: {},
  };
}

function saveState(state: CloudState): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CLOUD_STATE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  publishStatus(state);
}

export function isCloudEnabled(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(CLOUD_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function disableCloudSync(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CLOUD_ENABLED_KEY, '0');
  } catch {
    /* ignore */
  }
  publishStatus(loadState());
}

function publishStatus(state: CloudState): void {
  cloudStatus.value = {
    enabled: isCloudEnabled(),
    configured: Boolean(state.accountId && state.masterKey),
    accountId: state.accountId,
    recoveryCode: state.recoveryCode,
    lastSyncAt: state.lastSyncAt,
    lastError: state.lastError,
    lastViaGateway: state.lastViaGateway,
    dirty: isSyncDirty(),
  };
}

export function refreshCloudStatus(): void {
  publishStatus(loadState());
}

interface CloudResponse {
  status: number;
  value: Record<string, unknown>;
  viaGateway: boolean;
}

class DeviceRemovedError extends Error {
  revokedBy: string;
  constructor(revokedBy: string) {
    super('device_revoked');
    this.name = 'device_removed';
    this.revokedBy = revokedBy;
  }
}

class RecoveryBlockedError extends Error {
  revokedBy: string;
  constructor(revokedBy: string) {
    super('recovery_blocked');
    this.name = 'recovery_blocked';
    this.revokedBy = revokedBy;
  }
}

export function isDeviceRemovedError(error: unknown): boolean {
  return error instanceof Error && error.name === 'device_removed';
}

export function isRecoveryBlockedError(error: unknown): boolean {
  return error instanceof Error && error.name === 'recovery_blocked';
}

function removedFromResp(resp: CloudResponse): DeviceRemovedError | null {
  if (resp.status === 401 && strField(resp.value, 'error') === 'device_revoked') {
    return new DeviceRemovedError(strField(resp.value, 'revokedBy'));
  }
  return null;
}

function handleDeviceRemoved(revokedBy: string): void {
  const state = loadState();
  const name = String(revokedBy || state.removedBy || '').trim().slice(0, 80);
  state.removedBy = name;
  state.removedAt = state.removedAt || Date.now();
  state.lastError = undefined;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CLOUD_ENABLED_KEY, '0');
  } catch {
    /* ignore */
  }
  saveState(state);
  showDeviceRemovalNotice(name);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        try {
          ctrl.abort();
        } catch {
          /* Chrome 53 stub */
        }
        reject(new Error(t('cloud.err.http', { status: 'timeout', detail: '' })));
      }, timeoutMs);
    });
    return await Promise.race([fetch(url, { ...init, signal: ctrl.signal }), timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function postDirect(url: string, headers: Record<string, string>, bodyText: string): Promise<Response> {
  return fetchWithTimeout(url, { method: 'POST', headers, body: bodyText }, 15_000);
}

async function postViaGateway(
  target: string,
  headers: Record<string, string>,
  bodyText: string,
): Promise<{ status: number; value: Record<string, unknown> }> {
  return postJsonViaNetworkRelay(target, headers, bodyText, 9_000);
}

async function cloudPost(
  base: string,
  path: string,
  token: string | undefined,
  body: Record<string, unknown>,
): Promise<CloudResponse> {
  const target = `${base.replace(/[/]+$/, '')}${path}`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const bodyText = JSON.stringify(body);
  try {
    const res = await postDirect(target, headers, bodyText);
    if (res.status >= 500) {
      try {
        const gw = await postViaGateway(target, headers, bodyText);
        return { status: gw.status, value: gw.value, viaGateway: true };
      } catch {
        /* keep the direct 5xx response */
      }
    }
    let value: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(await res.text()) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) value = parsed as Record<string, unknown>;
    } catch {
      /* keep empty */
    }
    return { status: res.status, value, viaGateway: false };
  } catch {
    const gw = await postViaGateway(target, headers, bodyText);
    return { status: gw.status, value: gw.value, viaGateway: true };
  }
}

function cloudError(status: number, value: Record<string, unknown>): string {
  const err = typeof value.error === 'string' ? value.error : '';
  switch (err) {
    case 'code_not_found':
      return t('cloud.err.codeNotFound');
    case 'code_expired':
      return t('cloud.err.codeExpired');
    case 'too_many_attempts':
      return t('cloud.err.tooManyAttempts');
    case 'rate_limited':
      return t('cloud.err.rateLimited');
    case 'recovery_not_found':
      return t('cloud.err.recoveryNotFound');
    case 'recovery_blocked':
      return t('cloud.err.recoveryBlocked');
    case 'device_revoked':
      return t('cloud.err.deviceRevoked');
    case 'cannot_remove_self':
      return t('cloud.err.cannotRemoveSelf');
    case 'device_not_found':
      return t('cloud.err.deviceNotFound');
    case 'unauthorized':
    case 'invalid_refresh':
      return t('cloud.err.unauthorized');
    default:
      return t('cloud.err.http', { status: String(status), detail: err ? `: ${err}` : '' });
  }
}

function assertOk(resp: CloudResponse): void {
  if (resp.status < 200 || resp.status >= 300) throw new Error(cloudError(resp.status, resp.value));
}

function strField(v: Record<string, unknown>, key: string): string {
  return typeof v[key] === 'string' ? (v[key] as string) : '';
}

function numField(v: Record<string, unknown>, key: string): number {
  return typeof v[key] === 'number' ? (v[key] as number) : 0;
}

async function refreshAccess(state: CloudState): Promise<void> {
  if (refreshInFlight) {
    await refreshInFlight;
    const latest = loadState();
    if (latest.accountId === state.accountId) {
      state.accessToken = latest.accessToken;
      state.refreshToken = latest.refreshToken;
      state.accessExpiresAt = latest.accessExpiresAt;
      state.lastViaGateway = latest.lastViaGateway;
    }
    return;
  }
  const run = (async () => {
    const fresh = loadState();
    if (!fresh.refreshToken) throw new Error(t('cloud.err.noRefresh'));
    const deviceFp = await currentDeviceFingerprint().catch(() => '');
    const resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/token/refresh', undefined, {
      refreshToken: fresh.refreshToken,
      ...(deviceFp ? { deviceFp } : {}),
    });
    const removed = removedFromResp(resp);
    if (removed) throw removed;
    assertOk(resp);
    const updated = loadState();
    if (updated.accountId !== fresh.accountId) return;
    updated.accessToken = strField(resp.value, 'accessToken');
    updated.refreshToken = strField(resp.value, 'refreshToken');
    updated.accessExpiresAt = numField(resp.value, 'accessExpiresAt');
    updated.lastViaGateway = resp.viaGateway;
    saveState(updated);
    state.accessToken = updated.accessToken;
    state.refreshToken = updated.refreshToken;
    state.accessExpiresAt = updated.accessExpiresAt;
    state.lastViaGateway = updated.lastViaGateway;
  })();
  refreshInFlight = run;
  try {
    await run;
  } finally {
    if (refreshInFlight === run) refreshInFlight = null;
  }
}

async function ensureAccess(state: CloudState, force = false): Promise<void> {
  if (!force && state.accessToken && state.accessExpiresAt > Date.now() + ACCESS_MARGIN_MS) return;
  await refreshAccess(state);
}

async function revokePreviousDeviceBestEffort(prev: CloudState): Promise<void> {
  if (!prev.accountId || !prev.deviceId || !prev.accessToken || prev.removedAt) return;
  try {
    await cloudPost(CLOUD_AUTH_BASE, '/v1/devices/self', prev.accessToken, {});
  } catch {
    /* best effort when switching away from an older group */
  }
}

async function assertDeviceActive(state: CloudState): Promise<void> {
  if (!state.deviceId) return;
  await ensureAccess(state, false);
  const deviceFp = await currentDeviceFingerprint().catch(() => '');
  let resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/devices/status', state.accessToken, deviceFp ? { deviceFp } : {});
  if (resp.status === 401) {
    const removed = removedFromResp(resp);
    if (removed) throw removed;
    await ensureAccess(state, true);
    resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/devices/status', state.accessToken, deviceFp ? { deviceFp } : {});
  }
  const removed = removedFromResp(resp);
  if (removed) throw removed;
  if (resp.status === 404) return;
  assertOk(resp);
}

/** True when this device already belongs to a non-removed family cloud group. */
export function hasActiveCloudMembership(): boolean {
  const state = loadState();
  return Boolean(state.accountId && state.masterKey && !state.removedAt);
}

async function callSync(
  state: CloudState,
  path: string,
  body: Record<string, unknown>,
): Promise<CloudResponse> {
  await ensureAccess(state, false);
  let resp = await cloudPost(CLOUD_SYNC_BASE, path, state.accessToken, body);
  if (resp.status === 401) {
    await ensureAccess(state, true);
    resp = await cloudPost(CLOUD_SYNC_BASE, path, state.accessToken, body);
  }
  assertOk(resp);
  return resp;
}

async function createAccount(): Promise<CloudState> {
  const prev = loadState();
  const [deviceName, deviceFp] = await Promise.all([
    currentDeviceLabel(),
    currentDeviceFingerprint().catch(() => ''),
  ]);
  const resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/accounts', undefined, {
    deviceName,
    ...(deviceFp ? { deviceFp } : {}),
  });
  assertOk(resp);
  const accountId = strField(resp.value, 'accountId');
  const mk = b64encode(randomBytes(32));
  const recoveryCode = generateCode(16);
  const salt = hex(randomBytes(16));
  const wrappedKey = await wrapMasterKey(mk, recoveryCode, salt);
  const accessToken = strField(resp.value, 'accessToken');
  const recResp = await cloudPost(CLOUD_AUTH_BASE, '/v1/account/recovery', accessToken, {
    recoveryHash: await sha256Hex(normalizeCode(recoveryCode)),
    wrappedKey,
    salt,
    ...(deviceFp ? { deviceFp } : {}),
  });
  assertOk(recResp);

  if (prev.accountId && prev.accountId !== accountId) {
    void revokePreviousDeviceBestEffort(prev);
  }
  accountEpoch += 1;
  const state: CloudState = {
    accountId,
    deviceId: strField(resp.value, 'deviceId'),
    accessToken,
    refreshToken: strField(resp.value, 'refreshToken'),
    accessExpiresAt: numField(resp.value, 'accessExpiresAt'),
    masterKey: mk,
    recoveryCode,
    lastViaGateway: resp.viaGateway,
    profiles: {},
  };
  saveState(state);
  clearDeviceRemovalNotice();
  return state;
}

function setCloudEnabledFlag(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CLOUD_ENABLED_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (on) markSyncDirty();
}

export async function enableCloudSync(): Promise<void> {
  const state = loadState();
  if (!state.accountId || !state.masterKey) {
    await startNewCloudAccount();
    return;
  }
  setCloudEnabledFlag(true);
  publishStatus(loadState());
  await syncCloudNow();
}

/** Creates a brand-new cloud account (new recovery code) and enables sync only after server confirms it. */
export async function startNewCloudAccount(): Promise<void> {
  accountEpoch += 1;
  if (activeSyncPromise) await activeSyncPromise.catch(() => undefined);
  await createAccount();
  setCloudEnabledFlag(true);
  publishStatus(loadState());
  await syncCloudNow();
}

/** Re-issues the 16-char recovery code for the current family group (also works on paired devices). */
export async function regenerateCloudRecoveryCode(): Promise<string> {
  const state = loadState();
  if (!state.accountId || !state.masterKey) throw new Error(t('cloud.err.noAccount'));
  await ensureAccess(state, false);
  const code = generateCode(16);
  const salt = hex(randomBytes(16));
  const wrappedKey = await wrapMasterKey(state.masterKey, code, salt);
  const deviceFp = await currentDeviceFingerprint().catch(() => '');
  const payload = {
    recoveryHash: await sha256Hex(normalizeCode(code)),
    wrappedKey,
    salt,
    ...(deviceFp ? { deviceFp } : {}),
  };
  let resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/account/recovery', state.accessToken, payload);
  if (resp.status === 401) {
    const removed = removedFromResp(resp);
    if (removed) {
      handleDeviceRemoved(removed.revokedBy);
      throw removed;
    }
    await ensureAccess(state, true);
    resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/account/recovery', state.accessToken, payload);
  }
  const removed = removedFromResp(resp);
  if (removed) {
    handleDeviceRemoved(removed.revokedBy);
    throw removed;
  }
  assertOk(resp);
  const latest = loadState();
  if (latest.accountId === state.accountId) {
    latest.recoveryCode = code;
    saveState(latest);
  }
  return code;
}

async function createPairingInternal(
  state: CloudState,
  gen: () => string,
): Promise<{ code: string; pairingId?: string; expiresAt?: number }> {
  await ensureAccess(state, false);
  const deviceFp = await currentDeviceFingerprint().catch(() => '');
  for (let tries = 0; tries < 4; tries++) {
    const code = gen();
    const salt = hex(randomBytes(16));
    const wrappedKey = await wrapMasterKey(state.masterKey, code, salt);
    const body = {
      codeHash: await sha256Hex(normalizeCode(code)),
      wrappedKey,
      salt,
      ttlSec: 900,
      ...(deviceFp ? { deviceFp } : {}),
    };
    let resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/pairings', state.accessToken, body);
    if (resp.status === 401) {
      const removed = removedFromResp(resp);
      if (removed) {
        handleDeviceRemoved(removed.revokedBy);
        throw removed;
      }
      await ensureAccess(state, true);
      resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/pairings', state.accessToken, body);
    }
    const removed = removedFromResp(resp);
    if (removed) {
      handleDeviceRemoved(removed.revokedBy);
      throw removed;
    }
    if (resp.status === 409 && strField(resp.value, 'error') === 'code_in_use') {
      continue;
    }
    assertOk(resp);
    return {
      code,
      pairingId: strField(resp.value, 'pairingId') || undefined,
      expiresAt: numField(resp.value, 'expiresAt') || undefined,
    };
  }
  throw new Error(t('cloud.err.http', { status: '409', detail: ': code_in_use' }));
}

/** Four-digit code for pairing a nearby device (15 minutes). */
export async function createCloudQuickPairingCode(): Promise<{
  code: string;
  pairingId?: string;
  expiresAt?: number;
}> {
  const state = loadState();
  if (!state.accountId || !state.masterKey) throw new Error(t('cloud.err.noAccount'));
  return createPairingInternal(state, () => generateDigits(4));
}

export async function createCloudPairingCode(): Promise<{
  code: string;
  pairingId?: string;
  expiresAt?: number;
}> {
  let state = loadState();
  if (!state.accountId || !state.masterKey) state = await createAccount();
  return createPairingInternal(state, () => generateCode(10));
}

/** Checks server-side whether a quick pairing code has been redeemed. */
export async function checkCloudPairingStatus(
  pairingId: string,
): Promise<'pending' | 'redeemed' | 'expired' | 'unsupported'> {
  const state = loadState();
  if (!pairingId || !state.accountId || !state.masterKey) return 'unsupported';
  await ensureAccess(state, false);
  let resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/pairings/status', state.accessToken, { pairingId });
  if (resp.status === 401) {
    const removed = removedFromResp(resp);
    if (removed) {
      handleDeviceRemoved(removed.revokedBy);
      throw removed;
    }
    await ensureAccess(state, true);
    resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/pairings/status', state.accessToken, { pairingId });
  }
  if (resp.status === 404) return 'unsupported';
  assertOk(resp);
  const st = strField(resp.value, 'status');
  if (st === 'redeemed' || st === 'expired' || st === 'pending') return st;
  return 'pending';
}

export async function redeemCloudPairingCode(rawCode: string): Promise<void> {
  const code = normalizeCode(rawCode);
  if (code.length < 4) throw new Error(t('cloud.err.enterPairCode'));
  const prev = loadState();
  const [deviceName, deviceFp] = await Promise.all([
    currentDeviceLabel(),
    currentDeviceFingerprint().catch(() => ''),
  ]);
  const resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/pairings/redeem', undefined, {
    codeHash: await sha256Hex(code),
    deviceName,
    ...(deviceFp ? { deviceFp } : {}),
  });
  assertOk(resp);
  const wrapped = strField(resp.value, 'wrappedKey');
  const salt = strField(resp.value, 'salt');
  const mk = await unwrapMasterKey(wrapped, code, salt);
  const nextAccountId = strField(resp.value, 'accountId');
  const sameAccount = Boolean(prev.accountId && prev.accountId === nextAccountId);

  accountEpoch += 1;
  if (activeSyncPromise) await activeSyncPromise.catch(() => undefined);

  if (prev.accountId && !sameAccount) {
    void revokePreviousDeviceBestEffort(prev);
    resetProfilesForGroupSwitch();
  } else if (!prev.accountId) {
    demoteDefaultProfileTimestamp();
  } else if (sameAccount && prev.deviceId) {
    void revokePreviousDeviceBestEffort(prev);
  }

  setCloudEnabledFlag(true);
  saveState({
    ...prev,
    accountId: nextAccountId,
    deviceId: strField(resp.value, 'deviceId'),
    accessToken: strField(resp.value, 'accessToken'),
    refreshToken: strField(resp.value, 'refreshToken'),
    accessExpiresAt: numField(resp.value, 'accessExpiresAt'),
    masterKey: mk,
    recoveryCode: sameAccount ? prev.recoveryCode || '' : '',
    lastViaGateway: resp.viaGateway,
    lastError: undefined,
    removedBy: undefined,
    removedAt: undefined,
    profiles: sameAccount ? prev.profiles || {} : {},
  });
  clearDeviceRemovalNotice();
  await syncCloudNow();
}

export async function recoverCloudAccount(rawCode: string): Promise<void> {
  const code = normalizeCode(rawCode);
  if (code.length < 10) throw new Error(t('cloud.err.enterRecoveryCode'));
  const prev = loadState();
  const [deviceName, deviceFp] = await Promise.all([
    currentDeviceLabel(),
    currentDeviceFingerprint().catch(() => ''),
  ]);
  const resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/recover', undefined, {
    recoveryHash: await sha256Hex(code),
    deviceName,
    deviceId: prev.deviceId || undefined,
    ...(deviceFp ? { deviceFp } : {}),
  });
  if (resp.status === 403 && strField(resp.value, 'error') === 'recovery_blocked') {
    const blocked = new RecoveryBlockedError(strField(resp.value, 'revokedBy') || prev.removedBy || '');
    setTimeout(() => handleDeviceRemoved(blocked.revokedBy), 0);
    throw blocked;
  }
  assertOk(resp);
  const wrapped = strField(resp.value, 'wrappedKey');
  const salt = strField(resp.value, 'salt');
  const mk = await unwrapMasterKey(wrapped, code, salt);
  const nextAccountId = strField(resp.value, 'accountId');
  const sameAccount = Boolean(prev.accountId && prev.accountId === nextAccountId);

  accountEpoch += 1;
  if (activeSyncPromise) await activeSyncPromise.catch(() => undefined);

  if (prev.accountId && !sameAccount) {
    void revokePreviousDeviceBestEffort(prev);
    resetProfilesForGroupSwitch();
  } else if (!prev.accountId) {
    demoteDefaultProfileTimestamp();
  } else if (sameAccount && prev.deviceId) {
    void revokePreviousDeviceBestEffort(prev);
  }

  setCloudEnabledFlag(true);
  saveState({
    ...prev,
    accountId: nextAccountId,
    deviceId: strField(resp.value, 'deviceId'),
    accessToken: strField(resp.value, 'accessToken'),
    refreshToken: strField(resp.value, 'refreshToken'),
    accessExpiresAt: numField(resp.value, 'accessExpiresAt'),
    masterKey: mk,
    recoveryCode: code,
    lastViaGateway: resp.viaGateway,
    lastError: undefined,
    removedBy: undefined,
    removedAt: undefined,
    profiles: sameAccount ? prev.profiles || {} : {},
  });
  clearDeviceRemovalNotice();
  await syncCloudNow();
}

interface ManifestProfile {
  id: string;
  revision: number;
  deleted: boolean;
  updatedAt?: number;
}

async function decodeTombstone(
  state: CloudState,
  profileId: string,
  blob: string,
): Promise<{ name: string; deletedAt: number; deletedBy: string }> {
  if (!blob) return { name: '', deletedAt: 0, deletedBy: '' };
  try {
    const json = await decryptPayload(state.masterKey, profileAad(state.accountId, profileId), blob);
    const parsed = JSON.parse(json) as ProfileSyncPayload;
    const meta = parsed.profile;
    return {
      name: String(meta?.name || ''),
      deletedAt: Number(meta?.deletedAt || 0),
      deletedBy: String(meta?.deletedBy || ''),
    };
  } catch {
    return { name: '', deletedAt: 0, deletedBy: '' };
  }
}

export interface CloudDevice {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt: number;
  current: boolean;
}

/** Lists non-revoked devices of the account (server keeps only compact metadata). */
export async function listCloudDevices(): Promise<CloudDevice[]> {
  const state = loadState();
  if (!state.accountId || !state.masterKey) return [];
  try {
    await ensureAccess(state, false);
    const [deviceName, deviceFp] = await Promise.all([
      currentDeviceLabel(),
      currentDeviceFingerprint().catch(() => ''),
    ]);
    const body = { deviceName, ...(deviceFp ? { deviceFp } : {}) };
    let resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/devices/list', state.accessToken, body);
    if (resp.status === 401) {
      const removed = removedFromResp(resp);
      if (removed) throw removed;
      await ensureAccess(state, true);
      resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/devices/list', state.accessToken, body);
    }
    const removed = removedFromResp(resp);
    if (removed) throw removed;
    assertOk(resp);
    const raw = Array.isArray(resp.value.devices) ? (resp.value.devices as Array<Record<string, unknown>>) : [];
    return raw
      .map((d) => ({
        id: strField(d, 'id'),
        name: strField(d, 'name'),
        createdAt: numField(d, 'createdAt'),
        lastSeenAt: numField(d, 'lastSeenAt'),
        current: d.current === true,
      }))
      .filter((d) => Boolean(d.id));
  } catch (error) {
    if (error instanceof DeviceRemovedError) handleDeviceRemoved(error.revokedBy);
    throw error;
  }
}

/** Revokes another device of the account; it may only return via quick pairing. */
export async function removeCloudDevice(deviceId: string): Promise<void> {
  const id = String(deviceId || '').trim();
  if (!id) throw new Error(t('cloud.err.deviceNotFound'));
  const state = loadState();
  if (!state.accountId || !state.masterKey) throw new Error(t('cloud.err.noAccount'));
  try {
    await ensureAccess(state, false);
    const [byDeviceName, deviceFp] = await Promise.all([
      currentDeviceLabel().catch(() => ''),
      currentDeviceFingerprint().catch(() => ''),
    ]);
    const body = { deviceId: id, byDeviceName, ...(deviceFp ? { deviceFp } : {}) };
    let resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/devices/remove', state.accessToken, body);
    if (resp.status === 401) {
      const removed = removedFromResp(resp);
      if (removed) throw removed;
      await ensureAccess(state, true);
      resp = await cloudPost(CLOUD_AUTH_BASE, '/v1/devices/remove', state.accessToken, body);
    }
    const removed = removedFromResp(resp);
    if (removed) throw removed;
    assertOk(resp);
  } catch (error) {
    if (error instanceof DeviceRemovedError) handleDeviceRemoved(error.revokedBy);
    throw error;
  }
}

export async function fetchCloudManifestSignature(): Promise<string> {
  const state = loadState();
  if (!state.accountId || !state.masterKey) return '';
  const resp = await callSync(state, '/v1/sync/manifest', {});
  const list = (resp.value.profiles as ManifestProfile[] | undefined) || [];
  return JSON.stringify(
    list
      .map((p) => ({ id: String(p.id || ''), rev: Number(p.revision || 0), del: Boolean(p.deleted) }))
      .filter((p) => p.id)
      .sort((a, b) => a.id.localeCompare(b.id)),
  );
}

async function hashPayload(payload: ProfileSyncPayload): Promise<string> {
  // exportedAt changes on every export; it must not affect change detection.
  const clone: Partial<ProfileSyncPayload> = { ...payload };
  delete clone.exportedAt;
  return sha256Hex(JSON.stringify(clone));
}

function profileAad(accountId: string, profileId: string): string {
  return `${accountId}|${profileId}`;
}

function stripForPrefs(payload: ProfileSyncPayload, prefs: ProfileSyncPrefs): ProfileSyncPayload {
  const out: ProfileSyncPayload = { ...payload };
  if (!prefs.favorites) out.favorites = { items: [], rawKeys: [], tombstones: {} };
  if (!prefs.watch) out.watch = { history: [], seriesProgress: [], tombstones: {} };
  if (!prefs.skip) out.skipRanges = { entries: {}, tombstones: {} };
  if (!prefs.tracks) out.trackPrefs = {};
  if (!prefs.vitrine) delete out.vitrine;
  if (payload.categoryResetAt) {
    const filtered: NonNullable<ProfileSyncPayload['categoryResetAt']> = {};
    for (const key of ['favorites', 'watch', 'skip', 'tracks', 'vitrine'] as const) {
      if (prefs[key] && payload.categoryResetAt[key]) {
        filtered[key] = payload.categoryResetAt[key];
      }
    }
    if (Object.keys(filtered).length) out.categoryResetAt = filtered;
    else delete out.categoryResetAt;
  }
  return out;
}

function hasAnyDisabledCategory(prefs: ProfileSyncPrefs): boolean {
  return !prefs.favorites || !prefs.watch || !prefs.skip || !prefs.tracks || !prefs.vitrine;
}

function restoreDisabledBlocks(
  target: ProfileSyncPayload,
  source: ProfileSyncPayload | undefined,
  prefs: ProfileSyncPrefs,
): ProfileSyncPayload {
  if (!source) return target;
  const out: ProfileSyncPayload = { ...target };
  if (!prefs.favorites) out.favorites = source.favorites;
  if (!prefs.watch) out.watch = source.watch;
  if (!prefs.skip) out.skipRanges = source.skipRanges;
  if (!prefs.tracks) out.trackPrefs = source.trackPrefs;
  if (!prefs.vitrine && source.vitrine) out.vitrine = source.vitrine;
  if (source.categoryResetAt) {
    const mergedReset: NonNullable<ProfileSyncPayload['categoryResetAt']> = {
      ...(target.categoryResetAt || {}),
    };
    for (const key of ['favorites', 'watch', 'skip', 'tracks', 'vitrine'] as const) {
      if (!prefs[key]) {
        if (source.categoryResetAt[key]) mergedReset[key] = source.categoryResetAt[key];
        else delete mergedReset[key];
      }
    }
    if (Object.keys(mergedReset).length) out.categoryResetAt = mergedReset;
    else delete out.categoryResetAt;
  }
  return out;
}

function compactTombstonePayload(profile: FamilyProfile): ProfileSyncPayload {
  return {
    schema: SYNC_SCHEMA,
    exportedAt: Date.now(),
    profile: {
      id: profile.id,
      name: profile.name,
      color: profile.color,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
      deletedAt: profile.deletedAt || Date.now(),
      ...(profile.deletedBy ? { deletedBy: profile.deletedBy } : {}),
    },
    favorites: { items: [], rawKeys: [], tombstones: {} },
    watch: { history: [], seriesProgress: [], tombstones: {} },
    skipRanges: { entries: {}, tombstones: {} },
    trackPrefs: {},
  };
}

async function syncInner(): Promise<void> {
  const startEpoch = accountEpoch;
  const startDirtyVersion = getSyncDirtyVersion();
  let state = loadState();
  if (!state.accountId || !state.masterKey) state = await createAccount();
  await assertDeviceActive(state);
  let lastViaGateway = false;
  let remainingConflicts = 0;

  for (let attempt = 0; attempt < 4; attempt++) {
    if (accountEpoch !== startEpoch) return;
    const allLocalProfiles: FamilyProfile[] = profilesRegistry.value.profiles;
    const localPayloads = new Map<string, ProfileSyncPayload>();
    const localHashes = new Map<string, string>();
    const localDeleted = new Map<string, boolean>();
    const fullPayloads = new Map<string, ProfileSyncPayload>();
    const prefsByProfile = new Map<string, ProfileSyncPrefs>();
    const localOnlyDeleted = new Set<string>();
    for (const p of allLocalProfiles) {
      const full = exportProfileSyncPayload(p.id);
      fullPayloads.set(p.id, full);
      const prefs = readSyncPrefs(p.id);
      prefsByProfile.set(p.id, prefs);
      const deleted = Boolean(full.profile.deletedAt);
      if (hasPendingProfileDeletion(p.id)) continue;
      if (deleted && full.profile.localOnlyDeletion) {
        localOnlyDeleted.add(p.id);
        continue;
      }
      if (deleted) {
        if (!state.profiles[p.id]) continue;
        const payload = compactTombstonePayload(full.profile);
        localPayloads.set(p.id, payload);
        localHashes.set(p.id, await hashPayload(payload));
        localDeleted.set(p.id, true);
        continue;
      }
      if (!prefs.enabled) continue;
      const payload = stripForPrefs(full, prefs);
      localPayloads.set(p.id, payload);
      localHashes.set(p.id, await hashPayload(payload));
      localDeleted.set(p.id, false);
    }

    const manResp = await callSync(state, '/v1/sync/manifest', {});
    if (accountEpoch !== startEpoch) return;
    lastViaGateway = lastViaGateway || manResp.viaGateway;
    const remote = new Map<string, ManifestProfile>();
    for (const item of (manResp.value.profiles as ManifestProfile[] | undefined) || []) {
      if (item && typeof item.id === 'string') {
        remote.set(item.id, {
          id: item.id,
          revision: Number(item.revision || 0),
          deleted: Boolean(item.deleted),
          updatedAt:
            typeof item.updatedAt === 'number'
              ? item.updatedAt
              : Number((item as { updatedAt?: unknown }).updatedAt || 0),
        });
      }
    }

    const allIds = new Set<string>([...localPayloads.keys(), ...localOnlyDeleted, ...remote.keys()]);
    const needGet: string[] = [];
    for (const id of allIds) {
      const meta = state.profiles[id] || { revision: 0, hash: '', deleted: false };
      const remoteEntry = remote.get(id);
      const localPresent = localPayloads.has(id);
      const localChanged =
        localPresent && (meta.hash !== localHashes.get(id) || meta.deleted !== Boolean(localDeleted.get(id)));
      const remoteChanged =
        Boolean(remoteEntry) && (remoteEntry!.revision !== meta.revision || remoteEntry!.deleted !== meta.deleted);
      const prefs = prefsByProfile.get(id) || readSyncPrefs(id);
      const needUnmergedPull = Boolean(remoteEntry) && !remoteEntry!.deleted && localPresent && (!meta || !meta.hash);
      const restoredAt = Number(fullPayloads.get(id)?.profile.restoredAt || 0);
      const needTombstoneForRestore = Boolean(remoteEntry?.deleted) && restoredAt > 0;
      // Also fetch remote blob before uploading when some categories are disabled locally so we preserve cloud blocks.
      const needRemoteToPreserveBlocks =
        Boolean(remoteEntry) && !remoteEntry!.deleted && localChanged && !localDeleted.get(id) && hasAnyDisabledCategory(prefs);
      if (
        remoteEntry &&
        (remoteChanged || needUnmergedPull || needTombstoneForRestore || needRemoteToPreserveBlocks) &&
        (!localPresent || localChanged || needUnmergedPull || remoteEntry.revision > 0)
      ) {
        needGet.push(id);
      }
    }
    const needGetSet = new Set(needGet);
    const remoteBlobs = new Map<string, { revision: number; deleted: boolean; blob: string }>();
    for (let i = 0; i < needGet.length; i += MAX_GET_BATCH) {
      const batch = needGet.slice(i, i + MAX_GET_BATCH);
      const getResp = await callSync(state, '/v1/sync/get', { ids: batch });
      if (accountEpoch !== startEpoch) return;
      lastViaGateway = lastViaGateway || getResp.viaGateway;
      for (const item of (getResp.value.profiles as Array<Record<string, unknown>> | undefined) || []) {
        const id = strField(item, 'id');
        if (!id) continue;
        remoteBlobs.set(id, {
          revision: numField(item, 'revision'),
          deleted: Boolean(item.deleted),
          blob: strField(item, 'blob'),
        });
      }
    }
    if (accountEpoch !== startEpoch) return;

    const putItems: Array<Record<string, unknown>> = [];
    const restoredActiveIds = new Set<string>();
    for (const id of allIds) {
      const meta = state.profiles[id] || { revision: 0, hash: '', deleted: false };
      const remoteEntry = remote.get(id);
      const remoteRev = remoteEntry?.revision || 0;
      if (!localPayloads.has(id)) continue;
      const payload = localPayloads.get(id)!;
      const deleted = Boolean(localDeleted.get(id));
      const localChanged = meta.hash !== localHashes.get(id) || meta.deleted !== deleted;
      if (deleted) {
        if (remoteEntry?.deleted) {
          state.profiles[id] = { revision: remoteRev, hash: localHashes.get(id) || '', deleted: true };
          continue;
        }
        if (remoteRev > 0 || localChanged) {
          const tombBlob = await encryptPayload(
            state.masterKey,
            profileAad(state.accountId, id),
            JSON.stringify(payload),
          );
          putItems.push({ id, baseRevision: remoteRev, deleted: true, blob: tombBlob });
        }
        continue;
      }
      if (!localChanged) continue;
      const remoteBlob = remoteBlobs.get(id);
      if (remoteEntry?.deleted) {
        const tomb = await decodeTombstone(state, id, remoteBlob?.blob || '');
        const tombAt = tomb.deletedAt || remoteEntry.updatedAt || 0;
        const restoredAt = Number(fullPayloads.get(id)?.profile.restoredAt || 0);
        if (!(restoredAt > 0 && restoredAt >= tombAt)) {
          // Cloud deletion wins; the remote-only pass will show a notice or delete locally.
          continue;
        }
        restoredActiveIds.add(id);
      } else if (
        remoteEntry &&
        !remoteEntry.deleted &&
        (needGetSet.has(id) || (remoteBlob && !remoteBlob.deleted && remoteBlob.blob))
      ) {
        if (!remoteBlob || remoteBlob.deleted || !remoteBlob.blob) {
          // Remote changed or partial-sync merge required, but blob wasn't returned: do not overwrite blindly.
          continue;
        }
        try {
          if (accountEpoch !== startEpoch) return;
          const prefs = prefsByProfile.get(id) || readSyncPrefs(id);
          const remoteJson = await decryptPayload(state.masterKey, profileAad(state.accountId, id), remoteBlob.blob);
          const remoteFull = JSON.parse(remoteJson) as ProfileSyncPayload;
          const remotePayload = stripForPrefs(remoteFull, prefs);
          const freshLocalFull = exportProfileSyncPayload(id);
          const freshLocal = stripForPrefs(freshLocalFull, prefs);
          const merged = mergeProfileSyncPayload(freshLocal, remotePayload);
          if (accountEpoch !== startEpoch) return;
          applyProfileSyncPayload(restoreDisabledBlocks(merged, freshLocalFull, prefs), 'replace');
          // Keep remote's disabled blocks intact in cloud instead of overwriting them with empty arrays.
          const uploadPayload = restoreDisabledBlocks(merged, remoteFull, prefs);
          const mergedHash = await hashPayload(merged);
          const blobOut = await encryptPayload(
            state.masterKey,
            profileAad(state.accountId, id),
            JSON.stringify(uploadPayload),
          );
          putItems.push({ id, baseRevision: remoteBlob.revision, deleted: false, blob: blobOut });
          localHashes.set(id, mergedHash);
          localPayloads.set(id, merged);
          localDeleted.set(id, false);
          continue;
        } catch {
          /* undecryptable remote blob (wrong key/corrupt): do not overwrite blindly */
          continue;
        }
      }
      const blobOut = await encryptPayload(state.masterKey, profileAad(state.accountId, id), JSON.stringify(payload));
      putItems.push({ id, baseRevision: remoteRev, deleted: false, blob: blobOut });
    }

    // Apply remote-only / remote-changed profiles locally.
    if (accountEpoch !== startEpoch) return;
    for (const [id, rb] of remoteBlobs) {
      if (accountEpoch !== startEpoch) return;
      if (restoredActiveIds.has(id)) continue;
      const remotePrefs = prefsByProfile.get(id) || readSyncPrefs(id);
      const localFull = fullPayloads.get(id);
      const localAliveProfile = profilesRegistry.value.profiles.find((p) => p.id === id && !p.deletedAt);
      const localOnlyTombstone = Boolean(localFull?.profile.deletedAt && localFull.profile.localOnlyDeletion);
      if (localOnlyTombstone) {
        // User deleted this profile locally while its sync was off; do not resurrect it from cloud updates.
        state.profiles[id] = { revision: rb.revision, hash: '', deleted: rb.deleted };
        continue;
      }
      if (localAliveProfile && !remotePrefs.enabled) {
        // This device deliberately keeps the profile local; remember the remote revision to avoid loops.
        state.profiles[id] = { revision: rb.revision, hash: '', deleted: rb.deleted };
        continue;
      }
      if (rb.deleted) {
        if (id === 'default') {
          state.profiles[id] = { revision: rb.revision, hash: '', deleted: true };
          continue;
        }
        const tomb = await decodeTombstone(state, id, rb.blob);
        const tombAt = tomb.deletedAt || remote.get(id)?.updatedAt || 0;
        if (localAliveProfile) {
          const isActive = activeProfileId.value === id;
          const isStartup = profilesRegistry.value.startupProfileId === id;
          if (isActive || isStartup) {
            if (!hasPendingProfileDeletion(id)) {
              enqueueProfileDeletionNotice({
                profileId: id,
                profileName: tomb.name || localAliveProfile.name || id,
                fromDevice: tomb.deletedBy || '',
                revision: rb.revision,
                deletedAt: tombAt,
              });
            }
            state.profiles[id] = { revision: rb.revision, hash: '', deleted: true };
            continue;
          }
          deleteProfile(id, { localOnly: false, deletedBy: tomb.deletedBy || '' });
        }
        const after = exportProfileSyncPayload(id);
        state.profiles[id] = {
          revision: rb.revision,
          hash: await hashPayload(stripForPrefs(after, remotePrefs)),
          deleted: true,
        };
        continue;
      }
      const meta = state.profiles[id] || { revision: 0, hash: '', deleted: false };
      const localPayload = localPayloads.get(id);
      const localChanged = Boolean(localPayload) && meta.hash !== localHashes.get(id);
      if (localPayload && localChanged && rb.revision > 0 && remote.get(id) && remote.get(id)!.revision > 0) {
        if (putItems.some((it) => it.id === id)) continue;
      }
      try {
        // Profile is alive in cloud again: clear any stale deletion notice.
        for (const notice of profileDeletionNotices.value) {
          if (notice.profileId === id) removeProfileDeletionNotice(notice.noticeId);
        }
        const remoteJson = await decryptPayload(state.masterKey, profileAad(state.accountId, id), rb.blob);
        const remotePayload = stripForPrefs(JSON.parse(remoteJson) as ProfileSyncPayload, remotePrefs);
        const freshLocalFull = localFull ? exportProfileSyncPayload(id) : undefined;
        const freshLocalPayload = freshLocalFull ? stripForPrefs(freshLocalFull, remotePrefs) : localPayload;
        let toApply = freshLocalPayload ? mergeProfileSyncPayload(freshLocalPayload, remotePayload) : remotePayload;
        toApply = restoreDisabledBlocks(toApply, freshLocalFull || localFull, remotePrefs);
        if (accountEpoch !== startEpoch) return;
        applyProfileSyncPayload(toApply, 'replace');
        const after = stripForPrefs(exportProfileSyncPayload(id), remotePrefs);
        state.profiles[id] = {
          revision: rb.revision,
          hash: await hashPayload(after),
          deleted: Boolean(after.profile.deletedAt),
        };
      } catch {
        /* leave local untouched on decrypt error */
      }
    }

    let conflicts = 0;
    let putError = '';
    for (let i = 0; i < putItems.length; i += MAX_PUT_BATCH) {
      if (accountEpoch !== startEpoch) return;
      const batch = putItems.slice(i, i + MAX_PUT_BATCH);
      const putResp = await callSync(state, '/v1/sync/put', { items: batch });
      if (accountEpoch !== startEpoch) return;
      lastViaGateway = lastViaGateway || putResp.viaGateway;
      const results = (putResp.value.results as Array<Record<string, unknown>> | undefined) || [];
      for (const r of results) {
        const id = strField(r, 'id');
        const status = strField(r, 'status');
        if (!id) continue;
        if (status === 'ok') {
          state.profiles[id] = {
            revision: numField(r, 'revision'),
            hash: localHashes.get(id) || '',
            deleted: Boolean(localDeleted.get(id)),
          };
        } else if (status === 'conflict' || status === 'not_found') {
          conflicts += 1;
        } else {
          putError = status || 'put_failed';
        }
      }
    }
    if (accountEpoch !== startEpoch) return;
    saveState(state);
    if (putError) throw new Error(t('cloud.err.putFailed', { detail: putError }));
    remainingConflicts = conflicts;
    if (conflicts === 0) break;
    await sleep(200 + attempt * 250);
  }

  if (accountEpoch !== startEpoch) return;
  if (remainingConflicts > 0) {
    throw new Error(t('cloud.err.conflict'));
  }

  state.lastSyncAt = Date.now();
  state.lastError = undefined;
  state.lastViaGateway = lastViaGateway;
  saveState(state);
  clearSyncDirtyIfVersion(startDirtyVersion);
}

export async function syncCloudNow(): Promise<void> {
  if (!isCloudEnabled()) return;
  if (cloudSyncBusy.value) {
    syncRequested = true;
    return activeSyncPromise || undefined;
  }
  const runEpoch = accountEpoch;
  cloudSyncBusy.value = true;
  const run = (async () => {
    try {
      await syncInner();
    } catch (error) {
      if (accountEpoch !== runEpoch) return;
      if (error instanceof DeviceRemovedError) {
        handleDeviceRemoved(error.revokedBy);
        throw error;
      }
      const state = loadState();
      state.lastError = error instanceof Error ? error.message : String(error);
      saveState(state);
      throw error;
    } finally {
      activeSyncPromise = null;
      cloudSyncBusy.value = false;
      publishStatus(loadState());
      if (syncRequested && isCloudEnabled()) {
        syncRequested = false;
        setTimeout(() => void syncCloudNow().catch(() => undefined), 50);
      }
    }
  })();
  activeSyncPromise = run;
  return run;
}

let syncTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSync(delayMs = 5000): void {
  if (!isCloudEnabled()) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = undefined;
    void syncCloudNow().catch(() => undefined);
  }, delayMs);
}

let autoInited = false;
export function initAutoCloudSync(): void {
  if (autoInited) return;
  autoInited = true;
  refreshCloudStatus();
  onSyncDirty(() => scheduleSync(5000));
  onProfileSwitch(() => scheduleSync(2000));
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => scheduleSync(1000));
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (isCloudEnabled() && isSyncDirty()) void syncCloudNow().catch(() => undefined);
      } else if (isCloudEnabled()) {
        // Pull remote changes and verify device status on return to foreground.
        scheduleSync(1500);
      }
    });
  }
  if (isCloudEnabled()) {
    setTimeout(() => {
      if (isCloudEnabled()) void syncCloudNow().catch(() => undefined);
    }, 3500);
  }
  // Periodic pull & push every 5 minutes so an idle device picks up remote updates/deletions.
  setInterval(() => {
    if (isCloudEnabled()) void syncCloudNow().catch(() => undefined);
  }, 5 * 60_000);
  setInterval(() => {
    void checkDeviceStatusNow();
  }, 60_000);
}

async function checkDeviceStatusNow(): Promise<void> {
  if (!isCloudEnabled() || cloudSyncBusy.value) return;
  const state = loadState();
  if (!state.accountId || !state.masterKey || !state.deviceId) return;
  try {
    await assertDeviceActive(state);
  } catch (error) {
    if (error instanceof DeviceRemovedError) handleDeviceRemoved(error.revokedBy);
  }
}

export function markCloudDirty(): void {
  markSyncDirty();
}

export async function deleteProfileWithSync(id: string): Promise<{ localOnly: boolean }> {
  const state = loadState();
  const cloudReady = isCloudEnabled() && Boolean(state.accountId && state.masterKey);
  const localOnly = !(cloudReady && readSyncPrefs(id).enabled);
  const label = await currentDeviceLabel().catch(() => '');
  if (!deleteProfile(id, { localOnly, deletedBy: label })) {
    throw new Error(t('cloud.err.deleteProfile'));
  }
  if (!localOnly) void syncCloudNow().catch(() => undefined);
  return { localOnly };
}

export function resolvePendingProfileDeletion(
  noticeId: string,
  action: 'delete' | 'disconnect' | 'restore',
): void {
  const notice = profileDeletionNotices.value.find((n) => n.noticeId === noticeId);
  if (!notice) return;
  removeProfileDeletionNotice(noticeId);
  if (action === 'delete') {
    deleteProfile(notice.profileId, { localOnly: false, deletedBy: notice.fromDevice || '' });
    void syncCloudNow().catch(() => undefined);
    return;
  }
  if (action === 'disconnect') {
    const prefs = readSyncPrefs(notice.profileId);
    writeSyncPrefs({ ...prefs, enabled: false }, notice.profileId);
    const state = loadState();
    state.profiles[notice.profileId] = {
      revision: notice.revision,
      hash: '',
      deleted: true,
    };
    saveState(state);
    return;
  }
  // Ensure restoredAt exceeds the tombstone timestamp even if this device's clock is slightly behind.
  const minTs = Math.max(Date.now(), (notice.deletedAt || 0) + 1);
  markProfileRestoreRequested(notice.profileId, minTs);
  void syncCloudNow().catch(() => undefined);
}
