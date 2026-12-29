import { signal } from '@preact/signals';
import type { EpgChannel, EpgData, EpgProgramme, LoadedPlaylist, MediaItem, SourceConfig } from '../data/models';
import { loadSourceConfig } from '../data/source-loader';
import { readEpgCache, readPlaylistCache, writeEpgCache, writePlaylistCache } from '../data/cache';
import { describeFetchError, FetchError } from '../data/fetch';
// Static on purpose: the app ships as one script file, which is what has been
// verified on the TV. A lazily loaded second chunk may be refused from file://.
import { defaultEpgWindow, loadEpgStream } from '../data/epg-stream';
import { buildEpgIndex } from '../data/parsers/xmltv';
import { logger } from '../core/logger';
import { LruMap } from '../core/lru';
import { settings } from '../core/settings';
import { t } from '../core/i18n';
import { hashString, resolveUrl } from '../core/utils';
import { sources } from './sources';

export interface PlaylistRuntime {
  state: 'idle' | 'loading' | 'ready' | 'error';
  playlist?: LoadedPlaylist;
  error?: string;
  stale?: boolean;
}

export const runtimes = signal<Record<string, PlaylistRuntime>>({});
let runtimeEpoch = 0;
const playlistGen = new Map<string, number>();
const epgGen = new Map<string, number>();
const inflight = new Map<string, { sig: string; gen: number; promise: Promise<LoadedPlaylist | null> }>();

function sourceSig(source: SourceConfig): string {
  return `${source.url}|${source.type}|${source.engine || ''}|${source.username || ''}|${source.password || ''}`;
}

function patchRuntime(sourceId: string, patch: Partial<PlaylistRuntime>): void {
  const previous = runtimes.value[sourceId];
  runtimes.value = {
    ...runtimes.value,
    [sourceId]: { ...previous, state: previous?.state ?? 'idle', ...patch },
  };
}

function isFresh(savedAt: number): boolean {
  return Date.now() - savedAt < settings.value.refreshHours * 3600_000;
}

function errorMessage(error: unknown): string {
  if (error instanceof FetchError && error.kind === 'network') {
    return t('data.corsError');
  }
  if (error instanceof Error && error.name === 'EpgLoadError') return error.message;
  return describeFetchError(error);
}

/**
 * Loads a playlist with stale-while-revalidate semantics:
 * cached data is shown immediately, the network refresh happens in the
 * background when the cache is older than the refresh interval.
 */
export function ensurePlaylist(
  source: SourceConfig,
  options: { force?: boolean } = {},
): Promise<LoadedPlaylist | null> {
  const sig = sourceSig(source);
  const curGen = playlistGen.get(source.id) || 0;
  const epoch = runtimeEpoch;
  const running = inflight.get(source.id);
  if (running && !options.force && running.sig === sig && running.gen === curGen) {
    return running.promise;
  }

  const gen = curGen + 1;
  playlistGen.set(source.id, gen);
  const isCurrent = (): boolean => epoch === runtimeEpoch && playlistGen.get(source.id) === gen;

  const task = (async (): Promise<LoadedPlaylist | null> => {
    const cached = await readPlaylistCache(source.id);
    if (!isCurrent()) return null;
    if (cached?.playlist) {
      patchRuntime(source.id, { state: 'ready', playlist: cached.playlist, stale: !isFresh(cached.savedAt), error: undefined });
    } else {
      patchRuntime(source.id, { state: 'loading', error: undefined });
    }
    if (cached?.playlist && isFresh(cached.savedAt) && !options.force) {
      return cached.playlist;
    }

    const started = performance.now();
    try {
      const playlist = await loadSourceConfig(source, {
        includeVod: settings.value.includeVod,
        timeoutMs: settings.value.timeoutSec * 1000,
      });
      if (!isCurrent()) return null;
      await writePlaylistCache(playlist);
      if (!isCurrent()) return null;
      patchRuntime(source.id, { state: 'ready', playlist, error: undefined, stale: false });
      logger.info('playlist', `${source.name}: ${playlist.items.length} элементов за ${Math.round(performance.now() - started)} мс`, {
        warnings: playlist.warnings,
      });
      return playlist;
    } catch (error) {
      if (!isCurrent()) return null;
      const message = errorMessage(error);
      logger.warn('playlist', `${source.name}: ${message}`, error);
      if (cached?.playlist) {
        patchRuntime(source.id, { state: 'ready', playlist: cached.playlist, stale: true, error: message });
        return cached.playlist;
      }
      patchRuntime(source.id, { state: 'error', error: message });
      return null;
    } finally {
      if (inflight.get(source.id)?.gen === gen) {
        inflight.delete(source.id);
      }
    }
  })();

  inflight.set(source.id, { sig, gen, promise: task });
  return task;
}

