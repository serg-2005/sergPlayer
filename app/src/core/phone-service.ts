import type { SourceConfig } from '../data/models';
import { FetchError, fetchText } from '../data/fetch';
import { base64ToBytes } from './utils';
import type {
  ModuleActionItem,
  ModuleInfo,
  ModuleUploadItem,
  PhonePlaylist,
  PhoneServerInfo,
} from './phone-add';
import { normalisePhoneItem, phoneBackupUrl } from './phone-add';
import { collectProxyHosts } from '../modules/registry';
import { fetchViaNetworkRelay, isNetworkRelayCandidate } from './network-relay';
import { t } from '../core/i18n';

export { phoneBackupUrl };

const SERVICE = 'luna://com.serg4.player.phone';

interface WebOSHost {
  webOS?: {
    service?: {
      request: (
        service: string,
        options: {
          method: string;
          parameters: Record<string, unknown>;
          onSuccess: (result: unknown) => void;
          onFailure: (error: unknown) => void;
        },
      ) => void;
    };
  };
  PalmServiceBridge?: new () => {
    call: (uri: string, params: string) => void;
    cancel?: () => void;
    onservicecallback: ((response: string) => void) | null;
  };
  AndroidHost?: {
    serviceRequest?: (method: string, paramsJson: string) => string;
  };
}

interface ServiceReply {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

function host(): WebOSHost {
  return window as unknown as WebOSHost;
}

export function phoneServiceSupported(): boolean {
  const current = host();
  return !!(current.webOS?.service?.request || current.PalmServiceBridge || current.AndroidHost?.serviceRequest);
}

export function callPhoneServiceMethod(
  method: string,
  parameters: Record<string, unknown>,
  timeoutMs = 20_000,
): Promise<ServiceReply> {
  return request(method, parameters, timeoutMs);
}

function errorText(error: unknown): string {
  if (error && typeof error === 'object') {
    const value = error as { errorText?: string; errorCode?: number; errorMessage?: string };
    if (value.errorText) return value.errorText;
    if (value.errorMessage) return value.errorMessage;
    if (value.errorCode != null) return t('phone.err.serviceCode', { code: value.errorCode });
  }
  return typeof error === 'string' ? error : t('phone.err.unavailable');
}

/** Keep live PalmServiceBridge instances rooted until settled (webOS V8 GC safety). */
const activePalmBridges = new Set<unknown>();
let lastPhoneServer: PhoneServerInfo | null = null;

function request(method: string, parameters: Record<string, unknown>, timeoutMs = 10_000): Promise<ServiceReply> {
  const current = host();
  if (typeof current.AndroidHost?.serviceRequest === 'function') {
    return Promise.resolve().then(() => {
      try {
        const raw = current.AndroidHost!.serviceRequest!(method, JSON.stringify(parameters || {}));
        const parsed = JSON.parse(raw || '{}') as Record<string, unknown>;
        if (parsed.ok === false || parsed.returnValue === false || parsed.error) {
          return { ok: false, error: errorText(parsed.error || parsed) };
        }
        return { ok: true, data: parsed };
      } catch (error) {
        return { ok: false, error: errorText(error) };
      }
    });
  }
  if (current.webOS?.service?.request) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({ ok: false, error: t('phone.err.noReply') });
      }, timeoutMs);
      try {
        current.webOS!.service!.request(SERVICE, {
          method,
          parameters,
          onSuccess: (result) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve({ ok: true, data: (result || {}) as Record<string, unknown> });
          },
          onFailure: (error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve({ ok: false, error: errorText(error) });
          },
        });
      } catch (error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, error: errorText(error) });
      }
    });
  }
  if (current.PalmServiceBridge) {
    return new Promise((resolve) => {
      const bridge = new current.PalmServiceBridge!();
      activePalmBridges.add(bridge);
      let settled = false;
      const finish = (reply: ServiceReply): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        activePalmBridges.delete(bridge);
        try {
          bridge.onservicecallback = null;
        } catch {
          /* ignore */
        }
        resolve(reply);
      };
      const timer = setTimeout(() => {
        try {
          bridge.cancel?.();
        } catch {
          /* ignore */
        }
        finish({ ok: false, error: t('phone.err.noReply') });
      }, timeoutMs);
      bridge.onservicecallback = (response) => {
        try {
          const parsed = JSON.parse(response) as Record<string, unknown>;
          if (parsed.returnValue === false || parsed.errorCode) {
            finish({ ok: false, error: errorText(parsed) });
          } else {
            finish({ ok: true, data: parsed });
          }
        } catch {
          finish({ ok: false, error: response || t('phone.err.service') });
        }
      };
      try {
        bridge.call(`${SERVICE}/${method}`, JSON.stringify(parameters));
      } catch (error) {
        finish({ ok: false, error: errorText(error) });
      }
    });
  }
  return Promise.resolve({ ok: false, error: t('phone.err.webosOnly') });
}

