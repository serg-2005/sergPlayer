import { computed, signal } from '@preact/signals';
import {
  episodeOrdinal,
  formatEpisodeBadge,
  normalizeSeriesKey,
  parseEpisodeInfo,
} from '../core/episode-parse';
import type { HistoryEntry, MediaItem, PlaybackListContext, SeriesWatchRecord } from '../data/models';

const HISTORY_KEY = 'asp4.history.v1';
const SERIES_PROGRESS_KEY = 'asp4.seriesProgress.v1';
const CATALOG_SYNC_VERSION = 2;
const MAX_ENTRIES = 100;
const MAX_SERIES_RECORDS = 60;
const PERSIST_DEBOUNCE_MS = 10_000;
const GENERIC_WATCH_TITLE_RE = /^(torrent|торрент|смотреть|watch|file|файл|stream|поток|video|видео)$/i;

export function isGenericWatchTitle(value?: string): boolean {
  const trimmed = String(value || '').trim();
  return !trimmed || GENERIC_WATCH_TITLE_RE.test(trimmed);
}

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
  const na = normalizeSeriesKey(a || '');
  const nb = normalizeSeriesKey(b || '');
  if (!na || !nb) return true;
  return na === nb || na.includes(nb) || nb.includes(na);
}

export { normalizeSeriesKey };

function load(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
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
      const norm = normalizeSeriesKey(cleaned);
      repaired.push({
        ...rec,
        title: cleaned,
        seriesKey: rec.seriesKey === 'title:torrent' && norm ? `title:${norm}` : rec.seriesKey,
      });
      continue;
    }
    repaired.push(rec);
  }
  return repaired.slice(0, MAX_SERIES_RECORDS);
}

function loadSeriesProgress(): SeriesWatchRecord[] {
  try {
    const raw = localStorage.getItem(SERIES_PROGRESS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return sanitizeSeriesProgressList(parsed);
  } catch {
    return [];
  }
}

export const history = signal<HistoryEntry[]>(load());
export const seriesProgress = signal<SeriesWatchRecord[]>(loadSeriesProgress());

export const continueList = computed(() =>
  history.value
    .filter((entry) => entry.kind !== 'page' && entry.position > 5)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12),
);

let persistTimer: ReturnType<typeof setTimeout> | undefined;
let dirtyHistory = false;
let dirtySeries = false;

function writeNow(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = undefined;
  }
  dirtyHistory = false;
  dirtySeries = false;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value.slice(0, MAX_ENTRIES)));
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(SERIES_PROGRESS_KEY, JSON.stringify(seriesProgress.value.slice(0, MAX_SERIES_RECORDS)));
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

