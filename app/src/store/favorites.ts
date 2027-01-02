import { computed, signal } from '@preact/signals';
import type {
  FavoriteCategory,
  FavoriteEntry,
  LoadedPlaylist,
  MediaItem,
  PlaybackListContext,
  SourceConfig,
} from '../data/models';
import { isPortalSource } from '../data/source-kind';
import { findParser, parserForUrl } from '../modules/registry';
import { canonicalWatchId } from '../core/watch-identity';
import { onProfileSwitch, profileStorageKey } from './profiles';
import { markSyncDirty } from '../data/sync-dirty';

export const FAV_KEY = 'asp4.favorites.v1';
export const FAV_ITEMS_KEY = 'asp4.favorites.items.v2';
export const FAV_TOMBSTONES_KEY = 'asp4.favorites.tombstones.v1';
const DESC_MAX_CHARS = 4000;

function loadKeys(profileId?: string): string[] {
  try {
    const raw = localStorage.getItem(profileStorageKey(FAV_KEY, profileId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

function loadTombstones(profileId?: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(profileStorageKey(FAV_TOMBSTONES_KEY, profileId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function persistTombstones(map: Record<string, number>, profileId?: string): void {
  try {
    localStorage.setItem(profileStorageKey(FAV_TOMBSTONES_KEY, profileId), JSON.stringify(map));
  } catch {
    /* ignore quota errors */
  }
}

export function sanitizeFavoriteItem(item: MediaItem): MediaItem {
  const copy: MediaItem = {
    id: item.id,
    name: item.name,
    url: item.url,
    kind: item.kind,
  };
  if (item.logo) copy.logo = item.logo;
  if (item.group) copy.group = item.group;
  if (item.description) copy.description = item.description.slice(0, DESC_MAX_CHARS);
  if (item.descriptionHtml) copy.descriptionHtml = item.descriptionHtml.slice(0, DESC_MAX_CHARS);
  if (item.nameHtml) copy.nameHtml = item.nameHtml;
  if (item.searchOn) copy.searchOn = item.searchOn;
  if (typeof item.number === 'number') copy.number = item.number;
  if (item.tvgId) copy.tvgId = item.tvgId;
  if (item.catchup) copy.catchup = item.catchup;
  if (item.catchupSource) copy.catchupSource = item.catchupSource;
  if (item.altUrls?.length) copy.altUrls = [...item.altUrls];
  if (item.headers && Object.keys(item.headers).length) copy.headers = { ...item.headers };
  if (item.audioNames?.length) copy.audioNames = [...item.audioNames];
  if (item.forceHlsjs != null) copy.forceHlsjs = item.forceHlsjs;
  if (item.rating) copy.rating = item.rating;
  if (item.ratingImdb) copy.ratingImdb = item.ratingImdb;
  if (item.origTitle) copy.origTitle = item.origTitle;
  if (item.year) copy.year = item.year;
  if (item.country) copy.country = item.country;
  if (item.genres) copy.genres = item.genres;
  if (typeof item.durationMin === 'number') copy.durationMin = item.durationMin;
  if (item.badge) copy.badge = item.badge;
  if (item.translation) copy.translation = item.translation;
  if (item.actors?.length) copy.actors = [...item.actors];
  if (item.actorProfiles?.length) {
    copy.actorProfiles = item.actorProfiles.slice(0, 12).map((actor) => ({
      name: actor.name,
      ...(actor.photo ? { photo: actor.photo } : {}),
      ...(actor.slug ? { slug: actor.slug } : {}),
      ...(actor.id ? { id: actor.id } : {}),
    }));
  }
  if (item.directors?.length) copy.directors = [...item.directors];
  if (item.quality) copy.quality = item.quality;
  if (typeof item.duration === 'number') copy.duration = item.duration;
  if (item.standalone != null) copy.standalone = item.standalone;
  if (item.detailUrl) copy.detailUrl = item.detailUrl;
  if (item.parserId) copy.parserId = item.parserId;
  if (item.directPlay != null) copy.directPlay = item.directPlay;
  if (item.keepInList != null) copy.keepInList = item.keepInList;
  if (item.size) copy.size = item.size;
  if (typeof item.seeds === 'number') copy.seeds = item.seeds;
  if (typeof item.leeches === 'number') copy.leeches = item.leeches;
  return copy;
}

export function sanitizeFavoriteEntry(raw: unknown): FavoriteEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Partial<FavoriteEntry>;
  if (typeof candidate.sourceId !== 'string' || !candidate.sourceId) return null;
  if (!candidate.item || typeof candidate.item !== 'object') return null;
  const item = candidate.item as Partial<MediaItem>;
  if (typeof item.id !== 'string' || !item.id || typeof item.name !== 'string') return null;
  const url = typeof item.url === 'string' ? item.url : '';
  const kind = item.kind === 'live' || item.kind === 'movie' || item.kind === 'page' || item.kind === 'item'
    ? item.kind
    : 'item';
  const category: FavoriteCategory = candidate.category === 'playlists' ? 'playlists' : 'parsers';
  const key = typeof candidate.key === 'string' && candidate.key ? candidate.key : favoriteKey(candidate.sourceId, item.id);
  const entry: FavoriteEntry = {
    key,
    category,
    sourceId: candidate.sourceId,
    sourceName: typeof candidate.sourceName === 'string' ? candidate.sourceName : '',
    item: sanitizeFavoriteItem({ ...(item as MediaItem), url, kind }),
    addedAt: typeof candidate.addedAt === 'number' ? candidate.addedAt : Date.now(),
  };
  if (candidate.list && typeof candidate.list === 'object' && typeof candidate.list.pageUrl === 'string') {
    entry.list = {
      pageUrl: candidate.list.pageUrl,
      pageTitle: typeof candidate.list.pageTitle === 'string' ? candidate.list.pageTitle : undefined,
      itemId: typeof candidate.list.itemId === 'string' ? candidate.list.itemId : item.id,
      index: typeof candidate.list.index === 'number' ? candidate.list.index : undefined,
    };
  }
  return entry;
}

function loadEntries(profileId?: string): FavoriteEntry[] {
  try {
    const raw = localStorage.getItem(profileStorageKey(FAV_ITEMS_KEY, profileId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: FavoriteEntry[] = [];
    for (const item of parsed) {
      const entry = sanitizeFavoriteEntry(item);
      if (!entry || seen.has(entry.key)) continue;
      seen.add(entry.key);
      result.push(entry);
    }
    return result;
  } catch {
    return [];
  }
}

export const favorites = signal<string[]>(loadKeys());
export const favoriteSet = computed(() => new Set(favorites.value));
export const favoriteEntries = signal<FavoriteEntry[]>(loadEntries());
export const activeFavoriteEntries = computed(() =>
  favoriteEntries.value.filter((entry) => favoriteSet.value.has(entry.key)),
);

export function reloadFavoritesFromStorage(profileId?: string): void {
  favorites.value = loadKeys(profileId);
  favoriteEntries.value = loadEntries(profileId);
}

onProfileSwitch((newId) => {
  reloadFavoritesFromStorage(newId);
});

/** Title fingerprint used to recognise a favourite across catalogs (Home rows vs. module pages). */
export function favoriteNameKey(name?: string): string {
  if (!name) return '';
  const base = name
    .replace(/<[^>]*>/g, ' ')
    .replace(/^\[[^\]]*\]\s*/, '')
    .split(/\s*(?:[/|(\[\u00b7\u2014\u2013]|\s-\s+(?:\d{2}[.-]\d{2}|\d{4}|\u0441\u0435\u0437\u043e\u043d|\u0432\u044b\u043f\u0443\u0441\u043a|season|ep))/i)[0];
  const norm = base.toLowerCase().replace(/\u0451/g, '\u0435').replace(/[^a-z0-9\u0400-\u04ff]+/gi, '');
  return norm.length >= 3 ? norm : '';
}

/** Title fingerprints of the active non-live favourite entries. */
export const favoriteNameSet = computed(() => {
  const set = new Set<string>();
  for (const entry of activeFavoriteEntries.value) {
    if (entry.item.kind === 'live') continue;
    const k = favoriteNameKey(entry.item.name);
    if (k) set.add(k);
    const origK = favoriteNameKey(entry.item.origTitle);
    if (origK) set.add(origK);
  }
  return set;
});

/** Item IDs of the active non-live favourite entries (cross-source fallback). */
export const favoriteItemIdSet = computed(() => {
  const set = new Set<string>();
  for (const entry of activeFavoriteEntries.value) {
    if (entry.item.kind === 'live') continue;
    if (entry.item.id) set.add(entry.item.id);
  }
  return set;
});

function persistKeys(keys: string[], profileId?: string): void {
  try {
    localStorage.setItem(profileStorageKey(FAV_KEY, profileId), JSON.stringify(keys));
  } catch {
    /* ignore quota errors */
  }
}

function persistEntries(entries: FavoriteEntry[], profileId?: string): void {
  try {
    localStorage.setItem(profileStorageKey(FAV_ITEMS_KEY, profileId), JSON.stringify(entries));
  } catch {
    /* ignore quota errors */
  }
}

export interface ProfileFavoritesSnapshot {
  keys: string[];
  entries: FavoriteEntry[];
  tombstones: Record<string, number>;
}

export function readProfileFavoritesSnapshot(profileId?: string): ProfileFavoritesSnapshot {
  const isCurrent = profileStorageKey(FAV_KEY, profileId) === profileStorageKey(FAV_KEY);
  return {
    keys: isCurrent ? [...favorites.value] : loadKeys(profileId),
    entries: isCurrent ? [...favoriteEntries.value] : loadEntries(profileId),
    tombstones: loadTombstones(profileId),
  };
}

export function writeProfileFavoritesSnapshot(profileId: string, snapshot: ProfileFavoritesSnapshot): void {
  const cleanedEntries: FavoriteEntry[] = [];
  const seen = new Set<string>();
  for (const raw of snapshot.entries) {
    const clean = sanitizeFavoriteEntry(raw);
    if (!clean || seen.has(clean.key)) continue;
    seen.add(clean.key);
    cleanedEntries.push(clean);
  }
  const cleanedKeys = Array.from(new Set(snapshot.keys.filter((k) => typeof k === 'string' && k)));
  persistKeys(cleanedKeys, profileId);
  persistEntries(cleanedEntries, profileId);
  persistTombstones(snapshot.tombstones || {}, profileId);
  // If writing to the currently active profile, update reactive signals right away.
  if (profileStorageKey(FAV_KEY, profileId) === profileStorageKey(FAV_KEY)) {
    favorites.value = cleanedKeys;
    favoriteEntries.value = cleanedEntries;
  }
}

export function favoriteKey(sourceId: string, itemId: string): string {
  return `${sourceId}|${itemId}`;
}

export function isFavorite(sourceId: string, itemId: string): boolean {
  return favoriteSet.value.has(favoriteKey(sourceId, itemId));
}

export function classifyFavoriteCategory(source?: SourceConfig, item?: MediaItem): FavoriteCategory {
  if (item?.kind === 'live') return 'playlists';
  if (source && !isPortalSource(source)) return 'playlists';
  const parser =
    (item?.parserId ? findParser(item.parserId) : undefined) ||
    (item?.url ? parserForUrl(item.url) : undefined) ||
    (source ? parserForUrl(source.url) : undefined);
  if (parser?.favoriteCategory === 'playlists') return 'playlists';
  // Fallback for already-installed FreeTV module archives lacking favoriteCategory.
  if (/^freetv:/i.test(item?.url || '') || /^freetv:/i.test(item?.id || '')) return 'playlists';
  if (source && /\/Dimonovich\/TV\//i.test(source.url)) return 'playlists';
  return 'parsers';
}

export function setFavoriteEntries(entries: FavoriteEntry[]): void {
  const seen = new Set<string>();
  const cleaned: FavoriteEntry[] = [];
  for (const raw of entries) {
    const entry = sanitizeFavoriteEntry(raw);
    if (!entry || seen.has(entry.key)) continue;
    seen.add(entry.key);
    cleaned.push(entry);
  }
  favoriteEntries.value = cleaned;
  persistEntries(cleaned);
}

export function pruneFavoritesForSource(sourceId: string): void {
  const prefix = `${sourceId}|`;
  const removedKeys = favorites.value.filter((key) => key.startsWith(prefix));
  const removedEntries = favoriteEntries.value.filter(
    (entry) => entry.sourceId === sourceId || entry.key.startsWith(prefix),
  );
  if (!removedKeys.length && !removedEntries.length) return;
  const now = Date.now();
  const tombs = loadTombstones();
  for (const key of removedKeys) tombs[key] = Math.max(tombs[key] || 0, now);
  for (const entry of removedEntries) {
    tombs[entry.key] = Math.max(tombs[entry.key] || 0, now);
    const cid = canonicalWatchId({
      cardId: entry.list?.cardId,
      url: entry.item.url,
      pageUrl: entry.list?.pageUrl,
      title: entry.item.name,
      sourceId: entry.sourceId,
      itemId: entry.item.id,
    });
    if (cid) tombs[cid] = Math.max(tombs[cid] || 0, now);
  }
  persistTombstones(tombs);
  if (removedKeys.length) {
    const nextKeys = favorites.value.filter((key) => !key.startsWith(prefix));
    favorites.value = nextKeys;
    persistKeys(nextKeys);
  }
  if (removedEntries.length) {
    const nextEntries = favoriteEntries.value.filter(
      (entry) => entry.sourceId !== sourceId && !entry.key.startsWith(prefix),
    );
    favoriteEntries.value = nextEntries;
    persistEntries(nextEntries);
  }
  markSyncDirty();
}

export interface ToggleFavoriteContext {
  item?: MediaItem;
  source?: SourceConfig;
  sourceName?: string;
  category?: FavoriteCategory;
  list?: PlaybackListContext;
}

export function toggleFavorite(sourceId: string, itemId: string, ctx?: ToggleFavoriteContext): boolean {
  markSyncDirty();
  const key = favoriteKey(sourceId, itemId);
  const set = new Set(favorites.value);
  const tombstones = loadTombstones();
  const now = Date.now();
  let added: boolean;
  if (set.has(key)) {
    const removedEntry = favoriteEntries.value.find((entry) => entry.key === key);
    set.delete(key);
    added = false;
    tombstones[key] = now;
    if (removedEntry) {
      const cid = canonicalWatchId({
        kpId: undefined,
        imdbId: undefined,
        cardId: removedEntry.list?.cardId,
        url: removedEntry.item.url,
        pageUrl: removedEntry.list?.pageUrl,
        title: removedEntry.item.name,
        sourceId,
        itemId,
      });
      if (cid) tombstones[cid] = now;
    } else if (ctx?.item) {
      const cid = canonicalWatchId({
        cardId: ctx.list?.cardId,
        url: ctx.item.url,
        pageUrl: ctx.list?.pageUrl,
        title: ctx.item.name,
        sourceId,
        itemId,
      });
      if (cid) tombstones[cid] = now;
    }
    persistTombstones(tombstones);
    const nextEntries = favoriteEntries.value.filter((entry) => entry.key !== key);
    if (nextEntries.length !== favoriteEntries.value.length) {
      favoriteEntries.value = nextEntries;
      persistEntries(nextEntries);
    }
  } else {
    set.add(key);
    added = true;
    let tombChanged = false;
    if (key in tombstones) {
      delete tombstones[key];
      tombChanged = true;
    }
    if (ctx?.item) {
      const cid = canonicalWatchId({
        cardId: ctx.list?.cardId,
        url: ctx.item.url,
        pageUrl: ctx.list?.pageUrl,
        title: ctx.item.name,
        sourceId,
        itemId,
      });
      if (cid && cid in tombstones) {
        delete tombstones[cid];
        tombChanged = true;
      }
      const category = ctx.category ?? classifyFavoriteCategory(ctx.source, ctx.item);
      const entry: FavoriteEntry = {
        key,
        category,
        sourceId,
        sourceName: ctx.sourceName ?? ctx.source?.name ?? '',
        item: sanitizeFavoriteItem(ctx.item),
        addedAt: now,
        ...(ctx.list ? { list: ctx.list } : {}),
      };
      const nextEntries = [entry, ...favoriteEntries.value.filter((existing) => existing.key !== key)];
      favoriteEntries.value = nextEntries;
      persistEntries(nextEntries);
    }
    if (tombChanged) persistTombstones(tombstones);
  }
  favorites.value = Array.from(set);
  persistKeys(favorites.value);
  return added;
}

export function favoriteCounts(
  sourceList: SourceConfig[],
  runtimesMap: Record<string, { playlist?: LoadedPlaylist }>,
): { playlists: number; parsers: number } {
  const active = activeFavoriteEntries.value;
  const knownKeys = new Set(active.map((entry) => entry.key));
  let playlists = 0;
  let parsers = 0;
  for (const entry of active) {
    if (entry.category === 'playlists') playlists += 1;
    else parsers += 1;
  }
  if (knownKeys.size < favorites.value.length) {
    const byId = new Map(sourceList.map((source) => [source.id, source]));
    for (const key of favorites.value) {
      if (knownKeys.has(key)) continue;
      const sep = key.indexOf('|');
      if (sep <= 0) continue;
      const sourceId = key.slice(0, sep);
      const itemId = key.slice(sep + 1);
      const source = byId.get(sourceId);
      const item = runtimesMap[sourceId]?.playlist?.items.find((candidate) => candidate.id === itemId);
      if (!source || !item) continue;
      if (classifyFavoriteCategory(source, item) === 'playlists') playlists += 1;
      else parsers += 1;
    }
  }
  return { playlists, parsers };
}