export async function ensureAllPlaylists(options: { force?: boolean } = {}): Promise<SourceConfig[]> {
  const list = sources.value;
  const queue = [...list];
  const loaded: SourceConfig[] = [];
  const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
    for (;;) {
      const source = queue.shift();
      if (!source) return;
      const playlist = await ensurePlaylist(source, options);
      if (playlist) loaded.push(source);
    }
  });
  await Promise.all(workers);
  return loaded;
}

export function forgetSourceRuntime(sourceId: string): void {
  playlistGen.set(sourceId, (playlistGen.get(sourceId) || 0) + 1);
  epgGen.set(sourceId, (epgGen.get(sourceId) || 0) + 1);
  inflight.delete(sourceId);
  epgInflight.delete(sourceId);
  if (runtimes.value[sourceId]) {
    const next = { ...runtimes.value };
    delete next[sourceId];
    runtimes.value = next;
  }
  if (epgRuntimes.value[sourceId]) {
    const next = { ...epgRuntimes.value };
    delete next[sourceId];
    epgRuntimes.value = next;
  }
}

export function forgetAllRuntimes(): void {
  runtimeEpoch += 1;
  inflight.clear();
  epgInflight.clear();
  epgUrlInflight.clear();
  runtimes.value = {};
  epgRuntimes.value = {};
  epgMemory.clear();
}

export async function refreshAllPlaylists(): Promise<void> {
  await Promise.all(sources.value.map((source) => ensurePlaylist(source, { force: true })));
}

/** All playable items across loaded sources (used by search/favorites). */
export function collectLoadedItems(): { source: SourceConfig; item: MediaItem }[] {
  const result: { source: SourceConfig; item: MediaItem }[] = [];
  for (const source of sources.value) {
    const playlist = runtimes.value[source.id]?.playlist;
    if (!playlist) continue;
    for (const item of playlist.items) result.push({ source, item });
  }
  return result;
}

export function findItem(sourceId: string, itemId: string): MediaItem | undefined {
  return runtimes.value[sourceId]?.playlist?.items.find((item) => item.id === itemId);
}

// ─── EPG ────────────────────────────────────────────────────────────────────

export interface EpgRuntime {
  state: 'idle' | 'loading' | 'ready' | 'error';
  data?: EpgData;
  error?: string;
  /** Download progress of the guide being fetched right now. */
  progress?: { loaded: number; total: number };
}

const EPG_TTL = 12 * 3600_000;

export const epgRuntimes = signal<Record<string, EpgRuntime>>({});
const epgInflight = new Map<string, { sig: string; gen: number; promise: Promise<EpgData | null> }>();
const epgUrlInflight = new Map<string, Promise<EpgData>>();
const epgMemory = new LruMap<string, { data: EpgData; savedAt: number }>(4);

function patchEpg(sourceId: string, patch: Partial<EpgRuntime>): void {
  const previous = epgRuntimes.value[sourceId];
  epgRuntimes.value = { ...epgRuntimes.value, [sourceId]: { ...previous, state: previous?.state ?? 'idle', ...patch } };
}

/**
 * One address per line or comma-separated. Earlier addresses win on
 * conflicts. Fragments that do not look like an address are ignored.
 */
