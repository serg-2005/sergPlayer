import { signal } from '@preact/signals';
import { STORE_SHELL } from './build';
import { FULL_BUILD } from './build';
import { logger } from './logger';
import { compareSemver } from './utils';
import { platformInfo } from './platform';
import { startPhoneServer } from './phone-service';

export const GITHUB_RELEASES_API = 'https://api.github.com/repos/serg-2005/sergPlayer/releases/latest';
export const GITHUB_RELEASES_URL = 'https://github.com/serg-2005/sergPlayer/releases/latest';
export const HBCHANNEL_REPO_URL = 'https://raw.githubusercontent.com/serg-2005/sergPlayer/hbchannel/repo.json';
const UPDATE_CACHE_KEY = 'asp4.update.cache.v1';
const UPDATE_SKIPPED_KEY = 'asp4.update.skipped.v1';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  hasUpdate: boolean;
  notes: string;
  htmlUrl: string;
  ipkUrl: string;
  publishedAt?: string;
  checkedAt: number;
}

export const availableUpdate = signal<UpdateInfo | null>(null);
export const updateChecking = signal(false);

interface CachedUpdate {
  checkedAt: number;
  info: UpdateInfo;
}

export function getSkippedUpdateVersion(): string {
  try {
    return localStorage.getItem(UPDATE_SKIPPED_KEY) || '';
  } catch {
    return '';
  }
}

export function skipUpdateVersion(version: string): void {
  try {
    localStorage.setItem(UPDATE_SKIPPED_KEY, version);
  } catch {
    /* ignore */
  }
  if (availableUpdate.value?.version === version) {
    availableUpdate.value = null;
  }
}

function readCachedUpdate(): UpdateInfo | null {
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedUpdate;
    if (!parsed || !parsed.info || typeof parsed.checkedAt !== 'number') return null;
    if (Date.now() - parsed.checkedAt > CACHE_TTL_MS) return null;
    const info = parsed.info;
    const hasUpdate = compareSemver(info.version, __APP_VERSION__) > 0;
    return { ...info, currentVersion: __APP_VERSION__, hasUpdate };
  } catch {
    return null;
  }
}

function writeCachedUpdate(info: UpdateInfo): void {
  try {
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ checkedAt: Date.now(), info }));
  } catch {
    /* ignore */
  }
}

interface GithubAssetLike {
  name?: string;
  browser_download_url?: string;
}

interface GithubReleaseLike {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: GithubAssetLike[];
}

export function parseReleasePayload(
  raw: unknown,
  currentVersion = __APP_VERSION__,
  preferFull = FULL_BUILD,
): UpdateInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const rel = raw as GithubReleaseLike;
  const tag = String(rel.tag_name || rel.name || '').trim();
  const version = tag.replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+/.test(version)) return null;

  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const isAndroid = platformInfo().isAndroid;
  const preferredAsset = isAndroid
    ? (assets.find((a) => typeof a?.name === 'string' && /\.apk$/i.test(a.name) && a.browser_download_url) || null)
    : (() => {
        const fullAsset = assets.find(
          (a) => typeof a?.name === 'string' && /_full_all\.ipk$/i.test(a.name) && a.browser_download_url,
        );
        const cleanAsset = assets.find(
          (a) => typeof a?.name === 'string' && /_clean_all\.ipk$/i.test(a.name) && a.browser_download_url,
        );
        const anyIpk = assets.find(
          (a) => typeof a?.name === 'string' && /\.ipk$/i.test(a.name) && a.browser_download_url,
        );
        return preferFull ? (fullAsset || cleanAsset || anyIpk) : (cleanAsset || anyIpk);
      })();

  return {
    version,
    currentVersion,
    hasUpdate: compareSemver(version, currentVersion) > 0,
    notes: String(rel.body || '').trim().slice(0, 4000),
    htmlUrl: String(rel.html_url || GITHUB_RELEASES_URL),
    ipkUrl: String(preferredAsset?.browser_download_url || rel.html_url || GITHUB_RELEASES_URL),
    publishedAt: rel.published_at ? String(rel.published_at) : undefined,
    checkedAt: Date.now(),
  };
}

async function fetchLatestReleaseJson(): Promise<unknown> {
  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (res.ok) return await res.json();
  } catch {
    /* fallback to local service on older webOS TLS */
  }
  const svc = await startPhoneServer().catch(() => null);
  if (!svc?.port) throw new Error('Update check failed');
  const hostIp = svc.ips?.[0] || '127.0.0.1';
  const proxyRes = await fetch(
    `http://${hostIp}:${svc.port}/api/check-update?room=${encodeURIComponent(svc.token)}`,
    { cache: 'no-store' },
  );
  if (!proxyRes.ok) throw new Error(`HTTP ${proxyRes.status}`);
  const data = (await proxyRes.json()) as { ok?: boolean; release?: unknown };
  if (!data?.ok || !data.release) throw new Error('Invalid update service response');
  return data.release;
}

