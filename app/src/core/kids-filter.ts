/**
 * 16+ content filter for Kids profiles (`profile.kids === true`).
 * Blocks items tagged 16+/18+/21+/NC-17/TV-MA, explicit adult keywords,
 * 18+ stand-up shows, and untagged horror/thriller/crime releases while
 * keeping 0+/6+/12+/PG-13/TV-14 and family/children content visible.
 */
import type { MediaItem } from '../data/models';
import { activeProfile } from '../store/profiles';
import type { CustomHomeCategory } from '../store/vitrine';

const EXPLICIT_ADULT_RE =
  /(?:^|[^a-zа-яё0-9])(?:секс[а-яё]*|эротик[а-яё]*|эротич[а-яё]*|порно[а-яё]*|хентай[а-яё]*|интим[а-яё]*|бдсм|стриптиз[а-яё]*|проститут[а-яё]*|эскорт[а-яё]*|бордел[а-яё]*|сутен[её]р[а-яё]*|фетиш[а-яё]*|орги[ияюей]|разврат[а-яё]*|похот[а-яё]*|милф[а-яё]*|свингер[а-яё]*|вебкам[а-яё]*|камасутр[а-яё]*|для\s+взрослых|только\s+взрослым|без\s+цензур[ыа]|sex(?:ual|y|tape)?|erotic[a-z]*|porn[a-z]*|hentai|xxx|nsfw|bdsm|milf|onlyfans|playboy|stripper[a-z]*|striptease|escort|prostitut[a-z]*|fetish|orgy|orgies|swinger[a-z]*|webcam|kamasutra|adult\s+only|uncensored|18\+|21\+)(?=$|[^a-zа-яё0-9])/i;

const AGE_PLUS_RE =
  /(?:^|[\s([|·,/])(0|6|12|16|18|21)\+(?=$|[\s)\]|·,/.!?:;])/g;

const AGE_WORD_RE = /\bage\s*(0|6|12|16|18|21)\b/i;

const ADULT_SHOW_RE =
  /камеди\s+клаб|comedy\s+club|женский\s+стендап|(?:^|[^a-zа-яё0-9])(?:stand\s*up|стендап)(?=$|[^a-zа-яё0-9])|прожарка|что\s+было\s+дальше|однажды\s+в\s+россии/i;

const KIDS_FAMILY_RE = /(?:детск|семейн|children|family)/i;

const MATURE_GENRE_RE =
  /(?:^|[^a-zа-яё0-9])(?:ужас[ыао]?|триллер[ы]?|криминал[ьнa-я]*|слэшер|нуар|horror|thriller|crime|slasher|gore)(?=$|[^a-zа-яё0-9])/i;

const BLOCKED_PRESET_IDS = new Set(['preset:horror', 'preset:crime', 'preset:action']);

export interface AgeCheckMeta {
  age?: number | string;
  badge?: string;
  name?: string;
  title?: string;
  origTitle?: string;
  description?: string;
  genres?: string;
  group?: string;
  kind?: string;
}

export function isKidsProfileActive(): boolean {
  return Boolean(activeProfile.value?.kids);
}

/** Returns true when a free-text search query should be blocked in Kids mode. */
export function isBlockedKidsSearchQuery(query: string): boolean {
  const q = String(query || '').trim();
  if (!q) return false;
  if (EXPLICIT_ADULT_RE.test(q) || ADULT_SHOW_RE.test(q) || MATURE_GENRE_RE.test(q)) {
    return true;
  }
  const age = extractAgeRating({ title: q });
  return age !== null && age >= 16;
}

/** Extracts the highest numeric age rating found on a card/item, or null if untagged. */
export function extractAgeRating(meta: AgeCheckMeta): number | null {
  if (typeof meta.age === 'number' && Number.isFinite(meta.age) && meta.age >= 0) {
    return meta.age;
  }
  if (typeof meta.age === 'string' && meta.age.trim()) {
    const numMatch = /(\d{1,2})/.exec(meta.age);
    if (numMatch) {
      const n = Number(numMatch[1]);
      if (Number.isFinite(n) && n >= 0 && n <= 21) return n;
    }
  }

  const hay = [meta.badge, meta.name, meta.title, meta.genres, meta.group, meta.description]
    .filter(Boolean)
    .join(' ');
  if (!hay) return null;

  let maxAge: number | null = null;
  AGE_PLUS_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = AGE_PLUS_RE.exec(hay)) !== null) {
    const n = Number(m[1]);
    if (maxAge === null || n > maxAge) maxAge = n;
  }
  if (maxAge !== null) return maxAge;

  const wm = AGE_WORD_RE.exec(hay);
  if (wm) return Number(wm[1]);

  if (/\b(?:NC-17|TV-MA|XXX)\b/i.test(hay)) return 18;
  if (/\bTV-14\b/i.test(hay)) return 14;
  if (/\bPG-13\b/i.test(hay)) return 12;
  if (/\b(?:TV-Y|TV-G|TV-PG)\b/i.test(hay)) return 6;
  return null;
}

export function isAllowedForKidsMeta(meta: AgeCheckMeta): boolean {
  const titleAndTags = [meta.name, meta.title, meta.origTitle, meta.badge, meta.genres, meta.group]
    .filter(Boolean)
    .join(' ');
  const fullText = `${titleAndTags} ${meta.description || ''}`;
  if (EXPLICIT_ADULT_RE.test(fullText)) return false;

  const age = extractAgeRating(meta);
  if (age !== null) return age < 16;

  if (ADULT_SHOW_RE.test(titleAndTags)) return false;

  const genresOrGroup = [meta.genres, meta.group].filter(Boolean).join(' ');
  const isFamilyTagged = KIDS_FAMILY_RE.test(genresOrGroup) && meta.kind !== 'anime';
  if (!isFamilyTagged && MATURE_GENRE_RE.test(genresOrGroup)) return false;

  return true;
}

export function isAllowedForKidsItem(item: MediaItem): boolean {
  return isAllowedForKidsMeta({
    age: item.age,
    badge: item.badge,
    name: item.name,
    origTitle: item.origTitle,
    description: item.description,
    genres: item.genres,
    group: item.group,
    kind: item.kind,
  });
}

export function isAllowedForKidsCatalogItem(item: {
  age?: number;
  badge?: string;
  title?: string;
  origTitle?: string;
  description?: string;
  genres?: string;
  kind?: string;
}): boolean {
  return isAllowedForKidsMeta({
    age: item.age,
    badge: item.badge,
    title: item.title,
    origTitle: item.origTitle,
    description: item.description,
    genres: item.genres,
    kind: item.kind,
  });
}

export function isAllowedForKidsRow(rowId: string, custom?: CustomHomeCategory): boolean {
  if (BLOCKED_PRESET_IDS.has(rowId)) return false;
  if (custom) {
    const text = `${custom.label || ''} ${custom.query || ''}`;
    if (EXPLICIT_ADULT_RE.test(text) || ADULT_SHOW_RE.test(text) || MATURE_GENRE_RE.test(text)) {
      return false;
    }
  }
  return true;
}
