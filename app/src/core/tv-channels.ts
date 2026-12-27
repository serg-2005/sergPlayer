import { effect } from '@preact/signals';
import type { FavoriteEntry, HistoryEntry, MediaItem, PlaybackListContext, SeriesWatchRecord } from '../data/models';
import { ensurePlaylist, findItem } from '../store/data';
import { activeFavoriteEntries } from '../store/favorites';
import { cleanHistoryTitle, history, isGenericWatchTitle, seriesProgress } from '../store/history';
import { sources } from '../store/sources';
import { toast } from '../store/ui';
import { formatEpisodeBadge, normalizeSeriesKey, parseEpisodeInfo } from './episode-parse';
import { t } from './i18n';
import { logger } from './logger';
import { navigate } from './router';
import { settings } from './settings';
import { playSingle } from '../ui/navigation';

interface TvProgramPayload {
  id: string;
  title: string;
  description?: string;
  posterUri?: string;
  logoUri?: string;
  live: boolean;
  durationMillis: number;
  playbackPositionMillis: number;
  intentUri: string;
}

interface TvChannelPayload {
  key: 'favorites' | 'recent';
  name: string;
  description?: string;
  appLinkIntentUri: string;
  programs: TvProgramPayload[];
}

interface TvChannelsPayload {
  version: 1;
  channels: TvChannelPayload[];
}

export interface TvChannelsResult {
  ok: boolean;
  supported?: boolean;
  channels?: number;
  programs?: number;
  requested?: number;
  error?: string;
}

interface AndroidTvHost {
  updateTvChannels?: (json: string) => string;
  requestTvChannels?: () => string;
  takePendingDeepLink?: () => string;
  addTvChannelsToHome?: () => string;
}

interface TvChannelsApi {
  refresh: () => Promise<TvChannelsResult>;
  addToHome: () => Promise<TvChannelsResult>;
}

type TvWindow = Window & {
  AndroidHost?: AndroidTvHost;
  __aspTvChannels?: TvChannelsApi;
  __aspOpenTvProgram?: (uri: string) => Promise<boolean> | boolean;
};

function tvWindow(): TvWindow {
  return window as unknown as TvWindow;
}

const MAX_MS = 2_147_483_647;
const FAVORITE_LIMIT = 20;
const RECENT_LIMIT = 12;

function clean(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, max) : undefined;
}

function secondsToMs(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(Math.round(number * 1000), MAX_MS);
}

function positiveSeconds(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function imageUrl(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    if (!value) continue;
    const trimmed = value.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 4000);
  }
  return undefined;
}

function programLink(params: Record<string, string | undefined>): string {
  const query = Object.entries(params)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  return `sergplayer://play${query ? `?${query}` : ''}`;
}

function favoriteProgram(
  entry: FavoriteEntry,
  sourceName: string,
  watched?: HistoryEntry,
): TvProgramPayload | null {
  const item = entry.item;
  if (!item?.id || !item.url) return null;
  const title = clean(item.name, 256) || item.id;
  const description = clean(item.description, 1024) || clean(item.group, 256);
  const poster = imageUrl(item.logo, entry.list?.poster);
  const logo = imageUrl(item.logo);
  const startAt = positiveSeconds(watched?.position);
  return {
    id: `favorites:${entry.key}`,
    title,
    description,
    posterUri: poster,
    logoUri: logo,
    live: item.kind === 'live',
    durationMillis: secondsToMs(watched?.duration ?? item.duration),
    playbackPositionMillis: secondsToMs(watched?.position),
    intentUri: programLink({
      sourceId: entry.sourceId,
      itemId: item.id,
      url: item.url,
      name: title,
      sourceName,
      group: clean(item.group, 256),
      logo,
      kind: item.kind,
      startAt: startAt ? String(startAt) : undefined,
      list: entry.list ? JSON.stringify(entry.list) : undefined,
    }),
  };
}