export function splitEpgUrls(raw: string | undefined): string[] {
  const result: string[] = [];
  for (const entry of String(raw || '').split(/[\r\n;,]+/)) {
    const trimmed = entry.trim();
    // An absolute URL or relative path.
    const looksLikeAddress =
      /^(?:[a-z][a-z0-9+.-]*:|\x2f|\.\.?\x2f)/i.test(trimmed) || /^[^\s:\x2f]+\x2f[^\s:]*$/i.test(trimmed);
    if (!looksLikeAddress) continue;
    const url = resolveUrl(trimmed);
    if (!url || !/^(https?:|file:)/i.test(url) || result.includes(url)) continue;
    result.push(url);
  }
  return result;
}

/**
 * Guides that apply to a source. A playlist that declares its own `url-tvg`
 * list is authoritative; the shared default pair is only a fallback and must
 * not be downloaded on top of it (that made large playlists sluggish).
 */
export function epgUrlList(source: SourceConfig, playlist?: LoadedPlaylist): string[] {
  const own: string[] = [];
  for (const raw of [source.epgUrl, playlist?.epgUrl]) {
    for (const url of splitEpgUrls(raw)) if (!own.includes(url)) own.push(url);
  }
  if (own.length) return own;
  return splitEpgUrls(settings.value.epgUrl);
}

/** Channel names without "(VPN)", "HD" and punctuation: "Ghost HD" ≈ "Ghost". */
const normaliseEpgName = (value: string): string =>
  value
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(hd|fhd|uhd|4k|sd)\b/gi, ' ')
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, ' ')
    .trim();

/** Hand the main thread back before a long synchronous step; idle if possible. */
const pause = (): Promise<void> =>
  new Promise((resolve) => {
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number })
      .requestIdleCallback;
    if (typeof idle === 'function') idle(() => resolve(), { timeout: 160 });
    else setTimeout(resolve, 0);
  });

/**
 * Combines guides. A channel that another guide already provides under the
 * same name is folded into the first one, so "now" is found even when the
 * first guide only has a truncated schedule for it.
 */
export function mergeEpg(parts: EpgData[]): EpgData {
  const list = parts.filter((part) => part && (part.channels.length || part.programmes.length));
  if (!list.length) return { channels: [], programmes: [], fetchedAt: Date.now() };
  if (list.length === 1) return list[0];
  const nameOwner = new Map<string, string>();
  const byId = new Map<string, EpgChannel>();
  const ownerNames = new Map<string, Set<string>>();
  const channels: EpgChannel[] = [];
  const programmes: EpgProgramme[] = [];
  for (const part of list) {
    const alias = new Map<string, string>();
    for (const channel of part.channels) {
      let owner = '';
      for (const name of channel.names) {
        const key = normaliseEpgName(name);
        const found = key ? nameOwner.get(key) : '';
        if (found) {
          owner = found;
          break;
        }
      }
      if (owner) {
        alias.set(channel.id, owner);
        const existing = byId.get(owner);
        if (existing) {
          if (!existing.icon && channel.icon) existing.icon = channel.icon;
          let names = ownerNames.get(owner);
          if (!names) {
            names = new Set(existing.names);
            ownerNames.set(owner, names);
          }
          for (const name of channel.names) {
            if (!names.has(name)) {
              names.add(name);
              existing.names.push(name);
            }
          }
        }
      } else {
        const copy = { ...channel, names: [...channel.names] };
        channels.push(copy);
        byId.set(copy.id, copy);
        for (const name of copy.names) {
          const key = normaliseEpgName(name);
          if (key && !nameOwner.has(key)) nameOwner.set(key, copy.id);
        }
      }
    }
    // Only channels this part shares with earlier parts can repeat programmes.
    // Start times are compared as numbers: building string keys for a full
    // guide (100k programmes) costs seconds on a TV.
    const mergedStarts = new Map<string, Set<number>>();
    if (alias.size) {
      const owners = new Set(alias.values());
      for (const programme of programmes) {
        if (!owners.has(programme.channelId)) continue;
        let starts = mergedStarts.get(programme.channelId);
        if (!starts) {
          starts = new Set<number>();
          mergedStarts.set(programme.channelId, starts);
        }
        starts.add(programme.start);
      }
    }
    for (const programme of part.programmes) {
      const channelId = alias.get(programme.channelId) ?? programme.channelId;
      const starts = mergedStarts.get(channelId);
      if (starts) {
        if (starts.has(programme.start)) continue;
        starts.add(programme.start);
      }
      programmes.push(channelId === programme.channelId ? programme : { ...programme, channelId });
    }
  }
  return { channels, programmes, fetchedAt: Date.now() };
}

