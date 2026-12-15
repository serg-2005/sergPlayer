import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearCardSearchCache,
  dedupeCardItems,
  getCachedCardItems,
  runMissingResourceSearch,
  runSearchMore,
} from '../../src/data/card-search-service';
import type { CardSearchContext, MediaItem } from '../../src/data/models';
import { cardSearchers, deregisterModule, registerCardSearcher } from '../../src/modules/registry';

function makeCard(missingResources: string[] = []): CardSearchContext {
  return {
    meta: {
      id: 'card:test:1',
      name: 'Test Movie',
      url: 'catalog://item/movies/test1',
      kind: 'page',
    },
    missingResources,
    missingLabels: { tk: 'SourceTK', fx: 'SourceFX' },
    canSearchMore: true,
    query: {
      id: 'movie:test:2026',
      title: 'Тестовый фильм',
      origTitle: 'Test Movie',
      year: '2026',
      kind: 'movie',
      kpId: '123456',
    },
  };
}

describe('card-search-service', () => {
  afterEach(() => {
    clearCardSearchCache();
    deregisterModule('test.res.rt');
    deregisterModule('test.res.tk');
    deregisterModule('test.res.fx');
    deregisterModule('test.bal');
    deregisterModule('test.searcher');
  });

  it('skips background search when missingResources is empty', async () => {
    const searchSpy = vi.fn(async () => []);
    registerCardSearcher({
      id: 'res-tk',
      name: 'SourceTK',
      role: 'resource',
      resourceCode: 'tk',
      moduleId: 'test.res.tk',
      search: searchSpy,
    });

    const result = await runMissingResourceSearch('catalog://item/movies/1', makeCard([]));
    expect(result).toEqual({ added: 0, checked: [] });
    expect(searchSpy).not.toHaveBeenCalled();
  });

  it('runs only missing resource searchers, caches results, and does not re-run checked codes', async () => {
    const rtSpy = vi.fn(async () => []);
    const tkSpy = vi.fn(async (): Promise<MediaItem[]> => [
      { id: 'tk:1', name: 'TK Hit', url: 'tk://film/test-movie', kind: 'page', group: 'TK' },
    ]);
    const fxSpy = vi.fn(async (): Promise<MediaItem[]> => [
      { id: 'fx:1', name: 'FX Hit', url: 'fx://post/42', kind: 'page', group: 'FX' },
    ]);

    registerCardSearcher({
      id: 'res-rt',
      name: 'SourceRT',
      role: 'resource',
      resourceCode: 'rt',
      moduleId: 'test.res.rt',
      search: rtSpy,
    });
    registerCardSearcher({
      id: 'res-tk',
      name: 'SourceTK',
      role: 'resource',
      resourceCode: 'tk',
      moduleId: 'test.res.tk',
      search: tkSpy,
    });
    registerCardSearcher({
      id: 'res-fx',
      name: 'SourceFX',
      role: 'resource',
      resourceCode: 'fx',
      moduleId: 'test.res.fx',
      search: fxSpy,
    });

    const streamed: MediaItem[] = [];
    const progressLog: string[][] = [];
    const res1 = await runMissingResourceSearch('catalog://item/movies/2', makeCard(['tk', 'fx']), {
      onProgress: (names) => progressLog.push(names),
      onItems: (items) => streamed.push(...items),
    });

    expect(rtSpy).not.toHaveBeenCalled();
    expect(tkSpy).toHaveBeenCalledTimes(1);
    expect(fxSpy).toHaveBeenCalledTimes(1);
    expect(res1.added).toBe(2);
    expect(res1.checked.sort()).toEqual(['fx', 'tk']);
    expect(streamed.map((i) => i.url).sort()).toEqual(['fx://post/42', 'tk://film/test-movie']);
    expect(progressLog.length).toBeGreaterThan(0);

    const cached = getCachedCardItems('catalog://item/movies/2');
    expect(cached?.items).toHaveLength(2);
    expect(cached?.resolvedMissing.has('tk')).toBe(true);

    // Second invocation for the same card skips already-checked codes
    const res2 = await runMissingResourceSearch('catalog://item/movies/2', makeCard(['tk', 'fx']));
    expect(res2).toEqual({ added: 0, checked: [] });
    expect(tkSpy).toHaveBeenCalledTimes(1);
  });

  it('runSearchMore queries balancers, searchers, and resource searchers and deduplicates hits', async () => {
    const order: string[] = [];
    registerCardSearcher({
      id: 'res-rt',
      name: 'SourceRT',
      role: 'resource',
      resourceCode: 'rt',
      moduleId: 'test.res.rt',
      search: async () => {
        order.push('resource');
        return [
          {
            id: 'rt:dup',
            name: 'Duplicate Torrent',
            url: 'magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&dn=dup',
            kind: 'movie',
          },
        ];
      },
    });
    registerCardSearcher({
      id: 'bal',
      name: 'Balancers',
      role: 'balancer',
      moduleId: 'test.bal',
      search: async () => {
        order.push('balancer');
        return [{ id: 'b:1', name: 'Stream 1080p', url: 'https://cdn.example/master.m3u8', kind: 'movie' }];
      },
    });
    registerCardSearcher({
      id: 'jr',
      name: 'Aggregator',
      role: 'searcher',
      moduleId: 'test.searcher',
      search: async () => {
        order.push('searcher');
        return [
          {
            id: 'jr:1',
            name: 'Torrent 4K',
            url: 'magnet:?xt=urn:btih:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA&tr=http://tracker',
            kind: 'movie',
          },
          {
            id: 'jr:2',
            name: 'Torrent 1080p',
            url: 'magnet:?xt=urn:btih:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            kind: 'movie',
          },
        ];
      },
    });

    const collected: MediaItem[] = [];
    const existingOnPage: MediaItem[] = [
      { id: 'pre:1', name: 'Pre-indexed', url: 'https://cdn.example/master.m3u8', kind: 'movie' },
    ];
    const res = await runSearchMore('catalog://item/movies/3', makeCard([]), {
      existingItems: existingOnPage,
      onItems: (items) => collected.push(...items),
    });

    expect(order[0]).toBe('balancer');
    expect(order[1]).toBe('searcher');
    expect(order[2]).toBe('resource');
    expect(res.totalSearchers).toBe(3);
    // m3u8 already on page + duplicate BTIH collapsed to 1 -> 2 unique new items added
    expect(res.added).toBe(2);
    expect(collected).toHaveLength(2);
  });

  it('dedupeCardItems filters duplicates by URL and BTIH', () => {
    const existing: MediaItem[] = [
      { id: '1', name: 'A', url: 'https://example.com/a.m3u8', kind: 'movie' },
      { id: '2', name: 'B', url: 'magnet:?xt=urn:btih:1111222233334444555566667777888899990000', kind: 'movie' },
    ];
    const incoming: MediaItem[] = [
      { id: '3', name: 'A dup', url: 'HTTPS://EXAMPLE.COM/A.M3U8', kind: 'movie' },
      { id: '4', name: 'B dup', url: 'magnet:?xt=urn:btih:1111222233334444555566667777888899990000&dn=test', kind: 'movie' },
      { id: '5', name: 'C fresh', url: 'https://example.com/c.m3u8', kind: 'movie' },
    ];
    const added = dedupeCardItems(existing, incoming);
    expect(added).toHaveLength(1);
    expect(added[0].id).toBe('5');
  });

  it('deregisterModule removes registered cardSearchers', () => {
    registerCardSearcher({
      id: 'temp',
      name: 'Temp',
      role: 'balancer',
      moduleId: 'test.bal',
      search: async () => [],
    });
    expect(cardSearchers.value.some((s) => s.moduleId === 'test.bal')).toBe(true);
    deregisterModule('test.bal');
    expect(cardSearchers.value.some((s) => s.moduleId === 'test.bal')).toBe(false);
  });
});