export function historyKey(sourceId: string, itemId: string): string {
  return `${sourceId}|${itemId}`;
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
  item: Pick<MediaItem, 'name' | 'group' | 'logo'>,
  list?: PlaybackListContext,
): {
  seriesKey: string;
  seriesTitle: string;
  cardId?: string;
  kpId?: string;
  season?: number;
  episode?: number;
  episodeKey?: string;
  totalEpisodes?: number;
} | null {
  const hintTotal = list?.totalEpisodes;
  const parsed = parseEpisodeInfo(item.name, list?.index, hintTotal);
  const hasMultiEpisodes = Boolean(hintTotal && hintTotal > 1);
  if (!parsed && !hasMultiEpisodes) return null;

  const rawTitle =
    cleanHistoryTitle(list?.seriesTitle) ||
    cleanHistoryTitle(list?.pageTitle) ||
    cleanHistoryTitle(item.group) ||
    cleanHistoryTitle(stripEpisodeSuffix(item.name)) ||
    cleanHistoryTitle(item.name) ||
    '';
  if (!rawTitle) return null;
  const normalized = normalizeSeriesKey(rawTitle);
  const cardId = list?.cardId;
  const seriesKey = cardId
    ? `card:${cardId}`
    : list?.pageUrl
      ? `page:${list.pageUrl}`
      : normalized && !isGenericWatchTitle(normalized)
        ? `title:${normalized}`
        : `src:${sourceId}:${item.name}`;

  const ep = parsed?.episode ?? (list?.index != null ? list.index + 1 : 1);
  const season = parsed?.season;
  const episodeKey = parsed?.episodeKey || (season != null ? `s${season}e${ep}` : `e${ep}`);
  const totalEpisodes =
    Math.max(parsed?.totalEpisodes || 0, hintTotal || 0) || undefined;

  return {
    seriesKey,
    seriesTitle: rawTitle,
    cardId,
    kpId: list?.kpId,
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
  const existing = list.find((rec) => rec.seriesKey === entry.seriesKey);
  const epKey =
    entry.season != null && entry.episode != null
      ? `s${entry.season}e${entry.episode}`
      : entry.episode != null
        ? `e${entry.episode}`
        : `item:${entry.itemId}`;
  const watchedSet = new Set(existing?.watchedEpisodes || []);
  if (markWatched) watchedSet.add(epKey);

  const curNum = entry.episode != null ? episodeOrdinal({ season: entry.season, episode: entry.episode }) : 0;
  const knownLatestNum = Math.max(existing?.knownLatestNum || 0, curNum, entry.list?.catalogLatestNum || 0);
  const totalEpisodes =
    Math.max(existing?.totalEpisodes || 0, entry.totalEpisodes || 0, watchedSet.size) || undefined;

  // Clear "new episode" badge once the user opens or watches an episode >= knownLatestNum.
  let newEpisodeLabel = existing?.newEpisodeLabel;
  if (newEpisodeLabel && curNum >= (existing?.knownLatestNum || 0)) {
    newEpisodeLabel = undefined;
  }

  const next: SeriesWatchRecord = {
    seriesKey: entry.seriesKey,
    cardId: entry.cardId || existing?.cardId,
    kpId: entry.kpId || existing?.kpId,
    title: cleanHistoryTitle(entry.seriesTitle) || cleanHistoryTitle(existing?.title) || cleanHistoryTitle(stripEpisodeSuffix(entry.name)) || entry.name,
    logo: entry.list?.poster || entry.logo || existing?.logo,
    sourceId: entry.sourceId,
    pageUrl: entry.list?.pageUrl || existing?.pageUrl,
    lastEntryKey: entry.key,
    lastItemUrl: entry.url,
    lastItemName: entry.name,
    lastPosition: entry.position,
    lastDuration: entry.duration,
    watchedEpisodes: Array.from(watchedSet),
    lastSeason: entry.season ?? existing?.lastSeason,
    lastEpisode: entry.episode ?? existing?.lastEpisode,
    totalEpisodes,
    knownLatestNum,
    ...(newEpisodeLabel ? { newEpisodeLabel } : {}),
    syncVer: existing?.syncVer ?? CATALOG_SYNC_VERSION,
    updatedAt: entry.updatedAt,
  };

  seriesProgress.value = [next, ...list.filter((r) => r.seriesKey !== entry.seriesKey)].slice(
    0,
    MAX_SERIES_RECORDS,
  );
  if (persistImmediately) writeNow();
  else schedulePersist();
}

export function recordPlay(sourceId: string, item: MediaItem, meta?: RecordPlayMeta): HistoryEntry {
  const itemId = meta?.itemId || item.id;
  const key = historyKey(sourceId, itemId);
  const existing = history.value.find((entry) => entry.key === key);
  const list = meta?.list ?? existing?.list;
  const derived = deriveSeriesInfo(sourceId, item, list);

  const entry: HistoryEntry = {
    key,
    sourceId,
    itemId,
    name: item.name,
    url: item.url,
    logo: list?.poster || item.logo,
    group: item.group,
    kind: item.kind,
    position: existing?.position ?? 0,
    duration: item.duration ?? existing?.duration ?? 0,
    updatedAt: Date.now(),
    ...(list ? { list } : {}),
    ...(derived
      ? {
          cardId: derived.cardId ?? existing?.cardId,
          kpId: derived.kpId ?? existing?.kpId,
          seriesKey: derived.seriesKey,
          seriesTitle: derived.seriesTitle,
          season: derived.season,
          episode: derived.episode,
          totalEpisodes: derived.totalEpisodes,
          watched: existing?.watched,
        }
      : {}),
  };
  history.value = [entry, ...history.value.filter((item2) => item2.key !== key)].slice(0, MAX_ENTRIES);
  if (entry.seriesKey) {
    upsertSeriesRecord(entry, Boolean(entry.watched), true);
  } else {
    writeNow();
  }
  return entry;
}

export function updatePosition(key: string, position: number, duration: number, persistNow = true): void {
  const found = history.value.find((entry) => entry.key === key);
  if (!found) return;
  const rounded = Math.max(0, position);
  if (Math.abs(found.position - rounded) < 2 && Math.abs(found.duration - duration) < 2) return;
  const reachedEnd = duration > 10 && rounded / duration >= 0.85;
  const updated: HistoryEntry = {
    ...found,
    position: rounded,
    duration,
    updatedAt: Date.now(),
    ...(reachedEnd ? { watched: true } : {}),
  };
  history.value = history.value.map((entry) => (entry.key === key ? updated : entry));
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
  const updated: HistoryEntry = { ...found, watched: true, updatedAt: Date.now() };
  history.value = history.value.map((entry) => (entry.key === key ? updated : entry));
  if (updated.seriesKey) {
    upsertSeriesRecord(updated, true, true);
  } else {
    writeNow();
  }
}

export function clearHistory(): void {
  history.value = [];
  seriesProgress.value = [];
  writeNow();
}

export function removeHistory(key: string): void {
  history.value = history.value.filter((entry) => entry.key !== key);
  writeNow();
}

export interface CatalogSeriesMeta {
  id: string;
  kind?: string;
  title: string;
  kpId?: string;
  badge?: string;
  poster?: string;
  lastSeason?: number;
  lastEpisode?: number;
  totalEpisodes?: number;
}

/**
 * Compares saved series progress against catalog items from the server and
 * sets `newEpisodeLabel` when a newer episode appears.
 */
export function syncSeriesCatalogUpdates(catalogItems: CatalogSeriesMeta[]): boolean {
  if (!catalogItems.length || (!seriesProgress.value.length && !history.value.length)) return false;

  const byCardId = new Map<string, CatalogSeriesMeta>();
  const byKpId = new Map<string, CatalogSeriesMeta>();
  const byTitle = new Map<string, CatalogSeriesMeta>();
  const allByCardId = new Map<string, CatalogSeriesMeta>();
  const allByKpId = new Map<string, CatalogSeriesMeta>();
  const allByTitle = new Map<string, CatalogSeriesMeta>();
  for (const item of catalogItems) {
    allByCardId.set(item.id, item);
    if (item.kpId) allByKpId.set(String(item.kpId), item);
    const allNorm = normalizeSeriesKey(item.title);
    if (allNorm && !allByTitle.has(allNorm)) allByTitle.set(allNorm, item);
    if (item.kind && item.kind !== 'series' && item.kind !== 'tvshow') continue;
    byCardId.set(item.id, item);
    if (item.kpId) byKpId.set(String(item.kpId), item);
    const norm = normalizeSeriesKey(item.title);
    if (norm && !byTitle.has(norm)) byTitle.set(norm, item);
  }

  let changedSeries = false;
  const next = seriesProgress.value.map((origRec) => {
    let rec = origRec;
    let repairedMismatch = false;
    const idMatch =
      (rec.cardId ? byCardId.get(rec.cardId) : undefined) ||
      (rec.kpId ? byKpId.get(String(rec.kpId)) : undefined);
    if (idMatch && !titlesCompatible(rec.title, idMatch.title)) {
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

    const match =
      (rec.cardId ? byCardId.get(rec.cardId) : undefined) ||
      (rec.kpId ? byKpId.get(String(rec.kpId)) : undefined) ||
      byTitle.get(normalizeSeriesKey(rec.title));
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
    const nextLogo = rec.logo || match.poster;
    const catalogNum = latestEp ? episodeOrdinal({ season: latestSeason, episode: latestEp }) : 0;

    // One-time re-baseline for legacy records created before catalogSyncVersion 2:
    // clears accumulated false "new episode" badges and sets knownLatestNum to current catalog state.
    if ((rec.syncVer || 0) < CATALOG_SYNC_VERSION) {
      changedSeries = true;
      return {
        ...rec,
        cardId: nextCardId,
        kpId: nextKpId,
        logo: nextLogo,
        totalEpisodes,
        knownLatestNum: Math.max(rec.knownLatestNum || 0, catalogNum),
        newEpisodeLabel: undefined,
        syncVer: CATALOG_SYNC_VERSION,
      };
    }

    const metaBackfillNeeded =
      repairedMismatch ||
      nextCardId !== rec.cardId ||
      nextKpId !== rec.kpId ||
      nextLogo !== rec.logo ||
      totalEpisodes !== rec.totalEpisodes;

    // Clear stale/impossible "new episode" badge if catalog has no such episode/season
    // or if the user already watched/opened that episode (including seasonless `eN` keys).
    const maxCatalogSeason = latestSeason ?? (match.lastSeason || undefined);
    const parsedNewBadge = rec.newEpisodeLabel ? parseEpisodeInfo(rec.newEpisodeLabel) : null;
    const badgeAlreadyCovered = Boolean(
      parsedNewBadge &&
        (rec.watchedEpisodes.includes(
          parsedNewBadge.season != null ? `s${parsedNewBadge.season}e${parsedNewBadge.episode}` : `e${parsedNewBadge.episode}`,
        ) ||
          (rec.lastSeason == null && rec.watchedEpisodes.includes(`e${parsedNewBadge.episode}`)) ||
          (rec.lastEpisode != null &&
            rec.lastEpisode >= parsedNewBadge.episode &&
            (rec.lastSeason == null || parsedNewBadge.season == null || rec.lastSeason === parsedNewBadge.season))),
    );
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
          cardId: nextCardId,
          kpId: nextKpId,
          logo: nextLogo,
          totalEpisodes,
        };
      }
      return rec;
    }

    const epKey = latestSeason != null ? `s${latestSeason}e${latestEp}` : `e${latestEp}`;
    const alreadyWatched =
      rec.watchedEpisodes.includes(epKey) ||
      (rec.lastSeason == null && rec.watchedEpisodes.includes(`e${latestEp}`));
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
        cardId: nextCardId,
        kpId: nextKpId,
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
        cardId: nextCardId,
        kpId: nextKpId,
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
    if (idMatch && !titlesCompatible(entryTitle, idMatch.title)) {
      changedHistory = true;
      entry = {
        ...entry,
        cardId: undefined,
        kpId: undefined,
        logo: undefined,
        ...(entry.list ? { list: { ...entry.list, cardId: undefined, kpId: undefined, poster: undefined } } : {}),
      };
    }
    if (entry.logo && entry.cardId && entry.kpId) return entry;
    const match =
      (entry.cardId ? allByCardId.get(entry.cardId) : undefined) ||
      (entry.list?.cardId ? allByCardId.get(entry.list.cardId) : undefined) ||
      (entry.kpId ? allByKpId.get(String(entry.kpId)) : undefined) ||
      allByTitle.get(normalizeSeriesKey(entryTitle));
    if (!match) return entry;
    const nextLogo = entry.logo || match.poster;
    const nextCardId = entry.cardId || match.id;
    const nextKpId = entry.kpId || match.kpId;
    if (nextLogo === entry.logo && nextCardId === entry.cardId && nextKpId === entry.kpId) return entry;
    changedHistory = true;
    return {
      ...entry,
      logo: nextLogo,
      cardId: nextCardId,
      kpId: nextKpId,
    };
  });

  if (changedSeries) {
    seriesProgress.value = next;
  }
  if (changedHistory) {
    history.value = nextHistory;
  }
  if (changedSeries || changedHistory) {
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
  sourceId: string;
  pageUrl?: string;
  entry?: HistoryEntry;
  series?: SeriesWatchRecord;
}