async function fetchEpg(url: string, onProgress?: (loaded: number, total: number) => void): Promise<EpgData> {
  return loadEpgStream(url, { window: defaultEpgWindow(), onProgress });
}

function loadEpgUrl(
  url: string,
  onProgress?: (loaded: number, total: number) => void,
  onCached?: (data: EpgData) => void,
): Promise<EpgData> {
  const memory = epgMemory.get(url);
  if (memory && Date.now() - memory.savedAt < EPG_TTL) return Promise.resolve(memory.data);
  const running = epgUrlInflight.get(url);
  if (running) return running;

  const epoch = runtimeEpoch;
  const task = (async (): Promise<EpgData> => {
    const cacheKey = `epg:${hashString(url)}`;
    const cached = await readEpgCache(cacheKey);
    if (cached) {
      // Show yesterday's guide while today's 50 MB download is running.
      onCached?.(cached.data);
      if (Date.now() - cached.savedAt < EPG_TTL) {
        if (epoch === runtimeEpoch) {
          epgMemory.set(url, { data: cached.data, savedAt: cached.savedAt });
        }
        return cached.data;
      }
    }
    try {
      const data = await fetchEpg(url, onProgress);
      // Let the UI draw the guide before the cache write blocks the thread.
      await pause();
      if (epoch !== runtimeEpoch) return data;
      await writeEpgCache(cacheKey, data);
      if (epoch !== runtimeEpoch) return data;
      epgMemory.set(url, { data, savedAt: Date.now() });
      return data;
    } catch (error) {
      if (cached?.data) return cached.data;
      throw error;
    }
  })().finally(() => {
    if (epgUrlInflight.get(url) === task) epgUrlInflight.delete(url);
  });

  epgUrlInflight.set(url, task);
  return task;
}

export function ensureEpg(source: SourceConfig, playlist?: LoadedPlaylist): Promise<EpgData | null> {
  const urls = epgUrlList(source, playlist);
  if (!urls.length) {
    epgGen.set(source.id, (epgGen.get(source.id) || 0) + 1);
    epgInflight.delete(source.id);
    patchEpg(source.id, { state: 'idle', data: undefined, error: undefined, progress: undefined });
    return Promise.resolve(null);
  }
  const sig = urls.join('\n');
  const curGen = epgGen.get(source.id) || 0;
  const epoch = runtimeEpoch;
  const running = epgInflight.get(source.id);
  if (running && running.sig === sig && running.gen === curGen) return running.promise;

  const gen = curGen + 1;
  epgGen.set(source.id, gen);
  const isCurrent = (): boolean => epoch === runtimeEpoch && epgGen.get(source.id) === gen;

  const task = (async (): Promise<EpgData | null> => {
    const started = performance.now();
    patchEpg(source.id, { state: 'loading', error: undefined, progress: undefined });
    const parts: EpgData[] = [];
    // Combining a full guide takes about a second on a TV: yield first so the
    // merge never starts in the middle of drawing or handling a key press.
    const publish = async (extra?: EpgData): Promise<void> => {
      await pause();
      if (!isCurrent()) return;
      const all = extra ? [...parts, extra] : parts;
      const data = all.length === 1 ? all[0] : mergeEpg(all);
      patchEpg(source.id, { state: 'loading', data, progress: undefined });
    };
    let failure = '';
    // A progress update re-renders the TV list; pushing one per 160 KB chunk
    // made a large guide download drown the remote in re-renders.
    let progressAt = 0;
    let progressPct = -2;
    const reportProgress = (loaded: number, total: number): void => {
      if (!isCurrent()) return;
      const pct = total > 0 ? Math.min(100, Math.min(100, Math.floor((loaded / total) * 100))) : -1;
      const now = performance.now();
      if (pct !== 100 && now - progressAt < 500) return;
      if (pct === progressPct && now - progressAt < 2000) return;
      progressAt = now;
      progressPct = pct;
      patchEpg(source.id, { progress: { loaded, total } });
    };
    for (const url of urls) {
      if (!isCurrent()) return null;
      try {
        parts.push(
          await loadEpgUrl(
            url,
            reportProgress,
            (cached) => void publish(cached),
          ),
        );
      } catch (error) {
        failure = errorMessage(error);
        logger.warn('epg', `EPG ${url} не загружен: ${failure}`);
      }
      if (!isCurrent()) return null;
      // Publish after every guide: a small feed shows icons long before the
      // full 50 MB one arrives.
      await publish();
    }
    if (!isCurrent()) return null;
    const data = epgRuntimes.value[source.id]?.data;
    if (!parts.length || !data) {
      patchEpg(source.id, { state: 'error', error: failure || t('data.epgEmpty'), progress: undefined });
      return null;
    }
    patchEpg(source.id, { state: 'ready', error: failure || undefined, progress: undefined });
    logger.info('epg', `EPG: ${data.channels.length} каналов, ${data.programmes.length} передач за ${Math.round(performance.now() - started)} мс`);
    return data;
  })().finally(() => {
    if (epgInflight.get(source.id)?.gen === gen) {
      epgInflight.delete(source.id);
    }
  });

  epgInflight.set(source.id, { sig, gen, promise: task });
  return task;
}

