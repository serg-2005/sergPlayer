import { fetchProxiedText, phoneServiceSupported } from '../core/phone-service';
import type { MkvChapterInfo } from './mkv-subtitles';

export type SkipSegmentKind = 'intro' | 'recap' | 'preview' | 'credits';

export const ADJACENT_SKIP_GAP_SEC = 8;

export interface ResolvedSkipWindow {
  kind: 'intro' | 'recap' | 'preview' | 'recap_intro';
  startSec: number;
  endSec: number;
}

export type SkipSegmentSource = 'mkv' | 'theintrodb' | 'introdb' | 'skipdb' | 'aniskip' | 'manual';

export interface SkipSegment {
  kind: SkipSegmentKind;
  startSec: number;
  endSec?: number;
  source: SkipSegmentSource;
}

const IMDB_ID_RE = /^tt\d{5,}$/i;
const REMOTE_TIMEOUT_MS = 6000;

const S_E_RE = /(?:^|[^a-zа-яё0-9])s(\d{1,3})\s*[._x-]?\s*e(\d{1,4})(?:[^a-zа-яё0-9]|$)/i;
const X_SE_RE = /(?:^|[^a-zа-яё0-9])(\d{1,2})\s*x\s*(\d{1,4})(?:[^a-zа-яё0-9]|$)/i;
const RU_SE_RE = /(\d{1,3})\s*сез(?:он)?[^\d]{0,12}(\d{1,4})\s*сер/i;
const EP_ONLY_RE =
  /(?:^|[^a-zа-яё0-9])(?:(?:e|ep|episode)\s*\.?\s*(\d{1,4})|(\d{1,4})\s*(?:серия|сер\.?|ep|episode))(?:[^a-zа-яё0-9]|$)/i;

const RECAP_TITLE_RE = /\b(?:recap|previously\s*on)\b|ранее\s*в\s*сериал|кратк\w*\s*содержан/i;
const PREVIEW_TITLE_RE =
  /\b(?:preview|next\s*(?:on|episode)|teaser|previously)\b|превью|далее\s*в\s*сериал|в\s*следующ\w*\s*сери/i;
const INTRO_TITLE_RE =
  /\b(?:intro|opening|op|title\s*sequence|main\s*titles?|opening\s*credits|theme\s*song)\b|заставк|интро|опенинг|начальн\w*\s*титр|титр\w*\s*начал|вступлени/i;
const CREDITS_TITLE_RE =
  /\b(?:credits|outro|ending|ed|end\s*credits|closing)\b|финальн\w*\s*титр|конечн\w*\s*титр|титр\w*\s*конц|концовк|эндинг/i;
const MAIN_FEATURE_TITLE_RE =
  /\b(?:episode|main\s*(?:feature|movie|show)|movie|film|part\s*1|act\s*1)\b|начал\w*\s*(?:фильм|сери)|серия|фильм/i;

const FILE_EXT_RE = /\.(?:mkv|mp4|avi|mov|wmv|ts|m2ts|webm|flv|mpg|mpeg)$/i;
const YEAR_TOKEN_RE = /(?:^|[\s._([\-])((?:19[5-9]\d|20[0-3]\d))(?=$|[\s._)\]\-])/g;
const RELEASE_NOISE_RE =
  /(?:^|[\s._\-])(?:2160p|1080p|720p|480p|4k|uhd|fhd|hdrip|bdrip|brrip|blu-?ray|remux|web-?dl|web-?rip|hdtv|dvdrip|hdr10?\+?|dovi|sdr|hevc|avc|h\.?\s*26[45]|x\.?\s*26[45]|av1|aac\d*|ac3|eac3|dts(?:-hd)?|truehd|atmos|flac|mp3|10bit|8bit|amzn|dsnp|atvp|hmax|hulu|pcok|kion|okko|ivi|kinopoisk|rgzsrutracker|lostfilm|novafilm|hdrezka|kubik|newstudio|baibako|jaskier|alexfilm|coldfilm|mvo|dvo|avo)(?=$|[\s._\-])/i;

const remoteCache = new Map<string, SkipSegment[]>();
const imdbResolveCache = new Map<string, string | null>();
const malResolveCache = new Map<string, number | null>();
const MAX_CACHE_ENTRIES = 200;
const OPENING_MAX_DURATION_SEC = 300;

export function parseSeasonEpisodeFromName(
  name?: string,
  queueLength = 1,
): { season: number; episode: number } | null {
  if (!name) return null;
  const se = name.match(S_E_RE);
  if (se) return { season: Number(se[1]), episode: Number(se[2]) };
  const xse = name.match(X_SE_RE);
  if (xse) return { season: Number(xse[1]), episode: Number(xse[2]) };
  const ru = name.match(RU_SE_RE);
  if (ru) return { season: Number(ru[1]), episode: Number(ru[2]) };
  if (queueLength > 1) {
    const ep = name.match(EP_ONLY_RE);
    if (ep) {
      const n = Number(ep[1] || ep[2]);
      if (Number.isFinite(n) && n > 0) return { season: 1, episode: n };
    }
  }
  return null;
}

