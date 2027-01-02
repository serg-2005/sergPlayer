import { computed, signal } from '@preact/signals';
import {
  episodeOrdinal,
  formatEpisodeBadge,
  normalizeSeriesKey,
  parseEpisodeInfo,
} from '../core/episode-parse';
import {
  canonicalWatchId,
  cleanReleaseTitle,
  extractInfoHash,
  isGenericWatchTitle,
  normalizeTranslitCandidate,
  pickBestDisplayTitle,
  transliterateRuToLatKeys,
} from '../core/watch-identity';
import type { HistoryEntry, MediaItem, PlaybackListContext, SeriesWatchRecord } from '../data/models';
import { onBeforeProfileSwitch, onProfileSwitch, profileStorageKey } from './profiles';
import { markSyncDirty } from '../data/sync-dirty';

export const HISTORY_KEY = 'asp4.history.v1';
export const SERIES_PROGRESS_KEY = 'asp4.seriesProgress.v1';
export const WATCH_TOMBSTONES_KEY = 'asp4.watch.tombstones.v1';
const CATALOG_SYNC_VERSION = 2;
const MAX_ENTRIES = 100;
const MAX_SERIES_RECORDS = 60;
const PERSIST_DEBOUNCE_MS = 10_000;
const VOLATILE_HASH_ID_RE = /^[0-9a-f]{8}$/i;

export { isGenericWatchTitle, normalizeSeriesKey };

