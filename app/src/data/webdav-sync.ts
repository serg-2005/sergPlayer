/**
 * User-configured WebDAV synchronization for Family Profiles.
 *
 * Layout on WebDAV server:
 *   <url>/profiles.json          — profile manifest (with deletedAt tombstones)
 *   <url>/profile_<id>.json      — one `sergplayer-sync-v1` file per profile
 *
 * Per-profile files prevent conflicts when different family members watch on
 * different TVs at the same time. Zero hardcoded cloud hosts in core!
 */
import { signal } from '@preact/signals';
import { webdavServiceRequest } from '../core/phone-service';
import { t } from '../core/i18n';
import { toast } from '../store/ui';
import {
  activeProfiles,
  DEFAULT_PROFILE_ID,
  onProfileSwitch,
  profilesRegistry,
  sanitizeFamilyProfile,
  upsertProfileMetadata,
  type FamilyProfile,
} from '../store/profiles';
import {
  applyProfileSyncPayload,
  exportProfileSyncPayload,
  isProfileSyncPayload,
  mergeProfileSyncPayload,
} from './profile-sync';

export const WEBDAV_SYNC_KEY = 'asp4.sync.webdav.v1';

export interface WebdavSyncConfig {
  enabled: boolean;
  url: string;
  username: string;
  password: string;
  autoSync: boolean;
  lastSyncAt?: number;
  lastError?: string;
}

interface RemoteProfilesManifest {
  schema: 1;
  updatedAt: number;
  profiles: FamilyProfile[];
}

function defaultConfig(): WebdavSyncConfig {
  return {
    enabled: false,
    url: '',
    username: '',
    password: '',
    autoSync: true,
  };
}

function loadConfig(): WebdavSyncConfig {
  try {
    if (typeof localStorage === 'undefined') return defaultConfig();
    const raw = localStorage.getItem(WEBDAV_SYNC_KEY);
    if (!raw) return defaultConfig();
    const parsed = JSON.parse(raw) as Partial<WebdavSyncConfig> | null;
    if (!parsed || typeof parsed !== 'object') return defaultConfig();
    return {
      enabled: parsed.enabled === true,
      url: String(parsed.url || '').trim(),
      username: String(parsed.username || '').trim(),
      password: String(parsed.password || ''),
      autoSync: parsed.autoSync !== false,
      ...(typeof parsed.lastSyncAt === 'number' ? { lastSyncAt: parsed.lastSyncAt } : {}),
      ...(typeof parsed.lastError === 'string' && parsed.lastError ? { lastError: parsed.lastError } : {}),
    };
  } catch {
    return defaultConfig();
  }
}

function persistConfig(cfg: WebdavSyncConfig): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(WEBDAV_SYNC_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore */
  }
}

export const webdavSyncConfig = signal<WebdavSyncConfig>(loadConfig());
export const webdavSyncBusy = signal<boolean>(false);

export function updateWebdavSyncConfig(patch: Partial<WebdavSyncConfig>): void {
  const next: WebdavSyncConfig = {
    ...webdavSyncConfig.value,
    ...patch,
  };
  next.url = String(next.url || '').trim();
  next.username = String(next.username || '').trim();
  webdavSyncConfig.value = next;
  persistConfig(next);
}

function normalizeFolderUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return '';
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

function authHeader(cfg: WebdavSyncConfig): Record<string, string> {
  if (!cfg.username && !cfg.password) return {};
  const token = btoa(unescape(encodeURIComponent(`${cfg.username}:${cfg.password}`)));
  return { Authorization: `Basic ${token}` };
}

function mergeManifests(localList: FamilyProfile[], remoteList: FamilyProfile[]): FamilyProfile[] {
  const byId = new Map<string, FamilyProfile>();
  for (const item of [...localList, ...remoteList]) {
    const clean = sanitizeFamilyProfile(item);
    if (!clean) continue;
    const prev = byId.get(clean.id);
    if (!prev || clean.updatedAt >= prev.updatedAt) {
      byId.set(clean.id, clean.id === DEFAULT_PROFILE_ID ? { ...clean, deletedAt: undefined } : clean);
    }
  }
  return Array.from(byId.values());
}