export interface WakeCompanionOptions {
  appId: string;
  returnAppId?: string;
  port: number;
  path?: string;
  timeoutMs?: number;
}

export interface WakeCompanionResult {
  ready: boolean;
  launched?: boolean;
  alreadyRunning?: boolean;
}

/**
 * Launches a companion webOS app via our background Node service, waits for
 * its loopback HTTP health endpoint to respond (without freezing when the
 * webview is suspended), and brings `returnAppId` back to the foreground.
 */
export async function wakeCompanionApp(opts: WakeCompanionOptions): Promise<WakeCompanionResult | null> {
  if (!phoneServiceSupported()) return null;
  const reply = await request(
    'wakeCompanion',
    { ...opts },
    Math.max(12_000, (opts.timeoutMs ?? 15_000) + 6_000),
  );
  if (!reply.ok || !reply.data) return null;
  return {
    ready: reply.data.ready === true,
    launched: reply.data.launched === true,
    alreadyRunning: reply.data.alreadyRunning === true,
  };
}

export interface WebosAppEntry {
  id: string;
  title: string;
}

export interface LaunchExternalPlayerOptions {
  appId: string;
  url: string;
  title?: string;
  poster?: string;
  subtitle?: string;
  positionSec?: number;
  kodiPort?: number;
}

export interface LaunchExternalPlayerResult {
  launched: boolean;
  rpcOk?: boolean;
  mode?: string;
}

/** Lists installed launchable TV apps via our background Node service. */
export async function listPhoneInstalledApps(): Promise<WebosAppEntry[] | null> {
  if (!phoneServiceSupported()) return null;
  const reply = await request('listInstalledApps', {}, 8_000);
  if (!reply.ok || !reply.data || !Array.isArray(reply.data.apps)) return null;
  const out: WebosAppEntry[] = [];
  for (const item of reply.data.apps) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as { id?: unknown; title?: unknown };
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    if (!id) continue;
    const title = typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : id;
    out.push({ id, title });
  }
  return out;
}

/** Launches an external webOS player/app with the stream URL via phone-service. */
export async function launchPhoneExternalPlayer(
  opts: LaunchExternalPlayerOptions,
): Promise<LaunchExternalPlayerResult | null> {
  if (!phoneServiceSupported()) return null;
  const reply = await request('launchExternalPlayer', { ...opts }, 20_000);
  if (!reply.ok || !reply.data) return null;
  return {
    launched: reply.data.launched === true,
    rpcOk: typeof reply.data.rpcOk === 'boolean' ? reply.data.rpcOk : undefined,
    mode: typeof reply.data.mode === 'string' ? reply.data.mode : undefined,
  };
}

export interface PhoneSourceSummary {
  id: string;
  name: string;
  type: string;
  url: string;
  epgUrl?: string;
  username?: string;
  hasPassword?: boolean;
}

export interface PhoneAction {
  id: string;
  action: 'update' | 'delete';
  source: PhoneSourceSummary & { password?: string };
}

function summary(source: SourceConfig): PhoneSourceSummary {
  return {
    id: source.id,
    name: source.name,
    type: source.type,
    url: source.url,
    epgUrl: source.epgUrl || '',
    username: source.username || '',
    hasPassword: !!source.password,
  };
}

