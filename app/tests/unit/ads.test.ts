import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activeAds,
  DEFAULT_ADS_FEED_URL,
  effectiveAdsFeedUrl,
  insertAds,
  validateAdsFeed,
  type AdDef,
} from '../../src/data/ads';
import { openExternalUrl } from '../../src/core/external';

function feed(ads: unknown[], defaults?: Record<string, unknown>): unknown {
  return { schema: 1, updatedAt: 0, defaults: { everyN: 8, ...defaults }, ads };
}

const ad = (over: Partial<AdDef> = {}): AdDef => ({ id: 'a', title: 'Ad', ...over });

describe('validateAdsFeed', () => {
  it('accepts a well-formed feed and normalises dates', () => {
    const result = validateAdsFeed(
      feed([{ id: 'a', title: 'T', url: 'https://x.com', start: '2026-01-01T00:00:00Z', weight: 3 }]),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.feed.schema).toBe(1);
      expect(result.feed.ads[0].id).toBe('a');
      expect(result.feed.ads[0].start).toBe('2026-01-01T00:00:00.000Z');
      expect(result.feed.ads[0].weight).toBe(3);
    }
  });

  it('rejects a wrong schema or non-array ads', () => {
    expect(validateAdsFeed({ schema: 2, ads: [] }).ok).toBe(false);
    expect(validateAdsFeed({ schema: 1, ads: 'nope' }).ok).toBe(false);
    expect(validateAdsFeed(null).ok).toBe(false);
  });

  it('enforces the 200-ad limit', () => {
    const many = Array.from({ length: 201 }, (_, i) => ({ id: `a${i}`, title: 'T' }));
    expect(validateAdsFeed(feed(many)).ok).toBe(false);
    expect(validateAdsFeed(feed(many.slice(0, 200))).ok).toBe(true);
  });

  it('requires non-empty id/title within 120 chars and unique ids', () => {
    expect(validateAdsFeed(feed([{ id: '', title: 'T' }])).ok).toBe(false);
    expect(validateAdsFeed(feed([{ id: 'a', title: '' }])).ok).toBe(false);
    expect(validateAdsFeed(feed([{ id: 'a', title: 'x'.repeat(121) }])).ok).toBe(false);
    expect(validateAdsFeed(feed([{ id: 'a', title: 'A' }, { id: 'a', title: 'B' }])).ok).toBe(false);
  });

  it('rejects unsafe or non-http urls', () => {
    expect(validateAdsFeed(feed([{ id: 'a', title: 'T', url: 'javascript:alert(1)' }])).ok).toBe(false);
    expect(validateAdsFeed(feed([{ id: 'a', title: 'T', url: 'ftp://x.com' }])).ok).toBe(false);
    expect(validateAdsFeed(feed([{ id: 'a', title: 'T', image: 'data:image/png;base64,xx' }])).ok).toBe(false);
    expect(validateAdsFeed(feed([{ id: 'a', title: 'T', video: 'http://x.com/v.mp4' }])).ok).toBe(true);
  });

  it('validates everyN and weight ranges', () => {
    expect(validateAdsFeed(feed([], { everyN: 1 })).ok).toBe(false);
    expect(validateAdsFeed(feed([], { everyN: 51 })).ok).toBe(false);
    expect(validateAdsFeed(feed([{ id: 'a', title: 'T', weight: 0 }])).ok).toBe(false);
    expect(validateAdsFeed(feed([{ id: 'a', title: 'T', weight: 101 }])).ok).toBe(false);
  });

  it('rejects unparseable dates', () => {
    expect(validateAdsFeed(feed([{ id: 'a', title: 'T', start: 'not-a-date' }])).ok).toBe(false);
  });
});