export function cleanTitleForImdbSearch(raw?: string): { title: string; year?: string } | null {
  let text = String(raw || '').trim();
  if (!text) return null;

  text = text.replace(FILE_EXT_RE, '');

  // Capture year before stripping brackets/release metadata
  let year: string | undefined;
  const yearMatches = Array.from(text.matchAll(YEAR_TOKEN_RE));
  if (yearMatches.length) {
    year = yearMatches[yearMatches.length - 1][1];
  }

  // Strip bracketed tags like [NOOBDL], [S04E08], (2026)
  text = text.replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ');
  // Normalize dots/underscores to spaces for clean token splitting
  text = text.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Cut at the first episode marker, year, or release noise token
  const cutPatterns = [S_E_RE, X_SE_RE, RU_SE_RE, RELEASE_NOISE_RE];
  let cutIdx = text.length;
  for (const re of cutPatterns) {
    const m = text.match(re);
    if (m && m.index != null && m.index > 0 && m.index < cutIdx) {
      cutIdx = m.index;
    }
  }
  if (year) {
    const ym = text.match(new RegExp(`(?:^|\\s)${year}(?=$|\\s)`));
    if (ym && ym.index != null && ym.index > 0 && ym.index < cutIdx) {
      cutIdx = ym.index;
    }
  }
  text = text.slice(0, cutIdx).replace(/[-–—:|]+$/g, '').replace(/\s+/g, ' ').trim();
  if (text.length < 2) return null;
  return year ? { title: text, year } : { title: text };
}

function normalizeTitleMatch(value?: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, ' ')
    .trim();
}

function isValidSegment(kind: SkipSegmentKind, startSec: number, endSec?: number, durationSec?: number): boolean {
  if (!Number.isFinite(startSec) || startSec < 0) return false;
  if (kind === 'intro' || kind === 'recap') {
    if (endSec == null || !Number.isFinite(endSec) || endSec <= startSec) return false;
    const len = endSec - startSec;
    if (len < 5 || len > OPENING_MAX_DURATION_SEC) return false;
    if (durationSec && durationSec > 0 && startSec >= durationSec * 0.45) return false;
    return true;
  }
  if (kind === 'preview') {
    if (endSec != null && (!Number.isFinite(endSec) || endSec <= startSec)) return false;
    if (durationSec && durationSec > 0) {
      const isOpening = startSec < durationSec * 0.45;
      const isEnding = startSec > durationSec * 0.55;
      if (!isOpening && !isEnding) return false;
      if (isOpening) {
        if (endSec == null) return false;
        const len = endSec - startSec;
        if (len < 5 || len > OPENING_MAX_DURATION_SEC) return false;
      }
    } else if (endSec != null) {
      const len = endSec - startSec;
      if (len < 5 || len > OPENING_MAX_DURATION_SEC) return false;
    }
    return true;
  }
  // credits
  if (durationSec && durationSec > 0 && startSec <= durationSec * 0.55) return false;
  if (endSec != null && (!Number.isFinite(endSec) || endSec <= startSec)) return false;
  return true;
}

export function extractSkipSegmentsFromChapters(
  chapters: MkvChapterInfo[],
  durationSec?: number,
): SkipSegment[] {
  if (!chapters || !chapters.length) return [];
  const out: SkipSegment[] = [];
  let hasIntro = false;
  for (const ch of chapters) {
    const title = String(ch.title || '').trim();
    if (!title) continue;
    let kind: SkipSegmentKind | null = null;
    if (RECAP_TITLE_RE.test(title)) kind = 'recap';
    else if (PREVIEW_TITLE_RE.test(title)) kind = 'preview';
    else if (INTRO_TITLE_RE.test(title)) kind = 'intro';
    else if (CREDITS_TITLE_RE.test(title)) kind = 'credits';
    if (!kind) continue;
    if (!isValidSegment(kind, ch.startSec, ch.endSec, durationSec)) continue;
    if (kind === 'intro') hasIntro = true;
    out.push({
      kind,
      startSec: ch.startSec,
      ...(ch.endSec != null ? { endSec: ch.endSec } : {}),
      source: 'mkv',
    });
  }
  // Common WEB-DL pattern: Chapter 1 (0:00, generic title) followed immediately by "Main Feature" / "Episode"
  if (
    !hasIntro &&
    chapters.length >= 2 &&
    chapters[0].startSec <= 5 &&
    chapters[1].startSec >= 15 &&
    chapters[1].startSec <= 180 &&
    MAIN_FEATURE_TITLE_RE.test(String(chapters[1].title || '').trim())
  ) {
    out.push({
      kind: 'intro',
      startSec: chapters[0].startSec,
      endSec: chapters[1].startSec,
      source: 'mkv',
    });
  }
  return out;
}