async function httpJson(
  info: PhoneServerInfo,
  token: string,
  path: string,
  init?: RequestInit,
): Promise<Record<string, unknown>> {
  const hosts: string[] = [];
  for (const host of ['127.0.0.1', ...info.ips]) {
    if (host && !hosts.includes(host)) hosts.push(host);
  }
  let lastError: unknown = new Error(t('phone.err.serverDown'));
  for (const host of hosts) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const separator = path.includes('?') ? '&' : '?';
      const response = await fetch(`http://${host}:${info.port}${path}${separator}room=${encodeURIComponent(token)}`, {
        cache: 'no-store',
        credentials: 'omit',
        ...init,
        signal: controller.signal,
      });
      const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok || body.ok !== true) throw new Error(String(body.error || `HTTP ${response.status}`));
      return body;
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(t('phone.err.serverDown'));
}

/** Sends the current source list to the phone page. */
export async function syncPhoneSources(
  info: PhoneServerInfo,
  token: string,
  list: SourceConfig[],
): Promise<void> {
  const sources = list.map(summary);
  try {
    await httpJson(info, token, '/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sources }),
    });
  } catch {
    await request('sync', { token, sources });
  }
}

function normaliseAction(raw: unknown): PhoneAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === 'string' ? value.id : '';
  const action = value.action === 'delete' ? 'delete' : value.action === 'update' ? 'update' : null;
  const source = value.source && typeof value.source === 'object' ? (value.source as Record<string, unknown>) : null;
  if (!id || !action || !source) return null;
  const sourceId = typeof source.id === 'string' ? source.id : '';
  if (!sourceId) return null;
  if (action === 'delete') {
    return { id, action, source: { id: sourceId, name: '', type: 'auto', url: '' } };
  }
  const name = typeof source.name === 'string' ? source.name.trim() : '';
  const url = typeof source.url === 'string' ? source.url.trim() : '';
  if (!name || !url) return null;
  return {
    id,
    action,
    source: {
      id: sourceId,
      name: name.slice(0, 120),
      type: typeof source.type === 'string' ? source.type : 'auto',
      url: url.slice(0, 4096),
      epgUrl: typeof source.epgUrl === 'string' ? source.epgUrl : '',
      username: typeof source.username === 'string' ? source.username : '',
      password: typeof source.password === 'string' ? source.password : '',
    },
  };
}

function normaliseActions(items: unknown[]): PhoneAction[] {
  return items.map(normaliseAction).filter((item): item is PhoneAction => item !== null);
}

/** Takes the search query typed on the phone page ('' when none is pending). */
export async function takePhoneSearch(info: PhoneServerInfo, token: string): Promise<string> {
  try {
    const body = (await httpJson(info, token, '/api/search-take')) as { query?: unknown };
    return typeof body.query === 'string' ? body.query : '';
  } catch {
    return '';
  }
}

/** Returns pending edit/delete commands submitted by the phone page. */
export async function fetchPhoneActions(info: PhoneServerInfo, token: string): Promise<PhoneAction[]> {
  try {
    const body = await httpJson(info, token, '/api/actions');
    return normaliseActions(Array.isArray(body.items) ? body.items : []);
  } catch {
    const reply = await request('actions', { token });
    if (!reply.ok) throw new Error(reply.error || t('phone.err.serverDown'));
    const data = reply.data || {};
    if (data.returnValue === false) throw new Error(errorText(data));
    return normaliseActions(Array.isArray(data.items) ? data.items : []);
  }
}

/** Acknowledges processed commands so the phone page does not repeat them. */
export async function ackPhoneActions(info: PhoneServerInfo, token: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    await httpJson(info, token, '/api/ack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
  } catch {
    await request('ackActions', { token, ids });
  }
}

export async function ackPhonePending(info: PhoneServerInfo, token: string): Promise<void> {
  try {
    await httpJson(info, token, '/api/ack-pending', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
  } catch {
    await request('ackPending', { token });
  }
}

/* ── modules & backup (F2) ──────────────────────────────────────────────── */

function normaliseUploadItem(raw: unknown): ModuleUploadItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === 'string' ? value.id : '';
  const name = typeof value.name === 'string' ? value.name : '';
  const bytesBase64 = typeof value.bytesBase64 === 'string' ? value.bytesBase64 : '';
  if (!id || !bytesBase64) return null;
  return { id, name, bytesBase64 };
}

