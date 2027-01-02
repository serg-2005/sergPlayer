/**
 * Cross-platform canonical identity, infohash extraction and release-title
 * cleanup helpers shared by history, favorites, module-pages and sync-v1.
 */
import { normalizeSeriesKey } from './episode-parse';

const GENERIC_WATCH_TITLE_RE = /^(torrent|торрент|смотреть|watch|file|файл|stream|поток|video|видео)$/i;
const HEX_40_RE = /^[0-9a-f]{40}$/i;
const BASE32_32_RE = /^[a-z2-7]{32}$/i;
const IMDB_ID_RE = /^tt\d{5,}$/i;
const FILE_EXT_RE = /\.(?:mkv|mp4|avi|mov|wmv|ts|m2ts|webm|flv|mpg|mpeg)$/i;
const CYRILLIC_RE = /[а-яё]/i;

const RELEASE_TOKEN_RE =
  /(?:^|[\s._(\[-])(?:2160p|1080p|1080i|720p|576p|480p|4k|uhd|fhd|hd|web[\s._-]?dl|web[\s._-]?rip|bd[\s._-]?rip|bd[\s._-]?remux|blu[\s._-]?ray|hdtv|remux|hdr10\+?|hdr|dv|dovi|dolby[\s._-]?vision|hevc|h[\s._-]?264|h[\s._-]?265|x264|x265|av1|ddp?[\s._-]?5[\s._-]?1|dd5[\s._-]?1|ac3|aac|dts|atmos|truehd|nf|amzn|atvp|hmax|dsnp|rus|eng|sub|dub|multi)(?=$|[\s._)\]-])/i;

