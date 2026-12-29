import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem } from '../../src/data/models';
import {
  SERIES_TRACK_PREFS_KEY,
  SERIES_TRACK_PREFS_MAX_ENTRIES,
  buildSeriesTrackKey,
  loadSeriesTrackPref,
  matchAudioTrackIndex,
  matchSubtitleTrackIndex,
  saveSeriesTrackPref,
  stripTrackPrefix,
} from '../../src/media/series-track-prefs';
import { MkvSubtitleReader, parseMkvChaptersElement } from '../../src/media/mkv-subtitles';
import {
  cleanTitleForImdbSearch,
  clearRemoteSkipCache,
  extractSkipSegmentsFromChapters,
  fetchRemoteSkipSegments,
  mergeSkipSegments,
  parseSeasonEpisodeFromName,
  resolveCreditsTriggerSec,
  resolveSkipWindows,
} from '../../src/media/skip-segments';
import { PlayerController, activeChapterIndex } from '../../src/media/player';
import { initialPlayerState, patchPlayer, player } from '../../src/media/player-state';
import { clearHistory } from '../../src/store/history';
import { DEFAULT_SETTINGS, loadSettings, updateSettings } from '../../src/core/settings';

function ebmlSize(len: number): number[] {
  return [0x80 | len];
}

function u64be(ns: number): number[] {
  const bytes = new Array<number>(8).fill(0);
  let v = Math.floor(ns);
  for (let i = 7; i >= 0; i--) {
    bytes[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return bytes;
}

function mkEl(idBytes: number[], payload: number[]): number[] {
  if (payload.length < 127) {
    return [...idBytes, ...ebmlSize(payload.length), ...payload];
  }
  const len = payload.length;
  return [...idBytes, 0x40 | ((len >> 8) & 0x3f), len & 0xff, ...payload];
}

function mkChapterAtom(startSec: number, title: string, endSec?: number): number[] {
  const titleBytes = Array.from(new TextEncoder().encode(title));
  const disp = mkEl([0x80], mkEl([0x85], titleBytes));
  const start = mkEl([0x91], u64be(startSec * 1_000_000_000));
  const end = endSec != null ? mkEl([0x92], u64be(endSec * 1_000_000_000)) : [];
  return mkEl([0xb6], [...start, ...end, ...disp]);
}

function makeVideoStub(duration = 600, initialTime = 0): HTMLVideoElement {
  const video = document.createElement('video');
  let curTime = initialTime;
  Object.defineProperty(video, 'duration', {
    configurable: true,
    get: () => duration,
  });
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => curTime,
    set: (v: number) => {
      curTime = v;
    },
  });
  Object.defineProperty(video, 'paused', {
    configurable: true,
    get: () => false,
  });
  video.play = vi.fn().mockResolvedValue(undefined);
  video.pause = vi.fn();
  video.load = vi.fn();
  return video;
}

