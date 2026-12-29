/** Shared Cyrillic text classification regexes kept outside `src/ui/` for i18n hygiene. */

const BAD_MARK_RE = /^(?:cam|ts|tc|scr|экранка)$/i;

export const LOW_QUALITY_RE =
  /(?:\b(?:cam|cam-?rip|hd-?cam(?:-?rip)?|ts|ts-?rip|hd-?ts(?:-?rip)?|super-?ts|s-?ts|tc|tc-?rip|hd-?tc(?:-?rip)?|telesynch?|telecine?|dvd-?scr|bd-?scr|hd-?scr|scr|scr-?rip|screen-?rip|screener|workprint)\b|экранк|камрип|тсрип|звук\s+с\s+(?:тс|ts|cam)|\[тс\]|\(тс\))/i;

const AUTH_ERROR_RE = /логин|парол|login|password|войдите|sign in/i;

export function isBadQualityMark(mark: string): boolean {
  return BAD_MARK_RE.test(mark.trim());
}

export function pickLowQualityTag(text: string): string {
  if (/\b(?:hd-?ts(?:-?rip)?|ts|ts-?rip|super-?ts|s-?ts|telesynch?)\b|тсрип|\[тс\]|\(тс\)|звук\s+с\s+(?:тс|ts)/i.test(text)) return 'TS';
  if (/\b(?:hd-?tc(?:-?rip)?|tc|tc-?rip|telecine?)\b/i.test(text)) return 'TC';
  if (/\b(?:dvd-?scr|bd-?scr|hd-?scr|scr|scr-?rip|screen-?rip|screener|workprint)\b/i.test(text)) return 'SCR';
  return 'CAM';
}

export function stripLowQualityFromBadge(badge?: string): string | undefined {
  if (!badge) return undefined;
  const cleaned = badge
    .split(/\s*·\s*/)
    .map((s) => s.trim())
    .filter((s) => s && !BAD_MARK_RE.test(s))
    .join(' · ');
  return cleaned || undefined;
}

export function isAuthErrorMessage(msg: string): boolean {
  return AUTH_ERROR_RE.test(msg);
}

/** Classifies a release title/label as a low-quality screener tag, or '' if not. */
export function classifyLowQuality(text: string): string {
  const s = String(text || '');
  if (!LOW_QUALITY_RE.test(s)) return '';
  return pickLowQualityTag(s);
}

/** Returns true if the string looks like a non-Cyrillic foreign title. */
export function isForeignLatin(str: string): boolean {
  const s = String(str || '').trim();
  if (!s || /[а-яё]/i.test(s)) return false;
  const letters = s.replace(/[^a-z]+/gi, '').toLowerCase();
  if (letters.length < 2) return false;
  if (/^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x|hd|uhd|tv|ru|rus|eng|sub|dub|mvo|dvo|avo|remux|uncut|extended|directorscut|season|webdl|webrip|bdrip|hdtv|dvdrip|satrip|hevc|hdr|avc)$/.test(letters)) {
    return false;
  }
  return true;
}

/** Normalizes a movie/series title for fuzzy comparison across parsers. */
export function normTitleKey(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, '');
}
