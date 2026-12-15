import { signal } from '@preact/signals';

const LEGACY_DB_NAME = 'asp4-posters';

let legacyCleaned = false;

/** No-op signal kept for compatibility with UI subscribers. */
export const posterCacheVersion = signal(0);

/**
 * Rewrites high-resolution poster URLs into lightweight thumbnail URLs when
 * requested, so the browser caches appropriately sized bitmaps natively.
 */
export function optimizePosterUrl(url?: string, thumb = false): string | undefined {
  if (!url) return undefined;
  if (!thumb) return url;
  return url
    .replace(/^(https?:\/\/st\.kp\.yandex\.net\/images\/)film_big\/(\d+)\.jpg(\?.*)?$/i, '$1film_iphone/iphone360_$2.jpg$3')
    .replace(/^https?:\/\/kinopoiskapiunofficial\.tech\/images\/posters\/kp\/(\d+)\.jpg(\?.*)?$/i, 'https://st.kp.yandex.net/images/film_iphone/iphone360_$1.jpg$2')
    .replace(/^(https?:\/\/avatars\.mds\.yandex\.net\/get-kinopoisk-image\/[^/]+\/[^/]+)\/x?1000$/i, '$1/360')
    .replace(/^(https?:\/\/image\.tmdb\.org\/t\/p\/)(?:original|w500|w780)\/(.+)$/i, '$1w342/$2');
}

/**
 * Clears the legacy IndexedDB blob cache once so oversized bitmaps from
 * earlier versions do not occupy storage on the TV.
 */
export function hydratePosterCache(): void {
  if (legacyCleaned) return;
  legacyCleaned = true;
  if (typeof indexedDB === 'undefined') return;
  try {
    indexedDB.deleteDatabase(LEGACY_DB_NAME);
  } catch {
    // Ignore environments without IndexedDB write access.
  }
}

/** No-op: Chromium caches HTTP images natively without JS/canvas overhead. */
export function queueCachePoster(_url: string): void {
  // Intentionally empty.
}

/**
 * Returns the optimized poster URL directly for native browser caching.
 */
export function resolveCachedPoster(url?: string, thumb = false): string | undefined {
  return optimizePosterUrl(url, thumb);
}
