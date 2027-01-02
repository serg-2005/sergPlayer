/** Per-profile cloud sync selection: whether to sync the profile and which blocks. */
import { activeProfileId, markProfileRestoreRequested, profileStorageKey, profilesRegistry } from './profiles';
import { markSyncDirty } from '../data/sync-dirty';

export const SYNC_PREFS_KEY = 'asp4.syncPrefs.v1';

export interface ProfileSyncPrefs {
  enabled: boolean;
  favorites: boolean;
  watch: boolean;
  skip: boolean;
  tracks: boolean;
  vitrine: boolean;
}

export function defaultSyncPrefs(): ProfileSyncPrefs {
  return { enabled: true, favorites: true, watch: true, skip: true, tracks: true, vitrine: true };
}

export function readSyncPrefs(profileId?: string): ProfileSyncPrefs {
  const pid = profileId || activeProfileId.value;
  try {
    const raw = localStorage.getItem(profileStorageKey(SYNC_PREFS_KEY, pid));
    if (!raw) return defaultSyncPrefs();
    const parsed = JSON.parse(raw) as Partial<ProfileSyncPrefs> | null;
    if (!parsed || typeof parsed !== 'object') return defaultSyncPrefs();
    return {
      enabled: parsed.enabled !== false,
      favorites: parsed.favorites !== false,
      watch: parsed.watch !== false,
      skip: parsed.skip !== false,
      tracks: parsed.tracks !== false,
      vitrine: parsed.vitrine !== false,
    };
  } catch {
    return defaultSyncPrefs();
  }
}

export function writeSyncPrefs(prefs: ProfileSyncPrefs, profileId?: string): void {
  const pid = profileId || activeProfileId.value;
  const prevEnabled = readSyncPrefs(pid).enabled;
  try {
    localStorage.setItem(profileStorageKey(SYNC_PREFS_KEY, pid), JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
  if (!prevEnabled && prefs.enabled && profilesRegistry.value.profiles.some((p) => p.id === pid && !p.deletedAt)) {
    // Force a cloud revision bump when a profile is re-enabled for sync so a
    // local-only deletion tombstone on another TV can be restored.
    markProfileRestoreRequested(pid);
  }
  markSyncDirty();
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('asp4-account-changed'));
  } catch {
    /* ignore */
  }
}
