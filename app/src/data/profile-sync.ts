/**
 * Unified cross-platform profile sync format (`sergplayer-sync-v1`) and smart
 * 4-block merge engine:
 *   1. Favorites (`favorites`) with tombstones
 *   2. «Вы смотрели» & episode progress (`watch`) with canonical IDs + btih
 *   3. Custom skip-intro/preview timecodes (`skipRanges`) with tombstones
 *   4. Remembered audio/subtitle track preferences (`trackPrefs`)
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { t } from '../core/i18n';
import { canonicalWatchId, extractInfoHash } from '../core/watch-identity';
import { markSyncDirty } from './sync-dirty';
import type { FavoriteEntry, HistoryEntry, SeriesWatchRecord } from './models';
import {
  readProfileFavoritesSnapshot,
  sanitizeFavoriteEntry,
  writeProfileFavoritesSnapshot,
} from '../store/favorites';
import {
  compactWatchData,
  readProfileWatchSnapshot,
  sanitizeSeriesProgressList,
  writeProfileWatchSnapshot,
} from '../store/history';
import {
  exportProfileSkipRanges,
  importProfileSkipRanges,
  type SeriesSkipPrefMap,
} from '../media/series-skip-prefs';
import {
  exportProfileTrackPrefs,
  importProfileTrackPrefs,
  type SeriesTrackPrefMap,
} from '../media/series-track-prefs';
import {
  activeProfile,
  activeProfiles,
  DEFAULT_PROFILE_ID,
  deleteProfile,
  profileStorageKey,
  profilesRegistry,
  sanitizeFamilyProfile,
  upsertProfileMetadata,
  type FamilyProfile,
} from '../store/profiles';
import { sources } from '../store/sources';
import {
  defaultCategoriesConfig,
  readCategoriesConfig,
  readViewMode,
  writeCategoriesConfig,
  writeViewMode,
  type HomeCategoriesConfig,
} from '../store/vitrine';

export const SYNC_SCHEMA = 'sergplayer-sync-v1' as const;
export const MULTI_SYNC_SCHEMA = 'sergplayer-profiles-v1' as const;
const SYNC_MAX_UNPACKED = 20 * 1024 * 1024;
const SYNC_MAX_ENTRIES = 64;

export interface SyncFavoriteRecord {
  canonicalId: string;
  entry: FavoriteEntry;
  updatedAt: number;
}

export interface SyncVitrineBlock {
  categories?: HomeCategoriesConfig;
  view?: 'grid' | 'list';
}

export type SyncResetCategory = 'favorites' | 'watch' | 'skip' | 'tracks' | 'vitrine';
export type CategoryResetMap = Partial<Record<SyncResetCategory, number>>;

const CATEGORY_RESET_KEY = 'asp4.syncCategoryReset.v1';

function readCategoryResetAt(profileId: string): CategoryResetMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(profileStorageKey(CATEGORY_RESET_KEY, profileId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: CategoryResetMap = {};
    for (const k of ['favorites', 'watch', 'skip', 'tracks', 'vitrine'] as const) {
      const v = Number(parsed[k] || 0);
      if (Number.isFinite(v) && v > 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeCategoryResetAt(profileId: string, map: CategoryResetMap): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = profileStorageKey(CATEGORY_RESET_KEY, profileId);
    if (!Object.keys(map).length) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function mergeCategoryResetAt(a?: CategoryResetMap, b?: CategoryResetMap): CategoryResetMap {
  const out: CategoryResetMap = {};
  for (const k of ['favorites', 'watch', 'skip', 'tracks', 'vitrine'] as const) {
    const v = Math.max(Number(a?.[k] || 0), Number(b?.[k] || 0));
    if (Number.isFinite(v) && v > 0) out[k] = v;
  }
  return out;
}

export interface ProfileSyncPayload {
  schema: typeof SYNC_SCHEMA;
  exportedAt: number;
  profile: FamilyProfile;
  favorites: {
    items: SyncFavoriteRecord[];
    rawKeys: string[];
    tombstones: Record<string, number>;
  };
  watch: {
    history: HistoryEntry[];
    seriesProgress: SeriesWatchRecord[];
    tombstones: Record<string, number>;
  };
  skipRanges: {
    entries: SeriesSkipPrefMap;
    tombstones: Record<string, number>;
  };
  trackPrefs: SeriesTrackPrefMap;
  vitrine?: SyncVitrineBlock;
  /** Per-category reset timestamps so "reset on all devices" removes remote-only keys too. */
  categoryResetAt?: CategoryResetMap;
}