function stripFileEpisode(name: string): string {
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

function canonicalRecentTitle(entry: HistoryEntry, rec?: SeriesWatchRecord): string {
  if (entry.kind === 'live') {
    return clean(entry.name, 256) || entry.itemId;
  }
  return (
    clean(rec?.title, 256) ||
    clean(cleanHistoryTitle(entry.seriesTitle), 256) ||
    clean(cleanHistoryTitle(entry.list?.seriesTitle), 256) ||
    clean(cleanHistoryTitle(entry.list?.pageTitle), 256) ||
    clean(cleanHistoryTitle(stripFileEpisode(entry.name)), 256) ||
    clean(entry.name, 256) ||
    entry.itemId
  );
}

function recentDescription(entry: HistoryEntry, title: string, rec?: SeriesWatchRecord): string | undefined {
  if (entry.kind === 'live') {
    return clean(entry.group, 256);
  }
  const parts: string[] = [];
  const parsedEp = parseEpisodeInfo(entry.name);
  const badge = formatEpisodeBadge(
    rec?.lastSeason ?? entry.season ?? parsedEp?.season,
    rec?.lastEpisode ?? entry.episode ?? parsedEp?.episode,
  );
  if (badge) parts.push(badge);
  if (rec?.totalEpisodes && rec.totalEpisodes > 0) {
    parts.push(`${rec.watchedEpisodes.length}/${rec.totalEpisodes}`);
  }
  const cleanName = clean(entry.name, 256);
  const titleKey = normalizeSeriesKey(title);
  if (cleanName && normalizeSeriesKey(cleanName) !== titleKey) {
    parts.push(cleanName);
  } else {
    const cleanGroup = clean(entry.group, 256);
    if (cleanGroup && normalizeSeriesKey(cleanGroup) !== titleKey) parts.push(cleanGroup);
  }
  const unique: string[] = [];
  for (const part of parts) {
    if (part && !unique.includes(part)) unique.push(part);
  }
  if (unique.length) return unique.join(' · ').slice(0, 1024);
  return clean(entry.group, 256);
}

function recentProgram(
  entry: HistoryEntry,
  sourceName: string,
  rec?: SeriesWatchRecord,
  stableId?: string,
): TvProgramPayload | null {
  if (!entry.itemId || !entry.url || entry.kind === 'page') return null;
  const title = canonicalRecentTitle(entry, rec);
  const description = recentDescription(entry, title, rec);
  const poster = imageUrl(rec?.logo, entry.list?.poster, entry.logo);
  const logo = imageUrl(entry.logo, rec?.logo);
  const startAt = positiveSeconds(entry.position);
  return {
    id: stableId || `recent:${entry.key}`,
    title,
    description,
    posterUri: poster,
    logoUri: logo,
    live: entry.kind === 'live',
    durationMillis: secondsToMs(entry.duration),
    playbackPositionMillis: secondsToMs(entry.position),
    intentUri: programLink({
      sourceId: entry.sourceId,
      itemId: entry.itemId,
      url: entry.url,
      name: title,
      sourceName,
      group: clean(entry.group, 256),
      logo,
      kind: entry.kind,
      startAt: startAt ? String(startAt) : undefined,
      list: entry.list ? JSON.stringify(entry.list) : undefined,
    }),
  };
}

export function buildTvChannelsPayload(): TvChannelsPayload {
  const sourceNames = new Map(sources.value.map((source) => [source.id, source.name]));
  const watched = new Map(history.value.map((entry) => [entry.key, entry]));

  const favorites: TvProgramPayload[] = [];
  const favSeenKeys = new Set<string>();
  const favSeenCards = new Set<string>();
  const favSeenPages = new Set<string>();
  const favSeenTitles = new Set<string>();
  const favSeenPosterDesc = new Set<string>();
  for (const entry of [...activeFavoriteEntries.value].sort((a, b) => b.addedAt - a.addedAt)) {
    if (favorites.length >= FAVORITE_LIMIT) break;
    if (favSeenKeys.has(entry.key)) continue;
    const isLive = entry.item.kind === 'live';
    const cardId = entry.list?.cardId;
    const pageUrl = entry.list?.pageUrl;
    const rawFavTitle = entry.list?.seriesTitle || stripFileEpisode(entry.item.name);
    const titleKey = !isLive ? normalizeSeriesKey(rawFavTitle) : '';
    const validTitleKey = titleKey && !isGenericWatchTitle(titleKey) ? titleKey : '';
    if (!isLive) {
      if (cardId && favSeenCards.has(cardId)) continue;
      if (pageUrl && favSeenPages.has(pageUrl)) continue;
      if (validTitleKey && favSeenTitles.has(validTitleKey)) continue;
    }
    const program = favoriteProgram(entry, sourceNames.get(entry.sourceId) || entry.sourceName, watched.get(entry.key));
    if (!program) continue;
    const posterDescKey =
      !isLive && program.posterUri && program.description
        ? `${entry.sourceId}|${program.posterUri}|${program.description}`
        : '';
    if (posterDescKey && favSeenPosterDesc.has(posterDescKey)) continue;
    favSeenKeys.add(entry.key);
    if (!isLive) {
      if (cardId) favSeenCards.add(cardId);
      if (pageUrl) favSeenPages.add(pageUrl);
      if (validTitleKey) favSeenTitles.add(validTitleKey);
      if (posterDescKey) favSeenPosterDesc.add(posterDescKey);
    }
    favorites.push(program);
  }

  const seriesByKey = new Map<string, SeriesWatchRecord>();
  const seriesByCardId = new Map<string, SeriesWatchRecord>();
  const seriesByKpId = new Map<string, SeriesWatchRecord>();
  for (const rec of seriesProgress.value) {
    if (rec.seriesKey && !seriesByKey.has(rec.seriesKey)) seriesByKey.set(rec.seriesKey, rec);
    if (rec.cardId && !seriesByCardId.has(rec.cardId)) seriesByCardId.set(rec.cardId, rec);
    if (rec.kpId && !seriesByKpId.has(String(rec.kpId))) seriesByKpId.set(String(rec.kpId), rec);
  }

  const recent: TvProgramPayload[] = [];
  const seenEntryKeys = new Set<string>();
  const seenLiveKeys = new Set<string>();
  const seenSeriesKeys = new Set<string>();
  const seenCardIds = new Set<string>();
  const seenKpIds = new Set<string>();
  const seenPageUrls = new Set<string>();
  const seenTitleKeys = new Set<string>();
  const seenPosterDesc = new Set<string>();
  for (const entry of [...history.value].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (recent.length >= RECENT_LIMIT) break;
    if (!entry.itemId || !entry.url || entry.kind === 'page') continue;
    if (seenEntryKeys.has(entry.key)) continue;

    if (entry.kind === 'live') {
      const liveTitleKey = normalizeSeriesKey(entry.name);
      const liveKey = liveTitleKey ? `${entry.sourceId}|${liveTitleKey}` : '';
      if (liveKey && seenLiveKeys.has(liveKey)) continue;
      const program = recentProgram(entry, sourceNames.get(entry.sourceId) || '');
      if (!program) continue;
      seenEntryKeys.add(entry.key);
      if (liveKey) seenLiveKeys.add(liveKey);
      recent.push(program);
      continue;
    }

    const entryCardId = entry.cardId || entry.list?.cardId;
    const entryKpId = entry.kpId || entry.list?.kpId;
    const rec =
      (entry.seriesKey ? seriesByKey.get(entry.seriesKey) : undefined) ||
      (entryCardId ? seriesByCardId.get(entryCardId) : undefined) ||
      (entryKpId ? seriesByKpId.get(String(entryKpId)) : undefined);

    const sKey = rec?.seriesKey || entry.seriesKey;
    const cId = rec?.cardId || entryCardId;
    const kpId = rec?.kpId || entryKpId ? String(rec?.kpId || entryKpId) : undefined;
    const pageUrl = rec?.pageUrl || entry.list?.pageUrl;
    const canonTitle = canonicalRecentTitle(entry, rec);
    const rawTitleKey = normalizeSeriesKey(canonTitle);
    const titleKey = rawTitleKey && !isGenericWatchTitle(rawTitleKey) ? rawTitleKey : '';

    if (sKey && seenSeriesKeys.has(sKey)) continue;
    if (cId && seenCardIds.has(cId)) continue;
    if (kpId && seenKpIds.has(kpId)) continue;
    if (pageUrl && seenPageUrls.has(pageUrl)) continue;
    if (titleKey && seenTitleKeys.has(titleKey)) continue;

    const stableId = sKey
      ? `recent:series:${sKey}`
      : cId
        ? `recent:card:${cId}`
        : kpId
          ? `recent:kp:${kpId}`
          : pageUrl
            ? `recent:page:${pageUrl}`
            : titleKey
              ? `recent:title:${titleKey}`
              : `recent:${entry.key}`;
    const program = recentProgram(entry, sourceNames.get(entry.sourceId) || '', rec, stableId);
    if (!program) continue;

    const posterDescKey =
      program.posterUri && program.description
        ? `${entry.sourceId}|${program.posterUri}|${program.description}`
        : '';
    if (posterDescKey && seenPosterDesc.has(posterDescKey)) continue;

    seenEntryKeys.add(entry.key);
    if (sKey) seenSeriesKeys.add(sKey);
    if (cId) seenCardIds.add(cId);
    if (kpId) seenKpIds.add(kpId);
    if (pageUrl) seenPageUrls.add(pageUrl);
    if (titleKey) seenTitleKeys.add(titleKey);
    if (posterDescKey) seenPosterDesc.add(posterDescKey);
    recent.push(program);
  }

  return {
    version: 1,
    channels: [
      {
        key: 'favorites',
        name: t('tvChannel.favorites'),
        description: t('tvChannel.favoritesDesc'),
        appLinkIntentUri: 'sergplayer://home?channel=favorites',
        programs: favorites,
      },
      {
        key: 'recent',
        name: t('tvChannel.recent'),
        description: t('tvChannel.recentDesc'),
        appLinkIntentUri: 'sergplayer://home?channel=recent',
        programs: recent,
      },
    ],
  };
}

function parseResult(raw: string | undefined | null): TvChannelsResult {
  if (!raw) return { ok: false, error: 'Empty bridge response' };
  try {
    const parsed = JSON.parse(raw) as TvChannelsResult;
    return parsed && typeof parsed.ok === 'boolean' ? parsed : { ok: false, error: 'Invalid bridge response' };
  } catch {
    return { ok: false, error: 'Invalid bridge response' };
  }
}

export function tvChannelsSupported(): boolean {
  const host = tvWindow().AndroidHost;
  return typeof host?.updateTvChannels === 'function' && typeof host?.addTvChannelsToHome === 'function';
}

export async function refreshTvChannels(): Promise<TvChannelsResult> {
  const host = tvWindow().AndroidHost;
  if (typeof host?.updateTvChannels !== 'function') {
    return { ok: false, supported: false, error: 'Android TV bridge unavailable' };
  }
  try {
    const result = parseResult(host.updateTvChannels(JSON.stringify(buildTvChannelsPayload())));
    if (!result.ok) logger.warn('tvchannels', 'Channel publish failed', result.error);
    return { ...result, supported: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('tvchannels', 'Channel bridge threw', message);
    return { ok: false, supported: true, error: message };
  }
}

export async function addTvChannelsToHome(): Promise<TvChannelsResult> {
  const host = tvWindow().AndroidHost;
  if (!tvChannelsSupported() || typeof host?.addTvChannelsToHome !== 'function') {
    toast(t('tvChannel.notSupported'), 'error');
    return { ok: false, supported: false, error: 'Android TV bridge unavailable' };
  }
  const refreshed = await refreshTvChannels();
  if (!refreshed.ok) {
    toast(t('tvChannel.addFailed', { error: refreshed.error || '' }), 'error');
    return refreshed;
  }
  try {
    const result = parseResult(host.addTvChannelsToHome!());
    toast(
      result.ok ? t('tvChannel.added') : t('tvChannel.addFailed', { error: result.error || '' }),
      result.ok ? 'success' : 'error',
    );
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    toast(t('tvChannel.addFailed', { error: message }), 'error');
    return { ok: false, supported: true, error: message };
  }
}

/** Opens a card tapped in the Android TV home screen. */
export async function openTvProgramUri(uri: string): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.protocol !== 'sergplayer:') return false;
  if (url.hostname === 'home') {
    navigate({ name: 'sources' });
    return true;
  }
  if (url.hostname !== 'play') return false;

  const params = url.searchParams;
  const sourceId = params.get('sourceId') || '';
  const itemId = params.get('itemId') || '';
  if (!sourceId || !itemId) return false;

  let item: MediaItem | undefined = findItem(sourceId, itemId);
  if (!item) {
    const source = sources.value.find((candidate) => candidate.id === sourceId);
    if (!source) return false;
    await ensurePlaylist(source);
    item = findItem(sourceId, itemId);
  }

  if (!item) {
    const fallbackUrl = params.get('url');
    if (fallbackUrl) {
      navigate({ name: 'portal', sourceId, url: fallbackUrl, title: params.get('sourceName') || sourceId });
    }
    return false;
  }

  const startAt = positiveSeconds(params.get('startAt'));
  let list: PlaybackListContext | undefined;
  const rawList = params.get('list');
  if (rawList) {
    try {
      list = JSON.parse(rawList) as PlaybackListContext;
    } catch {
      list = undefined;
    }
  }

  if (item.kind === 'page') {
    navigate({ name: 'portal', sourceId, url: item.url, title: item.name });
    return true;
  }

  playSingle(item, sourceId, params.get('sourceName') || sourceId, startAt, list);
  return true;
}

let started = false;

/** Wires the bridge callbacks used by MainActivity and the TV receiver. */
export function startTvChannelsBridge(): void {
  if (started || !tvChannelsSupported()) return;
  started = true;

  const current = tvWindow();
  current.__aspTvChannels = { refresh: refreshTvChannels, addToHome: addTvChannelsToHome };
  current.__aspOpenTvProgram = openTvProgramUri;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleRefresh = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void refreshTvChannels();
    }, 1200);
  };

  effect(() => {
    // Track the signals that feed the channel snapshot.
    activeFavoriteEntries.value;
    history.value;
    seriesProgress.value;
    sources.value;
    settings.value.language;
    scheduleRefresh();
  });

  window.addEventListener('focus', scheduleRefresh);
  try {
    current.AndroidHost?.requestTvChannels?.();
    const pending = current.AndroidHost?.takePendingDeepLink?.();
    if (pending) void openTvProgramUri(pending);
  } catch (error) {
    logger.warn('tvchannels', 'Could not restore TV bridge state', error);
  }
}
