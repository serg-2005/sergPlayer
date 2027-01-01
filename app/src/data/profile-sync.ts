/**
 * Unified cross-platform profile sync format (`sergplayer-sync-v1`) and smart
 * 4-block merge engine:
 *   1. Favorites (`favorites`) with tombstones
 *   2. «Вы смотрели» & episode progress (`watch`) with canonical IDs + btih
 *   3. Custom skip-intro/preview timecodes (`skipRanges`) with tombstones
 *   4. Remembered audio/subtitle track preferences (`trackPrefs`)
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { canonicalWatchId, extractInfoHash } from '../core/watch-identity';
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
  profilesRegistry,
  sanitizeFamilyProfile,
  upsertProfileMetadata,
  type FamilyProfile,
} from '../store/profiles';
import { sources } from '../store/sources';

export const SYNC_SCHEMA = 'sergplayer-sync-v1' as const;
export const MULTI_SYNC_SCHEMA = 'sergplayer-profiles-v1' as const;
const SYNC_MAX_UNPACKED = 20 * 1024 * 1024;
const SYNC_MAX_ENTRIES = 64;

export interface SyncFavoriteRecord {
  canonicalId: string;
  entry: FavoriteEntry;
  updatedAt: number;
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

export function exportProfileSyncPayload(profileId?: string): ProfileSyncPayload {
  const targetId = profileId || activeProfile.value.id;
  const meta =
    profilesRegistry.value.profiles.find((p) => p.id === targetId) ||
    activeProfile.value || {
      id: DEFAULT_PROFILE_ID,
      name: 'Основной',
      color: '#3b82f6',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  const favSnap = readProfileFavoritesSnapshot(targetId);
  const watchSnap = readProfileWatchSnapshot(targetId);
  const skipSnap = exportProfileSkipRanges(targetId);
  const tracksSnap = exportProfileTrackPrefs(targetId);

  const favKeySet = new Set(favSnap.keys);
  const items: SyncFavoriteRecord[] = favSnap.entries
    .filter((entry) => favKeySet.has(entry.key))
    .map((entry) => ({
      canonicalId: favCanonicalId(entry),
      entry,
      updatedAt: entry.addedAt || Date.now(),
    }));

  return {
    schema: SYNC_SCHEMA,
    exportedAt: Date.now(),
    profile: { ...meta },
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
  };
}

export function exportAllProfilesSyncArchive(): MultiProfileSyncArchive {
  const list = activeProfiles.value.map((p) => exportProfileSyncPayload(p.id));
  return {
    schema: MULTI_SYNC_SCHEMA,
    exportedAt: Date.now(),
    profiles: list,
  };
}

export function mergeProfileSyncPayload(
  local: ProfileSyncPayload,
  remote: ProfileSyncPayload,
): ProfileSyncPayload {
  // Only the newer profile wins outright: spreading the older one in would carry
  // its deletedAt tombstone into a live profile.
  const mergedProfile = { ...(remote.profile.updatedAt > local.profile.updatedAt ? remote.profile : local.profile) };

  // 1. Favorites merge with tombstones
  const favTombs = mergeTombstones(local.favorites?.tombstones, remote.favorites?.tombstones);
  const favByCid = new Map<string, SyncFavoriteRecord>();
  const addFavCandidate = (rec: SyncFavoriteRecord): void => {
    const clean = sanitizeFavoriteEntry(rec.entry);
    if (!clean) return;
    const cid = rec.canonicalId || favCanonicalId(clean);
    const ts = Math.max(rec.updatedAt || 0, clean.addedAt || 0);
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
  for (const k of [...(local.favorites?.rawKeys || []), ...(remote.favorites?.rawKeys || [])]) {
    if (typeof k === 'string' && k && !favTombs[k]) rawKeySet.add(k);
  }

  // 2. Watch (history + seriesProgress) merge with tombstones + compaction
  const watchTombs = mergeTombstones(local.watch?.tombstones, remote.watch?.tombstones);
  const histByCid = new Map<string, HistoryEntry>();
  const addHistCandidate = (entry: HistoryEntry): void => {
    if (!entry || typeof entry !== 'object' || typeof entry.key !== 'string') return;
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
    const newer = enriched.updatedAt >= existing.updatedAt ? enriched : existing;
    const older = newer === enriched ? existing : enriched;
    histByCid.set(cid, {
      ...older,
      ...newer,
      logo: newer.logo || older.logo,
      cardId: newer.cardId || older.cardId,
      kpId: newer.kpId || older.kpId,
      imdbId: newer.imdbId || older.imdbId,
      btih: newer.btih || older.btih,
      seriesTitle: newer.seriesTitle || older.seriesTitle,
      list: newer.list || older.list,
      watched: Boolean(existing.watched || enriched.watched) || undefined,
      position: newer.position > 0 ? newer.position : older.position,
      duration: Math.max(newer.duration || 0, older.duration || 0),
    });
  };
  for (const e of local.watch?.history || []) addHistCandidate(e);
  for (const e of remote.watch?.history || []) addHistCandidate(e);

  const seriesByCid = new Map<string, SeriesWatchRecord>();
  const addSeriesCandidate = (rec: SeriesWatchRecord): void => {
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
    const newer = rec.updatedAt >= existing.updatedAt ? rec : existing;
    const older = newer === rec ? existing : rec;
    const watched = Array.from(new Set([...(existing.watchedEpisodes || []), ...(rec.watchedEpisodes || [])]));
    seriesByCid.set(cid, {
      ...older,
      ...newer,
      watchedEpisodes: watched,
      knownLatestNum: Math.max(existing.knownLatestNum || 0, rec.knownLatestNum || 0),
      totalEpisodes: Math.max(existing.totalEpisodes || 0, rec.totalEpisodes || 0, watched.length) || undefined,
      logo: newer.logo || older.logo,
      cardId: newer.cardId || older.cardId,
      kpId: newer.kpId || older.kpId,
      imdbId: newer.imdbId || older.imdbId,
      btih: newer.btih || older.btih,
      newEpisodeLabel: newer.newEpisodeLabel,
    });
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
    const best =
      a && b ? (b.updatedAt >= a.updatedAt ? b : a) : a || b;
    if (!best) continue;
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
    const best =
      a && b ? ((b.updatedAt || 0) >= (a.updatedAt || 0) ? b : a) : a || b;
    if (best) trackPrefs[k] = best;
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
  };
}

export function applyProfileSyncPayload(
  remote: ProfileSyncPayload,
  mode: 'merge' | 'replace' = 'merge',
): FamilyProfile {
  const cleanMeta = sanitizeFamilyProfile(remote.profile);
  const profile = cleanMeta ? upsertProfileMetadata(cleanMeta) : activeProfile.value;
  const targetId = profile.id;
  // A profile deleted locally (or on another device) keeps its tombstone even
  // when an older archive arrives: do not resurrect its storage keys.
  if (profile.deletedAt) return profile;

  const finalPayload =
    mode === 'replace'
      ? remote
      : mergeProfileSyncPayload(exportProfileSyncPayload(targetId), remote);

  const remappedEntries = (finalPayload.favorites?.items || []).map((rec) => remapSourceId(rec.entry));
  const remappedKeySet = new Set<string>(finalPayload.favorites?.rawKeys || []);
  for (const e of remappedEntries) remappedKeySet.add(e.key);

  writeProfileFavoritesSnapshot(targetId, {
    keys: Array.from(remappedKeySet),
    entries: remappedEntries,
    tombstones: finalPayload.favorites?.tombstones || {},
  });
  writeProfileWatchSnapshot(targetId, {
    history: finalPayload.watch?.history || [],
    seriesProgress: finalPayload.watch?.seriesProgress || [],
    tombstones: finalPayload.watch?.tombstones || {},
  });
  importProfileSkipRanges(
    finalPayload.skipRanges?.entries || {},
    finalPayload.skipRanges?.tombstones || {},
    targetId,
  );
  importProfileTrackPrefs(finalPayload.trackPrefs || {}, targetId);

  return profile;
}

export function applyAllProfilesSyncArchive(
  archive: MultiProfileSyncArchive,
  mode: 'merge' | 'replace' = 'merge',
): number {
  let count = 0;
  for (const payload of archive.profiles || []) {
    if (!payload || payload.schema !== SYNC_SCHEMA) continue;
    applyProfileSyncPayload(payload, mode);
    count += 1;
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
    throw new Error('Неверный формат файла синхронизации');
  }
  // Zip container
  let entryCount = 0;
  let declaredTotal = 0;
  const files = unzipSync(copy, {
    filter(file) {
      entryCount += 1;
      declaredTotal += file.originalSize || 0;
      if (entryCount > SYNC_MAX_ENTRIES || declaredTotal > SYNC_MAX_UNPACKED) {
        throw new Error('Архив синхронизации слишком большой');
      }
      return true;
    },
  });
  const jsonBytes = files['profiles-sync.json'] || files['profile-sync.json'];
  if (!jsonBytes) {
    throw new Error('В архиве не найден файл синхронизации');
  }
  const parsed = JSON.parse(strFromU8(jsonBytes)) as unknown;
  if (isProfileSyncPayload(parsed) || isMultiProfileSyncArchive(parsed)) return parsed;
  throw new Error('Неверный формат файла синхронизации');
}