export interface MultiProfileSyncArchive {
  schema: typeof MULTI_SYNC_SCHEMA;
  exportedAt: number;
  profiles: ProfileSyncPayload[];
}

function mergeTombstones(
  a: Record<string, number> | undefined,
  b: Record<string, number> | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const src of [a, b]) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, v] of Object.entries(src)) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
      if (!out[k] || v > out[k]) out[k] = v;
    }
  }
  return out;
}

function favCanonicalId(entry: FavoriteEntry): string {
  return canonicalWatchId({
    cardId: entry.list?.cardId,
    url: entry.item.url,
    pageUrl: entry.list?.pageUrl,
    title: entry.item.name,
    sourceId: entry.sourceId,
    itemId: entry.item.id,
  });
}

function histCanonicalId(entry: HistoryEntry): string {
  const base = canonicalWatchId({
    kpId: entry.kpId,
    imdbId: entry.imdbId,
    cardId: entry.cardId,
    url: entry.url,
    pageUrl: entry.list?.pageUrl,
    title: entry.seriesTitle || entry.name,
    sourceId: entry.sourceId,
    itemId: entry.itemId,
  });
  const ep =
    entry.season != null && entry.episode != null
      ? `s${entry.season}e${entry.episode}`
      : entry.episode != null
        ? `e${entry.episode}`
        : '';
  return ep ? `${base}:${ep}` : base;
}

function seriesCanonicalId(rec: SeriesWatchRecord): string {
  return canonicalWatchId({
    kpId: rec.kpId,
    imdbId: rec.imdbId,
    cardId: rec.cardId,
    url: rec.lastItemUrl,
    pageUrl: rec.pageUrl,
    title: rec.title,
    sourceId: rec.sourceId,
    itemId: rec.seriesKey,
  });
}

function remapSourceId(entry: FavoriteEntry): FavoriteEntry {
  const localSources = sources.value;
  if (!localSources.length) return entry;
  if (localSources.some((s) => s.id === entry.sourceId)) return entry;
  // Best-effort match by sourceName (case-insensitive) when migrating across TVs.
  const targetName = String(entry.sourceName || '').trim().toLowerCase();
  if (!targetName) return entry;
  const matched = localSources.find((s) => s.name.trim().toLowerCase() === targetName);
  if (!matched) return entry;
  const newKey = `${matched.id}|${entry.item.id}`;
  return { ...entry, sourceId: matched.id, sourceName: matched.name, key: newKey };
}

function matchLocalSourceForWatch(meta: {
  pageUrl?: string;
  itemId?: string;
  cardId?: string;
  url?: string;
}): string | undefined {
  const localSources = sources.value;
  if (!localSources.length) return undefined;
  const pageUrl = String(meta.pageUrl || '').trim().toLowerCase();
  const itemId = String(meta.itemId || '').trim().toLowerCase();
  const url = String(meta.url || '').trim().toLowerCase();

  // Match dynamically by custom URL/item scheme against local source scheme, host, or name.
  const schemeMatch = /^([a-z][a-z0-9+.-]*):\/\//i.exec(pageUrl) || /^([a-z][a-z0-9+.-]*):/i.exec(itemId);
  const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : '';
  if (scheme && scheme !== 'http' && scheme !== 'https' && scheme !== 'module-items' && scheme !== 'sp') {
    const byScheme = localSources.find((s) => s.url.trim().toLowerCase().startsWith(`${scheme}://`));
    if (byScheme) return byScheme.id;
    const byHostOrName = localSources.find(
      (s) => s.url.toLowerCase().includes(scheme) || s.name.trim().toLowerCase().includes(scheme),
    );
    if (byHostOrName) return byHostOrName.id;
  }
  if (meta.cardId) {
    const catalogSource = localSources.find((s) => /^[a-z][a-z0-9+.-]*:\/\/$/i.test(s.url.trim()));
    if (catalogSource) return catalogSource.id;
  }
  if (url) {
    try {
      const targetHost = new URL(url).hostname.toLowerCase();
      if (targetHost) {
        const byHost = localSources.find((s) => {
          try {
            return new URL(s.url).hostname.toLowerCase() === targetHost;
          } catch {
            return false;
          }
        });
        if (byHost) return byHost.id;
      }
    } catch {
      /* ignore invalid url */
    }
  }
  return undefined;
}