export const watchedShowcaseEntries = computed<WatchedShowcaseItem[]>(() => {
  const items: WatchedShowcaseItem[] = [];
  const coveredSeries = new Set<string>();
  const historyByKey = new Map(history.value.map((e) => [e.key, e]));

  for (const rec of seriesProgress.value) {
    coveredSeries.add(rec.seriesKey);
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
    items.push({
      id: `series:${rec.seriesKey}`,
      kind: 'series',
      title: rec.title,
      logo: rec.logo || linkedEntry?.logo,
      progress,
      progressText,
      newEpisodeLabel: rec.newEpisodeLabel,
      updatedAt: rec.updatedAt,
      cardId: rec.cardId,
      sourceId: rec.sourceId,
      pageUrl: rec.pageUrl,
      entry: linkedEntry,
      series: rec,
    });
  }

  for (const entry of history.value) {
    if (entry.kind === 'page' || entry.kind === 'live') continue;
    if (entry.seriesKey && coveredSeries.has(entry.seriesKey)) continue;
    if (entry.position <= 5 && !entry.watched) continue;
    const progress =
      entry.watched ? 1 : entry.duration > 0 ? Math.min(1, Math.max(0, entry.position / entry.duration)) : 0;
    items.push({
      id: `movie:${entry.key}`,
      kind: 'movie',
      title: entry.seriesTitle || entry.name,
      logo: entry.list?.poster || entry.logo,
      progress,
      updatedAt: entry.updatedAt,
      cardId: entry.cardId,
      sourceId: entry.sourceId,
      pageUrl: entry.list?.pageUrl,
      entry,
    });
  }

  // Series with new episodes always come first; then sort by recency.
  items.sort((a, b) => {
    const aNew = a.newEpisodeLabel ? 1 : 0;
    const bNew = b.newEpisodeLabel ? 1 : 0;
    if (aNew !== bNew) return bNew - aNew;
    return b.updatedAt - a.updatedAt;
  });

  const deduped: WatchedShowcaseItem[] = [];
  const seenCardIds = new Set<string>();
  const seenTitleKeys = new Set<string>();
  for (const item of items) {
    const tKey = normalizeSeriesKey(item.title);
    if (item.cardId && seenCardIds.has(item.cardId)) continue;
    if (tKey && !isGenericWatchTitle(tKey) && seenTitleKeys.has(tKey)) continue;
    if (item.cardId) seenCardIds.add(item.cardId);
    if (tKey && !isGenericWatchTitle(tKey)) seenTitleKeys.add(tKey);
    deduped.push(item);
    if (deduped.length >= 24) break;
  }

  return deduped;
});
