import type { LoadedPlaylist, MediaItem, SourceConfig } from '../models';
import { cleanLabel, safeJsonParse, uniq } from '../../core/utils';
import { t } from '../../core/i18n';

export interface XtreamCredentials {
  origin: string;
  username: string;
  password: string;
}

interface XtreamCategory {
  category_id: string;
  category_name: string;
}

interface XtreamStream {
  num?: number;
  name?: string;
  stream_id?: number | string;
  stream_icon?: string;
  epg_channel_id?: string;
  category_id?: string;
  container_extension?: string;
  tv_archive?: number;
  tv_archive_duration?: number;
  added?: string;
  rating?: string;
}

interface XtreamServerInfo {
  user_info?: { auth?: number; status?: string; message?: string };
  server_info?: { url?: string; port?: string; https_port?: string };
}

export interface XtreamFetchResult extends LoadedPlaylist {
  credentials: XtreamCredentials;
}

const XTREAM_TIMEOUT = 20_000;

export function normalizeBaseUrl(input: string): string {
  let url = input.trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

/**
 * Accepts `http://host:port`, `player_api.php?...` or `get.php?...`
 * and extracts the origin plus credentials.
 */
export function parseXtreamInput(
  input: string,
  username?: string,
  password?: string,
): XtreamCredentials | null {
  const raw = input.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`);
  } catch {
    return null;
  }
  const user = username?.trim() || parsed.searchParams.get('username') || '';
  const pass = password?.trim() || parsed.searchParams.get('password') || '';
  if (!user || !pass) return null;
  return { origin: parsed.origin, username: user, password: pass };
}

function apiUrl(creds: XtreamCredentials, action: string): string {
  return `${creds.origin}/player_api.php?username=${encodeURIComponent(creds.username)}&password=${encodeURIComponent(
    creds.password,
  )}&action=${action}`;
}

async function fetchJson<T>(
  url: string,
  timeoutMs = XTREAM_TIMEOUT,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    const json = safeJsonParse<T>(text);
    if (json == null) throw new Error('invalid JSON');
    return json;
  } finally {
    clearTimeout(timer);
  }
}

function liveUrl(creds: XtreamCredentials, streamId: string): { primary: string; alt: string } {
  const base = `${creds.origin}/live/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${streamId}`;
  return { primary: `${base}.m3u8`, alt: `${base}.ts` };
}

function movieUrl(creds: XtreamCredentials, streamId: string, ext: string): string {
  return `${creds.origin}/movie/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${streamId}.${
    ext || 'mp4'
  }`;
}

/**
 * Loads live channels and (optionally) VOD movies from an Xtream Codes panel.
 * Series are intentionally disabled in the beta and reported as a warning.
 */
export async function fetchXtream(
  creds: XtreamCredentials,
  sourceId: string,
  options: { includeVod?: boolean; timeoutMs?: number; identity?: boolean; source?: SourceConfig } = {},
): Promise<XtreamFetchResult> {
  const includeVod = options.includeVod ?? true;
  const timeoutMs = options.timeoutMs ?? XTREAM_TIMEOUT;
  const warnings: string[] = [];
  const info = await fetchJson<XtreamServerInfo>(
    `${creds.origin}/player_api.php?username=${encodeURIComponent(creds.username)}&password=${encodeURIComponent(
      creds.password,
    )}`,
    timeoutMs,
  );
  if (info.user_info && info.user_info.auth === 0) {
    throw new Error(info.user_info.message || t('data.xtream.authFailed'));
  }

  const [categories, streams] = await Promise.all([
    fetchJson<XtreamCategory[]>(apiUrl(creds, 'get_live_categories'), timeoutMs).catch(() => []),
    fetchJson<XtreamStream[]>(apiUrl(creds, 'get_live_streams'), timeoutMs),
  ]);

  const categoryName = new Map<string, string>();
  for (const category of Array.isArray(categories) ? categories : []) {
    categoryName.set(String(category.category_id), cleanLabel(category.category_name) || t('portal.noGroup'));
  }

  const items: MediaItem[] = [];
  for (const stream of Array.isArray(streams) ? streams : []) {
    if (stream.stream_id == null) continue;
    const id = String(stream.stream_id);
    const name = cleanLabel(stream.name) || t('data.xtream.channelN', { id });
    const urls = liveUrl(creds, id);
    const group = categoryName.get(String(stream.category_id)) || t('portal.noGroup');
    items.push({
      id: `live:${id}`,
      name,
      url: urls.primary,
      altUrls: [urls.alt],
      kind: 'live',
      logo: stream.stream_icon || undefined,
      group,
      number: stream.num,
      tvgId: stream.epg_channel_id || undefined,
      catchup: stream.tv_archive ? 'default' : undefined,
      description: stream.tv_archive_duration ? t('data.xtream.archiveHours', { h: stream.tv_archive_duration }) : undefined,
    });
  }

  if (includeVod) {
    try {
      const [vodCategories, movies] = await Promise.all([
        fetchJson<XtreamCategory[]>(apiUrl(creds, 'get_vod_categories'), timeoutMs).catch(() => []),
        fetchJson<XtreamStream[]>(apiUrl(creds, 'get_vod_streams'), timeoutMs),
      ]);
      const vodCategoryName = new Map<string, string>();
      for (const category of Array.isArray(vodCategories) ? vodCategories : []) {
        vodCategoryName.set(String(category.category_id), cleanLabel(category.category_name) || t('data.xtream.moviesGroup'));
      }
      for (const movie of Array.isArray(movies) ? movies : []) {
        if (movie.stream_id == null) continue;
        const id = String(movie.stream_id);
        const group = `${t('data.xtream.moviesGroup')} · ${vodCategoryName.get(String(movie.category_id)) || t('portal.noGroup')}`;
        items.push({
          id: `vod:${id}`,
          name: cleanLabel(movie.name) || t('data.xtream.movieN', { id }),
          url: movieUrl(creds, id, movie.container_extension || 'mp4'),
          kind: 'movie',
          logo: movie.stream_icon || undefined,
          group,
          description: movie.rating ? t('data.xtream.rating', { rating: movie.rating }) : undefined,
        });
      }
    } catch {
      warnings.push('xtream.vodFailed');
    }
  }
  warnings.push('xtream.seriesDisabled');

  return {
    sourceId,
    type: 'xtream',
    title: 'Xtream Codes',
    items,
    groups: uniq(items.map((item) => item.group || t('portal.noGroup'))),
    warnings,
    fetchedAt: Date.now(),
    epgUrl: `${creds.origin}/xmltv.php?username=${encodeURIComponent(creds.username)}&password=${encodeURIComponent(
      creds.password,
    )}`,
    credentials: creds,
  };
}