function mapSegmentKind(raw?: string): SkipSegmentKind | null {
  switch (String(raw || '').trim().toLowerCase()) {
    case 'intro':
    case 'op':
    case 'mixed-op':
    case 'opening':
      return 'intro';
    case 'recap':
      return 'recap';
    case 'preview':
      return 'preview';
    case 'credits':
    case 'outro':
    case 'ed':
    case 'mixed-ed':
    case 'ending':
      return 'credits';
    default:
      return null;
  }
}

function extractStartEndSec(obj: Record<string, unknown>): { startSec: number; endSec?: number } | null {
  const startSec =
    typeof obj.start_ms === 'number' && Number.isFinite(obj.start_ms)
      ? obj.start_ms / 1000
      : typeof obj.start_sec === 'number' && Number.isFinite(obj.start_sec)
        ? obj.start_sec
        : typeof obj.startTime === 'number' && Number.isFinite(obj.startTime)
          ? obj.startTime
          : typeof obj.start === 'number' && Number.isFinite(obj.start)
            ? obj.start
            : NaN;
  if (!Number.isFinite(startSec)) return null;
  const endSec =
    typeof obj.end_ms === 'number' && Number.isFinite(obj.end_ms)
      ? obj.end_ms / 1000
      : typeof obj.end_sec === 'number' && Number.isFinite(obj.end_sec)
        ? obj.end_sec
        : typeof obj.endTime === 'number' && Number.isFinite(obj.endTime)
          ? obj.endTime
          : typeof obj.end === 'number' && Number.isFinite(obj.end)
            ? obj.end
            : undefined;
  return { startSec, endSec };
}

/**
 * Pure parser for TheIntroDB v3 & v2 responses:
 *  - v3 `segments` array (`[{ type|kind, start_ms|start_sec|startTime|start, ... }]`)
 *  - v3 `segments` object (`{ intro, recap, preview, credits, outro }`)
 *  - v2/v3 top-level fields (arrays or objects)
 */
export function parseTheIntroDb(data: unknown, durationSec?: number): SkipSegment[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const root = data as Record<string, unknown>;
  const byKind = new Map<SkipSegmentKind, SkipSegment>();

  const tryAddContainer = (container: Record<string, unknown>): void => {
    const mappings: Array<[string, SkipSegmentKind]> = [
      ['recap', 'recap'],
      ['preview', 'preview'],
      ['intro', 'intro'],
      ['credits', 'credits'],
      ['outro', 'credits'],
    ];
    for (const [field, kind] of mappings) {
      if (byKind.has(kind)) continue;
      const raw = container[field];
      const obj = Array.isArray(raw) ? (raw[0] as unknown) : raw;
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
      const bounds = extractStartEndSec(obj as Record<string, unknown>);
      if (!bounds) continue;
      if (!isValidSegment(kind, bounds.startSec, bounds.endSec, durationSec)) continue;
      byKind.set(kind, {
        kind,
        startSec: bounds.startSec,
        ...(bounds.endSec != null ? { endSec: bounds.endSec } : {}),
        source: 'theintrodb',
      });
    }
  };

  if (Array.isArray(root.segments)) {
    for (const entry of root.segments) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const obj = entry as Record<string, unknown>;
      const kind = mapSegmentKind(String(obj.type || obj.kind || ''));
      if (!kind || byKind.has(kind)) continue;
      const bounds = extractStartEndSec(obj);
      if (!bounds) continue;
      if (!isValidSegment(kind, bounds.startSec, bounds.endSec, durationSec)) continue;
      byKind.set(kind, {
        kind,
        startSec: bounds.startSec,
        ...(bounds.endSec != null ? { endSec: bounds.endSec } : {}),
        source: 'theintrodb',
      });
    }
  } else if (root.segments && typeof root.segments === 'object') {
    tryAddContainer(root.segments as Record<string, unknown>);
  }
  tryAddContainer(root);
  return Array.from(byKind.values());
}

/** Pure parser for IntroDB responses (`https://api.introdb.app/segments?...`). */
export function parseIntroDb(data: unknown, durationSec?: number): SkipSegment[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const root = data as Record<string, unknown>;
  const mappings: Array<[string, SkipSegmentKind]> = [
    ['recap', 'recap'],
    ['preview', 'preview'],
    ['intro', 'intro'],
    ['outro', 'credits'],
  ];
  const out: SkipSegment[] = [];
  for (const [field, kind] of mappings) {
    const raw = root[field];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const bounds = extractStartEndSec(raw as Record<string, unknown>);
    if (!bounds) continue;
    if (!isValidSegment(kind, bounds.startSec, bounds.endSec, durationSec)) continue;
    out.push({
      kind,
      startSec: bounds.startSec,
      ...(bounds.endSec != null ? { endSec: bounds.endSec } : {}),
      source: 'introdb',
    });
  }
  return out;
}