describe('series-track-prefs', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('stripTrackPrefix removes numeric ordering prefix', () => {
    expect(stripTrackPrefix('1. Русский · LostFilm')).toBe('русский · lostfilm');
    expect(stripTrackPrefix('  12. English (Original)  ')).toBe('english (original)');
    expect(stripTrackPrefix('')).toBe('');
  });

  it('buildSeriesTrackKey follows priority and skips live/standalone', () => {
    expect(
      buildSeriesTrackKey({
        live: true,
        seriesContext: { cardId: 'c1', kpId: '123', seriesTitle: 'Show' },
        queueLength: 10,
      }),
    ).toBeNull();
    expect(
      buildSeriesTrackKey({
        live: false,
        seriesContext: { cardId: 'c1', kpId: '123', seriesTitle: 'Show' },
        queueLength: 1,
      }),
    ).toBe('card:c1');
    expect(
      buildSeriesTrackKey({
        live: false,
        seriesContext: { kpId: '123', seriesTitle: 'Show' },
        queueLength: 1,
      }),
    ).toBe('kp:123');
    expect(
      buildSeriesTrackKey({
        live: false,
        seriesContext: { seriesTitle: '  My  Show ' },
        queueLength: 1,
      }),
    ).toBe('title:my show');
    expect(
      buildSeriesTrackKey({
        live: false,
        seriesContext: { pageUrl: 'https://example.com/s1', pageTitle: 'Season 1' },
        queueLength: 4,
      }),
    ).toBe('url:https://example.com/s1');
    expect(
      buildSeriesTrackKey({
        live: false,
        sourceId: 'src1',
        item: { id: 'm1', name: 'Movie', url: 'http://x/m.mp4', kind: 'movie', group: 'Movies' },
        queueLength: 1,
      }),
    ).toBeNull();
  });

  it('matchAudioTrackIndex matches by stripped name, then lang, then index, with no 2.0 override', () => {
    const tracks = [
      { id: 0, name: '1. Русский · Stereo 2.0', lang: 'ru', detail: '2.0' },
      { id: 1, name: '2. Русский · LostFilm 5.1', lang: 'ru', detail: '5.1' },
      { id: 2, name: '3. English Original', lang: 'en', detail: '5.1' },
    ];
    expect(matchAudioTrackIndex(tracks, { index: 0, name: 'русский · lostfilm 5.1', lang: 'ru' })).toBe(1);
    expect(matchAudioTrackIndex(tracks, { index: 1, name: 'unknown', lang: 'ru' })).toBe(1);
    expect(matchAudioTrackIndex(tracks, { index: 5, name: 'track 5', lang: 'en' })).toBe(2);
    expect(matchAudioTrackIndex(tracks, { index: 2, name: 'дорожка 3', lang: 'de' })).toBe(2);
    expect(matchAudioTrackIndex([tracks[0]], { index: 0, name: 'русский · stereo 2.0', lang: 'ru' })).toBeNull();
  });

  it('matchSubtitleTrackIndex handles off state, name, lang, and index', () => {
    const tracks = [
      { id: 0, name: 'Русские (форс)', lang: 'ru' },
      { id: 1, name: 'English Full', lang: 'en' },
    ];
    expect(matchSubtitleTrackIndex(tracks, { off: true })).toBe(-1);
    expect(matchSubtitleTrackIndex([], { off: true })).toBe(-1);
    expect(matchSubtitleTrackIndex([], { off: false, index: 0, lang: 'ru' })).toBeNull();
    expect(matchSubtitleTrackIndex(tracks, { off: false, index: 0, name: 'english full', lang: 'en' })).toBe(1);
    expect(matchSubtitleTrackIndex(tracks, { off: false, index: 1, name: 'missing', lang: 'ru' })).toBe(0);
    expect(matchSubtitleTrackIndex(tracks, { off: false, index: 1, name: 'missing', lang: 'fr' })).toBe(1);
  });

  it('saveSeriesTrackPref / loadSeriesTrackPref merges updates and prunes beyond 60 entries', () => {
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => ++now);
    saveSeriesTrackPref('card:show1', { audio: { index: 1, name: 'lostfilm', lang: 'ru' } });
    saveSeriesTrackPref('card:show1', { subtitle: { off: true } });
    const loaded = loadSeriesTrackPref('card:show1');
    expect(loaded?.audio).toEqual({ index: 1, name: 'lostfilm', lang: 'ru' });
    expect(loaded?.subtitle).toEqual({ off: true });
    for (let i = 0; i < SERIES_TRACK_PREFS_MAX_ENTRIES + 5; i++) {
      saveSeriesTrackPref(`card:k${i}`, { audio: { index: 0, lang: 'ru' } });
    }
    const raw = JSON.parse(localStorage.getItem(SERIES_TRACK_PREFS_KEY) || '{}') as Record<string, unknown>;
    expect(Object.keys(raw)).toHaveLength(SERIES_TRACK_PREFS_MAX_ENTRIES);
    expect(loadSeriesTrackPref('card:show1')).toBeNull();
    expect(loadSeriesTrackPref(`card:k${SERIES_TRACK_PREFS_MAX_ENTRIES + 4}`)).not.toBeNull();
  });
});