describe('effectiveAdsFeedUrl', () => {
  it('falls back to the owner default for empty or whitespace input', () => {
    expect(effectiveAdsFeedUrl('')).toBe(DEFAULT_ADS_FEED_URL);
    expect(effectiveAdsFeedUrl('   ')).toBe(DEFAULT_ADS_FEED_URL);
    expect(DEFAULT_ADS_FEED_URL).toMatch(/^https:\/\//);
  });

  it('returns the trimmed custom URL when one is provided', () => {
    expect(effectiveAdsFeedUrl('https://example.com/feed.json')).toBe('https://example.com/feed.json');
    expect(effectiveAdsFeedUrl('  https://example.com/feed.json  ')).toBe('https://example.com/feed.json');
  });
});

describe('activeAds', () => {
  const now = Date.parse('2026-06-15T00:00:00Z');
  it('filters by start/end window', () => {
    const ads: AdDef[] = [
      ad({ id: 'future', start: '2026-07-01T00:00:00Z' }),
      ad({ id: 'past', end: '2026-01-01T00:00:00Z' }),
      ad({ id: 'current', start: '2026-01-01T00:00:00Z', end: '2026-12-31T00:00:00Z' }),
      ad({ id: 'always' }),
    ];
    const active = activeAds({ schema: 1, updatedAt: 0, defaults: { everyN: 8 }, ads }, now).map((a) => a.id);
    expect(active).toEqual(['current', 'always']);
  });

  it('returns empty for a null feed', () => {
    expect(activeAds(null, now)).toEqual([]);
  });
});

describe('insertAds', () => {
  const items = [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '5' }, { id: '6' }];

  it('inserts an ad after every Nth item and builds adMap', () => {
    const { items: mixed, adMap } = insertAds(items, [ad()], 2);
    expect(mixed).toHaveLength(9);
    expect(adMap.size).toBe(3);
    expect(mixed.map((i) => i.id)).toEqual(['1', '2', 'ad:a:0', '3', '4', 'ad:a:1', '5', '6', 'ad:a:2']);
  });

  it('rotates deterministically by weight', () => {
    const ads = [ad({ id: 'a', weight: 1 }), ad({ id: 'b', weight: 3 })];
    const { items: mixed } = insertAds([{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }], ads, 1);
    const adIds = mixed.filter((i) => i.id.startsWith('ad:')).map((i) => i.id);
    expect(adIds).toEqual(['ad:a:0', 'ad:b:1', 'ad:b:2', 'ad:b:3']);
  });

  it('builds a MediaItem-compatible pseudo item', () => {
    const { items: mixed, adMap } = insertAds([{ id: '1' }, { id: '2' }], [ad({ image: 'https://x/p.png', video: 'https://x/v.mp4' })], 2);
    const pseudo = mixed[2] as { id: string; name: string; url: string; kind: string; logo?: string; group: string };
    expect(pseudo.name).toBe('Ad');
    expect(pseudo.url).toBe('https://x/v.mp4');
    expect(pseudo.kind).toBe('item');
    expect(pseudo.group).toBe('ads');
    expect(pseudo.logo).toBe('https://x/p.png');
    expect(adMap.get('ad:a:0')?.id).toBe('a');
  });

  it('leaves items unchanged when there are no ads', () => {
    const { items: mixed, adMap } = insertAds(items, [], 2);
    expect(mixed).toEqual(items);
    expect(adMap.size).toBe(0);
  });

  it('handles empty items', () => {
    const { items: mixed, adMap } = insertAds([], [ad()], 2);
    expect(mixed).toEqual([]);
    expect(adMap.size).toBe(0);
  });
});

describe('openExternalUrl', () => {
  const w = window as unknown as Record<string, unknown>;
  let originalOpen: unknown;
  let originalWebOS: unknown;
  let originalBridge: unknown;

  beforeEach(() => {
    originalOpen = w.open;
    originalWebOS = w.webOS;
    originalBridge = w.PalmServiceBridge;
  });
  afterEach(() => {
    w.open = originalOpen;
    w.webOS = originalWebOS;
    w.PalmServiceBridge = originalBridge;
    vi.restoreAllMocks();
  });

  it('opens http(s) via window.open in a browser', () => {
    delete w.webOS;
    delete w.PalmServiceBridge;
    const open = vi.fn();
    w.open = open;
    expect(openExternalUrl('https://example.com/landing')).toBe(true);
    expect(open).toHaveBeenCalledWith('https://example.com/landing', '_blank', 'noopener');
  });

  it('rejects javascript:, data: and empty urls', () => {
    const open = vi.fn();
    w.open = open;
    expect(openExternalUrl('javascript:alert(1)')).toBe(false);
    expect(openExternalUrl('data:text/html,xx')).toBe(false);
    expect(openExternalUrl('')).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it('launches the webOS browser over Luna', () => {
    const request = vi.fn();
    w.webOS = { service: { request } };
    expect(openExternalUrl('https://example.com')).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    const [service, options] = request.mock.calls[0] as [string, { method: string; parameters: unknown }];
    expect(service).toBe('luna://com.webos.applicationManager');
    expect(options.method).toBe('launch');
    expect(options.parameters).toEqual({ id: 'com.webos.app.browser', params: { target: 'https://example.com' } });
  });

  it('falls back to PalmServiceBridge', () => {
    const call = vi.fn();
    class Bridge {
      onservicecallback: ((r: string) => void) | null = null;
      call = call;
    }
    w.webOS = {};
    w.PalmServiceBridge = Bridge;
    expect(openExternalUrl('https://example.com')).toBe(true);
    expect(call).toHaveBeenCalledTimes(1);
    expect(call.mock.calls[0][0]).toBe('luna://com.webos.applicationManager/launch');
  });
});