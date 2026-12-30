import { fetchProxiedText, phoneServiceSupported } from '../core/phone-service';

export interface TrailerQuery {
  title: string;
  origTitle?: string;
  year?: string;
  kind?: 'movie' | 'series';
  ru?: boolean;
  country?: string;
  poster?: string;
}

export interface TrailerCandidate {
  id: string;
  title: string;
  durationSec: number;
  author: string;
  score: number;
  thumbnail?: string;
}

export interface ResolvedTrailer {
  id: string;
  title: string;
  url: string;
  durationSec: number;
  author?: string;
  poster?: string;
}

const REQUEST_TIMEOUT_MS = 7000;
const TRAILER_CACHE_MAX = 60;
const MIN_TRAILER_SEC = 25;
const MAX_TRAILER_SEC = 300;
const MIN_SCORE = 25;

const NEGATIVE_RE =
  /обзор|разбор|реакц|мнение|объяснение|концовк|пасхалк|саундтрек|\bost\b|интервью|interview|бэкстейдж|backstage|making\s+of|фанатск|фан-?трейлер|fan\s*made|концепт|concept|пародия|parody|смотреть\s+онлайн|полный\s+фильм|\b\d+\s*серия\b|\bвыпуск\b/i;
const TRAILER_SIGNAL_RE = /трейлер|тизер|trailer|teaser|промо|promo|анонс/i;
const RU_SIGNAL_RE = /русск|дубляж|дублирован|озвучк|официальн|кинопоиск/i;
const OFFICIAL_ONLY_RU_RE = /официальн|кинопоиск/i;
const SERIES_SIGNAL_RE = /сериал|мини-?сериал|сезон|\bseason\b|\bseries\b|\bs0?\d+\b/i;
const MOVIE_ONLY_SIGNAL_RE = /(?:^|[^а-яёa-z])(?:(?:кино)?фильм[ауеоы]?|мультфильм[ауеоы]?|х\/ф|м\/ф|movie|feature\s+film)(?=$|[^а-яёa-z])/i;
const FOREIGN_DUB_OR_SUB_RE = /субтитр|дубляж|дублирован|озвучк|перевод|\bsub\b|\bdub\b/i;
const FOREIGN_ORIGIN_DESC_RE = /южнокорейск|корейск|корея|дорам[аыуе]?|японск|китайск|турецк|голливудск|американск|британск|французск|испанск|итальянск|\bk-?drama\b/i;
const RU_COUNTRY_RE = /росси|ссср|беларус|russia|ussr|belarus/i;
const FOREIGN_COUNTRY_RE = /сша|usa|великобритан|америк|франц|герман|япон|коре|испан|итал|канад|турц|кита|австрал/i;

function isRussianOriginQuery(query: TrailerQuery): boolean {
  if (query.origTitle && /[a-z]{2,}/i.test(query.origTitle) && !/[а-яё]/i.test(query.origTitle)) return false;
  if (query.ru === true) return true;
  if (query.ru === false) return false;
  if (query.country && RU_COUNTRY_RE.test(query.country) && !FOREIGN_COUNTRY_RE.test(query.country)) return true;
  return false;
}
const FULL_TRAILER_RE = /трейлер|trailer/i;
const TEASER_RE = /тизер|teaser/i;
const OFFICIAL_AUTHOR_RE =
  /кинопоиск|ivideos|в рейтинге|start|wink|okko|иви|kion|premier|тнт|стс|red head sound|melor film|central partnership|централ партнершип|атмосфера кино|вольга|amediateka/i;
const YEAR_RE = /\b(19[5-9]\d|20[0-3]\d)\b/g;
const SEASON_RE = /сезон|season|\bs0?\d+\b/i;
const DESC_META_YEAR_RE =
  /(?:год(?:\s+выхода)?|премьера(?:\s*\([^)]*\))?|выпуск|release(?:\s+date)?)\s*[:—–-]?\s*(?:\d{1,2}\s+[а-яёa-z]+\s+)?(19[5-9]\d|20[0-3]\d)\b/gi;
const PUB_YEAR_RE = /^(19[5-9]\d|20[0-3]\d)/;

function isAllowedSeriesSeasonGap(query: TrailerQuery, title: string, diff: number): boolean {
  return query.kind === 'series' && SEASON_RE.test(title) && diff <= 6;
}

const trailerCache = new Map<string, ResolvedTrailer[]>();

