/**
 * Ads feed store. The feed arrives from one of two channels:
 *  - a remote JSON URL — the owner's centralized feed by default
 *    (DEFAULT_ADS_FEED_URL), or a custom adsFeedUrl from settings — refreshed
 *    at most once an hour and cached in IndexedDB;
 *  - a local push from the phone service / dashboard (setLocalAds).
 * The signal is read by the catalog grid; loading never blocks the first render.
 *
 * Loading is stale-while-revalidate: a valid cache is published immediately,
 * then revalidated in the background when forced or older than an hour. A
 * failed refresh keeps the cached feed and never throws, so the app stays
 * usable offline.
 */
import { signal } from '@preact/signals';
import { settings } from '../core/settings';
import { logger } from '../core/logger';
import { describeFetchError, fetchText } from '../data/fetch';
import { activeAds, effectiveAdsFeedUrl, validateAdsFeed, type AdsFeed } from '../data/ads';
import { readKv, writeKv } from '../modules/storage';

const KV_KEY = 'ads:feed';
const REFRESH_MS = 60 * 60 * 1000;
/** Store-build feed cap: ≤200 ads and ≤200 KB of JSON (see docs/ADS.md). */
const MAX_FEED_BYTES = 200 * 1024;

export const adsFeed = signal<AdsFeed | null>(null);

/** Outcome of a load, for the «Проверить ленту» UI. */
export interface AdsLoadResult {
  /** A feed is available (freshly fetched or served from cache). */
  ok: boolean;
  /** The published feed came from the cache rather than a fresh fetch. */
  fromCache: boolean;
  /** Number of active ads in the published feed. */
  count: number;
}

interface CachedFeed {
  feed: AdsFeed;
  savedAt: number;
}

function readCached(raw: unknown): CachedFeed | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as { feed?: unknown; savedAt?: unknown };
  const validated = validateAdsFeed(value.feed);
  if (!validated.ok) return null;
  const savedAt = Number(value.savedAt);
  return { feed: validated.feed, savedAt: Number.isFinite(savedAt) ? savedAt : 0 };
}

/**
 * Loads the feed with stale-while-revalidate semantics:
 *  1. read the IndexedDB cache and publish it immediately when valid;
 *  2. when forced or the cache is older than an hour, fetch the effective URL
 *     (owner default unless overridden), validate, cache and publish it;
 *  3. on a network/parse/validation failure keep the cached feed, log a warning
 *     and report ok:false — never throw, so initAds and offline use are safe.
 * A fresh cache (<1h) without force is served without any network request.
 */
export async function loadAds(force = false): Promise<AdsLoadResult> {
  const cached = readCached(await readKv(KV_KEY));
  if (cached) adsFeed.value = cached.feed;

  const url = effectiveAdsFeedUrl(settings.value.adsFeedUrl);
  const stale = !cached || Date.now() - cached.savedAt > REFRESH_MS;

  if (force || stale) {
    try {
      const text = await fetchText(url, { identity: false, timeoutMs: 15_000, maxBytes: MAX_FEED_BYTES });
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('Лента рекламы: некорректный JSON');
      }
      const validated = validateAdsFeed(parsed);
      if (!validated.ok) throw new Error(validated.error);
      adsFeed.value = validated.feed;
      await writeKv(KV_KEY, { feed: validated.feed, savedAt: Date.now() } satisfies CachedFeed);
      return { ok: true, fromCache: false, count: activeAds(validated.feed, Date.now()).length };
    } catch (error) {
      // Keep whatever cache was published above; surface the failure softly.
      logger.warn('ads', describeFetchError(error));
      return { ok: false, fromCache: Boolean(cached), count: cached ? activeAds(cached.feed, Date.now()).length : 0 };
    }
  }

  // Fresh cache: serve it without touching the network.
  return { ok: Boolean(cached), fromCache: true, count: cached ? activeAds(cached.feed, Date.now()).length : 0 };
}

/** Stores a feed pushed from the phone/dashboard and publishes it immediately. */
export async function setLocalAds(feed: AdsFeed): Promise<void> {
  adsFeed.value = feed;
  await writeKv(KV_KEY, { feed, savedAt: Date.now() } satisfies CachedFeed);
}

/** Boot hook: load the cached/remote feed without blocking the first render. */
export function initAds(): void {
  void loadAds().catch((error) => logger.warn('ads', describeFetchError(error)));
}