function remapHistorySourceId(entry: HistoryEntry): HistoryEntry {
  const localSources = sources.value;
  if (!localSources.length || localSources.some((s) => s.id === entry.sourceId)) return entry;
  const matchedId = matchLocalSourceForWatch({
    pageUrl: entry.list?.pageUrl,
    itemId: entry.itemId,
    cardId: entry.cardId || entry.list?.cardId,
    url: entry.url,
  });
  if (!matchedId) return entry;
  return { ...entry, sourceId: matchedId, key: `${matchedId}|${entry.itemId}` };
}

function remapSeriesSourceId(rec: SeriesWatchRecord): SeriesWatchRecord {
  const localSources = sources.value;
  if (!localSources.length || localSources.some((s) => s.id === rec.sourceId)) return rec;
  const matchedId = matchLocalSourceForWatch({
    pageUrl: rec.pageUrl,
    cardId: rec.cardId,
    url: rec.lastItemUrl,
  });
  if (!matchedId) return rec;
  const oldPrefix = `${rec.sourceId}|`;
  const lastEntryKey =
    rec.lastEntryKey && rec.lastEntryKey.startsWith(oldPrefix)
      ? `${matchedId}|${rec.lastEntryKey.slice(oldPrefix.length)}`
      : rec.lastEntryKey;
  return { ...rec, sourceId: matchedId, ...(lastEntryKey ? { lastEntryKey } : {}) };
}

export interface ExportProfileOptions {
  /** Omit profile PIN (for unencrypted local backups / file exports). */
  stripPin?: boolean;
  includeFavorites?: boolean;
  includeHistory?: boolean;
}