export function cleanTrailerQueryTitle(raw?: string): string {
  return String(raw || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s*[·•|—–-]\s*s\d{1,2}(?:e\d{1,3})?.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const BOILERPLATE_TOKENS = new Set([
  'трейлер', 'трейлеры', 'трейлера', 'тизер', 'тизеры', 'промо', 'анонс', 'ролик', 'видео',
  'отрывок', 'фрагмент', 'trailer', 'trailers', 'teaser', 'promo', 'official', 'официальный',
  'официальная', 'официальное', 'официальные', 'финальный', 'финальная', 'финальное', 'главный',
  'новый', 'новая', 'новое', 'свежий', 'дублированный', 'дубляж', 'дубляже', 'русский', 'русская',
  'русское', 'русском', 'русские', 'языке', 'озвучка', 'озвучке', 'субтитры', 'субтитрами',
  'перевод', 'переводе', 'full', 'hd', 'uhd', 'fullhd', '4k', '1080p', '720p', 'imax', 'russian',
  'sub', 'subs', 'dub', 'eng', 'ru', 'exclusive', 'эксклюзив', 'эксклюзивный', 'премьера', 'скоро',
  'кино', 'кинотеатрах', 'фильм', 'фильма', 'фильму', 'фильме', 'кинофильм', 'мультфильм',
  'мультфильма', 'сериал', 'сериала', 'мини', 'сезон', 'сезона', 'season', 'series', 'movie',
  'film', 'feature', 'spot', 'спот', 'тв', 'tv', 'смотреть', 'онлайн', 'качестве', 'хорошем',
  'кинопоиск', 'кинопоиске', 'иви', 'ivi', 'okko', 'wink', 'start', 'kion', 'premier', 'netflix',
  'hbo', 'apple', 'amazon', 'prime', 'disney', 'paramount', 'sony', 'warner', 'universal',
  'индийский', 'российский', 'корейский', 'южнокорейский', 'турецкий', 'китайский', 'японский',
  'американский', 'французский', 'британский', 'испанский', 'итальянский', 'немецкий', 'индия',
  'india', 'hindi', 'bollywood', 'болливуд', 'the', 'на', 'от', 'по', 'из', 'за', 'до', 'no',
]);

const LEADING_TRAILER_COLON_RE =
  /^(?:(?:официальный|официальная|русский|финальный|новый|дублированный|главный|official|russian|final|new|main|first)\s+)*(?:трейлер|тизер|промо|анонс|trailer|teaser|promo)(?:\s*№?\s*\d+)?\s*:\s*/i;
const QUOTED_TITLE_RE = /[«"„]([^»"“]{2,})[»"“]/g;
const SEGMENT_SPLIT_RE = /\s+[—–-]\s+|[|/•·🔥🔴🎬👑⭐]+/;
const TRAILER_NUM_RE = /(?:трейлер|тизер|trailer|teaser|сезон|season)\s*№?\s*\d+/gi;
const YEAR_TOKEN_RE = /^(?:19[5-9]\d|20[0-3]\d)$/;
const SEASON_TOKEN_RE = /^(?:s0?\d+|\d+сезон|\d+s)$/i;
const SMALL_NUM_RE = /^(?:[1-9]|1\d|20)$/;

function normalizeText(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim();
}

function tokenize(raw?: string): string[] {
  return normalizeText(raw)
    .split(/\s+/)
    .filter((token) => token.length >= 2 || /^\d+$/.test(token));
}

function extractCandidateSegments(rawTitle: string): string[] {
  const segments: string[] = [];
  for (const m of rawTitle.matchAll(QUOTED_TITLE_RE)) {
    const inner = m[1].replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ').trim();
    if (inner) segments.push(inner);
  }
  const stripped = rawTitle
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[«»"„“]/g, ' ');
  for (const part of stripped.split(SEGMENT_SPLIT_RE)) {
    const cleaned = part.trim().replace(LEADING_TRAILER_COLON_RE, '').trim();
    if (cleaned) segments.push(cleaned);
  }
  return segments;
}

function coreSegmentTokens(segment: string, isSeries: boolean, protectedTokens: Set<string>): string[] {
  const withoutCounters = segment.replace(TRAILER_NUM_RE, ' ');
  return tokenize(withoutCounters).filter((tok) => {
    if (protectedTokens.has(tok)) return true;
    if (BOILERPLATE_TOKENS.has(tok)) return false;
    if (YEAR_TOKEN_RE.test(tok)) return false;
    if (SEASON_TOKEN_RE.test(tok)) return false;
    if (isSeries && SMALL_NUM_RE.test(tok)) return false;
    return true;
  });
}

function queryTitleTokens(raw?: string): string[] {
  const all = tokenize(raw);
  const nonBoiler = all.filter((tok) => !BOILERPLATE_TOKENS.has(tok));
  return nonBoiler.length ? nonBoiler : all;
}

function matchSegmentTitleScore(
  segNorm: string,
  segCoreTokens: string[],
  queryTitle: string | undefined,
  allowedTokens: Set<string>,
): number {
  const qNorm = normalizeText(queryTitle);
  const qTokens = queryTitleTokens(queryTitle);
  if (!qNorm || !qTokens.length || !segCoreTokens.length) return -1;

  const segTokenSet = new Set(segCoreTokens);
  let hits = 0;
  for (const tok of qTokens) {
    if (segTokenSet.has(tok)) hits++;
  }
  const ratio = hits / qTokens.length;
  const minRatio = qTokens.length === 1 ? 1 : 0.6;
  if (ratio < minRatio) return -1;

  // Reject different titles that merely contain the query as a prefix/word
  // (e.g. "Король и Шут. Навсегда", "Король Лев 3", "King Conan" for "Король"/"King").
  let extraCount = 0;
  for (const tok of segCoreTokens) {
    if (!allowedTokens.has(tok)) extraCount++;
  }
  if (extraCount > 0) return -1;

  const paddedSeg = ` ${segNorm} `;
  const paddedQ = ` ${qNorm} `;
  if (paddedSeg.includes(paddedQ)) return 35;
  return Math.round(ratio * 25);
}

function matchTitleScore(rawTitle: string, query: TrailerQuery): number {
  const cleanPrimary = cleanTrailerQueryTitle(query.title);
  const cleanOrig = query.origTitle ? cleanTrailerQueryTitle(query.origTitle) : '';
  const allowedTokens = new Set<string>([
    ...queryTitleTokens(cleanPrimary),
    ...queryTitleTokens(cleanOrig),
  ]);
  if (!allowedTokens.size) return -1;

  const isSeries = query.kind === 'series';
  const segments = extractCandidateSegments(rawTitle);
  let best = -1;
  for (const seg of segments) {
    const segNorm = normalizeText(seg);
    const segCore = coreSegmentTokens(seg, isSeries, allowedTokens);
    if (!segCore.length) continue;
    const pScore = matchSegmentTitleScore(segNorm, segCore, cleanPrimary, allowedTokens);
    const oScore = cleanOrig ? matchSegmentTitleScore(segNorm, segCore, cleanOrig, allowedTokens) : -1;
    const score = Math.max(pScore, oScore);
    if (score > best) best = score;
  }
  return best;
}

export function scoreTrailerCandidate(
  raw: {
    id: string;
    title: string;
    durationSec: number;
    author?: string;
    description?: string;
    publicationTs?: string;
  },
  query: TrailerQuery,
): number {
  const title = String(raw.title || '').trim();
  const dur = Number(raw.durationSec) || 0;
  if (!raw.id || !title) return -1000;
  if (dur < MIN_TRAILER_SEC || dur > MAX_TRAILER_SEC) return -1000;
  if (NEGATIVE_RE.test(title)) return -1000;
  if (!TRAILER_SIGNAL_RE.test(title)) return -1000;

  const bestTitleScore = matchTitleScore(title, query);
  if (bestTitleScore < 0) return -1000;

  let score = bestTitleScore;

  const hasSeriesSignal = SERIES_SIGNAL_RE.test(title);
  const hasMovieOnlySignal = MOVIE_ONLY_SIGNAL_RE.test(title);
  if (query.kind === 'series') {
    if (hasMovieOnlySignal && !hasSeriesSignal) return -1000;
    if (hasSeriesSignal) score += 22;
  } else if (query.kind === 'movie') {
    if (hasSeriesSignal && !hasMovieOnlySignal) return -1000;
    if (hasMovieOnlySignal) score += 10;
  }

  const ruOrigin = isRussianOriginQuery(query);
  if (ruOrigin) {
    if (FOREIGN_DUB_OR_SUB_RE.test(title)) return -1000;
    if (raw.description && FOREIGN_ORIGIN_DESC_RE.test(raw.description)) return -1000;
  }

  const wantedYear = /^\d{4}$/.test(String(query.year || '').trim()) ? Number(query.year) : 0;
  if (wantedYear) {
    const years = Array.from(title.matchAll(YEAR_RE)).map((m) => Number(m[1]));
    if (years.length) {
      let minDiff = Infinity;
      for (const y of years) {
        const diff = Math.abs(y - wantedYear);
        if (diff < minDiff) minDiff = diff;
      }
      if (minDiff === 0) score += 20;
      else if (minDiff === 1) score += 10;
      else if (minDiff >= 3) {
        if (isAllowedSeriesSeasonGap(query, title, minDiff)) score -= 20;
        else return -1000;
      }
    } else if (raw.description) {
      const descYears = Array.from(raw.description.matchAll(DESC_META_YEAR_RE)).map((m) => Number(m[1]));
      if (descYears.length) {
        let minDiff = Infinity;
        for (const y of descYears) {
          const diff = Math.abs(y - wantedYear);
          if (diff < minDiff) minDiff = diff;
        }
        if (minDiff >= 3 && !isAllowedSeriesSeasonGap(query, title, minDiff)) {
          return -1000;
        }
      }
    }

    if (raw.publicationTs) {
      const pubMatch = String(raw.publicationTs).trim().match(PUB_YEAR_RE);
      const pubYear = pubMatch ? Number(pubMatch[1]) : 0;
      if (pubYear && pubYear < wantedYear - 2) {
        const gap = wantedYear - pubYear;
        if (!isAllowedSeriesSeasonGap(query, title, gap)) {
          return -1000;
        }
      }
    }
  }

  if (ruOrigin ? OFFICIAL_ONLY_RU_RE.test(title) : RU_SIGNAL_RE.test(title)) score += 18;
  if (FULL_TRAILER_RE.test(title) && !TEASER_RE.test(title)) score += 10;
  else score += 2;

  const author = String(raw.author || '').trim();
  if (author && OFFICIAL_AUTHOR_RE.test(author)) score += 22;

  if (dur >= 60 && dur <= 210) score += 8;

  return score;
}

async function fetchJson(url: string, parentSignal?: AbortSignal): Promise<Record<string, unknown> | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const onParentAbort = (): void => controller?.abort();
  if (parentSignal) {
    if (parentSignal.aborted) return null;
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => controller?.abort(), REQUEST_TIMEOUT_MS);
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
      if (!res.ok) return null;
      data = await res.json();
    }
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

function parseSearchResults(data: Record<string, unknown> | null, query: TrailerQuery): TrailerCandidate[] {
  const list = Array.isArray(data?.results) ? data!.results : [];
  const candidates: TrailerCandidate[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as {
      id?: string;
      title?: string;
      duration?: number;
      thumbnail_url?: string;
      author?: { name?: string };
      description?: string;
      publication_ts?: string;
    };
    const id = String(obj.id || '').trim();
    const title = String(obj.title || '').trim();
    const durationSec = Number(obj.duration) || 0;
    const author = String(obj.author?.name || '').trim();
    const description = typeof obj.description === 'string' ? obj.description : undefined;
    const publicationTs = typeof obj.publication_ts === 'string' ? obj.publication_ts : undefined;
    const score = scoreTrailerCandidate({ id, title, durationSec, author, description, publicationTs }, query);
    if (score >= MIN_SCORE) {
      candidates.push({
        id,
        title,
        durationSec,
        author,
        score,
        ...(obj.thumbnail_url ? { thumbnail: String(obj.thumbnail_url) } : {}),
      });
    }
  }
  return candidates;
}

export async function searchRutubeTrailers(
  query: TrailerQuery,
  signal?: AbortSignal,
): Promise<TrailerCandidate[]> {
  const cleanTitle = cleanTrailerQueryTitle(query.title);
  if (!cleanTitle) return [];
  const hasCyrillic = /[а-яё]/i.test(cleanTitle);
  const year = /^\d{4}$/.test(String(query.year || '').trim()) ? String(query.year).trim() : '';

  const kindWord = query.kind === 'series' ? ' сериал' : '';
  const primaryQuery = hasCyrillic
    ? `${cleanTitle}${year ? ` ${year}` : ''}${kindWord} трейлер`
    : `${cleanTitle}${year ? ` ${year}` : ''}${kindWord} русский трейлер`;
  const data1 = await fetchJson(
    `https://rutube.ru/api/search/video/?query=${encodeURIComponent(primaryQuery)}&page=1&format=json`,
    signal,
  );
  if (signal?.aborted) return [];

  const byId = new Map<string, TrailerCandidate>();
  for (const c of parseSearchResults(data1, query)) {
    const prev = byId.get(c.id);
    if (!prev || c.score > prev.score) byId.set(c.id, c);
  }

  if (byId.size === 0 && (year || query.kind === 'series')) {
    const fallbackQuery = `${cleanTitle} трейлер`;
    const data2 = await fetchJson(
      `https://rutube.ru/api/search/video/?query=${encodeURIComponent(fallbackQuery)}&page=1&format=json`,
      signal,
    );
    if (signal?.aborted) return [];
    for (const c of parseSearchResults(data2, query)) {
      const prev = byId.get(c.id);
      if (!prev || c.score > prev.score) byId.set(c.id, c);
    }
  }

  if (byId.size === 0 && query.origTitle) {
    const cleanOrig = cleanTrailerQueryTitle(query.origTitle);
    if (cleanOrig && normalizeText(cleanOrig) !== normalizeText(cleanTitle)) {
      const origQuery = `${cleanOrig}${year ? ` ${year}` : ''} trailer`;
      const data3 = await fetchJson(
        `https://rutube.ru/api/search/video/?query=${encodeURIComponent(origQuery)}&page=1&format=json`,
        signal,
      );
      if (signal?.aborted) return [];
      for (const c of parseSearchResults(data3, query)) {
        const prev = byId.get(c.id);
        if (!prev || c.score > prev.score) byId.set(c.id, c);
      }
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

export async function resolveRutubePlayUrl(videoId: string, signal?: AbortSignal): Promise<string | null> {
  const id = String(videoId || '').trim();
  if (!id) return null;
  const data = await fetchJson(
    `https://rutube.ru/api/play/options/${encodeURIComponent(id)}/?format=json`,
    signal,
  );
  if (!data || signal?.aborted) return null;
  const balancer = data.video_balancer as { m3u8?: string; default?: string } | undefined;
  const url = String(balancer?.m3u8 || balancer?.default || '').trim();
  return /^https?:\/\//i.test(url) ? url : null;
}

function cacheKeyFor(query: TrailerQuery): string {
  return `${normalizeText(cleanTrailerQueryTitle(query.title))}:${String(query.year || '').trim()}:${query.kind || ''}:${isRussianOriginQuery(query) ? 'ru' : ''}`;
}

export async function resolveTrailersForCard(
  query: TrailerQuery,
  signal?: AbortSignal,
): Promise<ResolvedTrailer[]> {
  const key = cacheKeyFor(query);
  const cached = trailerCache.get(key);
  if (cached) return cached;

  const candidates = await searchRutubeTrailers(query, signal);
  if (signal?.aborted || !candidates.length) return [];

  const resolved: ResolvedTrailer[] = [];
  const first = candidates[0];
  const firstUrl = await resolveRutubePlayUrl(first.id, signal);
  if (signal?.aborted) return [];
  if (firstUrl) {
    resolved.push({
      id: first.id,
      title: first.title,
      url: firstUrl,
      durationSec: first.durationSec,
      author: first.author,
      poster: query.poster || first.thumbnail,
    });
  }

  const extras = candidates.slice(1, 3);
  if (extras.length) {
    const extraUrls = await Promise.all(extras.map((c) => resolveRutubePlayUrl(c.id, signal)));
    if (signal?.aborted) return [];
    for (let i = 0; i < extras.length; i++) {
      const u = extraUrls[i];
      if (!u) continue;
      resolved.push({
        id: extras[i].id,
        title: extras[i].title,
        url: u,
        durationSec: extras[i].durationSec,
        author: extras[i].author,
        poster: query.poster || extras[i].thumbnail,
      });
    }
  }

  if (resolved.length) {
    if (trailerCache.size >= TRAILER_CACHE_MAX) {
      const oldest = trailerCache.keys().next().value;
      if (oldest) trailerCache.delete(oldest);
    }
    trailerCache.set(key, resolved);
  }
  return resolved;
}

export function clearTrailerCache(): void {
  trailerCache.clear();
}