export async function syncAllProfilesWebdav(
  opts: { silent?: boolean } = {},
): Promise<{ ok: boolean; syncedCount: number; error?: string }> {
  const cfg = webdavSyncConfig.value;
  const folder = normalizeFolderUrl(cfg.url);
  if (!folder) {
    const error = t('sync.errNoUrl');
    if (!opts.silent) toast(error, 'error', 3500);
    return { ok: false, syncedCount: 0, error };
  }
  if (webdavSyncBusy.value) {
    return { ok: false, syncedCount: 0, error: t('sync.busy') };
  }

  webdavSyncBusy.value = true;
  const headers = authHeader(cfg);
  try {
    // 1. Ensure target directory exists (MKCOL returns 201, 405, 301, 200 or 204 when ready).
    const mk = await webdavServiceRequest({ url: folder, method: 'MKCOL', headers });
    if (mk.status === 401 || mk.status === 403) {
      throw new Error(t('sync.errAuth'));
    }
    if (mk.status === 0) {
      throw new Error(mk.error || t('sync.errNetwork'));
    }

    // 2. Pull & merge profiles.json manifest.
    const manifestUrl = `${folder}profiles.json`;
    const manRes = await webdavServiceRequest({ url: manifestUrl, method: 'GET', headers });
    if (manRes.status === 401 || manRes.status === 403) {
      throw new Error(t('sync.errAuth'));
    }
    let remoteProfiles: FamilyProfile[] = [];
    if (manRes.status >= 200 && manRes.status < 300 && manRes.bodyText.trim()) {
      try {
        const parsed = JSON.parse(manRes.bodyText) as Partial<RemoteProfilesManifest>;
        if (Array.isArray(parsed.profiles)) remoteProfiles = parsed.profiles;
      } catch {
        /* ignore malformed manifest and rebuild from local */
      }
    }
    const mergedList = mergeManifests(profilesRegistry.value.profiles, remoteProfiles);
    for (const p of mergedList) {
      upsertProfileMetadata(p);
    }

    // 3. Sync each alive profile file independently (`profile_<id>.json`).
    let syncedCount = 0;
    const alive = activeProfiles.value;
    for (const profile of alive) {
      const fileUrl = `${folder}profile_${profile.id}.json`;
      const localPayload = exportProfileSyncPayload(profile.id);
      const getRes = await webdavServiceRequest({ url: fileUrl, method: 'GET', headers });
      let finalPayload = localPayload;
      if (getRes.status >= 200 && getRes.status < 300 && getRes.bodyText.trim()) {
        try {
          const parsed = JSON.parse(getRes.bodyText) as unknown;
          if (isProfileSyncPayload(parsed)) {
            finalPayload = mergeProfileSyncPayload(localPayload, parsed);
            applyProfileSyncPayload(finalPayload, 'replace');
          }
        } catch {
          /* overwrite corrupt remote file with valid local payload */
        }
      } else if (getRes.status === 401 || getRes.status === 403) {
        throw new Error(t('sync.errAuth'));
      }
      const putRes = await webdavServiceRequest({
        url: fileUrl,
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(finalPayload),
      });
      if (putRes.status < 200 || putRes.status >= 300) {
        throw new Error(putRes.error || `HTTP ${putRes.status}`);
      }
      syncedCount += 1;
    }

    // 4. Write merged manifest back.
    const nextManifest: RemoteProfilesManifest = {
      schema: 1,
      updatedAt: Date.now(),
      profiles: profilesRegistry.value.profiles,
    };
    const putMan = await webdavServiceRequest({
      url: manifestUrl,
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(nextManifest),
    });
    if (putMan.status < 200 || putMan.status >= 300) {
      throw new Error(putMan.error || `HTTP ${putMan.status}`);
    }

    updateWebdavSyncConfig({ lastSyncAt: Date.now(), lastError: '' });
    if (!opts.silent) {
      toast(t('sync.done', { n: syncedCount }), 'success', 3000);
    }
    return { ok: true, syncedCount };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    updateWebdavSyncConfig({ lastError: message });
    if (!opts.silent) {
      toast(t('sync.failed', { error: message }), 'error', 4500);
    }
    return { ok: false, syncedCount: 0, error: message };
  } finally {
    webdavSyncBusy.value = false;
  }
}

let autoSyncTimer: ReturnType<typeof setTimeout> | undefined;
let autoSyncInited = false;

export function scheduleAutoWebdavSync(_reason = 'change', delayMs = 12_000): void {
  const cfg = webdavSyncConfig.value;
  if (!cfg.enabled || !cfg.autoSync || !normalizeFolderUrl(cfg.url)) return;
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    autoSyncTimer = undefined;
    void syncAllProfilesWebdav({ silent: true });
  }, delayMs);
}

export function initAutoWebdavSync(): void {
  if (autoSyncInited) return;
  autoSyncInited = true;
  onProfileSwitch(() => {
    scheduleAutoWebdavSync('profile-switch', 2_500);
  });
  scheduleAutoWebdavSync('boot', 3_500);
}