/**
 * Pure parser for SkipDB (ODbL 1.0) responses (`https://api.skipdb.tv/api/segments?...`).
 * Skips entries whose `match` status is `"out-of-range"`.
 */
export function parseSkipDb(data: unknown, durationSec?: number): SkipSegment[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const root = data as Record<string, unknown>;
  const containerRaw = root.segments && typeof root.segments === 'object' && !Array.isArray(root.segments)
    ? (root.segments as Record<string, unknown>)
    : root;
  const mappings: Array<[string, SkipSegmentKind]> = [
    ['recap', 'recap'],
    ['preview', 'preview'],
    ['intro', 'intro'],
    ['outro', 'credits'],
    ['credits', 'credits'],
  ];
  const byKind = new Map<SkipSegmentKind, SkipSegment>();
  for (const [field, kind] of mappings) {
    if (byKind.has(kind)) continue;
    const raw = containerRaw[field];
    const obj = Array.isArray(raw) ? (raw[0] as unknown) : raw;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
    const rec = obj as Record<string, unknown>;
    if (String(rec.match || '').trim().toLowerCase() === 'out-of-range') continue;
    const bounds = extractStartEndSec(rec);
    if (!bounds) continue;
    if (!isValidSegment(kind, bounds.startSec, bounds.endSec, durationSec)) continue;
    byKind.set(kind, {
      kind,
      startSec: bounds.startSec,
      ...(bounds.endSec != null ? { endSec: bounds.endSec } : {}),
      source: 'skipdb',
    });
  }
  return Array.from(byKind.values());
}

/** Pure parser for AniSkip v2 responses (`https://api.aniskip.com/v2/skip-times/...`). */
export function parseAniSkip(data: unknown, durationSec?: number): SkipSegment[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const root = data as Record<string, unknown>;
  if (root.found === false) return [];
  if (!Array.isArray(root.results)) return [];
  const byKind = new Map<SkipSegmentKind, SkipSegment>();
  for (const entry of root.results) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const kind = mapSegmentKind(String(rec.skipType || ''));
    if (!kind || byKind.has(kind)) continue;
    const interval = rec.interval;
    if (!interval || typeof interval !== 'object' || Array.isArray(interval)) continue;
    const bounds = extractStartEndSec(interval as Record<string, unknown>);
    if (!bounds) continue;
    if (!isValidSegment(kind, bounds.startSec, bounds.endSec, durationSec)) continue;
    byKind.set(kind, {
      kind,
      startSec: bounds.startSec,
      ...(bounds.endSec != null ? { endSec: bounds.endSec } : {}),
      source: 'aniskip',
    });
  }
  return Array.from(byKind.values());
}

/** Pure parser for ARM IMDb → MyAnimeList mapping (supports array or single object). */
export function parseArmMalId(data: unknown): number | null {
  if (Array.isArray(data)) {
    for (const entry of data) {
      if (!entry || typeof entry !== 'object') continue;
      const id = Number((entry as Record<string, unknown>).myanimelist);
      if (Number.isInteger(id) && id > 0) return id;
    }
    return null;
  }
  if (data && typeof data === 'object') {
    const id = Number((data as Record<string, unknown>).myanimelist);
    if (Number.isInteger(id) && id > 0) return id;
  }
  return null;
}

/** Pure parser/scorer for Jikan v4 anime search results. */
export function parseJikanAnimeSearch(data: unknown, cleanTitle: string, wantedYear?: number): number | null {
  const normTarget = normalizeTitleMatch(cleanTitle);
  if (normTarget.length < 2 || !data || typeof data !== 'object' || Array.isArray(data)) return null;
  const list = (data as Record<string, unknown>).data;
  if (!Array.isArray(list)) return null;

  let bestId: number | null = null;
  let bestScore = -1;

  for (const rawItem of list) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) continue;
    const item = rawItem as Record<string, unknown>;
    const malId = Number(item.mal_id);
    if (!Number.isInteger(malId) || malId <= 0) continue;

    const candidates: string[] = [];
    if (typeof item.title === 'string' && item.title.trim()) candidates.push(item.title);
    if (typeof item.title_english === 'string' && item.title_english.trim()) candidates.push(item.title_english);
    if (Array.isArray(item.title_synonyms)) {
      for (const s of item.title_synonyms) {
        if (typeof s === 'string' && s.trim()) candidates.push(s);
      }
    }
    if (Array.isArray(item.titles)) {
      for (const t of item.titles) {
        if (t && typeof t === 'object' && typeof (t as Record<string, unknown>).title === 'string') {
          const tv = (t as Record<string, unknown>).title as string;
          if (tv.trim()) candidates.push(tv);
        }
      }
    }

    let titleScore = -1;
    for (const cand of candidates) {
      const normCand = normalizeTitleMatch(cand);
      if (!normCand) continue;
      const s =
        normCand === normTarget
          ? 6
          : normCand.startsWith(normTarget) || normTarget.startsWith(normCand)
            ? 3
            : -1;
      if (s > titleScore) titleScore = s;
    }
    if (titleScore < 0) continue;

    let score = titleScore;
    if (wantedYear && wantedYear > 1900) {
      const airedFromYear = Number(
        (
          ((item.aired as Record<string, unknown> | undefined)?.prop as Record<string, unknown> | undefined)
            ?.from as Record<string, unknown> | undefined
        )?.year,
      );
      const itemYear = Number(item.year) > 1900 ? Number(item.year) : airedFromYear > 1900 ? airedFromYear : 0;
      if (itemYear > 1900) {
        const diff = Math.abs(itemYear - wantedYear);
        if (diff === 0) score += 4;
        else if (diff === 1) score += 2;
        else if (diff > 2) score -= 4;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = malId;
    }
  }
  return bestId;
}

