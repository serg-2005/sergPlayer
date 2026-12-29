import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchRemoteSkipSegments,
  mergeRemoteSkipSegments,
  mergeSkipSegments,
  parseAniSkip,
  parseArmMalId,
  parseIntroDb,
  parseJikanAnimeSearch,
  parseSkipDb,
  parseTheIntroDb,
  resolveEffectivePreviewEnabled,
  resolveOpeningCountdownSec,
} from '../../src/media/skip-segments';
import {
  buildSeriesSkipKey,
  clearManualSkipRange,
  formatSecMmSs,
  loadManualSkipRanges,
  parseTimeInputToSec,
  saveManualSkipRanges,
  SERIES_SKIP_PREFS_KEY,
  SERIES_SKIP_PREFS_MAX_ENTRIES,
} from '../../src/media/series-skip-prefs';

describe('skip-segments parsers', () => {
  it('parses TheIntroDB v3 segments array, v3 segments object, and v2 top-level fields', () => {
    const v3Arr = parseTheIntroDb({
      segments: [
        { type: 'intro', start_ms: 15000, end_ms: 95000 },
        { kind: 'outro', start_sec: 2200, end_sec: 2350 },
      ],
    }, 2400);
    expect(v3Arr).toEqual([
      { kind: 'intro', startSec: 15, endSec: 95, source: 'theintrodb' },
      { kind: 'credits', startSec: 2200, endSec: 2350, source: 'theintrodb' },
    ]);

    const v3Obj = parseTheIntroDb({
      segments: {
        recap: { start_sec: 0, end_sec: 45 },
        intro: [{ startTime: 46, endTime: 130 }],
        outro: { start: 2100, end: 2250 },
      },
    }, 2400);
    expect(v3Obj).toEqual([
      { kind: 'recap', startSec: 0, endSec: 45, source: 'theintrodb' },
      { kind: 'intro', startSec: 46, endSec: 130, source: 'theintrodb' },
      { kind: 'credits', startSec: 2100, endSec: 2250, source: 'theintrodb' },
    ]);

    const v2 = parseTheIntroDb({
      intro: [{ start_ms: 10000, end_ms: 300000 }], // 290s valid (<= 300s)
      credits: [{ start_ms: 2300000, end_ms: 2400000 }],
    }, 2400);
    expect(v2).toEqual([
      { kind: 'intro', startSec: 10, endSec: 300, source: 'theintrodb' },
      { kind: 'credits', startSec: 2300, endSec: 2400, source: 'theintrodb' },
    ]);
  });

  it('parses SkipDB and ignores out-of-range matches while mapping outro to credits', () => {
    const segs = parseSkipDb({
      segments: {
        intro: { start_ms: 20000, end_ms: 105000, match: 'exact' },
        recap: { start_ms: 0, end_ms: 30000, match: 'out-of-range' },
        outro: { start_sec: 2250, end_sec: 2380, match: 'exact' },
      },
    }, 2400);
    expect(segs).toEqual([
      { kind: 'intro', startSec: 20, endSec: 105, source: 'skipdb' },
      { kind: 'credits', startSec: 2250, endSec: 2380, source: 'skipdb' },
    ]);
  });

  it('parses IntroDB responses cleanly', () => {
    const segs = parseIntroDb({
      intro: { start_sec: 12, end_sec: 88 },
      outro: { start_ms: 2200000, end_ms: 2380000 },
    }, 2400);
    expect(segs).toEqual([
      { kind: 'intro', startSec: 12, endSec: 88, source: 'introdb' },
      { kind: 'credits', startSec: 2200, endSec: 2380, source: 'introdb' },
    ]);
  });

  it('parses AniSkip, ARM array/object, and Jikan v4 scoring', () => {
    expect(parseAniSkip({ found: false, results: [] }, 1440)).toEqual([]);

    const ani = parseAniSkip({
      found: true,
      results: [
        { skipType: 'op', interval: { startTime: 30, endTime: 120 } },
        { skipType: 'recap', interval: { startTime: 0, endTime: 28 } },
        { skipType: 'ed', interval: { startTime: 1320, endTime: 1410 } },
      ],
    }, 1440);
    expect(ani).toEqual([
      { kind: 'intro', startSec: 30, endSec: 120, source: 'aniskip' },
      { kind: 'recap', startSec: 0, endSec: 28, source: 'aniskip' },
      { kind: 'credits', startSec: 1320, endSec: 1410, source: 'aniskip' },
    ]);

    expect(parseArmMalId([{ myanimelist: 16498 }])).toBe(16498);
    expect(parseArmMalId({ myanimelist: 21 })).toBe(21);
    expect(parseArmMalId({})).toBeNull();

    const jikanId = parseJikanAnimeSearch(
      {
        data: [
          { mal_id: 1, title: 'Attack on Titan Movie', year: 2018 },
          { mal_id: 16498, title: 'Shingeki no Kyojin', title_english: 'Attack on Titan', aired: { prop: { from: { year: 2013 } } } },
        ],
      },
      'Attack on Titan',
      2013,
    );
    expect(jikanId).toBe(16498);
  });

  it('merges 4 remote DBs in priority order and lets manual override mkv/remote (deleting auto recap)', () => {
    const remote = mergeRemoteSkipSegments(
      [{ kind: 'intro', startSec: 10, endSec: 60, source: 'theintrodb' }],
      [
        { kind: 'intro', startSec: 12, endSec: 62, source: 'introdb' },
        { kind: 'recap', startSec: 0, endSec: 25, source: 'introdb' },
      ],
      [
        { kind: 'recap', startSec: 0, endSec: 20, source: 'skipdb' },
        { kind: 'credits', startSec: 2200, endSec: 2350, source: 'skipdb' },
      ],
      [
        { kind: 'credits', startSec: 2100, endSec: 2250, source: 'aniskip' },
      ],
    );
    expect(remote).toEqual([
      { kind: 'intro', startSec: 10, endSec: 60, source: 'theintrodb' },
      { kind: 'recap', startSec: 0, endSec: 25, source: 'introdb' },
      { kind: 'credits', startSec: 2200, endSec: 2350, source: 'skipdb' },
    ]);

    const mkv = [{ kind: 'intro' as const, startSec: 15, endSec: 75, source: 'mkv' as const }];
    const merged = mergeSkipSegments(
      mkv,
      remote,
      { startSec: 40, endSec: 95 },
      { startSec: 0, endSec: 38 },
    );
    expect(merged.find((s) => s.kind === 'intro')).toEqual({ kind: 'intro', startSec: 40, endSec: 95, source: 'manual' });
    expect(merged.find((s) => s.kind === 'preview')).toEqual({ kind: 'preview', startSec: 0, endSec: 38, source: 'manual' });
    expect(merged.find((s) => s.kind === 'recap')).toBeUndefined();
    expect(merged.find((s) => s.kind === 'credits')).toEqual({ kind: 'credits', startSec: 2200, endSec: 2350, source: 'skipdb' });
  });

  it('falls back from TheIntroDB v3 to v2 when v3 returns empty', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('theintrodb.org/v3/')) {
        return new Response(JSON.stringify({ segments: [] }), { status: 200 });
      }
      if (url.includes('theintrodb.org/v2/')) {
        return new Response(JSON.stringify({ intro: [{ start_ms: 15000, end_ms: 85000 }] }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }));
    try {
      const segs = await fetchRemoteSkipSegments({
        imdbId: 'tt9999991',
        season: 2,
        episode: 3,
        durationSec: 2400,
      });
      expect(urls.some((u) => u.includes('theintrodb.org/v3/'))).toBe(true);
      expect(urls.some((u) => u.includes('theintrodb.org/v2/'))).toBe(true);
      expect(urls.some((u) => u.includes('api.skipdb.tv/api/segments'))).toBe(true);
      expect(segs).toEqual([{ kind: 'intro', startSec: 15, endSec: 85, source: 'theintrodb' }]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('episode 1 and premiere countdown rules', () => {
  it('disables preview skip only on S01E01 / season<=1 ep=1', () => {
    expect(resolveEffectivePreviewEnabled(true, 1, 1)).toBe(false);
    expect(resolveEffectivePreviewEnabled(true, 0, 1)).toBe(false);
    expect(resolveEffectivePreviewEnabled(true, 1, 2)).toBe(true);
    expect(resolveEffectivePreviewEnabled(true, 2, 1)).toBe(true);
    expect(resolveEffectivePreviewEnabled(false, 2, 1)).toBe(false);
  });

  it('triples countdown only on season > 1 episode 1 (capped at 60s)', () => {
    expect(resolveOpeningCountdownSec(6, 2, 1, true)).toBe(18);
    expect(resolveOpeningCountdownSec(15, 3, 1, true)).toBe(45);
    expect(resolveOpeningCountdownSec(6, 2, 1, false)).toBe(6);
    expect(resolveOpeningCountdownSec(6, 1, 1, true)).toBe(6);
    expect(resolveOpeningCountdownSec(6, 2, 2, true)).toBe(6);
  });
});

describe('series-skip-prefs', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('parses and formats manual time inputs', () => {
    expect(parseTimeInputToSec('01:25')).toBe(85);
    expect(parseTimeInputToSec('1:01:05')).toBe(3665);
    expect(parseTimeInputToSec('90')).toBe(90);
    expect(parseTimeInputToSec('01:75')).toBeNull();
    expect(parseTimeInputToSec('-5')).toBeNull();
    expect(parseTimeInputToSec('abc')).toBeNull();
    expect(formatSecMmSs(85)).toBe('01:25');
    expect(formatSecMmSs(3665)).toBe('1:01:05');
  });

  it('saves, loads, clears, and enforces LRU limit', () => {
    const key = buildSeriesSkipKey({
      live: false,
      seriesContext: { imdbId: 'tt1234567', seriesTitle: 'Demo' },
      queueLength: 10,
      item: { id: 'e1', name: 'Demo S01E01', url: 'http://x/1.mkv', kind: 'movie' },
    });
    expect(key).toBe('imdb:tt1234567');

    saveManualSkipRanges(key, { intro: { startSec: 15, endSec: 75 }, preview: { startSec: 0, endSec: 14 } });
    expect(loadManualSkipRanges(key)).toEqual({
      intro: { startSec: 15, endSec: 75 },
      preview: { startSec: 0, endSec: 14 },
    });

    clearManualSkipRange(key, 'preview');
    expect(loadManualSkipRanges(key)).toEqual({ intro: { startSec: 15, endSec: 75 } });

    for (let i = 0; i < SERIES_SKIP_PREFS_MAX_ENTRIES + 5; i++) {
      saveManualSkipRanges(`imdb:tt${1000000 + i}`, { intro: { startSec: 10, endSec: 40 } });
    }
    const stored = JSON.parse(localStorage.getItem(SERIES_SKIP_PREFS_KEY) || '{}');
    expect(Object.keys(stored).length).toBeLessThanOrEqual(SERIES_SKIP_PREFS_MAX_ENTRIES);
  });
});