function stripEpisodeSuffix(name: string): string {
  return String(name || '')
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/\bS\d{1,2}\s*[.\-_]?\s*E\d{1,3}(?:-\d{1,3})?\b.*$/i, '')
    .replace(/\b\d{1,2}\s*[xх×]\s*\d{1,3}\b.*$/i, '')
    .replace(/(?:\s*[-–—|•(]\s*)?(?:сезон|season)\s*\d+.*$/i, '')
    .replace(/(?:\s*[-–—|•(]\s*)?(?:серия|сер\.?|эпизод|episode|ep\.?)\s*\d+.*$/i, '')
    .replace(/[._]+/g, ' ')
    .replace(/\s*[-–—|•([]+\s*$/, '')
    .trim();
}

export function cleanHistoryTitle(value?: string): string | undefined {
  const s = String(value || '').trim();
  return s && !isGenericWatchTitle(s) ? s : undefined;
}

function titlesCompatible(a?: string, b?: string): boolean {
  const na = normalizeSeriesKey(cleanReleaseTitle(a || ''));
  const nb = normalizeSeriesKey(cleanReleaseTitle(b || ''));
  if (!na || !nb) return true;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  // Cross-alphabet Russian ↔ Latin transliteration compatibility (e.g. `Лиля` ↔ `Lilia`).
  const aLat = normalizeTranslitCandidate(a);
  const bLat = normalizeTranslitCandidate(b);
  const aTrans = transliterateRuToLatKeys(cleanReleaseTitle(a || ''));
  const bTrans = transliterateRuToLatKeys(cleanReleaseTitle(b || ''));
  if (aLat && bTrans.some((k) => k === aLat || k.includes(aLat) || aLat.includes(k))) return true;
  if (bLat && aTrans.some((k) => k === bLat || k.includes(bLat) || bLat.includes(k))) return true;
  return false;
}

function seriesKeyPriority(key: string): number {
  if (key.startsWith('card:')) return 100;
  if (key.startsWith('kp:')) return 90;
  if (key.startsWith('imdb:')) return 85;
  if (key.startsWith('btih:')) return 70;
  if (key.startsWith('page:') && !/^page:module-items:\/\//i.test(key)) return 50;
  if (key.startsWith('title:')) return 30;
  if (key.startsWith('page:module-items://')) return 5;
  return 10;
}

function computeStableSeriesKey(opts: {
  sourceId: string;
  name: string;
  cardId?: string;
  kpId?: string;
  imdbId?: string;
  btih?: string;
  pageUrl?: string;
  normalizedTitle?: string;
}): string {
  if (opts.cardId) return `card:${opts.cardId}`;
  if (opts.kpId) return `kp:${String(opts.kpId).replace(/\D+/g, '') || opts.kpId}`;
  if (opts.imdbId && /^tt\d{5,}$/i.test(opts.imdbId.trim())) return `imdb:${opts.imdbId.trim().toLowerCase()}`;
  if (opts.btih) return `btih:${opts.btih.toLowerCase()}`;
  if (opts.pageUrl && !/^module-items:\/\//i.test(opts.pageUrl)) return `page:${opts.pageUrl}`;
  if (opts.normalizedTitle && !isGenericWatchTitle(opts.normalizedTitle)) return `title:${opts.normalizedTitle}`;
  return `src:${opts.sourceId}:${opts.name}`;
}

function isBadgeCoveredByRecord(
  badgeLabel: string | undefined,
  rec: Pick<SeriesWatchRecord, 'watchedEpisodes' | 'lastSeason' | 'lastEpisode'>,
): boolean {
  if (!badgeLabel) return false;
  const parsed = parseEpisodeInfo(badgeLabel);
  if (!parsed) return false;
  const epKey = parsed.season != null ? `s${parsed.season}e${parsed.episode}` : `e${parsed.episode}`;
  if (rec.watchedEpisodes.includes(epKey)) return true;
  if (rec.lastSeason == null && rec.watchedEpisodes.includes(`e${parsed.episode}`)) return true;
  const badgeOrd = episodeOrdinal(parsed);
  if (rec.lastEpisode != null && rec.lastSeason != null && parsed.season != null) {
    if (episodeOrdinal({ season: rec.lastSeason, episode: rec.lastEpisode }) >= badgeOrd) return true;
  } else if (
    rec.lastEpisode != null &&
    rec.lastEpisode >= parsed.episode &&
    (rec.lastSeason == null || parsed.season == null || rec.lastSeason === parsed.season)
  ) {
    return true;
  }
  // Check any watched episode key with an equal or higher ordinal when seasons match.
  for (const w of rec.watchedEpisodes) {
    const wp = parseEpisodeInfo(w);
    if (!wp) continue;
    if (parsed.season != null && wp.season != null) {
      if (episodeOrdinal(wp) >= badgeOrd) return true;
    } else if (parsed.season == null && wp.episode >= parsed.episode) {
      return true;
    }
  }
  return false;
}

function loadRawHistory(profileId?: string): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(profileStorageKey(HISTORY_KEY, profileId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is HistoryEntry =>
        !!entry && typeof entry === 'object' && typeof (entry as HistoryEntry).key === 'string',
    );
  } catch {
    return [];
  }
}

export function sanitizeSeriesProgressList(parsed: unknown): SeriesWatchRecord[] {
  if (!Array.isArray(parsed)) return [];
  const repaired: SeriesWatchRecord[] = [];
  for (const item of parsed) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof (item as SeriesWatchRecord).seriesKey !== 'string' ||
      !Array.isArray((item as SeriesWatchRecord).watchedEpisodes)
    ) {
      continue;
    }
    const rec = item as SeriesWatchRecord;
    if (isGenericWatchTitle(rec.title)) {
      const cleaned = cleanHistoryTitle(rec.lastItemName ? stripEpisodeSuffix(rec.lastItemName) : '');
      if (!cleaned) continue;
      const cleanTitle = cleanReleaseTitle(cleaned) || cleaned;
      const norm = normalizeSeriesKey(cleanTitle);
      repaired.push({
        ...rec,
        title: cleanTitle,
        seriesKey: rec.seriesKey === 'title:torrent' && norm ? `title:${norm}` : rec.seriesKey,
      });
      continue;
    }
    repaired.push(rec);
  }
  return repaired.slice(0, MAX_SERIES_RECORDS);
}

function loadRawSeriesProgress(profileId?: string): SeriesWatchRecord[] {
  try {
    const raw = localStorage.getItem(profileStorageKey(SERIES_PROGRESS_KEY, profileId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return sanitizeSeriesProgressList(parsed);
  } catch {
    return [];
  }
}

function loadTombstones(profileId?: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(profileStorageKey(WATCH_TOMBSTONES_KEY, profileId));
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
    localStorage.setItem(profileStorageKey(WATCH_TOMBSTONES_KEY, profileId), JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function recordsShareIdentity(a: SeriesWatchRecord, b: SeriesWatchRecord): boolean {
  if (a.seriesKey === b.seriesKey) return true;
  if (a.cardId && b.cardId && a.cardId === b.cardId) return true;
  if (a.kpId && b.kpId && String(a.kpId) === String(b.kpId)) return true;
  if (a.imdbId && b.imdbId && a.imdbId.toLowerCase() === b.imdbId.toLowerCase()) return true;
  if (a.btih && b.btih && a.btih.toLowerCase() === b.btih.toLowerCase()) return true;
  // Conflicting explicit cardIds/kpIds must not collapse unrelated shows.
  if (a.cardId && b.cardId && a.cardId !== b.cardId) return false;
  if (a.kpId && b.kpId && String(a.kpId) !== String(b.kpId)) return false;
  const na = normalizeSeriesKey(cleanReleaseTitle(a.title));
  const nb = normalizeSeriesKey(cleanReleaseTitle(b.title));
  if (na && nb && !isGenericWatchTitle(na) && na === nb) return true;
  return false;
}

function mergeTwoSeriesRecords(a: SeriesWatchRecord, b: SeriesWatchRecord): SeriesWatchRecord {
  const newer = b.updatedAt >= a.updatedAt ? b : a;
  const older = newer === b ? a : b;
  const watchedSet = new Set<string>([...(a.watchedEpisodes || []), ...(b.watchedEpisodes || [])]);
  const title = pickBestDisplayTitle(a.title, b.title, a.lastItemName ? stripEpisodeSuffix(a.lastItemName) : '', b.lastItemName ? stripEpisodeSuffix(b.lastItemName) : '') || newer.title;
  const cardId = newer.cardId || older.cardId;
  const kpId = newer.kpId || older.kpId;
  const imdbId = newer.imdbId || older.imdbId;
  const btih = newer.btih || older.btih || extractInfoHash(newer.lastItemUrl) || extractInfoHash(older.lastItemUrl) || extractInfoHash(newer.pageUrl) || extractInfoHash(older.pageUrl);
  const pageUrl =
    (newer.pageUrl && !/^module-items:\/\//i.test(newer.pageUrl) ? newer.pageUrl : undefined) ||
    (older.pageUrl && !/^module-items:\/\//i.test(older.pageUrl) ? older.pageUrl : undefined) ||
    newer.pageUrl ||
    older.pageUrl;
  const bestKey =
    seriesKeyPriority(a.seriesKey) >= seriesKeyPriority(b.seriesKey)
      ? a.seriesKey
      : b.seriesKey;
  const canonicalKey =
    seriesKeyPriority(bestKey) >= 70
      ? bestKey
      : computeStableSeriesKey({
          sourceId: newer.sourceId,
          name: title,
          cardId,
          kpId,
          imdbId,
          btih,
          pageUrl,
          normalizedTitle: normalizeSeriesKey(title),
        });

  const knownLatestNum = Math.max(a.knownLatestNum || 0, b.knownLatestNum || 0);
  const totalEpisodes = Math.max(a.totalEpisodes || 0, b.totalEpisodes || 0, watchedSet.size) || undefined;
  const lastSeason = newer.lastSeason ?? older.lastSeason;
  const lastEpisode = newer.lastEpisode ?? older.lastEpisode;

  const mergedBase: SeriesWatchRecord = {
    seriesKey: canonicalKey,
    ...(cardId ? { cardId } : {}),
    ...(kpId ? { kpId } : {}),
    ...(imdbId ? { imdbId } : {}),
    ...(btih ? { btih } : {}),
    title,
    ...(newer.logo || older.logo ? { logo: newer.logo || older.logo } : {}),
    sourceId: newer.sourceId,
    ...(pageUrl ? { pageUrl } : {}),
    ...(newer.lastEntryKey || older.lastEntryKey ? { lastEntryKey: newer.lastEntryKey || older.lastEntryKey } : {}),
    ...(newer.lastItemUrl || older.lastItemUrl ? { lastItemUrl: newer.lastItemUrl || older.lastItemUrl } : {}),
    ...(newer.lastItemName || older.lastItemName ? { lastItemName: newer.lastItemName || older.lastItemName } : {}),
    lastPosition: newer.lastPosition,
    lastDuration: newer.lastDuration,
    watchedEpisodes: Array.from(watchedSet),
    ...(lastSeason != null ? { lastSeason } : {}),
    ...(lastEpisode != null ? { lastEpisode } : {}),
    ...(totalEpisodes ? { totalEpisodes } : {}),
    knownLatestNum,
    syncVer: Math.max(a.syncVer || 0, b.syncVer || 0) || CATALOG_SYNC_VERSION,
    updatedAt: newer.updatedAt,
  };

  // Pick candidate badge only if NOT already covered by the united progress!
  const candidateBadge = newer.newEpisodeLabel || older.newEpisodeLabel;
  if (candidateBadge && !isBadgeCoveredByRecord(candidateBadge, mergedBase)) {
    mergedBase.newEpisodeLabel = candidateBadge;
  }

  return mergedBase;
}

function historyDedupeKey(entry: HistoryEntry): string | null {
  if (entry.kind === 'page' || entry.kind === 'live') return null;
  const btih = entry.btih || extractInfoHash(entry.url) || extractInfoHash(entry.list?.pageUrl);
  const ep = entry.season != null && entry.episode != null
    ? `s${entry.season}e${entry.episode}`
    : entry.episode != null
      ? `e${entry.episode}`
      : '';
  if (entry.cardId && ep) return `card:${entry.cardId}:${ep}`;
  if (btih && ep) return `btih:${btih}:${ep}`;
  if (btih && VOLATILE_HASH_ID_RE.test(entry.itemId)) return `btih:${btih}:0`;
  if (btih && !entry.seriesKey && !ep) return `btih:${btih}:single`;
  if (entry.cardId && !ep) return `card:${entry.cardId}:single`;
  return null;
}

function mergeTwoHistoryEntries(a: HistoryEntry, b: HistoryEntry): HistoryEntry {
  const newer = b.updatedAt >= a.updatedAt ? b : a;
  const older = newer === b ? a : b;
  const btih = newer.btih || older.btih || extractInfoHash(newer.url) || extractInfoHash(older.url);
  const cardId = newer.cardId || older.cardId;
  const kpId = newer.kpId || older.kpId;
  const imdbId = newer.imdbId || older.imdbId;
  const logo = newer.logo || older.logo || newer.list?.poster || older.list?.poster;
  const list = newer.list || older.list;
  const seriesTitle = pickBestDisplayTitle(
    newer.seriesTitle,
    older.seriesTitle,
    list?.seriesTitle,
    list?.pageTitle,
  ) || newer.seriesTitle || older.seriesTitle;
  // Prefer deterministic key over volatile 8-hex key.
  const keepOlderKey = VOLATILE_HASH_ID_RE.test(newer.itemId) && !VOLATILE_HASH_ID_RE.test(older.itemId);
  const mergedKey = keepOlderKey ? older.key : newer.key;
  const mergedItemId = keepOlderKey ? older.itemId : newer.itemId;
  const watched = Boolean(a.watched || b.watched);
  const position = newer.position > 0 ? newer.position : older.position;
  const duration = Math.max(newer.duration || 0, older.duration || 0);
  return {
    ...older,
    ...newer,
    key: mergedKey,
    itemId: mergedItemId,
    ...(logo ? { logo } : {}),
    ...(list ? { list } : {}),
    ...(cardId ? { cardId } : {}),
    ...(kpId ? { kpId } : {}),
    ...(imdbId ? { imdbId } : {}),
    ...(btih ? { btih } : {}),
    ...(seriesTitle ? { seriesTitle } : {}),
    ...(watched ? { watched: true } : {}),
    position,
    duration,
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  };
}

/**
 * One-time / idempotent compaction of legacy `page:module-items://...` keys,
 * volatile torrent-hash duplicates, release-garbage titles and stuck
 * `newEpisodeLabel` badges across merged series records.
 */
export function compactWatchData(
  rawHistory: HistoryEntry[],
  rawSeries: SeriesWatchRecord[],
): { history: HistoryEntry[]; series: SeriesWatchRecord[]; changed: boolean } {
  let changed = false;

  // 1. Enrich & compact history entries.
  const enrichedHistory: HistoryEntry[] = rawHistory.map((orig) => {
    const btih = orig.btih || extractInfoHash(orig.url) || extractInfoHash(orig.list?.pageUrl);
    const cardId = orig.cardId || orig.list?.cardId;
    const kpId = orig.kpId || orig.list?.kpId;
    const imdbId = orig.imdbId || orig.list?.imdbId;
    const logo = orig.logo || orig.list?.poster;
    const cleanTitle = orig.seriesTitle ? cleanReleaseTitle(orig.seriesTitle) : undefined;
    const nextSeriesKey =
      orig.seriesKey && /^page:module-items:\/\//i.test(orig.seriesKey)
        ? computeStableSeriesKey({
            sourceId: orig.sourceId,
            name: orig.name,
            cardId,
            kpId,
            imdbId,
            btih,
            pageUrl: orig.list?.pageUrl,
            normalizedTitle: normalizeSeriesKey(cleanTitle || cleanReleaseTitle(stripEpisodeSuffix(orig.name))),
          })
        : orig.seriesKey;
    if (
      btih !== orig.btih ||
      cardId !== orig.cardId ||
      kpId !== orig.kpId ||
      imdbId !== orig.imdbId ||
      logo !== orig.logo ||
      nextSeriesKey !== orig.seriesKey ||
      (cleanTitle && cleanTitle !== orig.seriesTitle)
    ) {
      changed = true;
      return {
        ...orig,
        ...(btih ? { btih } : {}),
        ...(cardId ? { cardId } : {}),
        ...(kpId ? { kpId } : {}),
        ...(imdbId ? { imdbId } : {}),
        ...(logo ? { logo } : {}),
        ...(nextSeriesKey ? { seriesKey: nextSeriesKey } : {}),
        ...(cleanTitle ? { seriesTitle: cleanTitle } : {}),
      };
    }
    return orig;
  });

  const histOut: HistoryEntry[] = [];
  const histByKey = new Map<string, number>();
  const histByDedupe = new Map<string, number>();
  for (const entry of enrichedHistory) {
    const existingKeyIdx = histByKey.get(entry.key);
    if (existingKeyIdx != null) {
      histOut[existingKeyIdx] = mergeTwoHistoryEntries(histOut[existingKeyIdx], entry);
      changed = true;
      continue;
    }
    const dk = historyDedupeKey(entry);
    const existingDedupeIdx = dk ? histByDedupe.get(dk) : undefined;
    if (existingDedupeIdx != null) {
      histOut[existingDedupeIdx] = mergeTwoHistoryEntries(histOut[existingDedupeIdx], entry);
      histByKey.set(entry.key, existingDedupeIdx);
      changed = true;
      continue;
    }
    const idx = histOut.length;
    histOut.push(entry);
    histByKey.set(entry.key, idx);
    if (dk) histByDedupe.set(dk, idx);
  }
  histOut.sort((a, b) => b.updatedAt - a.updatedAt);

  // 2. Normalize & merge duplicate series records.
  const seriesOut: SeriesWatchRecord[] = [];
  for (const orig of rawSeries) {
    const btih = orig.btih || extractInfoHash(orig.lastItemUrl) || extractInfoHash(orig.pageUrl);
    const cleanedTitle = cleanReleaseTitle(orig.title) || orig.title;
    const isLegacyKey = /^page:module-items:\/\//i.test(orig.seriesKey);
    const nextKey = isLegacyKey
      ? computeStableSeriesKey({
          sourceId: orig.sourceId,
          name: cleanedTitle,
          cardId: orig.cardId,
          kpId: orig.kpId,
          imdbId: orig.imdbId,
          btih,
          pageUrl: orig.pageUrl,
          normalizedTitle: normalizeSeriesKey(cleanedTitle),
        })
      : orig.seriesKey;
    const normalized: SeriesWatchRecord = {
      ...orig,
      seriesKey: nextKey,
      title: cleanedTitle,
      ...(btih ? { btih } : {}),
    };
    if (
      normalized.seriesKey !== orig.seriesKey ||
      normalized.title !== orig.title ||
      normalized.btih !== orig.btih
    ) {
      changed = true;
    }
    if (normalized.newEpisodeLabel && isBadgeCoveredByRecord(normalized.newEpisodeLabel, normalized)) {
      delete normalized.newEpisodeLabel;
      changed = true;
    }

    const matchIdx = seriesOut.findIndex((candidate) => recordsShareIdentity(candidate, normalized));
    if (matchIdx >= 0) {
      seriesOut[matchIdx] = mergeTwoSeriesRecords(seriesOut[matchIdx], normalized);
      changed = true;
    } else {
      seriesOut.push(normalized);
    }
  }
  seriesOut.sort((a, b) => b.updatedAt - a.updatedAt);

  // Check if any stale key changed vs original input order/length.
  if (histOut.length !== rawHistory.length || seriesOut.length !== rawSeries.length) {
    changed = true;
  }
  // Truncation below must persist too, otherwise the cut tail is lost on the next write.
  if (histOut.length > MAX_ENTRIES || seriesOut.length > MAX_SERIES_RECORDS) {
    changed = true;
  }

  return {
    history: histOut.slice(0, MAX_ENTRIES),
    series: seriesOut.slice(0, MAX_SERIES_RECORDS),
    changed,
  };
}

function loadAndCompact(profileId?: string): { history: HistoryEntry[]; series: SeriesWatchRecord[] } {
  const rawH = loadRawHistory(profileId);
  const rawS = loadRawSeriesProgress(profileId);
  if (!rawH.length && !rawS.length) return { history: [], series: [] };
  const compacted = compactWatchData(rawH, rawS);
  if (compacted.changed) {
    try {
      localStorage.setItem(profileStorageKey(HISTORY_KEY, profileId), JSON.stringify(compacted.history));
    } catch {
      /* ignore */
    }
    try {
      localStorage.setItem(profileStorageKey(SERIES_PROGRESS_KEY, profileId), JSON.stringify(compacted.series));
    } catch {
      /* ignore */
    }
  }
  return { history: compacted.history, series: compacted.series };
}

const initialWatch = loadAndCompact();
export const history = signal<HistoryEntry[]>(initialWatch.history);
export const seriesProgress = signal<SeriesWatchRecord[]>(initialWatch.series);

export const continueList = computed(() =>
  history.value
    .filter((entry) => entry.kind !== 'page' && entry.position > 5)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12),
);

let persistTimer: ReturnType<typeof setTimeout> | undefined;
let dirtyHistory = false;
let dirtySeries = false;

function writeNow(profileId?: string): void {
  if (!profileId) {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = undefined;
    }
    dirtyHistory = false;
    dirtySeries = false;
  }
  try {
    localStorage.setItem(
      profileStorageKey(HISTORY_KEY, profileId),
      JSON.stringify(history.value.slice(0, MAX_ENTRIES)),
    );
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(
      profileStorageKey(SERIES_PROGRESS_KEY, profileId),
      JSON.stringify(seriesProgress.value.slice(0, MAX_SERIES_RECORDS)),
    );
  } catch {
    /* ignore */
  }
}

function schedulePersist(): void {
  dirtyHistory = true;
  dirtySeries = true;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = undefined;
    if (dirtyHistory || dirtySeries) writeNow();
  }, PERSIST_DEBOUNCE_MS);
}

export function flushHistoryPersist(): void {
  if (dirtyHistory || dirtySeries || persistTimer) writeNow();
}

export function reloadHistoryFromStorage(profileId?: string): void {
  const loaded = loadAndCompact(profileId);
  history.value = loaded.history;
  seriesProgress.value = loaded.series;
}

export interface ProfileWatchSnapshot {
  history: HistoryEntry[];
  seriesProgress: SeriesWatchRecord[];
  tombstones: Record<string, number>;
}

export function readProfileWatchSnapshot(profileId?: string): ProfileWatchSnapshot {
  if (!profileId) {
    return {
      history: [...history.value],
      seriesProgress: [...seriesProgress.value],
      tombstones: loadTombstones(),
    };
  }
  const activeKey = profileStorageKey(HISTORY_KEY);
  const targetKey = profileStorageKey(HISTORY_KEY, profileId);
  if (activeKey === targetKey) {
    return {
      history: [...history.value],
      seriesProgress: [...seriesProgress.value],
      tombstones: loadTombstones(profileId),
    };
  }
  const loaded = loadAndCompact(profileId);
  return {
    history: loaded.history,
    seriesProgress: loaded.series,
    tombstones: loadTombstones(profileId),
  };
}

export function writeProfileWatchSnapshot(profileId: string, snapshot: ProfileWatchSnapshot): void {
  const compacted = compactWatchData(
    snapshot.history || [],
    sanitizeSeriesProgressList(snapshot.seriesProgress || []),
  );
  try {
    localStorage.setItem(profileStorageKey(HISTORY_KEY, profileId), JSON.stringify(compacted.history));
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(profileStorageKey(SERIES_PROGRESS_KEY, profileId), JSON.stringify(compacted.series));
  } catch {
    /* ignore */
  }
  persistTombstones(snapshot.tombstones || {}, profileId);
  if (profileStorageKey(HISTORY_KEY, profileId) === profileStorageKey(HISTORY_KEY)) {
    history.value = compacted.history;
    seriesProgress.value = compacted.series;
  }
}

onBeforeProfileSwitch(() => {
  flushHistoryPersist();
});

onProfileSwitch((newId) => {
  reloadHistoryFromStorage(newId);
});

export function historyKey(sourceId: string, itemId: string): string {
  return `${sourceId}|${itemId}`;
}

export interface ResumeHistoryQuery {
  sourceId?: string;
  wantedId?: string;
  itemId?: string;
  url?: string;
  intentUrl?: string;
  pageUrl?: string;
  cardId?: string;
  kpId?: string;
  seriesTitle?: string;
  name?: string;
}

function extractCardIdFromPageUrl(pageUrl?: string): string | undefined {
  if (!pageUrl) return undefined;
  const m = /^novinki:\/\/item\/[^/]+\/([^?#]+)/i.exec(pageUrl.trim());
  if (!m) return undefined;
  try {
    return decodeURIComponent(m[1]).trim() || undefined;
  } catch {
    return m[1].trim() || undefined;
  }
}

function isSpecificItemId(id?: string): boolean {
  const s = String(id || '').trim();
  if (s.length < 4) return false;
  if (/^sp\.(?:torrent\.local|seedpipe|torrserve):file:\d+$/i.test(s)) return false;
  if (/^file:\d+$/i.test(s)) return false;
  if (/^\d+$/.test(s)) return false;
  return true;
}

function isSameMediaEntry(
  a: { btih?: string; cardId?: string; kpId?: string; title?: string },
  b: { btih?: string; cardId?: string; kpId?: string; title?: string },
): boolean {
  if (a.btih && b.btih && a.btih.toLowerCase() !== b.btih.toLowerCase()) return false;
  if (a.cardId && b.cardId && a.cardId !== b.cardId) return false;
  if (a.kpId && b.kpId && String(a.kpId) !== String(b.kpId)) return false;
  const ta = cleanReleaseTitle(a.title || '');
  const tb = cleanReleaseTitle(b.title || '');
  if (ta && tb && !isGenericWatchTitle(ta) && !isGenericWatchTitle(tb) && !titlesCompatible(ta, tb)) {
    return false;
  }
  return true;
}

function pickBestResumeCandidate(list: HistoryEntry[]): HistoryEntry | undefined {
  if (!list.length) return undefined;
  const ranked = list.slice().sort((a, b) => {
    const aPos = (a.position || 0) > 10 ? 1 : 0;
    const bPos = (b.position || 0) > 10 ? 1 : 0;
    if (bPos !== aPos) return bPos - aPos;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
  return ranked[0];
}

/**
 * Finds the best saved history entry for resuming playback, matching first
 * inside the current source and then across TVs/sources with different random
 * `sourceId`s using specific `itemId`, torrent `btih`, `cardId`, or `kpId`.
 */
export function findResumeHistoryEntry(
  entries: readonly HistoryEntry[],
  query: ResumeHistoryQuery,
): HistoryEntry | undefined {
  if (!entries.length) return undefined;
  const qSource = query.sourceId || '';
  const qWantedId = query.wantedId || '';
  const qItemId = query.itemId || '';
  const qUrl = query.url || '';

  const qBtih =
    extractInfoHash(qUrl) || extractInfoHash(query.intentUrl) || extractInfoHash(query.pageUrl);
  const qCardId = (query.cardId || extractCardIdFromPageUrl(query.pageUrl) || '').trim();
  const qKpId = query.kpId ? String(query.kpId).trim() : '';
  const qTitle = cleanReleaseTitle(query.seriesTitle || query.name || '');
  const qEp = query.name ? parseEpisodeInfo(query.name) : null;
  const hasQueryEp = Boolean(qEp && qEp.episode != null);

  const episodeCompatible = (entry: HistoryEntry): boolean => {
    const eHasEp = entry.episode != null;
    if (hasQueryEp && eHasEp) {
      if (qEp!.season != null && entry.season != null && qEp!.season !== entry.season) return false;
      return qEp!.episode === entry.episode;
    }
    if (hasQueryEp && !eHasEp) return false;
    return true;
  };

  const mediaCompatible = (entry: HistoryEntry): boolean => {
    const eBtih = entry.btih || extractInfoHash(entry.url) || extractInfoHash(entry.list?.pageUrl);
    const eCardId = entry.cardId || entry.list?.cardId;
    const eKpId = entry.kpId || entry.list?.kpId;
    const eTitle = entry.seriesTitle || entry.list?.seriesTitle || entry.list?.pageTitle || entry.name;
    return isSameMediaEntry(
      { btih: qBtih, cardId: qCardId || undefined, kpId: qKpId || undefined, title: qTitle || undefined },
      { btih: eBtih, cardId: eCardId, kpId: eKpId, title: eTitle },
    );
  };

  // Tier 1: exact sourceId + specific (wantedId / itemId) or exact url, guarded by media compatibility.
  if (qSource) {
    const specificWanted1 = isSpecificItemId(qWantedId) ? qWantedId : '';
    const specificItem1 = isSpecificItemId(qItemId) ? qItemId : '';
    if (specificWanted1 || specificItem1) {
      const exactId = entries.filter(
        (e) =>
          e.sourceId === qSource &&
          ((specificWanted1 && e.itemId === specificWanted1) || (specificItem1 && e.itemId === specificItem1)) &&
          (!hasQueryEp || episodeCompatible(e)) &&
          mediaCompatible(e),
      );
      const bestExact = pickBestResumeCandidate(exactId);
      if (bestExact) return bestExact;
    }
    if (qUrl) {
      const exactUrl = entries.filter(
        (e) => e.sourceId === qSource && e.url === qUrl && mediaCompatible(e),
      );
      const bestUrl = pickBestResumeCandidate(exactUrl);
      if (bestUrl) return bestUrl;
    }
  }

  // Tier 2: cross-sourceId by specific itemId (e.g. `rutor:1121527:play`).
  const specificWanted = isSpecificItemId(qWantedId) ? qWantedId : '';
  const specificItem = isSpecificItemId(qItemId) ? qItemId : '';
  if (specificWanted || specificItem) {
    const byItem = entries.filter(
      (e) =>
        ((specificWanted && e.itemId === specificWanted) || (specificItem && e.itemId === specificItem)) &&
        (!hasQueryEp || episodeCompatible(e)),
    );
    const bestItem = pickBestResumeCandidate(byItem);
    if (bestItem) return bestItem;
  }

  // Tier 3: cross-sourceId by torrent info-hash (btih).
  if (qBtih) {
    const btihLow = qBtih.toLowerCase();
    const byBtih = entries.filter((e) => {
      const eBtih = (e.btih || extractInfoHash(e.url) || extractInfoHash(e.list?.pageUrl) || '').toLowerCase();
      if (!eBtih || eBtih !== btihLow) return false;
      if (hasQueryEp) return episodeCompatible(e);
      if (e.episode != null) return false;
      return true;
    });
    const bestBtih = pickBestResumeCandidate(byBtih);
    if (bestBtih) return bestBtih;
  }

  // Tier 4: cross-sourceId by cardId or kpId.
  if (qCardId || qKpId) {
    const byMeta = entries.filter((e) => {
      const cardMatch = Boolean(qCardId && (e.cardId === qCardId || e.list?.cardId === qCardId));
      const kpMatch = Boolean(qKpId && (String(e.kpId || '') === qKpId || String(e.list?.kpId || '') === qKpId));
      if (!cardMatch && !kpMatch) return false;
      if (hasQueryEp) return episodeCompatible(e);
      if (e.episode != null) return false;
      return true;
    });
    const bestMeta = pickBestResumeCandidate(byMeta);
    if (bestMeta) return bestMeta;
  }

  // Tier 5: cross-sourceId / cross-release by compatible series/movie title + episode.
  if (qTitle && !isGenericWatchTitle(qTitle)) {
    const byTitle = entries.filter((e) => {
      const eTitle = cleanReleaseTitle(
        e.seriesTitle || e.list?.seriesTitle || e.list?.pageTitle || e.name || '',
      );
      if (!eTitle || isGenericWatchTitle(eTitle)) return false;
      if (!titlesCompatible(qTitle, eTitle)) return false;
      if (hasQueryEp) return episodeCompatible(e);
      if (e.episode != null) return false;
      return true;
    });
    const bestTitle = pickBestResumeCandidate(byTitle);
    if (bestTitle) return bestTitle;
  }

  return undefined;
}

/**
 * Fallback resume lookup from synced `seriesProgress` when a specific episode
 * has no matching raw history entry (e.g. different torrent release on TV #2).
 */
export function findResumeFromSeriesProgress(
  records: readonly SeriesWatchRecord[],
  query: ResumeHistoryQuery,
): { position: number; duration: number } | undefined {
  if (!records.length) return undefined;
  const qEp = query.name ? parseEpisodeInfo(query.name) : null;
  if (!qEp || qEp.episode == null) return undefined;

  const qBtih = (
    extractInfoHash(query.url) ||
    extractInfoHash(query.intentUrl) ||
    extractInfoHash(query.pageUrl) ||
    ''
  ).toLowerCase();
  const qCardId = (query.cardId || extractCardIdFromPageUrl(query.pageUrl) || '').trim();
  const qKpId = query.kpId ? String(query.kpId).trim() : '';
  const qTitle = cleanReleaseTitle(query.seriesTitle || query.name || '');

  const matches = records.filter((rec) => {
    if ((rec.lastPosition || 0) <= 10) return false;
    if (rec.lastEpisode !== qEp.episode) return false;
    if (qEp.season != null && rec.lastSeason != null && rec.lastSeason !== qEp.season) return false;
    if (qCardId && rec.cardId === qCardId) return true;
    if (qKpId && String(rec.kpId || '') === qKpId) return true;
    if (qBtih && rec.btih && rec.btih.toLowerCase() === qBtih) return true;
    if (qTitle && !isGenericWatchTitle(qTitle) && titlesCompatible(qTitle, rec.title)) return true;
    return false;
  });

  if (!matches.length) return undefined;
  matches.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const best = matches[0];
  return { position: best.lastPosition, duration: best.lastDuration || 0 };
}

export interface RecordPlayMeta {
  /** Identity to file the entry under when a module rewrote the played item
   *  (a torrent stream link keeps the release-file id from the catalog). */
  itemId?: string;
  /** Release/file-list page the item belongs to. */
  list?: PlaybackListContext;
}

function deriveSeriesInfo(
  sourceId: string,
  item: Pick<MediaItem, 'name' | 'group' | 'logo' | 'url'>,
  list?: PlaybackListContext,
): {
  seriesKey: string;
  seriesTitle: string;
  cardId?: string;
  kpId?: string;
  imdbId?: string;
  btih?: string;
  season?: number;
  episode?: number;
  episodeKey?: string;
  totalEpisodes?: number;
} | null {
  const hintTotal = list?.totalEpisodes;
  const parsed = parseEpisodeInfo(item.name, list?.index, hintTotal);
  const hasMultiEpisodes = Boolean(hintTotal && hintTotal > 1);
  if (!parsed && !hasMultiEpisodes) return null;

  const rawTitle = pickBestDisplayTitle(
    list?.seriesTitle,
    list?.pageTitle,
    item.group,
    stripEpisodeSuffix(item.name),
    item.name,
  );
  if (!rawTitle) return null;
  const normalized = normalizeSeriesKey(rawTitle);
  const cardId = list?.cardId;
  const kpId = list?.kpId;
  const imdbId = list?.imdbId;
  const btih = extractInfoHash(item.url) || extractInfoHash(list?.pageUrl);
  const seriesKey = computeStableSeriesKey({
    sourceId,
    name: rawTitle,
    cardId,
    kpId,
    imdbId,
    btih,
    pageUrl: list?.pageUrl,
    normalizedTitle: normalized,
  });

  const ep = parsed?.episode ?? (list?.index != null ? list.index + 1 : 1);
  const season = parsed?.season;
  const episodeKey = parsed?.episodeKey || (season != null ? `s${season}e${ep}` : `e${ep}`);
  const totalEpisodes =
    Math.max(parsed?.totalEpisodes || 0, hintTotal || 0) || undefined;

  return {
    seriesKey,
    seriesTitle: rawTitle,
    cardId,
    kpId,
    imdbId,
    btih,
    season,
    episode: ep,
    episodeKey,
    totalEpisodes,
  };
}

function upsertSeriesRecord(
  entry: HistoryEntry,
  markWatched: boolean,
  persistImmediately: boolean,
): void {
  if (!entry.seriesKey) return;
  const list = seriesProgress.value;
  const epKey =
    entry.season != null && entry.episode != null
      ? `s${entry.season}e${entry.episode}`
      : entry.episode != null
        ? `e${entry.episode}`
        : `item:${entry.itemId}`;

  const curNum = entry.episode != null ? episodeOrdinal({ season: entry.season, episode: entry.episode }) : 0;
  const btih = entry.btih || extractInfoHash(entry.url) || extractInfoHash(entry.list?.pageUrl);
  const candidateTitle = cleanReleaseTitle(entry.seriesTitle || '') || cleanReleaseTitle(stripEpisodeSuffix(entry.name)) || entry.name;

  const probe: SeriesWatchRecord = {
    seriesKey: entry.seriesKey,
    ...(entry.cardId ? { cardId: entry.cardId } : {}),
    ...(entry.kpId ? { kpId: entry.kpId } : {}),
    ...(entry.imdbId ? { imdbId: entry.imdbId } : {}),
    ...(btih ? { btih } : {}),
    title: candidateTitle,
    sourceId: entry.sourceId,
    lastPosition: entry.position,
    lastDuration: entry.duration,
    watchedEpisodes: [],
    knownLatestNum: 0,
    updatedAt: entry.updatedAt,
  };

  const matched = list.filter((rec) => recordsShareIdentity(rec, probe));
  const unmatched = list.filter((rec) => !recordsShareIdentity(rec, probe));

  // Merge all matched legacy/duplicate records together first.
  let mergedPrev: SeriesWatchRecord | undefined;
  for (const rec of matched) {
    mergedPrev = mergedPrev ? mergeTwoSeriesRecords(mergedPrev, rec) : rec;
  }

  const watchedSet = new Set(mergedPrev?.watchedEpisodes || []);
  if (markWatched) watchedSet.add(epKey);

  const prevKnownLatest = mergedPrev?.knownLatestNum || 0;
  const knownLatestNum = Math.max(prevKnownLatest, curNum, entry.list?.catalogLatestNum || 0);
  const totalEpisodes =
    Math.max(mergedPrev?.totalEpisodes || 0, entry.totalEpisodes || 0, watchedSet.size) || undefined;

  const cardId = entry.cardId || mergedPrev?.cardId;
  const kpId = entry.kpId || mergedPrev?.kpId;
  const imdbId = entry.imdbId || mergedPrev?.imdbId;
  const finalBtih = btih || mergedPrev?.btih;
  const pageUrl =
    (entry.list?.pageUrl && !/^module-items:\/\//i.test(entry.list.pageUrl) ? entry.list.pageUrl : undefined) ||
    mergedPrev?.pageUrl ||
    entry.list?.pageUrl;
  const bestTitle =
    pickBestDisplayTitle(entry.seriesTitle, mergedPrev?.title, stripEpisodeSuffix(entry.name), entry.name) ||
    entry.name;
  const canonicalSeriesKey = computeStableSeriesKey({
    sourceId: entry.sourceId,
    name: bestTitle,
    cardId,
    kpId,
    imdbId,
    btih: finalBtih,
    pageUrl,
    normalizedTitle: normalizeSeriesKey(bestTitle),
  });

  const next: SeriesWatchRecord = {
    seriesKey: canonicalSeriesKey,
    ...(cardId ? { cardId } : {}),
    ...(kpId ? { kpId } : {}),
    ...(imdbId ? { imdbId } : {}),
    ...(finalBtih ? { btih: finalBtih } : {}),
    title: bestTitle,
    logo: entry.list?.poster || entry.logo || mergedPrev?.logo,
    sourceId: entry.sourceId,
    ...(pageUrl ? { pageUrl } : {}),
    lastEntryKey: entry.key,
    lastItemUrl: entry.url,
    lastItemName: entry.name,
    lastPosition: entry.position,
    lastDuration: entry.duration,
    watchedEpisodes: Array.from(watchedSet),
    lastSeason: entry.season ?? mergedPrev?.lastSeason,
    lastEpisode: entry.episode ?? mergedPrev?.lastEpisode,
    totalEpisodes,
    knownLatestNum,
    syncVer: mergedPrev?.syncVer ?? CATALOG_SYNC_VERSION,
    updatedAt: entry.updatedAt,
  };

  // Clear "new episode" badge once the user opens or watches an episode >= prevKnownLatest
  // or covering the badge label itself.
  const prevBadge = mergedPrev?.newEpisodeLabel;
  if (prevBadge && curNum < prevKnownLatest && !isBadgeCoveredByRecord(prevBadge, next)) {
    next.newEpisodeLabel = prevBadge;
  }

  seriesProgress.value = [next, ...unmatched].slice(0, MAX_SERIES_RECORDS);
  if (persistImmediately) writeNow();
  else schedulePersist();
}

export function recordPlay(sourceId: string, item: MediaItem, meta?: RecordPlayMeta): HistoryEntry {
  const btih = extractInfoHash(item.url) || extractInfoHash(meta?.list?.pageUrl);
  const preliminaryDerived = deriveSeriesInfo(sourceId, item, meta?.list);
  let itemId = meta?.itemId || item.id;
  // Stabilize generic torrent file ids (`sp.torrent.local:file:0`, etc.) and
  // volatile 8-hex stream-hash ids so different torrents never collide on the
  // same `sourceId|sp.torrent.local:file:N` key.
  if (!isSpecificItemId(itemId) || (!meta?.itemId && VOLATILE_HASH_ID_RE.test(item.id))) {
    const scopePrefix =
      btih ||
      (meta?.list?.cardId ? `card:${meta.list.cardId}` : '') ||
      (meta?.list?.kpId ? `kp:${meta.list.kpId}` : '');
    if (scopePrefix) {
      itemId = preliminaryDerived?.episodeKey
        ? `${scopePrefix}:${preliminaryDerived.episodeKey}`
        : `${scopePrefix}:${itemId}`;
    }
  }
  const key = historyKey(sourceId, itemId);
  const rawExisting = history.value.find((entry) => entry.key === key);
  const list = meta?.list ?? rawExisting?.list;
  const derived = deriveSeriesInfo(sourceId, item, list);
  const existing =
    rawExisting &&
    isSameMediaEntry(
      {
        btih,
        cardId: derived?.cardId ?? meta?.list?.cardId,
        kpId: derived?.kpId ?? meta?.list?.kpId,
        title: derived?.seriesTitle || meta?.list?.seriesTitle || meta?.list?.pageTitle || item.name,
      },
      {
        btih: rawExisting.btih || extractInfoHash(rawExisting.url) || extractInfoHash(rawExisting.list?.pageUrl),
        cardId: rawExisting.cardId || rawExisting.list?.cardId,
        kpId: rawExisting.kpId || rawExisting.list?.kpId,
        title: rawExisting.seriesTitle || rawExisting.list?.seriesTitle || rawExisting.list?.pageTitle || rawExisting.name,
      },
    )
      ? rawExisting
      : undefined;

  const movieDisplayTitle = !derived
    ? pickBestDisplayTitle(list?.seriesTitle, list?.pageTitle, existing?.seriesTitle) || undefined
    : undefined;

  const entry: HistoryEntry = {
    key,
    sourceId,
    itemId,
    name: item.name,
    url: item.url,
    logo: list?.poster || item.logo || existing?.logo,
    group: item.group,
    kind: item.kind,
    position: existing?.position ?? 0,
    duration: item.duration ?? existing?.duration ?? 0,
    updatedAt: Date.now(),
    ...(list ? { list } : {}),
    ...(btih || existing?.btih ? { btih: btih || existing?.btih } : {}),
    ...(derived
      ? {
          cardId: derived.cardId ?? list?.cardId ?? existing?.cardId,
          kpId: derived.kpId ?? list?.kpId ?? existing?.kpId,
          imdbId: derived.imdbId ?? list?.imdbId ?? existing?.imdbId,
          seriesKey: derived.seriesKey,
          seriesTitle: derived.seriesTitle,
          season: derived.season,
          episode: derived.episode,
          totalEpisodes: derived.totalEpisodes,
          watched: existing?.watched,
        }
      : {
          cardId: list?.cardId ?? existing?.cardId,
          kpId: list?.kpId ?? existing?.kpId,
          imdbId: list?.imdbId ?? existing?.imdbId,
          ...(movieDisplayTitle ? { seriesTitle: movieDisplayTitle } : {}),
          ...(existing?.watched ? { watched: true } : {}),
        }),
  };

  // Clear watch tombstone when user plays this item again.
  const tombs = loadTombstones();
  const cid = canonicalWatchId({
    kpId: entry.kpId,
    imdbId: entry.imdbId,
    cardId: entry.cardId,
    url: entry.url,
    pageUrl: entry.list?.pageUrl,
    title: entry.seriesTitle || entry.name,
    sourceId: entry.sourceId,
    itemId: entry.itemId,
  });
  let tombChanged = false;
  if (key in tombs) { delete tombs[key]; tombChanged = true; }
  if (cid && cid in tombs) { delete tombs[cid]; tombChanged = true; }
  if (entry.seriesKey && entry.seriesKey in tombs) { delete tombs[entry.seriesKey]; tombChanged = true; }
  if (tombChanged) persistTombstones(tombs);

  markSyncDirty();
  history.value = [entry, ...history.value.filter((item2) => item2.key !== key)].slice(0, MAX_ENTRIES);
  if (entry.seriesKey) {
    upsertSeriesRecord(entry, Boolean(entry.watched), true);
  } else {
    writeNow();
  }
  return entry;
}

export function updatePosition(key: string, position: number, duration: number, persistNow = true, restart = false): void {
  const found = history.value.find((entry) => entry.key === key);
  if (!found) return;
  const now = Date.now();
  let rounded = Math.max(0, position);
  let nextWatched = found.watched;
  let restartAt = found.restartAt;
  if (restart) {
    restartAt = now;
    nextWatched = undefined;
  } else if (found.position > rounded) {
    // Concurrent viewing / power-off: a smaller position must not roll progress back.
    rounded = found.position;
  }
  const nextDuration = Math.max(duration || 0, found.duration || 0);
  if (!restart && Math.abs(found.position - rounded) < 2 && Math.abs(found.duration - nextDuration) < 2) return;
  const reachedEnd = nextDuration > 10 && rounded / nextDuration >= 0.85;
  const updated: HistoryEntry = {
    ...found,
    position: rounded,
    duration: nextDuration,
    updatedAt: now,
    restartAt,
    watched: nextWatched,
    ...(reachedEnd && !restart ? { watched: true } : {}),
  };
  history.value = history.value.map((entry) => (entry.key === key ? updated : entry));
  markSyncDirty();
  if (updated.seriesKey) {
    upsertSeriesRecord(updated, Boolean(updated.watched), persistNow);
  } else if (persistNow) {
    writeNow();
  } else {
    schedulePersist();
  }
}

export function markEntryWatched(key: string): void {
  const found = history.value.find((entry) => entry.key === key);
  if (!found) return;
  markSyncDirty();
  const updated: HistoryEntry = { ...found, watched: true, updatedAt: Date.now() };
  history.value = history.value.map((entry) => (entry.key === key ? updated : entry));
  if (updated.seriesKey) {
    upsertSeriesRecord(updated, true, true);
  } else {
    writeNow();
  }
}

export function clearHistory(): void {
  markSyncDirty();
  const tombs = loadTombstones();
  const now = Date.now();
  for (const e of history.value) {
    tombs[e.key] = now;
    const cid = canonicalWatchId({
      kpId: e.kpId,
      imdbId: e.imdbId,
      cardId: e.cardId,
      url: e.url,
      pageUrl: e.list?.pageUrl,
      title: e.seriesTitle || e.name,
      sourceId: e.sourceId,
      itemId: e.itemId,
    });
    if (cid) tombs[cid] = now;
    if (e.cardId) tombs[`card:${e.cardId}`] = now;
    if (e.kpId) tombs[`kp:${e.kpId}`] = now;
  }
  for (const r of seriesProgress.value) {
    tombs[r.seriesKey] = now;
    const cid = canonicalWatchId({
      kpId: r.kpId,
      imdbId: r.imdbId,
      cardId: r.cardId,
      url: r.lastItemUrl,
      pageUrl: r.pageUrl,
      title: r.title,
      sourceId: r.sourceId,
      itemId: r.seriesKey,
    });
    if (cid) tombs[cid] = now;
    if (r.cardId) tombs[`card:${r.cardId}`] = now;
    if (r.kpId) tombs[`kp:${r.kpId}`] = now;
  }
  if (Object.keys(tombs).length) persistTombstones(tombs);
  history.value = [];
  seriesProgress.value = [];
  writeNow();
}

export function removeHistory(key: string): void {
  markSyncDirty();
  const target = history.value.find((entry) => entry.key === key);
  const tombs = loadTombstones();
  const now = Date.now();
  tombs[key] = now;
  if (target) {
    const cid = canonicalWatchId({
      kpId: target.kpId,
      imdbId: target.imdbId,
      cardId: target.cardId,
      url: target.url,
      pageUrl: target.list?.pageUrl,
      title: target.seriesTitle || target.name,
      sourceId: target.sourceId,
      itemId: target.itemId,
    });
    if (cid) tombs[cid] = now;
  }
  persistTombstones(tombs);
  history.value = history.value.filter((entry) => entry.key !== key);
  if (target?.seriesKey) {
    const remainingForSeries = history.value.some((entry) => entry.seriesKey === target.seriesKey);
    if (!remainingForSeries) {
      tombs[target.seriesKey] = now;
      persistTombstones(tombs);
      seriesProgress.value = seriesProgress.value.filter((rec) => rec.seriesKey !== target.seriesKey);
    }
  }
  writeNow();
}

export function removeWatchedShowcaseItem(item: WatchedShowcaseItem): void {
  const tombs = loadTombstones();
  const now = Date.now();
  if (item.series) {
    tombs[item.series.seriesKey] = now;
    if (item.series.cardId) tombs[`card:${item.series.cardId}`] = now;
    if (item.series.kpId) tombs[`kp:${item.series.kpId}`] = now;
    seriesProgress.value = seriesProgress.value.filter(
      (rec) => !recordsShareIdentity(rec, item.series!),
    );
    history.value = history.value.filter((entry) => {
      if (item.series!.seriesKey && entry.seriesKey === item.series!.seriesKey) {
        tombs[entry.key] = now;
        return false;
      }
      if (item.series!.cardId && entry.cardId === item.series!.cardId) {
        tombs[entry.key] = now;
        return false;
      }
      return true;
    });
  } else if (item.entry) {
    tombs[item.entry.key] = now;
    if (item.cardId) tombs[`card:${item.cardId}`] = now;
    if (item.entry.kpId) tombs[`kp:${item.entry.kpId}`] = now;
    const cid = canonicalWatchId({
      title: item.entry.seriesTitle || item.entry.name,
      kpId: item.entry.kpId,
      imdbId: item.entry.imdbId,
      cardId: item.entry.cardId || item.cardId,
      url: item.entry.url,
      pageUrl: item.entry.list?.pageUrl,
    });
    if (cid) tombs[cid] = now;
    history.value = history.value.filter((entry) => entry.key !== item.entry!.key);
  }
  persistTombstones(tombs);
  markSyncDirty();
  writeNow();
}

export interface CatalogSeriesMeta {
  id: string;
  kind?: string;
  title: string;
  origTitle?: string;
  kpId?: string;
  imdbId?: string;
  badge?: string;
  poster?: string;
  lastSeason?: number;
  lastEpisode?: number;
  totalEpisodes?: number;
}

function findCatalogMatch(
  title: string,
  cardId: string | undefined,
  kpId: string | undefined,
  imdbId: string | undefined,
  byCardId: Map<string, CatalogSeriesMeta>,
  byKpId: Map<string, CatalogSeriesMeta>,
  byImdbId: Map<string, CatalogSeriesMeta>,
  byTitle: Map<string, CatalogSeriesMeta>,
  byTranslit: Map<string, CatalogSeriesMeta>,
): CatalogSeriesMeta | undefined {
  if (cardId && byCardId.has(cardId)) return byCardId.get(cardId);
  if (kpId && byKpId.has(String(kpId))) return byKpId.get(String(kpId));
  if (imdbId && byImdbId.has(imdbId.toLowerCase())) return byImdbId.get(imdbId.toLowerCase());
  const cleaned = cleanReleaseTitle(title);
  const norm = normalizeSeriesKey(cleaned);
  if (norm && byTitle.has(norm)) return byTitle.get(norm);
  const latNorm = normalizeTranslitCandidate(cleaned);
  if (latNorm && latNorm.length >= 3 && byTranslit.has(latNorm)) return byTranslit.get(latNorm);
  return undefined;
}

/**
 * Compares saved series progress against catalog items from the server,
 * upgrades Latin release titles using `origTitle` / Russian transliteration,
 * backfills missing posters/IDs, and sets `newEpisodeLabel` when a newer
 * episode appears.
 */
export function syncSeriesCatalogUpdates(catalogItems: CatalogSeriesMeta[]): boolean {
  if (!catalogItems.length || (!seriesProgress.value.length && !history.value.length)) return false;

  const byCardId = new Map<string, CatalogSeriesMeta>();
  const byKpId = new Map<string, CatalogSeriesMeta>();
  const byImdbId = new Map<string, CatalogSeriesMeta>();
  const byTitle = new Map<string, CatalogSeriesMeta>();
  const byTranslit = new Map<string, CatalogSeriesMeta>();

  const allByCardId = new Map<string, CatalogSeriesMeta>();
  const allByKpId = new Map<string, CatalogSeriesMeta>();
  const allByImdbId = new Map<string, CatalogSeriesMeta>();
  const allByTitle = new Map<string, CatalogSeriesMeta>();
  const allByTranslit = new Map<string, CatalogSeriesMeta>();

  const indexInto = (
    item: CatalogSeriesMeta,
    mCard: Map<string, CatalogSeriesMeta>,
    mKp: Map<string, CatalogSeriesMeta>,
    mImdb: Map<string, CatalogSeriesMeta>,
    mTitle: Map<string, CatalogSeriesMeta>,
    mTrans: Map<string, CatalogSeriesMeta>,
  ): void => {
    mCard.set(item.id, item);
    if (item.kpId) mKp.set(String(item.kpId), item);
    if (item.imdbId) mImdb.set(item.imdbId.toLowerCase(), item);
    const norm = normalizeSeriesKey(item.title);
    if (norm && !mTitle.has(norm)) mTitle.set(norm, item);
    if (item.origTitle) {
      const origNorm = normalizeSeriesKey(item.origTitle);
      if (origNorm && !mTitle.has(origNorm)) mTitle.set(origNorm, item);
      const origTrans = normalizeTranslitCandidate(item.origTitle);
      if (origTrans && origTrans.length >= 3 && !mTrans.has(origTrans)) mTrans.set(origTrans, item);
    }
    for (const tk of transliterateRuToLatKeys(item.title)) {
      const nt = normalizeTranslitCandidate(tk);
      if (nt && nt.length >= 3 && !mTrans.has(nt)) mTrans.set(nt, item);
    }
  };

  for (const item of catalogItems) {
    indexInto(item, allByCardId, allByKpId, allByImdbId, allByTitle, allByTranslit);
    if (item.kind && item.kind !== 'series' && item.kind !== 'tvshow') continue;
    indexInto(item, byCardId, byKpId, byImdbId, byTitle, byTranslit);
  }

  let changedSeries = false;
  const next = seriesProgress.value.map((origRec) => {
    let rec = origRec;
    let repairedMismatch = false;
    const idMatch =
      (rec.cardId ? byCardId.get(rec.cardId) : undefined) ||
      (rec.kpId ? byKpId.get(String(rec.kpId)) : undefined);
    if (idMatch && !titlesCompatible(rec.title, idMatch.title) && !titlesCompatible(rec.title, idMatch.origTitle)) {
      repairedMismatch = true;
      changedSeries = true;
      rec = {
        ...rec,
        cardId: undefined,
        kpId: undefined,
        logo: undefined,
        newEpisodeLabel: undefined,
        knownLatestNum: rec.lastEpisode ? episodeOrdinal({ season: rec.lastSeason, episode: rec.lastEpisode }) : 0,
      };
    }

    const match = findCatalogMatch(
      rec.title,
      rec.cardId,
      rec.kpId,
      rec.imdbId,
      byCardId,
      byKpId,
      byImdbId,
      byTitle,
      byTranslit,
    );
    if (!match) return rec;

    const parsedBadge = match.badge ? parseEpisodeInfo(match.badge) : null;
    const latestSeason = match.lastSeason ?? parsedBadge?.season;
    const latestEp = match.lastEpisode ?? parsedBadge?.episode;
    const totalEpisodes =
      Math.max(
        repairedMismatch ? 0 : (rec.totalEpisodes || 0),
        match.totalEpisodes || 0,
        parsedBadge?.totalEpisodes || 0,
        rec.watchedEpisodes.length,
      ) || undefined;
    const nextCardId = rec.cardId || match.id;
    const nextKpId = rec.kpId || match.kpId;
    const nextImdbId = rec.imdbId || match.imdbId;
    const nextLogo = rec.logo || match.poster;
    const nextTitle = pickBestDisplayTitle(rec.title, match.title) || rec.title;
    const catalogNum = latestEp ? episodeOrdinal({ season: latestSeason, episode: latestEp }) : 0;

    if ((rec.syncVer || 0) < CATALOG_SYNC_VERSION) {
      changedSeries = true;
      return {
        ...rec,
        title: nextTitle,
        cardId: nextCardId,
        kpId: nextKpId,
        ...(nextImdbId ? { imdbId: nextImdbId } : {}),
        logo: nextLogo,
        totalEpisodes,
        knownLatestNum: Math.max(rec.knownLatestNum || 0, catalogNum),
        newEpisodeLabel: undefined,
        syncVer: CATALOG_SYNC_VERSION,
      };
    }

    const metaBackfillNeeded =
      repairedMismatch ||
      nextTitle !== rec.title ||
      nextCardId !== rec.cardId ||
      nextKpId !== rec.kpId ||
      nextImdbId !== rec.imdbId ||
      nextLogo !== rec.logo ||
      totalEpisodes !== rec.totalEpisodes;

    const maxCatalogSeason = latestSeason ?? (match.lastSeason || undefined);
    const parsedNewBadge = rec.newEpisodeLabel ? parseEpisodeInfo(rec.newEpisodeLabel) : null;
    const badgeAlreadyCovered = isBadgeCoveredByRecord(rec.newEpisodeLabel, rec);
    let clearedInvalidBadge = false;
    if (
      rec.newEpisodeLabel &&
      parsedNewBadge &&
      (badgeAlreadyCovered ||
        (maxCatalogSeason != null && parsedNewBadge.season != null && parsedNewBadge.season > maxCatalogSeason) ||
        (latestEp != null && episodeOrdinal(parsedNewBadge) > episodeOrdinal({ season: latestSeason, episode: latestEp })))
    ) {
      clearedInvalidBadge = true;
      rec = {
        ...rec,
        newEpisodeLabel: undefined,
        knownLatestNum: catalogNum ? Math.max(rec.knownLatestNum || 0, catalogNum) : rec.knownLatestNum,
      };
    }

    if (!latestEp) {
      if (metaBackfillNeeded || clearedInvalidBadge) {
        changedSeries = true;
        return {
          ...rec,
          title: nextTitle,
          cardId: nextCardId,
          kpId: nextKpId,
          ...(nextImdbId ? { imdbId: nextImdbId } : {}),
          logo: nextLogo,
          totalEpisodes,
        };
      }
      return rec;
    }

    const alreadyWatched = isBadgeCoveredByRecord(formatEpisodeBadge(latestSeason, latestEp) || String(latestEp), rec);
    const sameOrHigherInUserView = Boolean(
      rec.lastEpisode != null &&
        rec.lastEpisode >= latestEp &&
        (rec.lastSeason == null || latestSeason == null || rec.lastSeason === latestSeason),
    );

    if (catalogNum > rec.knownLatestNum && !alreadyWatched && !sameOrHigherInUserView) {
      changedSeries = true;
      const label = formatEpisodeBadge(latestSeason, latestEp) || String(latestEp);
      return {
        ...rec,
        title: nextTitle,
        cardId: nextCardId,
        kpId: nextKpId,
        ...(nextImdbId ? { imdbId: nextImdbId } : {}),
        logo: nextLogo,
        totalEpisodes,
        knownLatestNum: catalogNum,
        newEpisodeLabel: label,
      };
    }

    const nextKnownLatest = sameOrHigherInUserView ? Math.max(rec.knownLatestNum, catalogNum) : rec.knownLatestNum;
    if (metaBackfillNeeded || clearedInvalidBadge || nextKnownLatest !== rec.knownLatestNum) {
      changedSeries = true;
      return {
        ...rec,
        title: nextTitle,
        cardId: nextCardId,
        kpId: nextKpId,
        ...(nextImdbId ? { imdbId: nextImdbId } : {}),
        logo: nextLogo,
        totalEpisodes,
        knownLatestNum: nextKnownLatest,
      };
    }
    return rec;
  });

  let changedHistory = false;
  const nextHistory = history.value.map((origEntry) => {
    let entry = origEntry;
    const entryTitle = entry.seriesTitle || entry.list?.seriesTitle || entry.name;
    const idMatch =
      (entry.cardId ? allByCardId.get(entry.cardId) : undefined) ||
      (entry.kpId ? allByKpId.get(String(entry.kpId)) : undefined);
    if (idMatch && !titlesCompatible(entryTitle, idMatch.title) && !titlesCompatible(entryTitle, idMatch.origTitle)) {
      changedHistory = true;
      entry = {
        ...entry,
        cardId: undefined,
        kpId: undefined,
        logo: undefined,
        ...(entry.list ? { list: { ...entry.list, cardId: undefined, kpId: undefined, poster: undefined } } : {}),
      };
    }
    const match = findCatalogMatch(
      entryTitle,
      entry.cardId || entry.list?.cardId,
      entry.kpId || entry.list?.kpId,
      entry.imdbId || entry.list?.imdbId,
      allByCardId,
      allByKpId,
      allByImdbId,
      allByTitle,
      allByTranslit,
    );
    if (!match) return entry;
    const nextLogo = entry.logo || match.poster;
    const nextCardId = entry.cardId || match.id;
    const nextKpId = entry.kpId || match.kpId;
    const nextImdbId = entry.imdbId || match.imdbId;
    const upgradedSeriesTitle = pickBestDisplayTitle(entry.seriesTitle, match.title) || entry.seriesTitle;
    if (
      nextLogo === entry.logo &&
      nextCardId === entry.cardId &&
      nextKpId === entry.kpId &&
      nextImdbId === entry.imdbId &&
      upgradedSeriesTitle === entry.seriesTitle
    ) {
      return entry;
    }
    changedHistory = true;
    return {
      ...entry,
      logo: nextLogo,
      cardId: nextCardId,
      kpId: nextKpId,
      ...(nextImdbId ? { imdbId: nextImdbId } : {}),
      ...(upgradedSeriesTitle ? { seriesTitle: upgradedSeriesTitle } : {}),
    };
  });

  if (changedSeries || changedHistory) {
    // Re-compact in case newly backfilled cardIds / Russian titles now unite duplicates!
    const compacted = compactWatchData(changedHistory ? nextHistory : history.value, changedSeries ? next : seriesProgress.value);
    history.value = compacted.history;
    seriesProgress.value = compacted.series;
    writeNow();
    return true;
  }
  return false;
}

export interface WatchedShowcaseItem {
  id: string;
  kind: 'series' | 'movie';
  title: string;
  logo?: string;
  progress: number;
  progressText?: string;
  newEpisodeLabel?: string;
  updatedAt: number;
  cardId?: string;
  kpId?: string;
  btih?: string;
  sourceId: string;
  pageUrl?: string;
  entry?: HistoryEntry;
  series?: SeriesWatchRecord;
}

export const watchedShowcaseEntries = computed<WatchedShowcaseItem[]>(() => {
  const candidates: WatchedShowcaseItem[] = [];
  const coveredSeries = new Set<string>();
  const coveredCardIds = new Set<string>();
  const historyByKey = new Map(history.value.map((e) => [e.key, e]));

  for (const rec of seriesProgress.value) {
    coveredSeries.add(rec.seriesKey);
    if (rec.cardId) coveredCardIds.add(rec.cardId);
    const linkedEntry = rec.lastEntryKey ? historyByKey.get(rec.lastEntryKey) : undefined;
    const total = rec.totalEpisodes || 0;
    const watchedCount = rec.watchedEpisodes.length;
    let progress = 0;
    let progressText: string | undefined;
    if (total > 0) {
      const fractional =
        !linkedEntry?.watched && rec.lastDuration > 0 && watchedCount < total
          ? Math.min(0.84, Math.max(0, rec.lastPosition / rec.lastDuration))
          : 0;
      progress = Math.min(1, (watchedCount + fractional) / total);
      progressText = `${watchedCount}/${total}`;
    } else if (rec.lastDuration > 0) {
      progress = Math.min(1, rec.lastPosition / rec.lastDuration);
    }
    const cleanBadge =
      rec.newEpisodeLabel && !isBadgeCoveredByRecord(rec.newEpisodeLabel, rec)
        ? rec.newEpisodeLabel
        : undefined;
    candidates.push({
      id: `series:${rec.seriesKey}`,
      kind: 'series',
      title: cleanReleaseTitle(rec.title) || rec.title,
      logo: rec.logo || linkedEntry?.logo,
      progress,
      progressText,
      newEpisodeLabel: cleanBadge,
      updatedAt: rec.updatedAt,
      cardId: rec.cardId,
      kpId: rec.kpId,
      btih: rec.btih,
      sourceId: rec.sourceId,
      pageUrl: rec.pageUrl,
      entry: linkedEntry,
      series: rec,
    });
  }

  for (const entry of history.value) {
    if (entry.kind === 'page' || entry.kind === 'live') continue;
    if (entry.seriesKey && coveredSeries.has(entry.seriesKey)) continue;
    if (entry.cardId && coveredCardIds.has(entry.cardId)) continue;
    if (entry.position <= 5 && !entry.watched) continue;
    const progress =
      entry.watched ? 1 : entry.duration > 0 ? Math.min(1, Math.max(0, entry.position / entry.duration)) : 0;
    const displayTitle =
      pickBestDisplayTitle(entry.seriesTitle, entry.list?.seriesTitle, entry.list?.pageTitle, entry.name) ||
      cleanReleaseTitle(entry.name) ||
      entry.name;
    candidates.push({
      id: `movie:${entry.key}`,
      kind: 'movie',
      title: displayTitle,
      logo: entry.list?.poster || entry.logo,
      progress,
      updatedAt: entry.updatedAt,
      cardId: entry.cardId,
      kpId: entry.kpId,
      btih: entry.btih || extractInfoHash(entry.url) || extractInfoHash(entry.list?.pageUrl),
      sourceId: entry.sourceId,
      pageUrl: entry.list?.pageUrl,
      entry,
    });
  }

  // Deduplicate/merge BEFORE sorting so a stale zombie record with an old
  // `newEpisodeLabel` can NEVER eclipse a newer watched record for the same show!
  const merged: WatchedShowcaseItem[] = [];
  for (const item of candidates) {
    const tKey = normalizeSeriesKey(cleanReleaseTitle(item.title));
    const idx = merged.findIndex((existing) => {
      if (item.cardId && existing.cardId && item.cardId === existing.cardId) return true;
      if (item.kpId && existing.kpId && String(item.kpId) === String(existing.kpId)) return true;
      if (item.btih && existing.btih && item.btih === existing.btih) return true;
      if (item.cardId && existing.cardId && item.cardId !== existing.cardId) return false;
      if (item.kpId && existing.kpId && String(item.kpId) !== String(existing.kpId)) return false;
      const eKey = normalizeSeriesKey(cleanReleaseTitle(existing.title));
      return Boolean(tKey && eKey && !isGenericWatchTitle(tKey) && tKey === eKey);
    });
    if (idx < 0) {
      merged.push(item);
      continue;
    }
    const prev = merged[idx];
    const newer = item.updatedAt >= prev.updatedAt ? item : prev;
    const older = newer === item ? prev : item;
    merged[idx] = {
      ...newer,
      title: pickBestDisplayTitle(newer.title, older.title) || newer.title,
      logo: newer.logo || older.logo,
      cardId: newer.cardId || older.cardId,
      kpId: newer.kpId || older.kpId,
      btih: newer.btih || older.btih,
      // Only keep a badge from the newer item (or if older's series was merged and still uncovered).
      newEpisodeLabel: newer.newEpisodeLabel,
    };
  }

  // Series with new episodes always come first; then sort by recency.
  merged.sort((a, b) => {
    const aNew = a.newEpisodeLabel ? 1 : 0;
    const bNew = b.newEpisodeLabel ? 1 : 0;
    if (aNew !== bNew) return bNew - aNew;
    return b.updatedAt - a.updatedAt;
  });

  return merged.slice(0, 24);
});
