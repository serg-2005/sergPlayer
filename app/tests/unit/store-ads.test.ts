import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchText } from '../../src/data/fetch';
import { readKv, writeKv } from '../../src/modules/storage';
import { adsFeed, loadAds } from '../../src/store/ads';
import { settings } from '../../src/core/settings';
import { DEFAULT_ADS_FEED_URL, type AdsFeed } from '../../src/data/ads';

// The store talks to the network through fetchText and to IndexedDB through
// readKv/writeKv; mock all three so the stale-while-revalidate logic is
// exercised deterministically without real I/O.
vi.mock('../../src/data/fetch', () => ({
  fetchText: vi.fn(),
  describeFetchError: vi.fn((error: unknown) => (error instanceof Error ? error.message : String(error))),
}));
vi.mock('../../src/modules/storage', () => ({
  readKv: vi.fn(),
  writeKv: vi.fn(),
}));

const HOUR = 60 * 60 * 1000;

const cachedFeed: AdsFeed = {
  schema: 1,
  updatedAt: 0,
  defaults: { everyN: 8 },
  ads: [
    { id: 'a', title: 'Ad A' },
    { id: 'b', title: 'Ad B' },
  ],
};

const freshFeed: AdsFeed = {
  schema: 1,
  updatedAt: 0,
  defaults: { everyN: 8 },
  ads: [{ id: 'c', title: 'Fresh Ad' }],
};

beforeEach(() => {
  vi.clearAllMocks();
  adsFeed.value = null;
  settings.value = { ...settings.value, adsFeedUrl: '', adsEnabled: true };
  vi.mocked(readKv).mockResolvedValue(null);
  vi.mocked(writeKv).mockResolvedValue(undefined);
});

describe('loadAds stale-while-revalidate', () => {
  it('serves a fresh cache without any network request', async () => {
    vi.mocked(readKv).mockResolvedValue({ feed: cachedFeed, savedAt: Date.now() });
    const result = await loadAds();
    expect(fetchText).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, fromCache: true, count: 2 });
    expect(adsFeed.value?.ads.map((ad) => ad.id)).toEqual(['a', 'b']);
  });

  it('revalidates a stale cache and publishes the fetched feed', async () => {
    vi.mocked(readKv).mockResolvedValue({ feed: cachedFeed, savedAt: Date.now() - 2 * HOUR });
    vi.mocked(fetchText).mockResolvedValue(JSON.stringify(freshFeed));
    const result = await loadAds();
    expect(fetchText).toHaveBeenCalledTimes(1);
    expect(fetchText).toHaveBeenCalledWith(
      DEFAULT_ADS_FEED_URL,
      expect.objectContaining({ identity: false, timeoutMs: 15_000 }),
    );
    expect(result).toEqual({ ok: true, fromCache: false, count: 1 });
    expect(adsFeed.value?.ads.map((ad) => ad.id)).toEqual(['c']);
    expect(writeKv).toHaveBeenCalledWith('ads:feed', expect.objectContaining({ feed: freshFeed }));
  });

  it('keeps the cached feed when the refresh fails (ok:false, signal not empty)', async () => {
    vi.mocked(readKv).mockResolvedValue({ feed: cachedFeed, savedAt: Date.now() - 2 * HOUR });
    vi.mocked(fetchText).mockRejectedValue(new Error('network down'));
    const result = await loadAds();
    expect(result.ok).toBe(false);
    expect(result.fromCache).toBe(true);
    expect(result.count).toBe(2);
    expect(adsFeed.value?.ads.map((ad) => ad.id)).toEqual(['a', 'b']);
    expect(writeKv).not.toHaveBeenCalled();
  });

  it('always fetches when forced, even with a fresh cache', async () => {
    vi.mocked(readKv).mockResolvedValue({ feed: cachedFeed, savedAt: Date.now() });
    vi.mocked(fetchText).mockResolvedValue(JSON.stringify(freshFeed));
    const result = await loadAds(true);
    expect(fetchText).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true, fromCache: false, count: 1 });
    expect(adsFeed.value?.ads.map((ad) => ad.id)).toEqual(['c']);
  });

  it('uses a custom URL when one is configured', async () => {
    settings.value = { ...settings.value, adsFeedUrl: 'https://custom.example/feed.json' };
    vi.mocked(fetchText).mockResolvedValue(JSON.stringify(freshFeed));
    await loadAds();
    expect(fetchText).toHaveBeenCalledWith('https://custom.example/feed.json', expect.anything());
  });

  it('reports ok:false with an empty signal when there is no cache and the fetch fails', async () => {
    vi.mocked(fetchText).mockRejectedValue(new Error('offline'));
    const result = await loadAds();
    expect(result).toEqual({ ok: false, fromCache: false, count: 0 });
    expect(adsFeed.value).toBeNull();
  });

  it('rejects an invalid fetched feed but keeps the cache', async () => {
    vi.mocked(readKv).mockResolvedValue({ feed: cachedFeed, savedAt: Date.now() - 2 * HOUR });
    vi.mocked(fetchText).mockResolvedValue(JSON.stringify({ schema: 2, ads: [] }));
    const result = await loadAds();
    expect(result.ok).toBe(false);
    expect(result.fromCache).toBe(true);
    expect(adsFeed.value?.ads.map((ad) => ad.id)).toEqual(['a', 'b']);
  });
});