export function exportProfileSyncPayload(
  profileId?: string,
  options?: ExportProfileOptions,
): ProfileSyncPayload {
  const targetId = profileId || activeProfile.value.id;
  const meta =
    profilesRegistry.value.profiles.find((p) => p.id === targetId) ||
    activeProfile.value || {
      id: DEFAULT_PROFILE_ID,
      name: t('profiles.defaultFamilyName'),
      color: '#3b82f6',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  const includeFav = options?.includeFavorites !== false;
  const includeHist = options?.includeHistory !== false;
  const favSnap = includeFav ? readProfileFavoritesSnapshot(targetId) : { keys: [], entries: [], tombstones: {} };
  const watchSnap = includeHist ? readProfileWatchSnapshot(targetId) : { history: [], seriesProgress: [], tombstones: {} };
  const skipSnap = includeHist ? exportProfileSkipRanges(targetId) : { entries: {}, tombstones: {} };
  const tracksSnap = includeHist ? exportProfileTrackPrefs(targetId) : {};
  const resetMap = readCategoryResetAt(targetId);

  const favKeySet = new Set(favSnap.keys);
  const items: SyncFavoriteRecord[] = favSnap.entries
    .filter((entry) => favKeySet.has(entry.key))
    .map((entry) => ({
      canonicalId: favCanonicalId(entry),
      entry,
      updatedAt: entry.addedAt || Date.now(),
    }));

  const profileOut: FamilyProfile = { ...meta };
  if (options?.stripPin) delete profileOut.pin;

  return {
    schema: SYNC_SCHEMA,
    exportedAt: Date.now(),
    profile: profileOut,
    favorites: {
      items,
      rawKeys: [...favSnap.keys],
      tombstones: { ...favSnap.tombstones },
    },
    watch: {
      history: watchSnap.history,
      seriesProgress: watchSnap.seriesProgress,
      tombstones: { ...watchSnap.tombstones },
    },
    skipRanges: {
      entries: skipSnap.entries,
      tombstones: skipSnap.tombstones,
    },
    trackPrefs: tracksSnap,
    vitrine: {
      categories: readCategoriesConfig(targetId),
      view: readViewMode(targetId),
    },
    ...(Object.keys(resetMap).length ? { categoryResetAt: resetMap } : {}),
  };
}

export function exportAllProfilesSyncArchive(options?: ExportProfileOptions): MultiProfileSyncArchive {
  const list = activeProfiles.value.map((p) => exportProfileSyncPayload(p.id, options));
  return {
    schema: MULTI_SYNC_SCHEMA,
    exportedAt: Date.now(),
    profiles: list,
  };
}

function preferLater(a: unknown, aTs: number, b: unknown, bTs: number): boolean {
  if (bTs !== aTs) return bTs > aTs;
  return JSON.stringify(b) > JSON.stringify(a);
}

function mergeHistoryEntries(a: HistoryEntry, b: HistoryEntry): HistoryEntry {
  const aUpd = a.updatedAt || 0;
  const bUpd = b.updatedAt || 0;
  const aWins = preferLater(a, aUpd, b, bUpd);
  const chosen = aWins ? a : b;
  const other = aWins ? b : a;
  const ra = a.restartAt || 0;
  const rb = b.restartAt || 0;
  const resetA = ra > 0 && ra > bUpd;
  const resetB = rb > 0 && rb > aUpd;
  let position: number;
  let watched: boolean | undefined;
  let restartAt: number | undefined;
  if (resetA || resetB) {
    const winner = resetA ? a : b;
    position = Math.max(0, winner.position || 0);
    watched = winner.watched ? true : undefined;
    restartAt = resetA ? ra : rb;
  } else if (ra > 0 && rb > 0 && ra !== rb) {
    const winner = ra > rb ? a : b;
    position = Math.max(0, winner.position || 0);
    watched = winner.watched ? true : undefined;
    restartAt = Math.max(ra, rb);
  } else {
    position = Math.max(a.position || 0, b.position || 0);
    watched = a.watched || b.watched ? true : undefined;
    restartAt = Math.max(ra, rb) || undefined;
  }
  return {
    ...other,
    ...chosen,
    logo: chosen.logo || other.logo,
    cardId: chosen.cardId || other.cardId,
    kpId: chosen.kpId || other.kpId,
    imdbId: chosen.imdbId || other.imdbId,
    btih: chosen.btih || other.btih,
    seriesTitle: chosen.seriesTitle || other.seriesTitle,
    list: chosen.list || other.list,
    position,
    duration: Math.max(a.duration || 0, b.duration || 0),
    watched,
    restartAt,
    updatedAt: Math.max(aUpd, bUpd),
  };
}

function seriesOrdinalOf(rec: SeriesWatchRecord): number {
  const season = rec.lastSeason || 0;
  const ep = rec.lastEpisode || 0;
  return season > 0 ? season * 10_000 + ep : ep;
}

function mergeSeriesRecords(a: SeriesWatchRecord, b: SeriesWatchRecord): SeriesWatchRecord {
  const oa = seriesOrdinalOf(a);
  const ob = seriesOrdinalOf(b);
  let bWins: boolean;
  if (ob !== oa) bWins = ob > oa;
  else if (Math.abs((b.lastPosition || 0) - (a.lastPosition || 0)) > 0.0001) bWins = (b.lastPosition || 0) > (a.lastPosition || 0);
  else bWins = preferLater(a, a.updatedAt || 0, b, b.updatedAt || 0);
  const base = bWins ? b : a;
  const other = bWins ? a : b;
  const watched = Array.from(new Set([...(a.watchedEpisodes || []), ...(b.watchedEpisodes || [])]));
  const merged: SeriesWatchRecord = {
    ...other,
    ...base,
    watchedEpisodes: watched,
    knownLatestNum: Math.max(a.knownLatestNum || 0, b.knownLatestNum || 0),
    totalEpisodes: Math.max(a.totalEpisodes || 0, b.totalEpisodes || 0, watched.length) || undefined,
    lastPosition: oa === ob ? Math.max(a.lastPosition || 0, b.lastPosition || 0) : base.lastPosition,
    lastDuration: oa === ob ? Math.max(a.lastDuration || 0, b.lastDuration || 0) : base.lastDuration,
    logo: base.logo || other.logo,
    cardId: base.cardId || other.cardId,
    kpId: base.kpId || other.kpId,
    imdbId: base.imdbId || other.imdbId,
    btih: base.btih || other.btih,
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
  };
  return merged;
}

export function mergeProfileSyncPayload(
  local: ProfileSyncPayload,
  remote: ProfileSyncPayload,
): ProfileSyncPayload {
  // Only the newer profile wins outright: spreading the older one in would carry
  // its deletedAt tombstone into a live profile.
  const mergedProfile = { ...(remote.profile.updatedAt > local.profile.updatedAt ? remote.profile : local.profile) };
  if (!mergedProfile.avatar && local.profile.avatar) mergedProfile.avatar = local.profile.avatar;
  const resetAt = mergeCategoryResetAt(local.categoryResetAt, remote.categoryResetAt);
  const favResetAt = resetAt.favorites || 0;
  const watchResetAt = resetAt.watch || 0;
  const skipResetAt = resetAt.skip || 0;
  const tracksResetAt = resetAt.tracks || 0;
  const vitrineResetAt = resetAt.vitrine || 0;

  // 1. Favorites merge with tombstones + category reset timestamp
  const favTombs = mergeTombstones(local.favorites?.tombstones, remote.favorites?.tombstones);
  const favByCid = new Map<string, SyncFavoriteRecord>();
  const addFavCandidate = (rec: SyncFavoriteRecord): void => {
    const clean = sanitizeFavoriteEntry(rec.entry);
    if (!clean) return;
    const cid = rec.canonicalId || favCanonicalId(clean);
    const ts = Math.max(rec.updatedAt || 0, clean.addedAt || 0);
    if (favResetAt > 0 && ts <= favResetAt) return;
    const tombAt = Math.max(favTombs[clean.key] || 0, favTombs[cid] || 0);
    if (tombAt >= ts && tombAt > 0) return;

    const existing = favByCid.get(cid);
    if (!existing) {
      favByCid.set(cid, { canonicalId: cid, entry: clean, updatedAt: ts });
      return;
    }
    const newer = ts >= existing.updatedAt ? { entry: clean, updatedAt: ts } : existing;
    const older = newer.entry === clean ? existing.entry : clean;
    const mergedItem = {
      ...older.item,
      ...newer.entry.item,
      logo: newer.entry.item.logo || older.item.logo,
      description: newer.entry.item.description || older.item.description,
    };
    favByCid.set(cid, {
      canonicalId: cid,
      entry: { ...newer.entry, item: mergedItem },
      updatedAt: newer.updatedAt,
    });
  };

  for (const r of local.favorites?.items || []) addFavCandidate(r);
  for (const r of remote.favorites?.items || []) addFavCandidate(r);

  const mergedFavItems = Array.from(favByCid.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  const rawKeySet = new Set<string>();
  for (const item of mergedFavItems) rawKeySet.add(item.entry.key);
  if (!favResetAt) {
    for (const k of [...(local.favorites?.rawKeys || []), ...(remote.favorites?.rawKeys || [])]) {
      if (typeof k === 'string' && k && !favTombs[k]) rawKeySet.add(k);
    }
  }

  // 2. Watch (history + seriesProgress) merge with tombstones + compaction
  const watchTombs = mergeTombstones(local.watch?.tombstones, remote.watch?.tombstones);
  const histByCid = new Map<string, HistoryEntry>();
  const addHistCandidate = (entry: HistoryEntry): void => {
    if (!entry || typeof entry !== 'object' || typeof entry.key !== 'string') return;
    if (watchResetAt > 0 && (entry.updatedAt || 0) <= watchResetAt) return;
    const cid = histCanonicalId(entry);
    const btih = entry.btih || extractInfoHash(entry.url) || extractInfoHash(entry.list?.pageUrl);
    const tombAt = Math.max(
      watchTombs[entry.key] || 0,
      watchTombs[cid] || 0,
      entry.seriesKey ? watchTombs[entry.seriesKey] || 0 : 0,
      entry.cardId ? watchTombs[`card:${entry.cardId}`] || 0 : 0,
      entry.kpId ? watchTombs[`kp:${entry.kpId}`] || 0 : 0,
    );
    if (tombAt >= entry.updatedAt && tombAt > 0) return;
    const enriched: HistoryEntry = btih && !entry.btih ? { ...entry, btih } : entry;
    const existing = histByCid.get(cid);
    if (!existing) {
      histByCid.set(cid, enriched);
      return;
    }
    histByCid.set(cid, mergeHistoryEntries(existing, enriched));
  };
  for (const e of local.watch?.history || []) addHistCandidate(e);
  for (const e of remote.watch?.history || []) addHistCandidate(e);

  const seriesByCid = new Map<string, SeriesWatchRecord>();
  const addSeriesCandidate = (rec: SeriesWatchRecord): void => {
    if (watchResetAt > 0 && (rec.updatedAt || 0) <= watchResetAt) return;
    const cid = seriesCanonicalId(rec);
    const tombAt = Math.max(
      watchTombs[rec.seriesKey] || 0,
      watchTombs[cid] || 0,
      rec.cardId ? watchTombs[`card:${rec.cardId}`] || 0 : 0,
      rec.kpId ? watchTombs[`kp:${rec.kpId}`] || 0 : 0,
    );
    if (tombAt >= rec.updatedAt && tombAt > 0) return;
    const existing = seriesByCid.get(cid);
    if (!existing) {
      seriesByCid.set(cid, rec);
      return;
    }
    seriesByCid.set(cid, mergeSeriesRecords(existing, rec));
  };
  for (const r of sanitizeSeriesProgressList(local.watch?.seriesProgress || [])) addSeriesCandidate(r);
  for (const r of sanitizeSeriesProgressList(remote.watch?.seriesProgress || [])) addSeriesCandidate(r);

  const compacted = compactWatchData(Array.from(histByCid.values()), Array.from(seriesByCid.values()));

  // 3. Skip ranges merge with tombstones (newer updatedAt wins)
  const skipTombs = mergeTombstones(local.skipRanges?.tombstones, remote.skipRanges?.tombstones);
  const skipEntries: SeriesSkipPrefMap = {};
  const allSkipKeys = new Set([
    ...Object.keys(local.skipRanges?.entries || {}),
    ...Object.keys(remote.skipRanges?.entries || {}),
  ]);
  for (const k of allSkipKeys) {
    const a = local.skipRanges?.entries?.[k];
    const b = remote.skipRanges?.entries?.[k];
    const best = a && b ? (preferLater(a, a.updatedAt || 0, b, b.updatedAt || 0) ? b : a) : a || b;
    if (!best) continue;
    if (skipResetAt > 0 && (best.updatedAt || 0) <= skipResetAt) continue;
    const tombAt = skipTombs[k] || 0;
    if (tombAt >= (best.updatedAt || 0) && tombAt > 0) continue;
    skipEntries[k] = best;
  }

  // 4. Track preferences merge (newer updatedAt wins)
  const trackPrefs: SeriesTrackPrefMap = {};
  const allTrackKeys = new Set([
    ...Object.keys(local.trackPrefs || {}),
    ...Object.keys(remote.trackPrefs || {}),
  ]);
  for (const k of allTrackKeys) {
    const a = local.trackPrefs?.[k];
    const b = remote.trackPrefs?.[k];
    const best = a && b ? (preferLater(a, a.updatedAt || 0, b, b.updatedAt || 0) ? b : a) : a || b;
    if (!best) continue;
    if (tracksResetAt > 0 && (best.updatedAt || 0) <= tracksResetAt) continue;
    trackPrefs[k] = best;
  }

  let vitrine: SyncVitrineBlock | undefined;
  {
    const lv = local.vitrine;
    const rv = remote.vitrine;
    if (lv || rv) {
      const lTs = lv?.categories?.updatedAt || 0;
      const rTs = rv?.categories?.updatedAt || 0;
      if (vitrineResetAt > 0 && vitrineResetAt > lTs && vitrineResetAt > rTs) {
        const def = defaultCategoriesConfig();
        def.updatedAt = vitrineResetAt;
        vitrine = { categories: def, view: 'grid' };
      } else {
        const remoteWins = Boolean(
          rv && (!lv || rTs > lTs || (rTs === lTs && JSON.stringify(rv) > JSON.stringify(lv))),
        );
        const base = remoteWins ? rv : lv;
        const other = remoteWins ? lv : rv;
        vitrine = {
          ...(base?.categories ? { categories: base.categories } : other?.categories ? { categories: other.categories } : {}),
          view: base?.view || other?.view,
        };
      }
    }
  }

  return {
    schema: SYNC_SCHEMA,
    exportedAt: Date.now(),
    profile: mergedProfile,
    favorites: {
      items: mergedFavItems,
      rawKeys: Array.from(rawKeySet),
      tombstones: favTombs,
    },
    watch: {
      history: compacted.history,
      seriesProgress: compacted.series,
      tombstones: watchTombs,
    },
    skipRanges: {
      entries: skipEntries,
      tombstones: skipTombs,
    },
    trackPrefs,
    ...(vitrine ? { vitrine } : {}),
    ...(Object.keys(resetAt).length ? { categoryResetAt: resetAt } : {}),
  };
}

/** Resets one synced category to defaults locally; cloud merge propagates it via categoryResetAt + tombstones. */
export function resetProfileSyncCategory(category: SyncResetCategory, profileId?: string): void {
  const targetId = profileId || activeProfile.value.id;
  const ts = Date.now();
  const prevResets = readCategoryResetAt(targetId);
  writeCategoryResetAt(targetId, { ...prevResets, [category]: Math.max(prevResets[category] || 0, ts) });
  if (category === 'favorites') {
    const snap = readProfileFavoritesSnapshot(targetId);
    const tombs: Record<string, number> = { ...snap.tombstones };
    const mark = (key?: string): void => {
      if (key) tombs[key] = Math.max(tombs[key] || 0, ts);
    };
    for (const key of snap.keys) mark(key);
    for (const entry of snap.entries) {
      mark(entry.key);
      mark(favCanonicalId(entry));
    }
    writeProfileFavoritesSnapshot(targetId, { keys: [], entries: [], tombstones: tombs });
  } else if (category === 'watch') {
    const snap = readProfileWatchSnapshot(targetId);
    const tombs: Record<string, number> = { ...snap.tombstones };
    const mark = (key?: string): void => {
      if (key) tombs[key] = Math.max(tombs[key] || 0, ts);
    };
    for (const entry of snap.history) {
      mark(entry.key);
      mark(histCanonicalId(entry));
      mark(entry.seriesKey);
      if (entry.cardId) mark(`card:${entry.cardId}`);
      if (entry.kpId) mark(`kp:${entry.kpId}`);
    }
    for (const rec of sanitizeSeriesProgressList(snap.seriesProgress)) {
      mark(rec.seriesKey);
      mark(seriesCanonicalId(rec));
      if (rec.cardId) mark(`card:${rec.cardId}`);
      if (rec.kpId) mark(`kp:${rec.kpId}`);
    }
    writeProfileWatchSnapshot(targetId, { history: [], seriesProgress: [], tombstones: tombs });
  } else if (category === 'skip') {
    const snap = exportProfileSkipRanges(targetId);
    const tombs: Record<string, number> = { ...snap.tombstones };
    for (const key of Object.keys(snap.entries)) tombs[key] = Math.max(tombs[key] || 0, ts);
    importProfileSkipRanges({}, tombs, targetId);
  } else if (category === 'tracks') {
    importProfileTrackPrefs({}, targetId);
  } else if (category === 'vitrine') {
    const def = defaultCategoriesConfig();
    def.updatedAt = ts;
    writeViewMode('grid', targetId);
    writeCategoriesConfig(def, targetId);
  }
  markSyncDirty();
}

export function applyProfileSyncPayload(
  remote: ProfileSyncPayload,
  mode: 'merge' | 'replace' = 'merge',
  options?: { forceMetadata?: boolean; markDirty?: boolean; preserveExistingPin?: boolean },
): FamilyProfile {
  const cleanMeta = sanitizeFamilyProfile(remote.profile);
  if (!cleanMeta) throw new Error(t('sync.err.badProfileMeta'));
  if (cleanMeta.deletedAt) {
    const existing = profilesRegistry.value.profiles.find((p) => p.id === cleanMeta.id);
    if (existing && !existing.deletedAt) {
      const localRestored = (existing.restoredAt || 0) > (cleanMeta.deletedAt || 0);
      if (localRestored || existing.updatedAt > cleanMeta.updatedAt) return existing;
      deleteProfile(cleanMeta.id, { localOnly: false, deletedBy: cleanMeta.deletedBy });
    }
    return cleanMeta;
  }
  const profile = upsertProfileMetadata(cleanMeta, {
    force: options?.forceMetadata,
    preserveExistingPin: options?.preserveExistingPin,
  });
  const targetId = profile.id;
  // A profile deleted locally (or on another device) keeps its tombstone even
  // when an older archive arrives: do not resurrect its storage keys unless forced.
  if (profile.deletedAt) return profile;

  const finalPayload =
    mode === 'replace'
      ? remote
      : mergeProfileSyncPayload(exportProfileSyncPayload(targetId), remote);

  const remappedKeySet = new Set<string>(finalPayload.favorites?.rawKeys || []);
  const remappedEntries = (finalPayload.favorites?.items || []).map((rec) => {
    const mapped = remapSourceId(rec.entry);
    if (mapped.key !== rec.entry.key) remappedKeySet.delete(rec.entry.key);
    remappedKeySet.add(mapped.key);
    return mapped;
  });

  writeProfileFavoritesSnapshot(targetId, {
    keys: Array.from(remappedKeySet),
    entries: remappedEntries,
    tombstones: finalPayload.favorites?.tombstones || {},
  });
  writeProfileWatchSnapshot(targetId, {
    history: (finalPayload.watch?.history || []).map(remapHistorySourceId),
    seriesProgress: (finalPayload.watch?.seriesProgress || []).map(remapSeriesSourceId),
    tombstones: finalPayload.watch?.tombstones || {},
  });
  importProfileSkipRanges(
    finalPayload.skipRanges?.entries || {},
    finalPayload.skipRanges?.tombstones || {},
    targetId,
  );
  importProfileTrackPrefs(finalPayload.trackPrefs || {}, targetId);
  if (finalPayload.vitrine?.categories) {
    writeCategoriesConfig(finalPayload.vitrine.categories, targetId, { markDirty: false });
  }
  if (finalPayload.vitrine?.view) {
    writeViewMode(finalPayload.vitrine.view, targetId, { markDirty: false });
  }
  if (finalPayload.categoryResetAt) {
    writeCategoryResetAt(targetId, mergeCategoryResetAt(readCategoryResetAt(targetId), finalPayload.categoryResetAt));
  }
  if (options?.markDirty) markSyncDirty();

  return profile;
}

export function applyAllProfilesSyncArchive(
  archive: MultiProfileSyncArchive,
  mode: 'merge' | 'replace' = 'merge',
  options?: { forceMetadata?: boolean; markDirty?: boolean; preserveExistingPin?: boolean },
): number {
  let count = 0;
  for (const payload of archive.profiles || []) {
    if (!payload || payload.schema !== SYNC_SCHEMA) continue;
    try {
      applyProfileSyncPayload(payload, mode, options);
      count += 1;
    } catch {
      /* skip malformed profile entry */
    }
  }
  return count;
}

export function isProfileSyncPayload(value: unknown): value is ProfileSyncPayload {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { schema?: unknown }).schema === SYNC_SCHEMA &&
    !!(value as ProfileSyncPayload).profile
  );
}