function normaliseUploadItems(items: unknown[]): ModuleUploadItem[] {
  return items.map(normaliseUploadItem).filter((item): item is ModuleUploadItem => item !== null);
}

function normaliseModuleAction(raw: unknown): ModuleActionItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === 'string' ? value.id : '';
  const moduleId = typeof value.moduleId === 'string' ? value.moduleId : '';
  const action =
    value.action === 'enable' || value.action === 'disable' || value.action === 'delete'
      ? value.action
      : null;
  if (!id || !moduleId || !action) return null;
  return { id, moduleId, action };
}

function normaliseModuleActions(items: unknown[]): ModuleActionItem[] {
  return items.map(normaliseModuleAction).filter((item): item is ModuleActionItem => item !== null);
}

/** Pushes the installed-module list to the phone page. */
export async function syncPhoneModules(
  info: PhoneServerInfo,
  token: string,
  modules: ModuleInfo[],
): Promise<void> {
  try {
    await httpJson(info, token, '/api/modules-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modules }),
    });
  } catch {
    await request('syncModules', { token, modules });
  }
}

async function pendingModulesViaHttp(info: PhoneServerInfo, token: string): Promise<ModuleUploadItem[]> {
  const hosts: string[] = [];
  for (const host of ['127.0.0.1', ...info.ips]) {
    if (host && !hosts.includes(host)) hosts.push(host);
  }
  let lastError: unknown = new Error(t('phone.err.serverDown'));
  for (const host of hosts) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    try {
      const url = `http://${host}:${info.port}/api/pending-modules?room=${encodeURIComponent(token)}&_=${Date.now()}`;
      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(t('phone.err.httpStatus', { status: response.status }));
      const body = (await response.json()) as { ok?: boolean; items?: unknown[]; error?: string };
      if (!body || body.ok !== true) throw new Error(body?.error || t('phone.err.serverError'));
      return normaliseUploadItems(Array.isArray(body.items) ? body.items : []);
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(t('phone.err.serverDown'));
}

async function pendingModulesViaLuna(token: string): Promise<ModuleUploadItem[]> {
  const reply = await request('pendingModules', { token });
  if (!reply.ok) throw new Error(reply.error || t('phone.err.serverDown'));
  const data = reply.data || {};
  if (data.returnValue === false) throw new Error(errorText(data));
  return normaliseUploadItems(Array.isArray(data.items) ? data.items : []);
}

/**
 * Returns module zips uploaded from the phone. Both transports run in
 * parallel (as with playlists) and results are deduplicated by id.
 */
export async function pendingPhoneModules(
  info: PhoneServerInfo,
  token: string,
): Promise<ModuleUploadItem[]> {
  const [http, luna] = await Promise.all([
    pendingModulesViaHttp(info, token).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    pendingModulesViaLuna(token).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
  ]);
  if (!http.ok && !luna.ok) {
    throw http.error instanceof Error ? http.error : new Error(t('phone.err.serverDown'));
  }
  const seen = new Set<string>();
  const items: ModuleUploadItem[] = [];
  for (const result of [http, luna]) {
    if (!result.ok) continue;
    for (const item of result.value) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }
  return items;
}

/** Acknowledges processed module uploads so the phone page does not repeat them. */
export async function ackPhoneModules(info: PhoneServerInfo, token: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    await httpJson(info, token, '/api/ack-modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
  } catch {
    await request('ackModules', { token, ids });
  }
}

/** Returns pending module commands (enable/disable/delete) from the phone page. */
export async function fetchPhoneModuleActions(
  info: PhoneServerInfo,
  token: string,
): Promise<ModuleActionItem[]> {
  try {
    const body = await httpJson(info, token, '/api/module-actions');
    return normaliseModuleActions(Array.isArray(body.items) ? body.items : []);
  } catch {
    const reply = await request('moduleActions', { token });
    if (!reply.ok) throw new Error(reply.error || t('phone.err.serverDown'));
    const data = reply.data || {};
    if (data.returnValue === false) throw new Error(errorText(data));
    return normaliseModuleActions(Array.isArray(data.items) ? data.items : []);
  }
}

/** Acknowledges processed module commands. */
export async function ackPhoneModuleActions(
  info: PhoneServerInfo,
  token: string,
  ids: string[],
): Promise<void> {
  if (!ids.length) return;
  try {
    await httpJson(info, token, '/api/ack-module-actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
  } catch {
    await request('ackModuleActions', { token, ids });
  }
}

/** Uploads the app backup archive (base64) to the phone service. */
export async function putPhoneBackup(
  info: PhoneServerInfo,
  token: string,
  id: string,
  name: string,
  bytesBase64: string,
): Promise<void> {
  try {
    await httpJson(info, token, '/api/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, name, bytesBase64 }),
    });
  } catch {
    await request('putBackup', { token, id, name, bytesBase64 });
  }
}

async function pendingImportViaHttp(
  info: PhoneServerInfo,
  token: string,
): Promise<ModuleUploadItem | null> {
  const body = await httpJson(info, token, '/api/pending-import');
  return normaliseUploadItem(body.item);
}

async function pendingImportViaLuna(token: string): Promise<ModuleUploadItem | null> {
  const reply = await request('pendingImport', { token });
  if (!reply.ok) throw new Error(reply.error || t('phone.err.serverDown'));
  const data = reply.data || {};
  if (data.returnValue === false) throw new Error(errorText(data));
  return normaliseUploadItem(data.item);
}

/**
 * Returns the backup archive uploaded from the phone for restore, or null.
 * HTTP is preferred; when both transports answer, a non-null item wins.
 */
export async function pendingPhoneImport(
  info: PhoneServerInfo,
  token: string,
): Promise<ModuleUploadItem | null> {
  const [http, luna] = await Promise.all([
    pendingImportViaHttp(info, token).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    pendingImportViaLuna(token).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
  ]);
  if (!http.ok && !luna.ok) {
    throw http.error instanceof Error ? http.error : new Error(t('phone.err.serverDown'));
  }
  for (const result of [http, luna]) {
    if (result.ok && result.value) return result.value;
  }
  return null;
}

/** Confirms the uploaded backup archive was consumed. */
export async function ackPhoneImport(info: PhoneServerInfo, token: string): Promise<void> {
  try {
    await httpJson(info, token, '/api/ack-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
  } catch {
    await request('ackImport', { token });
  }
}

/** Pushes the current account snapshot (profiles, sync prefs, vitrine, cloud) to the phone page. */
export async function pushPhoneAccountState(
  info: PhoneServerInfo,
  token: string,
  state: unknown,
): Promise<void> {
  await httpJson(info, token, '/api/account-state', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state }),
  });
}