describe('skip-segments & MKV chapters', () => {
  it('parseMkvChaptersElement parses EBML chapters and infers missing endSec', () => {
    const edition = mkEl(
      [0x45, 0xb9],
      [
        ...mkChapterAtom(0, 'Previously On'),
        ...mkChapterAtom(45, 'Opening'),
        ...mkChapterAtom(130, 'Chapter 1'),
        ...mkChapterAtom(550, 'Credits'),
      ],
    );
    const chaptersEl = new Uint8Array(mkEl([0x10, 0x43, 0xa7, 0x70], edition));
    const parsed = parseMkvChaptersElement(chaptersEl);
    expect(parsed).toEqual([
      { startSec: 0, endSec: 45, title: 'Previously On' },
      { startSec: 45, endSec: 130, title: 'Opening' },
      { startSec: 130, endSec: 550, title: 'Chapter 1' },
      { startSec: 550, title: 'Credits' },
    ]);

    const segs = extractSkipSegmentsFromChapters(parsed, 600);
    expect(segs).toEqual([
      { kind: 'recap', startSec: 0, endSec: 45, source: 'mkv' },
      { kind: 'intro', startSec: 45, endSec: 130, source: 'mkv' },
      { kind: 'credits', startSec: 550, source: 'mkv' },
    ]);
  });

  it('extractSkipSegmentsFromChapters ignores generic names, short (<5s) intros, and out-of-range segments', () => {
    const segs = extractSkipSegmentsFromChapters(
      [
        { startSec: 0, endSec: 4, title: 'Intro' }, // too short (< 5s)
        { startSec: 50, endSec: 400, title: 'Opening' }, // too long (> 240s)
        { startSec: 100, endSec: 180, title: 'Chapter 2' }, // generic
        { startSec: 120, endSec: 190, title: 'Credits' }, // too early (< 55%)
        { startSec: 40, endSec: 52, title: 'Заставка' }, // 12s -> valid candidate (>= 5s)
      ],
      600,
    );
    expect(segs).toEqual([{ kind: 'intro', startSec: 40, endSec: 52, source: 'mkv' }]);
  });

  it('parseSeasonEpisodeFromName extracts S/E patterns and standalone episodes in multi-queues', () => {
    expect(parseSeasonEpisodeFromName('Breaking.Bad.S02E05.1080p.mkv', 1)).toEqual({ season: 2, episode: 5 });
    expect(parseSeasonEpisodeFromName('Show 1x09.mp4', 1)).toEqual({ season: 1, episode: 9 });
    expect(parseSeasonEpisodeFromName('Сериал 2 сезон 7 серия', 1)).toEqual({ season: 2, episode: 7 });
    expect(parseSeasonEpisodeFromName('3 серия.mkv', 10)).toEqual({ season: 1, episode: 3 });
    expect(parseSeasonEpisodeFromName('3 серия.mkv', 1)).toBeNull();
  });

  it('mergeSkipSegments prioritizes MKV chapters over remote per kind', () => {
    const merged = mergeSkipSegments(
      [{ kind: 'intro', startSec: 40, endSec: 120, source: 'mkv' }],
      [
        { kind: 'intro', startSec: 42, endSec: 122, source: 'theintrodb' },
        { kind: 'credits', startSec: 540, source: 'theintrodb' },
      ],
    );
    expect(merged).toEqual([
      { kind: 'intro', startSec: 40, endSec: 120, source: 'mkv' },
      { kind: 'credits', startSec: 540, source: 'theintrodb' },
    ]);
  });

  it('cleanTitleForImdbSearch cleans torrent filenames and captures year', () => {
    expect(cleanTitleForImdbSearch('[NOOBDL]Trigger.S04E01.2160p.WEB-DL.HEVC.mkv')).toEqual({
      title: 'Trigger',
    });
    expect(
      cleanTitleForImdbSearch('THE.FURTHER.MIS-ADVENTURES.OF.CLIFF.BOOTH.2026.1080p.NF.WEB-DL.H.264-EniaHD.mkv'),
    ).toEqual({
      title: 'THE FURTHER MIS-ADVENTURES OF CLIFF BOOTH',
      year: '2026',
    });
    expect(cleanTitleForImdbSearch('Чёрный снег [S02E06]')).toEqual({
      title: 'Чёрный снег',
    });
    expect(cleanTitleForImdbSearch('Mad.Max.Fury.Road.2015.1080p.WEB-DL.mkv')).toEqual({
      title: 'Mad Max Fury Road',
      year: '2015',
    });
  });

  it('extractSkipSegmentsFromChapters detects generic Chapter 1 followed by Main Feature', () => {
    const segs = extractSkipSegmentsFromChapters(
      [
        { startSec: 0, endSec: 75, title: 'Chapter 01' },
        { startSec: 75, endSec: 3200, title: 'Main Feature' },
      ],
      3400,
    );
    expect(segs).toEqual([{ kind: 'intro', startSec: 0, endSec: 75, source: 'mkv' }]);
  });

  it('fetchRemoteSkipSegments handles TheIntroDB v2, IntroDB fallback, and title IMDb lookup', async () => {
    clearRemoteSkipCache();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('v3.sg.media-imdb.com/suggestion/x/Black%20Snow.json')) {
        return new Response(
          JSON.stringify({
            d: [{ id: 'tt21263178', l: 'Black Snow', y: 2022, qid: 'tvSeries' }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.theintrodb.org/v2/media?imdb_id=tt21263178&season=2&episode=4')) {
        return new Response(
          JSON.stringify({
            intro: [{ start_ms: 108000, end_ms: 133000 }],
            credits: [{ start_ms: 2983000, end_ms: null }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.theintrodb.org/v2/media?imdb_id=tt1111111&season=1&episode=1')) {
        return new Response(
          JSON.stringify({
            intro: [{ start_ms: 108000, end_ms: 112000 }], // 4s -> filtered out (< 5s)
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.theintrodb.org/v2/media?imdb_id=tt0944947&season=1&episode=1')) {
        return new Response('not found', { status: 404 });
      }
      if (url.includes('api.introdb.app/segments?imdb_id=tt0944947&season=1&episode=1')) {
        return new Response(
          JSON.stringify({
            intro: { start_sec: 10, end_sec: 95 },
            outro: { start_ms: 3631500, end_ms: 3699500 },
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.theintrodb.org/v2/media?imdb_id=tt11218290&season=2&episode=1')) {
        return new Response(
          JSON.stringify({
            intro: [{ start_ms: 241122, end_ms: 290244 }],
            credits: [{ start_ms: 3028999, end_ms: null }],
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.introdb.app/segments?imdb_id=tt11218290&season=2&episode=1')) {
        return new Response(
          JSON.stringify({
            intro: { start_sec: 242, end_sec: 292 },
            recap: { start_sec: 2.08, end_sec: 105.32 },
            outro: { start_sec: 3008.96, end_sec: 3076.992 },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    try {
      const byTitle = await fetchRemoteSkipSegments({
        title: 'Black.Snow.S02E04.WEB-DL.1080p.mkv',
        isSeries: true,
        season: 2,
        episode: 4,
      });
      expect(byTitle).toEqual([
        { kind: 'intro', startSec: 108, endSec: 133, source: 'theintrodb' },
        { kind: 'credits', startSec: 2983, source: 'theintrodb' },
      ]);

      const shortIntro = await fetchRemoteSkipSegments({
        imdbId: 'tt1111111',
        season: 1,
        episode: 1,
      });
      expect(shortIntro).toEqual([]);

      // Merges missing kinds across TheIntroDB and IntroDB (Sweetpea S02E01 case)
      const mergedRemote = await fetchRemoteSkipSegments({
        imdbId: 'tt11218290',
        season: 2,
        episode: 1,
      });
      expect(mergedRemote).toEqual([
        { kind: 'intro', startSec: 241.122, endSec: 290.244, source: 'theintrodb' },
        { kind: 'credits', startSec: 3028.999, source: 'theintrodb' },
        { kind: 'recap', startSec: 2.08, endSec: 105.32, source: 'introdb' },
      ]);

      const fallback = await fetchRemoteSkipSegments({
        imdbId: 'tt0944947',
        season: 1,
        episode: 1,
      });
      expect(fallback).toEqual([
        { kind: 'intro', startSec: 10, endSec: 95, source: 'introdb' },
        { kind: 'credits', startSec: 3631.5, endSec: 3699.5, source: 'introdb' },
      ]);
    } finally {
      fetchSpy.mockRestore();
      clearRemoteSkipCache();
    }
  });
  it('resolveSkipWindows chains adjacent preview/recap + intro and honors individual toggles', () => {
    const adjacent = [
      { kind: 'recap' as const, startSec: 0, endSec: 45, source: 'mkv' as const },
      { kind: 'intro' as const, startSec: 48, endSec: 130, source: 'mkv' as const }, // 3s gap
    ];
    expect(
      resolveSkipWindows(adjacent, {
        skipIntroEnabled: true,
        skipPreviewEnabled: true,
        minDurationSec: 10,
        durationSec: 2400,
      }),
    ).toEqual([{ kind: 'recap_intro', startSec: 0, endSec: 130 }]);

    expect(
      resolveSkipWindows(adjacent, {
        skipIntroEnabled: true,
        skipPreviewEnabled: false,
        minDurationSec: 10,
        durationSec: 2400,
      }),
    ).toEqual([{ kind: 'intro', startSec: 48, endSec: 130 }]);

    expect(
      resolveSkipWindows(adjacent, {
        skipIntroEnabled: false,
        skipPreviewEnabled: true,
        minDurationSec: 10,
        durationSec: 2400,
      }),
    ).toEqual([{ kind: 'recap', startSec: 0, endSec: 45 }]);

    const separated = [
      { kind: 'preview' as const, startSec: 0, endSec: 30, source: 'theintrodb' as const },
      { kind: 'intro' as const, startSec: 120, endSec: 200, source: 'theintrodb' as const }, // 90s gap
    ];
    expect(
      resolveSkipWindows(separated, {
        skipIntroEnabled: true,
        skipPreviewEnabled: true,
        minDurationSec: 10,
        durationSec: 2400,
      }),
    ).toEqual([
      { kind: 'preview', startSec: 0, endSec: 30 },
      { kind: 'intro', startSec: 120, endSec: 200 },
    ]);

    // End-of-episode preview triggers next episode earlier when skipPreviewEnabled is true
    const endSegs = [
      { kind: 'preview' as const, startSec: 2300, endSec: 2340, source: 'theintrodb' as const },
      { kind: 'credits' as const, startSec: 2340, source: 'theintrodb' as const },
    ];
    expect(resolveCreditsTriggerSec(endSegs, 2400, true, 35)).toBe(2300);
    expect(resolveCreditsTriggerSec(endSegs, 2400, false, 35)).toBe(2340);
  });
});

describe('PlayerController enhancements', () => {
  let controller: PlayerController;
  let video: HTMLVideoElement;

  const episodes: MediaItem[] = [
    { id: 'e1', name: 'Show S01E01', url: 'https://example.com/e1.mp4', kind: 'movie', group: 'Show' },
    { id: 'e2', name: 'Show S01E02', url: 'https://example.com/e2.mp4', kind: 'movie', group: 'Show' },
  ];

  beforeEach(() => {
    localStorage.clear();
    clearHistory();
    updateSettings({ skipIntroEnabled: true, skipPreviewEnabled: true, skipCountdownSec: 10, skipMinIntroSec: 10 });
    player.value = { ...initialPlayerState };
    controller = new PlayerController();
    video = makeVideoStub(600, 10);
    controller.attach(video);
  });

  afterEach(() => {
    vi.useRealTimers();
    controller.close();
    controller.detach();
    updateSettings({
      skipIntroEnabled: DEFAULT_SETTINGS.skipIntroEnabled,
      skipPreviewEnabled: DEFAULT_SETTINGS.skipPreviewEnabled,
      skipCountdownSec: DEFAULT_SETTINGS.skipCountdownSec,
      skipMinIntroSec: DEFAULT_SETTINGS.skipMinIntroSec,
    });
  });

  it('sanitizes skipIntroEnabled, skipPreviewEnabled, skipCountdownSec, and skipMinIntroSec settings', () => {
    expect(DEFAULT_SETTINGS.skipCountdownSec).toBe(6);
    expect(DEFAULT_SETTINGS.skipPreviewEnabled).toBe(true);
    expect(DEFAULT_SETTINGS.skipMinIntroSec).toBe(10);

    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ skipIntroEnabled: false, skipPreviewEnabled: false, skipCountdownSec: 99, skipMinIntroSec: 999 }),
    );
    const loaded = loadSettings();
    expect(loaded.skipIntroEnabled).toBe(false);
    expect(loaded.skipPreviewEnabled).toBe(false);
    expect(loaded.skipCountdownSec).toBe(6);
    expect(loaded.skipMinIntroSec).toBe(10);

    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ skipIntroEnabled: true, skipPreviewEnabled: true, skipCountdownSec: 8, skipMinIntroSec: 15 }),
    );
    const loaded8 = loadSettings();
    expect(loaded8.skipIntroEnabled).toBe(true);
    expect(loaded8.skipPreviewEnabled).toBe(true);
    expect(loaded8.skipCountdownSec).toBe(8);
    expect(loaded8.skipMinIntroSec).toBe(15);
  });

  it('respects skipMinIntroSec setting dynamically', () => {
    controller.open(episodes, 0, 'src', 'Source');
    patchPlayer({ status: 'playing' });
    (controller as unknown as { skipSegments: unknown[] }).skipSegments = [
      { kind: 'intro', startSec: 20, endSec: 28, source: 'mkv' }, // 8s intro
    ];

    updateSettings({ skipMinIntroSec: 10 });
    video.currentTime = 21;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toBeUndefined();

    updateSettings({ skipMinIntroSec: 5 });
    video.currentTime = 21;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toMatchObject({ kind: 'intro', startSec: 20, endSec: 28 });
  });

  it('cycles all 5 aspect ratio modes and resets to contain on close', () => {
    controller.open(episodes, 0, 'src', 'Source');
    expect(player.value.aspectMode).toBe('contain');
    expect(controller.cycleAspectMode()).toBe('zoom');
    expect(controller.cycleAspectMode()).toBe('cover');
    expect(controller.cycleAspectMode()).toBe('fill');
    expect(controller.cycleAspectMode()).toBe('4:3');
    expect(controller.cycleAspectMode()).toBe('contain');

    controller.setAspectMode('cover');
    controller.close();
    expect(player.value.aspectMode).toBe('contain');
  });

  it('shows skipOffer with countdown fill, auto-skips on completion, pauses when paused, and respects disabled setting', () => {
    vi.useFakeTimers();
    controller.open(episodes, 0, 'src', 'Source');
    patchPlayer({ status: 'playing' });
    (controller as unknown as { skipSegments: unknown[] }).skipSegments = [
      { kind: 'intro', startSec: 30, endSec: 112, source: 'mkv' },
      { kind: 'credits', startSec: 510, source: 'mkv' },
    ];

    video.currentTime = 15;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toBeUndefined();

    video.currentTime = 45;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toMatchObject({
      kind: 'intro',
      startSec: 30,
      endSec: 112,
      remainingSec: 10,
      progress: 0,
    });

    // Advance halfway (5s)
    vi.advanceTimersByTime(5000);
    expect(player.value.skipOffer?.progress).toBeCloseTo(0.5, 1);
    expect(player.value.skipOffer?.remainingSec).toBe(5);

    // Pause freezes countdown
    patchPlayer({ status: 'paused' });
    vi.advanceTimersByTime(4000);
    expect(player.value.skipOffer?.progress).toBeCloseTo(0.5, 1);

    // Resume finishes countdown and auto-skips to endSec
    patchPlayer({ status: 'playing' });
    vi.advanceTimersByTime(5500);
    expect(video.currentTime).toBe(112);
    expect(player.value.skipOffer).toBeUndefined();

    // Simulate media arrival at seek target
    video.dispatchEvent(new Event('timeupdate'));

    // Does not reappear if user seeks back into the dismissed intro
    video.currentTime = 50;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toBeUndefined();

    // Credits segment drives nextEpisodeOffer with countdown even before last 35s
    video.currentTime = 515;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.nextEpisodeOffer).toMatchObject({
      nextIndex: 1,
      title: 'Show S01E02',
      remainingSec: 10,
      progress: 0,
    });

    // Disabled skipIntroEnabled prevents skipOffer
    controller.close();
    updateSettings({ skipIntroEnabled: false });
    controller.open(episodes, 0, 'src', 'Source');
    patchPlayer({ status: 'playing' });
    (controller as unknown as { skipSegments: unknown[] }).skipSegments = [
      { kind: 'intro', startSec: 30, endSec: 112, source: 'mkv' },
    ];
    video.currentTime = 45;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toBeUndefined();
  });

  it('prevents re-showing an overlapping merged skip window and enters buffering when target is unbuffered', () => {
    controller.open(episodes, 0, 'src', 'Source');
    patchPlayer({ status: 'playing' });
    (controller as unknown as { skipSegments: unknown[] }).skipSegments = [
      { kind: 'intro', startSec: 30, endSec: 100, source: 'mkv' },
    ];

    video.currentTime = 40;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toMatchObject({ kind: 'intro', startSec: 30, endSec: 100 });

    // Skip immediately: target 100s has empty buffered ranges -> transitions to buffering.
    expect(controller.skipActiveSegment()).toBe(true);
    expect(player.value.skipOffer).toBeUndefined();
    expect(player.value.status).toBe('buffering');

    // Late merge turns intro into recap_intro covering an overlapping window; must NOT reappear.
    (controller as unknown as { skipSegments: unknown[] }).skipSegments = [
      { kind: 'recap', startSec: 0, endSec: 32, source: 'theintrodb' },
      { kind: 'intro', startSec: 32, endSec: 105, source: 'mkv' },
    ];
    video.currentTime = 35;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toBeUndefined();
  });

  it('auto-advances to next episode after countdown and Cancel blocks both timer and onEnded auto-advance', () => {
    vi.useFakeTimers();
    updateSettings({ skipCountdownSec: 5 });
    controller.open(episodes, 0, 'src', 'Source');
    patchPlayer({ status: 'playing' });

    video.currentTime = 570; // 30s remaining
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.nextEpisodeOffer).toMatchObject({
      nextIndex: 1,
      title: 'Show S01E02',
      remainingSec: 5,
      progress: 0,
    });

    // Cancel blocks countdown and onEnded auto-advance
    controller.dismissNextEpisode();
    expect(player.value.nextEpisodeOffer).toBeUndefined();
    vi.advanceTimersByTime(6000);
    expect(player.value.queueIndex).toBe(0);

    video.dispatchEvent(new Event('ended'));
    expect(player.value.queueIndex).toBe(0);

    // Seeking far back resets dismissal and resuming playback lets countdown auto-advance
    patchPlayer({ status: 'playing' });
    video.currentTime = 520;
    video.dispatchEvent(new Event('timeupdate'));
    video.currentTime = 570;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.nextEpisodeOffer?.remainingSec).toBe(5);

    vi.advanceTimersByTime(5200);
    expect(player.value.queueIndex).toBe(1);
    expect(player.value.nextEpisodeOffer).toBeUndefined();
  });

  it('supports chapter index lookup and drawer navigation/seeking', () => {
    const chapters = [
      { startSec: 0, endSec: 60, title: 'Intro' },
      { startSec: 60, endSec: 300, title: 'Act 1' },
      { startSec: 300, endSec: 600, title: 'Act 2' },
    ];
    expect(activeChapterIndex([], 10)).toBe(-1);
    expect(activeChapterIndex(chapters, 0)).toBe(0);
    expect(activeChapterIndex(chapters, 59.6)).toBe(1); // +0.5s tolerance
    expect(activeChapterIndex(chapters, 350)).toBe(2);

    controller.open(episodes, 0, 'src', 'Source');
    patchPlayer({ chapters, currentTime: 120 });

    controller.toggleChapters();
    expect(player.value.chaptersOpen).toBe(true);
    expect(player.value.chapterSelection).toBe(1);

    controller.moveChapterSelection(1);
    expect(player.value.chapterSelection).toBe(2);
    controller.moveChapterSelection(5);
    expect(player.value.chapterSelection).toBe(2); // clamped

    controller.confirmChapterSelection();
    expect(video.currentTime).toBe(300);
    expect(player.value.chaptersOpen).toBe(false);

    controller.toggleChapters();
    expect(player.value.chaptersOpen).toBe(true);
    expect(controller.closeOverlays()).toBe(true);
    expect(player.value.chaptersOpen).toBe(false);
  });

  it('does not cache transient network errors in fetchRemoteSkipSegments', async () => {
    clearRemoteSkipCache();
    let offline = true;
    let calls = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      calls++;
      const url = String(input);
      if (offline) throw new Error('offline');
      if (url.includes('api.theintrodb.org')) {
        return new Response(JSON.stringify({ intro: [{ start_ms: 15000, end_ms: 65000 }] }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    try {
      const first = await fetchRemoteSkipSegments({ imdbId: 'tt9999999', season: 1, episode: 1 });
      expect(first).toEqual([]);
      offline = false;
      const second = await fetchRemoteSkipSegments({ imdbId: 'tt9999999', season: 1, episode: 1 });
      expect(second).toEqual([{ kind: 'intro', startSec: 15, endSec: 65, source: 'theintrodb' }]);
      expect(calls).toBeGreaterThanOrEqual(4);
    } finally {
      fetchSpy.mockRestore();
      clearRemoteSkipCache();
    }
  });

  it('prefers MKV subtitle tracks over dummy native textTracks and renders native TextTrack cues in hidden mode', () => {
    const listeners = new Map<string, () => void>();
    const fakeTrack = {
      label: 'Dummy',
      language: 'ru',
      mode: 'disabled' as TextTrackMode,
      cues: [{ text: 'Привет из VTTCue' }],
      activeCues: [{ text: '<i>Привет из VTTCue</i>' }],
      addEventListener: (ev: string, fn: () => void) => listeners.set(ev, fn),
      removeEventListener: (ev: string) => listeners.delete(ev),
    };
    Object.defineProperty(video, 'textTracks', {
      configurable: true,
      get: () => Object.assign([fakeTrack], { length: 1 }),
    });

    controller.open(episodes, 0, 'src', 'Source');
    // 1. Without mkvInfo -> uses native track, reads activeCues, hides native rendering to prevent duplicates.
    (controller as unknown as { syncAllTracks: () => void }).syncAllTracks();
    expect(player.value.subtitleTracks).toHaveLength(1);
    controller.setSubtitle(0);
    expect(player.value.subtitleText).toBe('Привет из VTTCue');
    expect(fakeTrack.mode).toBe('hidden');
    expect(listeners.has('cuechange')).toBe(true);

    // 2. With mkvInfo subtitleTracks -> prefers MKV tracks over dummy video.textTracks.
    (controller as unknown as { mkvInfo: unknown }).mkvInfo = {
      segmentDataStart: 0,
      timestampScale: 1_000_000,
      firstClusterPos: 0,
      tracksPos: 0,
      cuesPos: 0,
      fileSize: 0,
      audioLabels: [],
      audioTracks: [],
      subtitleTracks: [
        {
          trackNumber: 3,
          codecId: 'S_TEXT/UTF8',
          format: 'srt',
          label: 'Русские MKV',
          lang: 'ru',
          compression: 'none',
        },
      ],
    };
    (controller as unknown as { syncAllTracks: () => void }).syncAllTracks();
    expect(player.value.subtitleTracks[0]?.name).toBe('Русские MKV');
  });

  it('skips EOF cuesPos fetch when MkvSubtitleReader starts near the beginning of the file', async () => {
    const requestedRanges: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const hdrs = (init?.headers || {}) as Record<string, string>;
      if (hdrs.Range) requestedRanges.push(hdrs.Range);
      return new Response(new Uint8Array(0), { status: 416 });
    });
    try {
      const reader = new MkvSubtitleReader(
        'http://127.0.0.1/movie.mkv',
        {
          segmentDataStart: 100,
          timestampScale: 1_000_000,
          firstClusterPos: 500,
          tracksPos: 200,
          cuesPos: 9_000_000,
          fileSize: 10_000_000,
          audioLabels: [],
          audioTracks: [],
          subtitleTracks: [],
        },
        {
          trackNumber: 3,
          codecId: 'S_TEXT/UTF8',
          format: 'srt',
          label: 'Rus',
          lang: 'ru',
          compression: 'none',
        },
        { onCues: () => undefined },
      );
      reader.start(0);
      await new Promise((r) => setTimeout(r, 20));
      expect(requestedRanges.some((r) => r.startsWith('bytes=9000000-'))).toBe(false);
      expect(requestedRanges.some((r) => r.startsWith('bytes=500-'))).toBe(true);
      reader.destroy();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('clears buffering and streamInfo on seeked after skipActiveSegment even without a playing event', () => {
    controller.open(episodes, 1, 'src', 'Source');
    patchPlayer({ status: 'playing' });
    (controller as unknown as { skipSegments: unknown[] }).skipSegments = [
      { kind: 'preview', startSec: 0, endSec: 90, source: 'theintrodb' },
    ];

    video.currentTime = 15;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toMatchObject({ kind: 'preview', startSec: 0, endSec: 90 });

    expect(controller.skipActiveSegment()).toBe(true);
    expect(player.value.status).toBe('buffering');
    patchPlayer({ streamInfo: { info: { title: 'Test', progress: 0.25 } } });

    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    Object.defineProperty(video, 'seeking', { value: false, configurable: true });
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
    video.dispatchEvent(new Event('seeked'));

    expect(player.value.status).toBe('playing');
    expect(player.value.streamInfo).toBeUndefined();
  });

  it('clears buffering on advancing timeupdate near seek target when seeked/playing never fire, ignoring stale pre-seek frames', () => {
    controller.open(episodes, 1, 'src', 'Source');
    patchPlayer({ status: 'playing' });
    (controller as unknown as { skipSegments: unknown[] }).skipSegments = [
      { kind: 'preview', startSec: 0, endSec: 100, source: 'theintrodb' },
    ];

    video.currentTime = 40;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.skipOffer).toMatchObject({ kind: 'preview', startSec: 0, endSec: 100 });

    expect(controller.skipActiveSegment()).toBe(true);
    expect(player.value.status).toBe('buffering');
    patchPlayer({ streamInfo: { info: { title: 'Test', progress: 0.4 } } });

    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    Object.defineProperty(video, 'seeking', { value: false, configurable: true });
    Object.defineProperty(video, 'readyState', { value: 2, configurable: true });

    // Stale pre-seek frames must NOT exit buffering
    video.currentTime = 40.1;
    video.dispatchEvent(new Event('timeupdate'));
    video.currentTime = 40.4;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.status).toBe('buffering');
    expect(player.value.streamInfo).toBeDefined();

    // Advancing frames near the target (100s) must exit buffering and clear streamInfo
    video.currentTime = 100.0;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.status).toBe('buffering');
    video.currentTime = 100.3;
    video.dispatchEvent(new Event('timeupdate'));
    expect(player.value.status).toBe('playing');
    expect(player.value.streamInfo).toBeUndefined();
  });
});
