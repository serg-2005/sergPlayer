/**
 * Tiny cross-module "profile data changed" notifier used by cloud sync.
 * Persisted flag lets a device that was switched off mid-playback sync on next launch.
 */
const DIRTY_KEY = 'asp4.cloud.dirty.v1';
const listeners = new Set<() => void>();
let dirtyVersion = 0;

function readFlag(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DIRTY_KEY) === '1';
  } catch {
    return false;
  }
}

export function isSyncDirty(): boolean {
  return readFlag();
}

export function getSyncDirtyVersion(): number {
  return dirtyVersion;
}

export function markSyncDirty(): void {
  dirtyVersion += 1;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(DIRTY_KEY, '1');
  } catch {
    /* ignore quota/private mode */
  }
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      /* isolate listener errors */
    }
  }
}

export function clearSyncDirty(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(DIRTY_KEY, '0');
  } catch {
    /* ignore */
  }
}

/** Clears dirty only if no new local mutations happened since `expectedVersion`. */
export function clearSyncDirtyIfVersion(expectedVersion: number): boolean {
  if (dirtyVersion !== expectedVersion) return false;
  clearSyncDirty();
  return true;
}

export function onSyncDirty(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