export interface PhoneAccountEdit {
  id: string;
  patch: Record<string, unknown>;
}

/** Returns a pending account edit submitted from the phone page, or null. */
export async function pendingPhoneAccountEdit(
  info: PhoneServerInfo,
  token: string,
): Promise<PhoneAccountEdit | null> {
  const body = await httpJson(info, token, '/api/pending-account');
  const edit = body.edit;
  if (!edit || typeof edit !== 'object') return null;
  const item = edit as Record<string, unknown>;
  const id = typeof item.id === 'string' ? item.id : '';
  const patch = item.patch && typeof item.patch === 'object' ? (item.patch as Record<string, unknown>) : null;
  if (!id || !patch) return null;
  return { id, patch };
}

/** Confirms the phone-submitted account edit was applied. */
export async function ackPhoneAccountEdit(info: PhoneServerInfo, token: string, id?: string): Promise<void> {
  await httpJson(info, token, '/api/ack-account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(id ? { id } : {}),
  });
}

/**
 * Pushes the proxy whitelist (union of installed modules' `proxyHosts`) to the
 * phone service. The service only fetches URLs whose host is on this list, so
 * an empty list disables the proxy entirely. Off webOS (or when Luna is
 * unavailable) the call is silently ignored — the proxy cannot be used anyway.
 */
