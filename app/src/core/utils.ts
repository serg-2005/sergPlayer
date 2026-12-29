/** Small dependency-free helpers used across the app. */

/** Chunked btoa: a single String.fromCharCode(...bytes) overflows the stack
 *  and the call-argument limit around ~64 KB, so encode in 32 KB chunks. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

export function hashString(input: string): string {
  // FNV-1a 32 bit – stable across sessions, good enough for DOM keys.
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '00:00';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Wall-clock time for the configured offset. Always 24-hour and independent of
 * the device timezone: the offset is applied to UTC once, and the shifted
 * components are read as UTC so the device clock cannot shift them twice.
 */
export function formatClock(date = new Date(), offsetHours = 0): string {
  const shifted = new Date(date.getTime() + offsetHours * 3600_000);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
}

const RU_MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];
const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * Date in the app language, independent of the TV's system locale (some
 * webOS builds use English month names even with a Russian UI).
 */
export function formatCalendar(
  date = new Date(),
  offsetHours = 0,
  language: 'ru' | 'en' = 'ru',
): string {
  const shifted = new Date(date.getTime() + offsetHours * 3600_000);
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const month = (language === 'ru' ? RU_MONTHS : EN_MONTHS)[shifted.getUTCMonth()];
  return language === 'ru' ? `${day} ${month}` : `${month} ${day}`;
}

export function maskUrl(value: string): string {
  return value
    .replace(/(https?:\/\/)([^/\s:@]+):([^/\s@]+)@/gi, '$1***:***@')
    .replace(/([?&](?:username|user|password|pass|token|api_key|key)=)[^&#]*/gi, '$1***')
    .replace(/\/(live|movie|series)\/([^/]+)\/[^/]+\//gi, '/$1/$2/***/');
}

/**
 * Extracts HTTP Basic Auth credentials embedded in a URL (`http://user:pass@...`)
 * so `fetch()` can send them in an `Authorization` header instead of throwing a
 * TypeError in Chromium.
 */
export function stripUrlCredentials(url: string): { cleanUrl: string; authHeader?: string } {
  if (!url || !/^https?:\/\//i.test(url) || !url.includes('@')) {
    return { cleanUrl: url };
  }
  try {
    const parsed = new URL(url);
    if (!parsed.username && !parsed.password) return { cleanUrl: url };
    const user = decodeURIComponent(parsed.username);
    const pass = decodeURIComponent(parsed.password);
    const encoded = btoa(unescape(encodeURIComponent(`${user}:${pass}`)));
    parsed.username = '';
    parsed.password = '';
    return { cleanUrl: parsed.toString(), authHeader: `Basic ${encoded}` };
  } catch {
    return { cleanUrl: url };
  }
}

/** Resolve a possibly relative URL against a base page URL. */
export function resolveUrl(url: string, base?: string): string {
  if (!url) return url;
  if (/^(javascript|vbscript):/i.test(url)) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  try {
    return new URL(url, base || window.location.href).href;
  } catch {
    return url;
  }
}

/**
 * GitHub's “blob” pages are HTML, so a playlist pasted from the browser address
 * bar must be translated to the raw file before fetching.
 */
export function normalizeGithubUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const host = parsed.hostname.replace(/^www\./i, '');
    if (host === 'github.com' && parts.length >= 5 && (parts[2] === 'blob' || parts[2] === 'raw')) {
      return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${parts[3]}/${parts.slice(4).join('/')}`;
    }
    if (host === 'gitlab.com') {
      const marker = parts.indexOf('blob');
      if (marker >= 3 && parts[marker - 1] === '-') {
        return `https://gitlab.com/${parts.slice(0, marker - 1).join('/')}/-/raw/${parts.slice(marker + 1).join('/')}`;
      }
    }
  } catch {
    /* not a URL */
  }
  return url;
}

export function isMediaUrl(url: string): boolean {
  return /\.(m3u8|mpd|mp4|m4v|mkv|webm|ts|mp3|aac|m4a|ogg|flac)(\?|#|$)/i.test(url);
}

/** Links that must be resolved through TorrServe before playback. */
export function isTorrentUrl(url: string): boolean {
  return /^(magnet:|torrent:\/\/|torrserve:\/\/)/i.test(url) || /\.torrent(\?|#|$)/i.test(url);
}

export function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?|#|$)/i.test(url);
}

export function mediaKind(url: string): 'live' | 'movie' | 'item' {
  if (isTorrentUrl(url)) return 'movie';
  if (/\.(m3u8|mpd|ts|mpegts)(\?|#|$)/i.test(url)) return 'live';
  if (/\.(mp4|m4v|mkv|webm|avi|mov|mp3|aac|m4a|flac|ogg)(\?|#|$)/i.test(url)) return 'movie';
  return 'item';
}

/** Normalise whitespace and strip control characters from scraped labels. */
export function cleanLabel(value: string | null | undefined): string {
  if (!value) return '';
  // One pass: this runs for every title and description of a full TV guide.
  return value.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim();
}

/**
 * Catalog descriptions may contain HTML (font tags, images, line breaks).
 * Keep the markup for the detail panel, but cap pathological payloads and
 * drop inline data-URI images when they would blow up the item/cache size.
 */
export function prepareNameHtml(value: string | null | undefined): string | undefined {
  const raw = String(value || '').trim();
  if (!raw || !/<[a-z!/][^>]*>/i.test(raw)) return undefined;
  return raw.slice(0, 2000);
}

export function prepareDescriptionHtml(value: string | null | undefined): string | undefined {
  const raw = String(value || '').trim();
  if (!raw || !/<[a-z!/][^>]*>/i.test(raw)) return undefined;
  let html = raw;
  if (html.length > 120_000) {
    html = html.replace(/\ssrc=(["'])data:[^"']+\1/gi, '');
  }
  return html.slice(0, 120_000);
}

export function safeJsonParse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function uniq<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

export function sortRu(a: string, b: string): number {
  return a.localeCompare(b, 'ru', { sensitivity: 'base', numeric: true });
}

export function compareSemver(a: string, b: string): number {
  const left = String(a || '').replace(/^v/i, '').split('.').map((part) => parseInt(part, 10) || 0);
  const right = String(b || '').replace(/^v/i, '').split('.').map((part) => parseInt(part, 10) || 0);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}