export async function checkForUpdates(options: { force?: boolean } = {}): Promise<UpdateInfo | null> {
  if (STORE_SHELL) return null;

  updateChecking.value = true;
  try {
    const raw = await fetchLatestReleaseJson();
    const info = parseReleasePayload(raw, __APP_VERSION__);
    if (!info) return null;
    writeCachedUpdate(info);
    const skipped = getSkippedUpdateVersion();
    if (info.hasUpdate && (options.force || info.version !== skipped)) {
      availableUpdate.value = info;
    } else if (!info.hasUpdate) {
      availableUpdate.value = null;
    }
    return info;
  } catch {
    if (!options.force) {
      const cached = readCachedUpdate();
      if (cached) {
        const skipped = getSkippedUpdateVersion();
        if (cached.hasUpdate && cached.version !== skipped) {
          availableUpdate.value = cached;
        }
        return cached;
      }
    }
    return null;
  } finally {
    updateChecking.value = false;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback to execCommand below */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const WEBOS_APP_ID_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/i;
/** Keep live PalmServiceBridge instances rooted until their callback fires (webOS GC safety). */
const activeLaunchBridges = new Set<unknown>();

function callLunaLaunch(
  serviceUri: string,
  parameters: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const w = window as unknown as {
      webOS?: { service?: { request: (uri: string, opts: Record<string, unknown>) => void } };
      PalmServiceBridge?: new () => { call: (u: string, p: string) => void; onservicecallback: (r: string) => void };
    };
    let settled = false;
    let bridgeRef: unknown = null;
    const finish = (ok: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (bridgeRef) activeLaunchBridges.delete(bridgeRef);
      resolve({ ok, ...(error ? { error } : {}) });
    };
    const timer = setTimeout(() => finish(false, 'timeout'), 6000);
    if (w.webOS?.service?.request) {
      try {
        w.webOS.service.request(serviceUri, {
          method: 'launch',
          parameters,
          onSuccess: () => finish(true),
          onFailure: (err: unknown) => {
            const msg =
              err && typeof err === 'object' && 'errorText' in err
                ? String((err as { errorText?: unknown }).errorText || '')
                : String(err || 'failure');
            finish(false, msg);
          },
        });
        return;
      } catch (err) {
        finish(false, err instanceof Error ? err.message : String(err));
        return;
      }
    }
    if (w.PalmServiceBridge) {
      try {
        const bridge = new w.PalmServiceBridge();
        bridgeRef = bridge;
        activeLaunchBridges.add(bridge);
        bridge.onservicecallback = (res) => {
          try {
            const parsed = JSON.parse(res) as { returnValue?: boolean; errorText?: string };
            if (parsed.returnValue === false) finish(false, parsed.errorText || 'returnValue=false');
            else finish(true);
          } catch {
            finish(false, res || 'invalid-json');
          }
        };
        bridge.call(`${serviceUri}/launch`, JSON.stringify(parameters));
        return;
      } catch (err) {
        finish(false, err instanceof Error ? err.message : String(err));
        return;
      }
    }
    finish(false, 'unavailable');
  });
}

export async function launchWebosApp(appId: string, params?: Record<string, unknown>): Promise<boolean> {
  const cleanId = String(appId || '').trim();
  if (!WEBOS_APP_ID_RE.test(cleanId)) return false;
  const parameters: Record<string, unknown> = params
    ? { id: cleanId, params }
    : { id: cleanId };

  const primary = await callLunaLaunch('luna://com.webos.applicationManager', parameters);
  if (primary.ok) return true;
  logger.warn('updates', `applicationManager/launch ${cleanId} failed (${primary.error || 'unknown'})`);
  if (primary.error === 'unavailable') return false;

  const fallback = await callLunaLaunch('luna://com.webos.service.applicationManager', parameters);
  if (fallback.ok) return true;
  logger.warn('updates', `service.applicationManager/launch ${cleanId} failed (${fallback.error || 'unknown'})`);
  return false;
}

export function launchHomebrewChannel(addRepository = false): Promise<boolean> {
  return launchWebosApp(
    'org.webosbrew.hbchannel',
    addRepository ? { launchMode: 'addRepository', url: HBCHANNEL_REPO_URL } : undefined,
  );
}