export function isMultiProfileSyncArchive(value: unknown): value is MultiProfileSyncArchive {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as { schema?: unknown }).schema === MULTI_SYNC_SCHEMA &&
    Array.isArray((value as MultiProfileSyncArchive).profiles)
  );
}

export function encodeSyncZip(payload: ProfileSyncPayload | MultiProfileSyncArchive): Uint8Array {
  const filename = payload.schema === MULTI_SYNC_SCHEMA ? 'profiles-sync.json' : 'profile-sync.json';
  const bytes = new Uint8Array(strToU8(JSON.stringify(payload)));
  return zipSync({ [filename]: bytes }, { level: 6 });
}

export function parseSyncBytes(bytes: Uint8Array): ProfileSyncPayload | MultiProfileSyncArchive {
  const copy = new Uint8Array(bytes);
  // Raw JSON payload (starts with `{`)
  if (copy.length > 0 && copy[0] === 0x7b) {
    const parsed = JSON.parse(strFromU8(copy)) as unknown;
    if (isProfileSyncPayload(parsed) || isMultiProfileSyncArchive(parsed)) return parsed;
    throw new Error(t('sync.err.badFormat'));
  }
  // Zip container
  let entryCount = 0;
  let declaredTotal = 0;
  const files = unzipSync(copy, {
    filter(file) {
      entryCount += 1;
      declaredTotal += file.originalSize || 0;
      if (entryCount > SYNC_MAX_ENTRIES || declaredTotal > SYNC_MAX_UNPACKED) {
        throw new Error(t('sync.err.tooLarge'));
      }
      return true;
    },
  });
  const jsonBytes = files['profiles-sync.json'] || files['profile-sync.json'];
  if (!jsonBytes) {
    throw new Error(t('sync.err.missingSyncFile'));
  }
  const parsed = JSON.parse(strFromU8(jsonBytes)) as unknown;
  if (isProfileSyncPayload(parsed) || isMultiProfileSyncArchive(parsed)) return parsed;
  throw new Error(t('sync.err.badFormat'));
}