const epgIndexCache = new WeakMap<
  EpgData,
  { byId: Map<string, string[]>; byName: Map<string, string>; resolved: LruMap<string, string | null> }
>();

export function epgIndex(data: EpgData): {
  byId: Map<string, string[]>;
  byName: Map<string, string>;
  resolved: LruMap<string, string | null>;
} {
  const cached = epgIndexCache.get(data);
  if (cached) return cached;
  const byId = new Map<string, string[]>();
  const byName = new Map<string, string>();
  const normalise = (value: string) => value.toLowerCase().replace(/[^a-zа-яё0-9]+/gi, ' ').trim();
  for (const channel of data.channels) {
    byId.set(channel.id, channel.names);
    for (const name of channel.names) {
      byName.set(normalise(name), channel.id);
    }
  }
  const index = { byId, byName, resolved: new LruMap<string, string | null>(4000) };
  epgIndexCache.set(data, index);
  return index;
}

const epgChannelMapCache = new WeakMap<EpgData, Map<string, EpgChannel>>();

export function epgChannelMap(data: EpgData): Map<string, EpgChannel> {
  let map = epgChannelMapCache.get(data);
  if (!map) {
    map = new Map(data.channels.map((channel) => [channel.id, channel]));
    epgChannelMapCache.set(data, map);
  }
  return map;
}

const programmeIndexCache = new WeakMap<EpgData, Map<string, EpgProgramme[]>>();

/** channelId → programmes sorted by start time (shared by the TV screen and the player). */
export function epgProgrammeIndex(data: EpgData): Map<string, EpgProgramme[]> {
  let index = programmeIndexCache.get(data);
  if (!index) {
    index = buildEpgIndex(data.programmes);
    programmeIndexCache.set(data, index);
  }
  return index;
}

export function channelEpgId(data: EpgData, item: MediaItem): string | null {
  const index = epgIndex(data);
  const cacheKey = `${item.tvgId ?? ''}\0${item.name}`;
  if (index.resolved.has(cacheKey)) return index.resolved.get(cacheKey) ?? null;
  if (item.tvgId && index.byId.has(item.tvgId)) {
    index.resolved.set(cacheKey, item.tvgId);
    return item.tvgId;
  }
  const normalise = (value: string) => value.toLowerCase().replace(/[^a-zа-яё0-9]+/gi, ' ').trim();
  // "(VPN)", "HD" and similar decorations are not part of the channel's name
  // in a guide; try the plain name as well.
  const plain = item.name.replace(/\([^)]*\)/g, ' ');
  const candidates = [
    item.name,
    plain,
    plain.replace(/\b(hd|fhd|uhd|4k|sd)\b/gi, ''),
    item.name.split('(')[0],
  ];
  for (const candidate of candidates) {
    const id = index.byName.get(normalise(candidate));
    if (id) {
      index.resolved.set(cacheKey, id);
      return id;
    }
  }
  index.resolved.set(cacheKey, null);
  return null;
}