/** Starts or stops the TV-side diagnostic sampler (Settings toggle). */
export async function setDiagLog(on: boolean): Promise<void> {
  if (!phoneServiceSupported()) return;
  await request('diag', { on });
}

const BUILTIN_METADATA_PROXY_HOSTS = [
  'api.theintrodb.org',
  'api.introdb.app',
  'v3.sg.media-imdb.com',
  'rutube.ru',
];

export function withBuiltinProxyHosts(hosts: string[]): string[] {
  return Array.from(
    new Set(
      [...BUILTIN_METADATA_PROXY_HOSTS, ...(Array.isArray(hosts) ? hosts : [])]
        .map((host) => String(host).trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

export async function setPhoneProxyHosts(hosts: string[]): Promise<void> {
  if (!phoneServiceSupported()) return;
  const clean = Array.from(
    new Set(
      (Array.isArray(hosts) ? hosts : [])
        .map((host) => String(host).trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  await request('setProxyHosts', { hosts: clean });
}

async function isCachedPhoneServerAlive(cached: PhoneServerInfo): Promise<boolean> {
  const hosts = Array.from(new Set(['127.0.0.1', ...cached.ips])).slice(0, 3);
  for (const h of hosts) {
    try {
      await fetchText(`http://${h}:${cached.port}/api/ping`, {
        identity: false,
        timeoutMs: 1800,
        maxBytes: 4096,
      });
      return true;
    } catch {
      /* try next host */
    }
  }
  return false;
}

/** Starts the TV-side HTTP server and returns the QR connection details. */
export async function startPhoneServer(): Promise<PhoneServerInfo> {
  let reply = await request('start', {}, 12_000);
  if (!reply.ok) {
    if (lastPhoneServer && (await isCachedPhoneServerAlive(lastPhoneServer))) {
      return lastPhoneServer;
    }
    reply = await request('start', {}, 15_000);
  }
  if (!reply.ok) {
    if (lastPhoneServer && (await isCachedPhoneServerAlive(lastPhoneServer))) {
      return lastPhoneServer;
    }
    throw new Error(reply.error || t('phone.err.startFailed'));
  }
  const data = reply.data || {};
  if (data.returnValue === false) throw new Error(errorText(data));
  const port = Number(data.port);
  const token = typeof data.token === 'string' ? data.token : '';
  const ips = Array.isArray(data.ips) ? data.ips.filter((ip): ip is string => typeof ip === 'string') : [];
  if (!Number.isFinite(port) || port <= 0 || !token) {
    throw new Error(t('phone.err.badData'));
  }
  const info = { port, token, ips };
  lastPhoneServer = info;
  // Right after the server comes up, push the current module proxy whitelist.
  // Deferred import: core must not depend statically on the module system.
  try {
    await setPhoneProxyHosts(withBuiltinProxyHosts(collectProxyHosts()));
  } catch {
    /* module system unavailable — the whitelist stays as the service has it */
  }
  return info;
}

/**
 * Fetches text through the webOS service over Luna. Used as the fallback
 * transport of the local proxy, because Luna works even on firmware where the
 * webview cannot open a loopback/LAN HTTP connection to its own service.
 */
export async function fetchPhoneServiceText(url: string, info?: PhoneServerInfo): Promise<string> {
  const server = info || (await startPhoneServer());
  const reply = await request('fetch', { token: server.token, url });
  if (!reply.ok) throw new Error(reply.error || t('phone.err.proxyNoReply'));
  const data = reply.data || {};
  if (data.returnValue === false) throw new Error(errorText(data));
  const body = typeof data.body === 'string' ? data.body : '';
  if (!body) throw new Error(t('phone.err.proxyEmpty'));
  return body;
}

/**
 * Fetches a whitelisted URL through the local phone service, HTTP endpoint
 * first (`/api/fetch`, proven by the phone page) with a Luna `fetch` fallback.
 * This is the implementation behind `SpApi.http.fetchProxied`.
 */
export async function fetchProxiedText(
  url: string,
  info?: PhoneServerInfo,
  headers?: Record<string, string>,
  post?: { body: string },
  withCookies?: boolean,
  signal?: AbortSignal,
  timeoutMs?: number,
): Promise<string> {
  if (signal?.aborted) throw new FetchError('aborted', t('common.cancelled'));
  if (isNetworkRelayCandidate(url)) {
    try {
      return await fetchViaNetworkRelay(url, { headers, post, withCookies, timeoutMs, signal });
    } catch (relayErr) {
      if (signal?.aborted || !phoneServiceSupported()) throw relayErr;
      // Fall back to the local device proxy when all relay tiers fail.
    }
  }
  if (typeof host().AndroidHost?.serviceRequest === 'function') {
    const reply = await request('fetch', {
      url,
      ...(headers && Object.keys(headers).length ? { headers } : {}),
      ...(post ? { method: 'POST', body: post.body } : {}),
      ...(withCookies ? { cookies: true } : {}),
    });
    if (signal?.aborted) throw new FetchError('aborted', t('common.cancelled'));
    if (!reply.ok) throw new FetchError('network', reply.error || t('phone.err.proxyNoReply'));
    const body = typeof reply.data?.body === 'string' ? reply.data.body : '';
    if (!body) throw new FetchError('network', t('phone.err.proxyEmpty'));
    return body;
  }
  const server = info || (await startPhoneServer());
  const hosts = Array.from(new Set(['127.0.0.1', ...server.ips])).slice(0, 5);
  let lastError: unknown = new Error(t('phone.err.proxyNoReply'));
  for (const host of hosts) {
    if (signal?.aborted) throw new FetchError('aborted', t('common.cancelled'));
    try {
      const base = `http://${host}:${server.port}`;
      // Some TV firmwares cannot reach 127.0.0.1 from the webview; the phone
      // page already proves the service on the TV's own LAN address.
      await fetchText(`${base}/api/ping`, {
        identity: false,
        timeoutMs: 1800,
        maxBytes: 4096,
        ...(signal ? { signal } : {}),
      });
      return await fetchText(
        `${base}/api/fetch?url=${encodeURIComponent(url)}&room=${encodeURIComponent(server.token)}${
          headers && Object.keys(headers).length ? `&headers=${encodeURIComponent(JSON.stringify(headers))}` : ''
        }${post ? `&method=POST&body=${encodeURIComponent(post.body)}` : ''}${withCookies ? '&cookies=1' : ''}`,
        {
          identity: false,
          timeoutMs: 20_000,
          maxBytes: 8 * 1024 * 1024,
          ...(signal ? { signal } : {}),
          headers: {
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8',
          },
        },
      );
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }
  }
  if (signal?.aborted) throw new FetchError('aborted', t('common.cancelled'));
  try {
    const body = await fetchPhoneServiceText(url, server);
    if (body) return body;
  } catch (error) {
    lastError = error;
  }
  throw lastError instanceof Error ? lastError : new Error(t('phone.err.proxyNoReply'));
}

/**
 * Fetches binary bytes through the local phone service proxy (`/api/fetch?cookies=1`,
 * which returns `{ ok, status, bodyBase64 }` and follows whitelisted redirects).
 */
export async function fetchProxiedBytes(
  url: string,
  options?: { signal?: AbortSignal; maxBytes?: number },
): Promise<Uint8Array> {
  const raw = await fetchProxiedText(
    url,
    undefined,
    { Accept: 'application/octet-stream, */*' },
    undefined,
    true,
    options?.signal,
  );
  let parsed: { ok?: boolean; status?: number; bodyBase64?: string; error?: string } | null = null;
  try {
    parsed = JSON.parse(raw) as { ok?: boolean; status?: number; bodyBase64?: string; error?: string };
  } catch {
    throw new FetchError('network', t('phone.err.proxyNoReply'));
  }
  if (!parsed?.ok) {
    throw new FetchError('network', parsed?.error || t('phone.err.proxyNoReply'));
  }
  if (typeof parsed.status === 'number' && (parsed.status < 200 || parsed.status >= 300)) {
    throw new FetchError('http', t('modules.err.httpStatus', { status: parsed.status }));
  }
  if (typeof parsed.bodyBase64 !== 'string' || !parsed.bodyBase64) {
    throw new FetchError('network', t('modules.err.downloadFailed'));
  }
  const bytes = base64ToBytes(parsed.bodyBase64);
  const maxBytes = options?.maxBytes ?? 8 * 1024 * 1024;
  if (bytes.byteLength > maxBytes) {
    throw new FetchError('tooLarge', t('modules.err.zipTooLarge'));
  }
  return bytes;
}

/** Reads and clears playlists submitted by the phone. */
function normaliseItems(items: unknown[], fallbackName: string): PhonePlaylist[] {
  return items
    .map((item) => normalisePhoneItem(item, fallbackName))
    .filter((item): item is PhonePlaylist => item !== null);
}

/**
 * The phone page and the app both talk to the same tiny HTTP server. Preferred
 * transport is loopback HTTP: it is proven by the phone page and avoids any
 * differences in Luna request payload handling on older webOS builds.
 */
async function pendingViaHttp(
  info: PhoneServerInfo,
  token: string,
  fallbackName: string,
): Promise<PhonePlaylist[]> {
  const hosts: string[] = [];
  for (const host of ['127.0.0.1', ...info.ips]) {
    if (host && !hosts.includes(host)) hosts.push(host);
  }
  let lastError: unknown = new Error(t('phone.err.serverDown'));
  for (const host of hosts) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2000);
    try {
      const url = `http://${host}:${info.port}/api/pending?room=${encodeURIComponent(token)}&_=${Date.now()}`;
      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(t('phone.err.httpStatus', { status: response.status }));
      const body = (await response.json()) as { ok?: boolean; items?: unknown[]; error?: string };
      if (!body || body.ok !== true) throw new Error(body?.error || t('phone.err.serverError'));
      return normaliseItems(Array.isArray(body.items) ? body.items : [], fallbackName);
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(t('phone.err.serverDown'));
}

async function pendingViaLuna(token: string, fallbackName: string): Promise<PhonePlaylist[]> {
  const reply = await request('pending', { token });
  if (!reply.ok) throw new Error(reply.error || t('phone.err.serverDown'));
  const data = reply.data || {};
  if (data.returnValue === false) throw new Error(errorText(data));
  return normaliseItems(Array.isArray(data.items) ? data.items : [], fallbackName);
}

/**
 * Polls both transports. HTTP is the proven path used by the phone page; the
 * Luna call doubles as a keepalive (HTTP requests alone do not reset the webOS
 * service activity timer) and as a fallback when loopback is blocked.
 */
export async function pendingPhonePlaylists(
  info: PhoneServerInfo,
  token: string,
  fallbackName: string,
): Promise<PhonePlaylist[]> {
  const [http, luna] = await Promise.all([
    pendingViaHttp(info, token, fallbackName).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
    pendingViaLuna(token, fallbackName).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
  ]);
  if (!http.ok && !luna.ok) {
    throw http.error instanceof Error ? http.error : new Error(t('phone.err.serverDown'));
  }
  const seen = new Set<string>();
  const items: PhonePlaylist[] = [];
  for (const result of [http, luna]) {
    if (!result.ok) continue;
    for (const item of result.value) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      items.push(item);
    }
  }
  return items;
}

let phoneServerOwners = 0;

/** Acquires a shared reference to the device HTTP server so closing one panel/dialog does not kill another consumer. */
export async function acquirePhoneServer(): Promise<PhoneServerInfo> {
  const info = await startPhoneServer();
  phoneServerOwners += 1;
  return info;
}

/** Releases one shared reference and stops the HTTP server only when the last consumer releases it. */
export async function releasePhoneServer(token: string, forceKeepAlive = false): Promise<void> {
  phoneServerOwners = Math.max(0, phoneServerOwners - 1);
  if (phoneServerOwners > 0 || forceKeepAlive || !token) return;
  await stopPhoneServer(token);
}

export async function stopPhoneServer(token: string): Promise<void> {
  if (!token) return;
  await request('stop', { token });
}