async function fetchJsonWithTimeout(
  url: string,
  parentSignal?: AbortSignal,
): Promise<{ ok: boolean; data: unknown }> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const onParentAbort = (): void => controller?.abort();
  if (parentSignal) {
    if (parentSignal.aborted) return { ok: false, data: null };
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => controller?.abort(), REMOTE_TIMEOUT_MS);
  try {
    let data: unknown;
    if (phoneServiceSupported()) {
      const raw = await fetchProxiedText(
        url,
        undefined,
        { Accept: 'application/json' },
        undefined,
        false,
        controller?.signal,
      );
      data = JSON.parse(raw);
    } else {
      const res = await fetch(url, { signal: controller?.signal });
      if (res.status === 404 || res.status === 400) return { ok: true, data: null };
      if (!res.ok) return { ok: false, data: null };
      data = await res.json();
    }
    return data !== null && typeof data === 'object' ? { ok: true, data } : { ok: false, data: null };
  } catch {
    return { ok: false, data: null };
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

export async function resolveImdbIdByTitle(opts: {
  title?: string;
  year?: string;
  isSeries: boolean;
  signal?: AbortSignal;
}): Promise<string | null> {
  const cleaned = cleanTitleForImdbSearch(opts.title);
  if (!cleaned) return null;
  const wantedYear = Number(opts.year || cleaned.year || 0) || 0;
  const cacheKey = `${normalizeTitleMatch(cleaned.title)}:${wantedYear}:${opts.isSeries ? 's' : 'm'}`;
  if (imdbResolveCache.has(cacheKey)) {
    return imdbResolveCache.get(cacheKey) ?? null;
  }

  const url = `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(cleaned.title)}.json`;
  const res = await fetchJsonWithTimeout(url, opts.signal);
  if (opts.signal?.aborted || !res.ok) return null;
  const data = res.data as Record<string, unknown> | null;

  const list = Array.isArray(data?.d) ? (data!.d as Array<{ id?: string; l?: string; y?: number; qid?: string }>) : [];
  const normWanted = normalizeTitleMatch(cleaned.title);
  let bestId: string | null = null;
  let bestScore = -1;

  for (const item of list) {
    const id = String(item?.id || '').trim();
    if (!IMDB_ID_RE.test(id)) continue;
    const qid = String(item?.qid || '');
    const isWantedType = opts.isSeries
      ? qid === 'tvSeries' || qid === 'tvMiniSeries'
      : qid === 'movie' || qid === 'tvMovie';
    const isOtherMainType = opts.isSeries
      ? qid === 'movie' || qid === 'tvMovie'
      : qid === 'tvSeries' || qid === 'tvMiniSeries';
    if (!isWantedType && isOtherMainType) continue;

    const normTitle = normalizeTitleMatch(item?.l);
    let score = 0;
    if (isWantedType) score += 4;
    if (normTitle === normWanted) score += 6;
    else if (normTitle && normWanted && (normTitle.startsWith(normWanted) || normWanted.startsWith(normTitle))) score += 3;
    else continue;

    if (wantedYear && typeof item?.y === 'number') {
      const diff = Math.abs(item.y - wantedYear);
      if (diff === 0) score += 4;
      else if (diff === 1) score += 2;
      else if (diff > 2) score -= 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }

  if (imdbResolveCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = imdbResolveCache.keys().next().value;
    if (oldest) imdbResolveCache.delete(oldest);
  }
  imdbResolveCache.set(cacheKey, bestId);
  return bestId;
}

/** Resolves a MyAnimeList ID via ARM (exact IMDb mapping) with Jikan v4 title search fallback. */
export async function resolveMalId(opts: {
  imdbId?: string;
  origTitle?: string;
  title?: string;
  year?: string | number;
  signal?: AbortSignal;
}): Promise<number | null> {
  const normImdb = String(opts.imdbId || '').trim().toLowerCase();
  const validImdb = IMDB_ID_RE.test(normImdb) ? normImdb : '';
  const cleanedOrig = opts.origTitle ? cleanTitleForImdbSearch(opts.origTitle) : null;
  const cleanedMain = opts.title ? cleanTitleForImdbSearch(opts.title) : null;
  const queryTitle = cleanedOrig?.title || cleanedMain?.title || '';
  const wantedYear = Number(opts.year || cleanedOrig?.year || cleanedMain?.year || 0) || undefined;
  if (!validImdb && queryTitle.length < 2) return null;

  const cacheKey = `${validImdb}:${normalizeTitleMatch(queryTitle)}:${wantedYear || 0}`;
  if (malResolveCache.has(cacheKey)) {
    return malResolveCache.get(cacheKey) ?? null;
  }

  let found: number | null = null;
  let hadNetworkError = false;

  if (validImdb) {
    const armRes = await fetchJsonWithTimeout(`https://arm.haglund.dev/api/v2/imdb?id=${encodeURIComponent(validImdb)}`, opts.signal);
    if (opts.signal?.aborted) return null;
    if (!armRes.ok) hadNetworkError = true;
    else found = parseArmMalId(armRes.data);
  }

  if (found == null && queryTitle.length >= 2) {
    const jikanRes = await fetchJsonWithTimeout(
      `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(queryTitle)}&limit=5`,
      opts.signal,
    );
    if (opts.signal?.aborted) return null;
    if (!jikanRes.ok) hadNetworkError = true;
    else found = parseJikanAnimeSearch(jikanRes.data, queryTitle, wantedYear);
  }

  if (found != null || !hadNetworkError) {
    if (malResolveCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = malResolveCache.keys().next().value;
      if (oldest) malResolveCache.delete(oldest);
    }
    malResolveCache.set(cacheKey, found);
  }
  return found;
}

/** Merges remote databases in strict priority order: TheIntroDB → IntroDB → SkipDB → AniSkip. */
export function mergeRemoteSkipSegments(
  theIntroDb: SkipSegment[],
  introDb: SkipSegment[],
  skipDb: SkipSegment[],
  aniSkip: SkipSegment[] = [],
): SkipSegment[] {
  const byKind = new Map<SkipSegmentKind, SkipSegment>();
  for (const list of [theIntroDb, introDb, skipDb, aniSkip]) {
    for (const seg of list) {
      if (!byKind.has(seg.kind)) byKind.set(seg.kind, seg);
    }
  }
  return Array.from(byKind.values());
}

/** Disables preview/recap auto-skip for Season 1 Episode 1. */
export function resolveEffectivePreviewEnabled(
  skipPreviewEnabled: boolean,
  season: number,
  episode: number,
): boolean {
  if (!skipPreviewEnabled) return false;
  if (episode === 1 && season <= 1) return false;
  return true;
}

/**
 * Computes opening skip cancel countdown duration.
 * Multiplies base countdown by 3 on Episode 1 of Season 2+ when enabled (capped at 60 s).
 */
export function resolveOpeningCountdownSec(
  baseCountdownSec: number,
  season: number,
  episode: number,
  seasonPremiere3xEnabled: boolean,
): number {
  const base = Math.max(3, Math.min(15, Math.round(Number(baseCountdownSec) || 6)));
  if (seasonPremiere3xEnabled && season > 1 && episode === 1) {
    return Math.min(base * 3, 60);
  }
  return base;
}

export async function fetchRemoteSkipSegments(opts: {
  imdbId?: string;
  title?: string;
  origTitle?: string;
  year?: string | number;
  isSeries?: boolean;
  isAnime?: boolean;
  season?: number;
  episode?: number;
  durationSec?: number;
  signal?: AbortSignal;
}): Promise<SkipSegment[]> {
  const isAnime = Boolean(opts.isAnime);
  const hasEpisode = Boolean(opts.season && opts.season > 0 && opts.episode && opts.episode > 0);
  let imdbId = String(opts.imdbId || '').trim();
  if (!IMDB_ID_RE.test(imdbId)) {
    const titleForImdb = opts.origTitle || opts.title;
    if (titleForImdb) {
      const resolved = await resolveImdbIdByTitle({
        title: titleForImdb,
        year: opts.year != null ? String(opts.year) : undefined,
        isSeries: Boolean(opts.isSeries || hasEpisode),
        signal: opts.signal,
      });
      if (opts.signal?.aborted) return [];
      imdbId = resolved && IMDB_ID_RE.test(resolved) ? resolved : '';
    } else {
      imdbId = '';
    }
  }

  const hasImdb = IMDB_ID_RE.test(imdbId);
  const canRunAniSkip = isAnime && Boolean(opts.episode && opts.episode > 0);
  if (!hasImdb && !canRunAniSkip) return [];

  const cacheTitlePart = hasImdb ? imdbId.toLowerCase() : `t:${normalizeTitleMatch(opts.origTitle || opts.title)}`;
  const cacheKey = `${cacheTitlePart}:${hasEpisode ? opts.season : 0}:${opts.episode || 0}:${isAnime ? 'a' : 'n'}`;
  const cached = remoteCache.get(cacheKey);
  if (cached) return cached;

  const durRound = opts.durationSec && opts.durationSec > 60 ? Math.round(opts.durationSec) : 0;

  const fetchTheIntro = async (): Promise<{ ok: boolean; segs: SkipSegment[] }> => {
    if (!hasImdb) return { ok: true, segs: [] };
    const query = `imdb_id=${encodeURIComponent(imdbId)}` + (hasEpisode ? `&season=${opts.season}&episode=${opts.episode}` : '');
    const v3 = await fetchJsonWithTimeout(`https://api.theintrodb.org/v3/media?${query}`, opts.signal);
    if (opts.signal?.aborted) return { ok: false, segs: [] };
    const v3Segs = v3.ok && v3.data ? parseTheIntroDb(v3.data, opts.durationSec) : [];
    if (v3Segs.length) return { ok: true, segs: v3Segs };
    const v2 = await fetchJsonWithTimeout(`https://api.theintrodb.org/v2/media?${query}`, opts.signal);
    if (opts.signal?.aborted) return { ok: false, segs: [] };
    const v2Segs = v2.ok && v2.data ? parseTheIntroDb(v2.data, opts.durationSec) : [];
    return { ok: v3.ok || v2.ok, segs: v2Segs };
  };

  const fetchIntro = async (): Promise<{ ok: boolean; segs: SkipSegment[] }> => {
    if (!hasImdb || !hasEpisode) return { ok: true, segs: [] };
    const res = await fetchJsonWithTimeout(
      `https://api.introdb.app/segments?imdb_id=${encodeURIComponent(imdbId)}&season=${opts.season}&episode=${opts.episode}`,
      opts.signal,
    );
    return { ok: res.ok, segs: res.ok && res.data ? parseIntroDb(res.data, opts.durationSec) : [] };
  };

  const fetchSkip = async (): Promise<{ ok: boolean; segs: SkipSegment[] }> => {
    if (!hasImdb || !hasEpisode) return { ok: true, segs: [] };
    const url =
      `https://api.skipdb.tv/api/segments?imdb_id=${encodeURIComponent(imdbId)}&season=${opts.season}&episode=${opts.episode}` +
      (durRound ? `&duration=${durRound}` : '');
    const res = await fetchJsonWithTimeout(url, opts.signal);
    return { ok: res.ok, segs: res.ok && res.data ? parseSkipDb(res.data, opts.durationSec) : [] };
  };

  const fetchAni = async (): Promise<{ ok: boolean; segs: SkipSegment[] }> => {
    if (!canRunAniSkip) return { ok: true, segs: [] };
    const malId = await resolveMalId({
      imdbId: hasImdb ? imdbId : undefined,
      origTitle: opts.origTitle,
      title: opts.title,
      year: opts.year,
      signal: opts.signal,
    });
    if (opts.signal?.aborted) return { ok: false, segs: [] };
    if (!malId) return { ok: true, segs: [] };
    const url =
      `https://api.aniskip.com/v2/skip-times/${malId}/${opts.episode}?types=op&types=ed&types=recap` +
      (durRound ? `&episodeLength=${durRound}` : '');
    const res = await fetchJsonWithTimeout(url, opts.signal);
    return { ok: res.ok, segs: res.ok && res.data ? parseAniSkip(res.data, opts.durationSec) : [] };
  };

  const [resTheIntro, resIntro, resSkip, resAni] = await Promise.all([
    fetchTheIntro(),
    fetchIntro(),
    fetchSkip(),
    fetchAni(),
  ]);
  if (opts.signal?.aborted) return [];

  const anyOk = resTheIntro.ok || resIntro.ok || resSkip.ok || resAni.ok;
  if (!anyOk) return [];

  const segments = mergeRemoteSkipSegments(resTheIntro.segs, resIntro.segs, resSkip.segs, resAni.segs);
  const allOk = resTheIntro.ok && resIntro.ok && resSkip.ok && resAni.ok;
  if (allOk) {
    if (remoteCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = remoteCache.keys().next().value;
      if (oldest) remoteCache.delete(oldest);
    }
    remoteCache.set(cacheKey, segments);
  }
  return segments;
}

/**
 * Merges skip segments with strict priority:
 *  1) remote databases (lowest)
 *  2) embedded MKV chapters
 *  3) explicit user manual intro/preview intervals (highest; manualPreview removes auto recap)
 */
export function mergeSkipSegments(
  mkvSegments: SkipSegment[],
  remoteSegments: SkipSegment[],
  manualIntro?: { startSec: number; endSec: number } | null,
  manualPreview?: { startSec: number; endSec: number } | null,
): SkipSegment[] {
  const byKind = new Map<SkipSegmentKind, SkipSegment>();
  for (const seg of remoteSegments) {
    if (!byKind.has(seg.kind)) byKind.set(seg.kind, seg);
  }
  for (const seg of mkvSegments) {
    // MKV chapters are aligned with the exact video file being played.
    byKind.set(seg.kind, seg);
  }
  if (
    manualIntro &&
    Number.isFinite(manualIntro.startSec) &&
    Number.isFinite(manualIntro.endSec) &&
    manualIntro.startSec >= 0 &&
    manualIntro.endSec - manualIntro.startSec >= 5 &&
    manualIntro.endSec - manualIntro.startSec <= OPENING_MAX_DURATION_SEC
  ) {
    byKind.set('intro', {
      kind: 'intro',
      startSec: manualIntro.startSec,
      endSec: manualIntro.endSec,
      source: 'manual',
    });
  }
  if (
    manualPreview &&
    Number.isFinite(manualPreview.startSec) &&
    Number.isFinite(manualPreview.endSec) &&
    manualPreview.startSec >= 0 &&
    manualPreview.endSec - manualPreview.startSec >= 5 &&
    manualPreview.endSec - manualPreview.startSec <= OPENING_MAX_DURATION_SEC
  ) {
    byKind.delete('recap');
    byKind.set('preview', {
      kind: 'preview',
      startSec: manualPreview.startSec,
      endSec: manualPreview.endSec,
      source: 'manual',
    });
  }
  return Array.from(byKind.values());
}

/**
 * Resolves actionable opening skip windows, honoring user toggles and chaining
 * back-to-back recap/preview + intro segments (gap <= ADJACENT_SKIP_GAP_SEC)
 * into a single skip jump.
 */
export function resolveSkipWindows(
  segments: SkipSegment[],
  opts: {
    skipIntroEnabled: boolean;
    skipPreviewEnabled: boolean;
    minDurationSec: number;
    durationSec?: number;
  },
): ResolvedSkipWindow[] {
  const candidates: ResolvedSkipWindow[] = [];
  for (const s of segments) {
    if (s.endSec == null || s.endSec <= s.startSec) continue;
    if (s.kind === 'intro') {
      if (!opts.skipIntroEnabled) continue;
      if (opts.durationSec && opts.durationSec > 0 && s.startSec >= opts.durationSec * 0.45) continue;
      candidates.push({ kind: 'intro', startSec: s.startSec, endSec: s.endSec });
    } else if (s.kind === 'recap') {
      if (!opts.skipPreviewEnabled) continue;
      if (opts.durationSec && opts.durationSec > 0 && s.startSec >= opts.durationSec * 0.45) continue;
      candidates.push({ kind: 'recap', startSec: s.startSec, endSec: s.endSec });
    } else if (s.kind === 'preview') {
      if (!opts.skipPreviewEnabled) continue;
      if (opts.durationSec && opts.durationSec > 0 && s.startSec >= opts.durationSec * 0.45) continue;
      candidates.push({ kind: 'preview', startSec: s.startSec, endSec: s.endSec });
    }
  }
  candidates.sort((a, b) => a.startSec - b.startSec);

  const merged: ResolvedSkipWindow[] = [];
  for (const seg of candidates) {
    const prev = merged[merged.length - 1];
    if (prev && seg.startSec - prev.endSec <= ADJACENT_SKIP_GAP_SEC) {
      const prevIsOpening = prev.kind === 'recap' || prev.kind === 'preview';
      const segIsOpening = seg.kind === 'recap' || seg.kind === 'preview';
      const combinedKind: ResolvedSkipWindow['kind'] =
        (prev.kind === 'intro' && segIsOpening) ||
        (prevIsOpening && seg.kind === 'intro') ||
        (prev.kind === 'recap_intro' || seg.kind === 'recap_intro')
          ? 'recap_intro'
          : prev.kind;
      prev.kind = combinedKind;
      prev.endSec = Math.max(prev.endSec, seg.endSec);
    } else {
      merged.push({ ...seg });
    }
  }

  return merged.filter((w) => w.endSec - w.startSec >= opts.minDurationSec);
}

/**
 * Determines when to trigger the "Next episode" card: earliest of credits or
 * (when skipPreviewEnabled is true) end-of-episode preview, falling back to
 * `dur - defaultLeadSec`.
 */
export function resolveCreditsTriggerSec(
  segments: SkipSegment[],
  dur: number,
  skipPreviewEnabled: boolean,
  defaultLeadSec = 35,
): number {
  let earliest = dur - defaultLeadSec;
  for (const s of segments) {
    const isTrigger = s.kind === 'credits' || (skipPreviewEnabled && s.kind === 'preview' && s.startSec > dur * 0.55);
    if (!isTrigger) continue;
    if (s.startSec > dur * 0.5 && s.startSec < dur - 2 && s.startSec < earliest) {
      earliest = s.startSec;
    }
  }
  return earliest;
}

export function clearRemoteSkipCache(): void {
  remoteCache.clear();
  imdbResolveCache.clear();
}
