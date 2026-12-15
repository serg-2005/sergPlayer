import type { EpgData, LoadedPlaylist } from '../data/models';

const DB_NAME = 'asp4-cache';
const DB_VERSION = 1;
const STORE_PLAYLISTS = 'playlists';
const STORE_EPG = 'epg';

interface RecordWrapper<T> {
  key: string;
  savedAt: number;
  value: T;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'key' });
        if (!db.objectStoreNames.contains(STORE_EPG)) db.createObjectStore(STORE_EPG, { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function read<T>(store: string, key: string): Promise<RecordWrapper<T> | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(store, 'readonly');
      const request = transaction.objectStore(store).get(key);
      request.onsuccess = () => resolve((request.result as RecordWrapper<T>) ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function write<T>(store: string, key: string, value: T): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(store, 'readwrite');
      transaction.objectStore(store).put({ key, savedAt: Date.now(), value } satisfies RecordWrapper<T>);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readPlaylistCache(sourceId: string): Promise<{ playlist: LoadedPlaylist; savedAt: number } | null> {
  const record = await read<LoadedPlaylist>(STORE_PLAYLISTS, sourceId);
  if (!record?.value) return null;
  return { playlist: record.value, savedAt: record.savedAt };
}

export async function writePlaylistCache(playlist: LoadedPlaylist): Promise<void> {
  await write(STORE_PLAYLISTS, playlist.sourceId, playlist);
}

export async function deletePlaylistCache(sourceId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(STORE_PLAYLISTS, 'readwrite');
      transaction.objectStore(STORE_PLAYLISTS).delete(sourceId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readEpgCache(key: string): Promise<{ data: EpgData; savedAt: number } | null> {
  const record = await read<EpgData>(STORE_EPG, key);
  if (!record?.value) return null;
  return { data: record.value, savedAt: record.savedAt };
}

export async function writeEpgCache(key: string, data: EpgData): Promise<void> {
  await write(STORE_EPG, key, data);
  void pruneEpgCache();
}

export async function pruneEpgCache(maxAgeMs = 72 * 3600_000, maxEntries = 6): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(STORE_EPG, 'readwrite');
      const store = transaction.objectStore(STORE_EPG);
      const request = store.getAll();
      request.onsuccess = () => {
        const records = (request.result as RecordWrapper<EpgData>[] | undefined) ?? [];
        const now = Date.now();
        const fresh: RecordWrapper<EpgData>[] = [];
        for (const rec of records) {
          if (now - rec.savedAt > maxAgeMs) store.delete(rec.key);
          else fresh.push(rec);
        }
        if (fresh.length > maxEntries) {
          fresh.sort((a, b) => b.savedAt - a.savedAt);
          for (let i = maxEntries; i < fresh.length; i++) store.delete(fresh[i].key);
        }
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearPlaylistsCache(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const transaction = db.transaction(STORE_PLAYLISTS, 'readwrite');
      transaction.objectStore(STORE_PLAYLISTS).clear();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllCache(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await Promise.all(
    [STORE_PLAYLISTS, STORE_EPG].map(
      (store) =>
        new Promise<void>((resolve) => {
          try {
            const transaction = db.transaction(store, 'readwrite');
            transaction.objectStore(store).clear();
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => resolve();
          } catch {
            resolve();
          }
        }),
    ),
  );
}

export async function estimateStorage(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
    }
  } catch {
    /* ignore */
  }
  return null;
}