const EP_TAIL_RE =
  /[\s._(\[-]+(?:s\d{1,3}\s*[._x-]?\s*e\d{1,4}(?:\s*-\s*e?\d{1,4})?|s\d{1,3}|\d{1,2}\s*[xх×]\s*\d{1,4}|(?:сезон|season)\s*\d+|(?:серия|сер\.?|эпизод|episode|ep\.?)\s*\d+)\b.*$/i;

const YEAR_TECH_TAIL_RE =
  /[\s._(\[-]+(?:19[5-9]\d|20[0-3]\d)(?:[\s._)\]-]+.*|$)/;

const STANDALONE_TECH_RE =
  /(?:^|[\s._(\[-])(?:2160p|1080p|1080i|720p|576p|480p|4k|uhd|fhd|web[\s._-]?dl|web[\s._-]?rip|bd[\s._-]?rip|bd[\s._-]?remux|blu[\s._-]?ray|hdtv|remux|hdr10\+?|hdr|dv|dovi|dolby[\s._-]?vision|hevc|h[\s._-]?264|h[\s._-]?265|x264|x265|av1|ddp?[\s._-]?5[\s._-]?1|dd5[\s._-]?1|ac3|aac|dts|atmos|truehd|nf|amzn|atvp|hmax|dsnp|rus|eng|sub|dub|multi)\b.*$/i;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function base32ToHex(input: string): string | undefined {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = input.toUpperCase().replace(/=+$/, '');
  if (clean.length !== 32) return undefined;
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < clean.length; i++) {
    const idx = alphabet.indexOf(clean[i]);
    if (idx < 0) return undefined;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      const byte = (value >> bits) & 0xff;
      out += byte.toString(16).padStart(2, '0');
    }
  }
  return out.length === 40 ? out.toLowerCase() : undefined;
}

function normalizeBtihCandidate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (HEX_40_RE.test(trimmed)) return trimmed.toLowerCase();
  if (BASE32_32_RE.test(trimmed)) return base32ToHex(trimmed);
  const btihMatch = /urn:btih:([0-9a-zA-Z]{32,40})/i.exec(trimmed);
  if (btihMatch) {
    const candidate = btihMatch[1];
    if (HEX_40_RE.test(candidate)) return candidate.toLowerCase();
    if (BASE32_32_RE.test(candidate)) return base32ToHex(candidate);
  }
  return undefined;
}

/**
 * Extracts a lowercase 40-char hex BitTorrent info-hash (`btih`) from magnet
 * links, TorrServe `/stream/<hash>/<idx>` URLs, `?link=magnet%3A...`, `?hash=`
 * or `?info_hash=` query parameters (decoded up to 2 levels).
 */
export function extractInfoHash(rawUrl?: string): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  let current = rawUrl.trim();
  if (!current) return undefined;

  for (let depth = 0; depth < 3; depth++) {
    const direct = normalizeBtihCandidate(current);
    if (direct) return direct;

    // `/stream/<40hex>/...` or `/torrent/<40hex>/...`
    const pathMatch = /\/(?:stream|torrent|play)\/([0-9a-f]{40})(?:\/|\?|#|$)/i.exec(current);
    if (pathMatch) return pathMatch[1].toLowerCase();

    // Query parameters: link=, hash=, info_hash=
    const queryMatch = /[?&](?:link|hash|info_hash)=([^&#]+)/i.exec(current);
    if (queryMatch && queryMatch[1]) {
      const inner = safeDecode(safeDecode(queryMatch[1]));
      const fromParam = normalizeBtihCandidate(inner);
      if (fromParam) return fromParam;
      const innerPath = /\/([0-9a-f]{40})(?:\/|\?|#|$)/i.exec(inner);
      if (innerPath) return innerPath[1].toLowerCase();
    }

    const decoded = safeDecode(current);
    if (decoded === current) break;
    current = decoded;
  }
  return undefined;
}

export function hasCyrillic(value?: string): boolean {
  return CYRILLIC_RE.test(String(value || ''));
}

export function isGenericWatchTitle(value?: string): boolean {
  const trimmed = String(value || '').trim();
  return !trimmed || GENERIC_WATCH_TITLE_RE.test(trimmed);
}

/** Returns true when `raw` looks like a raw filename or scene release string. */
export function looksLikeReleaseName(raw?: string): boolean {
  const s = String(raw || '').trim();
  if (!s) return false;
  if (FILE_EXT_RE.test(s)) return true;
  if (RELEASE_TOKEN_RE.test(s)) return true;
  // Multiple dot/underscore separators (e.g. `Mission.Cross.2.2026` or `Lilia.S01`).
  const dotCount = (s.match(/\./g) || []).length;
  const underscoreCount = (s.match(/_/g) || []).length;
  if (dotCount >= 2 || underscoreCount >= 2) return true;
  if (/\bS\d{1,2}\s*[._-]?\s*E\d{1,3}\b/i.test(s)) return true;
  if (/\.[A-Z]\d{2}\b/.test(s)) return true;
  if (/^[A-Za-z0-9._-]+$/.test(s) && (dotCount >= 1 || underscoreCount >= 1)) return true;
  return false;
}

/**
 * Strips release tags, codecs, resolution, extension and episode suffixes from
 * raw torrent filenames while leaving clean human titles intact (including
 * sequel numbers like "Миссия: Крест 2" or "Мой папа — медведь 2").
 */
export function cleanReleaseTitle(raw?: string): string {
  const original = String(raw || '').trim();
  if (!original) return '';
  if (!looksLikeReleaseName(original)) {
    return original.replace(/\s+/g, ' ').trim();
  }
  let text = original;
  text = text.replace(FILE_EXT_RE, '');
  text = text.replace(/\[[^\]]*\]/g, ' ');
  text = text.replace(EP_TAIL_RE, '');
  text = text.replace(YEAR_TECH_TAIL_RE, '');
  text = text.replace(STANDALONE_TECH_RE, '');
  text = text.replace(/[._]+/g, ' ');
  text = text.replace(/\(\s*\)/g, ' ');
  text = text.replace(/\s*[-–—:|•(\[]+\s*$/g, '');
  text = text.replace(/\s+/g, ' ').trim();
  if (!text) {
    // Fallback if stripping ate everything (rare).
    return original.replace(FILE_EXT_RE, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return text;
}

const RU_TO_LAT_PRIMARY: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ia',
};

const RU_TO_LAT_ALT: Record<string, string> = {
  ...RU_TO_LAT_PRIMARY,
  х: 'kh',
  ы: 'y',
  ю: 'u',
  я: 'ya',
};

function mapChars(input: string, table: Record<string, string>): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch in table) out += table[ch];
    else if (/[a-z0-9]/.test(ch)) out += ch;
  }
  return out;
}

/**
 * Generates normalized Latin transliteration keys for a Russian title so
 * Latin torrent names like `"Lilia"` or `"FGUP LUCH"` match `"Лиля"` and
 * `"ФГУП «Луч»"`.
 */
export function transliterateRuToLatKeys(value?: string): string[] {
  const lower = String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
  if (!lower) return [];
  const k1 = mapChars(lower, RU_TO_LAT_PRIMARY);
  const k2 = mapChars(lower, RU_TO_LAT_ALT);
  const k3 = mapChars(lower, { ...RU_TO_LAT_PRIMARY, я: 'ya' });
  const k4 = mapChars(lower, { ...RU_TO_LAT_ALT, я: 'ia' });
  const out: string[] = [];
  for (const k of [k1, k2, k3, k4]) {
    if (k && k.length >= 2 && !out.includes(k)) out.push(k);
  }
  return out;
}

export function transliterateRuToLatKey(value?: string): string {
  return transliterateRuToLatKeys(value)[0] || '';
}

/** Normalizes Latin spelling variations (e.g. `lilya` -> `lilia`, `y` -> `i`) for fuzzy matching. */
export function normalizeTranslitCandidate(value?: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/ya/g, 'ia')
    .replace(/kh/g, 'h')
    .replace(/y/g, 'i');
}

/**
 * Picks the best human-readable title among candidates:
 * clean Cyrillic > clean Latin > cleaned release Cyrillic > cleaned release Latin.
 */
export function pickBestDisplayTitle(...candidates: (string | undefined)[]): string {
  let best = '';
  let bestScore = -1;
  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = String(raw).trim();
    if (!trimmed || isGenericWatchTitle(trimmed)) continue;
    const isRel = looksLikeReleaseName(trimmed);
    const cleaned = isRel ? cleanReleaseTitle(trimmed) : trimmed.replace(/\s+/g, ' ').trim();
    if (!cleaned || isGenericWatchTitle(cleaned)) continue;
    const cyr = hasCyrillic(cleaned);
    let score = 0;
    if (cyr) score += 100;
    if (!isRel) score += 50;
    // Slight preference for titles with reasonable length (not overly short 1-char stubs).
    if (cleaned.length >= 2) score += 5;
    if (score > bestScore) {
      bestScore = score;
      best = cleaned;
    }
  }
  return best;
}

export interface CanonicalWatchIdOptions {
  kpId?: string;
  imdbId?: string;
  cardId?: string;
  url?: string;
  pageUrl?: string;
  title?: string;
  sourceId?: string;
  itemId?: string;
}

/**
 * Produces a stable, cross-platform (webOS ↔ Android) identity for a movie or
 * series across restarts and torrent engines.
 */
export function canonicalWatchId(opts: CanonicalWatchIdOptions): string {
  const kpDigits = String(opts.kpId || '').trim().replace(/\D+/g, '');
  if (kpDigits) return `kp:${kpDigits}`;

  const imdb = String(opts.imdbId || '').trim().toLowerCase();
  if (IMDB_ID_RE.test(imdb)) return `imdb:${imdb}`;

  const cardId = String(opts.cardId || '').trim();
  if (cardId) return `card:${cardId}`;

  const btih = extractInfoHash(opts.url) || extractInfoHash(opts.pageUrl);
  if (btih) return `btih:${btih}`;

  const normTitle = normalizeSeriesKey(cleanReleaseTitle(opts.title));
  if (normTitle && !isGenericWatchTitle(normTitle)) return `title:${normTitle}`;

  return `item:${opts.sourceId || ''}:${opts.itemId || ''}`;
}

const LOCAL_HOST_RE = /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}|localhost|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;
const EPHEMERAL_STREAM_PORT_RE = /^(?:8977|7373|8090)$/;

/**
 * Returns true when `url` points to a device-local/LAN torrent engine stream
 * (which carries a session token/IP that is dead on another TV or after restart).
 */
export function isLocalEphemeralStreamUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (!LOCAL_HOST_RE.test(parsed.hostname)) return false;
    if (/\/torrent\/stream\b/i.test(parsed.pathname)) return true;
    if (parsed.searchParams.has('room')) return true;
    if (EPHEMERAL_STREAM_PORT_RE.test(parsed.port)) return true;
    return false;
  } catch {
    return false;
  }
}
