import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem } from '../../src/data/models';

/**
 * hls.js is replaced with a controllable stub: the controller only relies on a
 * small part of the public API, and the real library needs a real media stack.
 */
interface HlsInstanceLike {
  [key: string]: unknown;
  emit: (event: string, data?: unknown) => void;
}

const hlsMock = vi.hoisted(() => {
  const state = {
    supported: true,
    instances: [] as HlsInstanceLike[],
  };

  class MockHls {
    static isSupported = (): boolean => state.supported;

    static Events = {
      MEDIA_ATTACHED: 'hlsMediaAttached',
      MANIFEST_PARSED: 'hlsManifestParsed',
      LEVEL_SWITCHED: 'hlsLevelSwitched',
      AUDIO_TRACKS_UPDATED: 'hlsAudioTracksUpdated',
      SUBTITLE_TRACKS_UPDATED: 'hlsSubtitleTracksUpdated',
      ERROR: 'hlsError',
    };

    static ErrorTypes = {
      NETWORK_ERROR: 'networkError',
      MEDIA_ERROR: 'mediaError',
      OTHER_ERROR: 'otherError',
    };

    levels: { height?: number; bitrate?: number }[] = [];
    audioTracks: { name?: string; lang?: string }[] = [];
    subtitleTracks: { name?: string; lang?: string }[] = [];
    currentLevel = -1;
    autoLevelEnabled = true;
    audioTrack = -1;
    subtitleTrack = -1;
    config: Record<string, unknown>;
    handlers = new Map<string, Array<(event: string, data?: unknown) => void>>();
    loadSource = vi.fn();
    attachMedia = vi.fn();
    destroy = vi.fn();
    startLoad = vi.fn();
    recoverMediaError = vi.fn();
    swapAudioCodec = vi.fn();

    constructor(config: Record<string, unknown>) {
      this.config = config;
      state.instances.push(this as unknown as HlsInstanceLike);
    }

    on(event: string, handler: (event: string, data?: unknown) => void): void {
      const list = this.handlers.get(event) ?? [];
      list.push(handler);
      this.handlers.set(event, list);
    }

    emit(event: string, data?: unknown): void {
      for (const handler of this.handlers.get(event) ?? []) handler(event, data);
    }
  }

  return { state, MockHls };
});

vi.mock('hls.js', () => ({ default: hlsMock.MockHls }));

import { PlayerController } from '../../src/media/player';
import { initialPlayerState, player } from '../../src/media/player-state';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/settings';
import { clearHistory, history, recordPlay, updatePosition } from '../../src/store/history';
import { activeFavoriteEntries, favoriteEntries, favorites } from '../../src/store/favorites';
import { infoProviders } from '../../src/modules/registry';

const ORIGINAL_UA = navigator.userAgent;

interface VideoStub extends HTMLVideoElement {
  __setDuration: (value: number) => void;
  __setPaused: (value: boolean) => void;
}

function makeVideo(): VideoStub {
  const video = document.createElement('video') as VideoStub;
  let paused = true;
  let currentTime = 0;
  let duration = Number.NaN;
  const play = vi.fn(async () => {
    paused = false;
  });
  const pause = vi.fn(() => {
    paused = true;
  });

  Object.defineProperties(video, {
    paused: { configurable: true, get: () => paused },
    currentTime: {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => {
        currentTime = value;
      },
    },
    duration: {
      configurable: true,
      get: () => duration,
      set: (value: number) => {
        duration = value;
      },
    },
    videoWidth: { configurable: true, get: () => 1280 },
    videoHeight: { configurable: true, get: () => 720 },
    play: { configurable: true, value: play },
    pause: { configurable: true, value: pause },
    load: { configurable: true, value: vi.fn() },
    buffered: {
      configurable: true,
      value: { length: 1, end: () => 12, start: () => 0 },
    },
    textTracks: {
      configurable: true,
      value: [
        { label: 'English', language: 'en', mode: 'disabled' },
        { label: 'Русский', language: 'ru', mode: 'disabled' },
      ],
    },
    error: { configurable: true, value: null },
    canPlayType: { configurable: true, value: vi.fn(() => '') },
  });

  video.__setDuration = (value: number) => {
    duration = value;
  };
  video.__setPaused = (value: boolean) => {
    paused = value;
  };
  return video;
}

function lastHls(): HlsInstanceLike | undefined {
  return hlsMock.state.instances[hlsMock.state.instances.length - 1];
}

function emitHls(event: string, data?: unknown): void {
  lastHls()?.emit(event, data);
}

function patchHls(fields: Record<string, unknown>): void {
  const instance = lastHls();
  if (!instance) throw new Error('no hls instance');
  Object.assign(instance, fields);
}

const MOVIE: MediaItem = { id: 'm1', name: 'Movie', url: 'http://cdn.example/movie.mp4', kind: 'movie' };
const LIVE_A: MediaItem = { id: 'l1', name: 'Live A', url: 'http://cdn.example/a.m3u8', kind: 'live' };
const LIVE_B: MediaItem = { id: 'l2', name: 'Live B', url: 'http://cdn.example/b.m3u8', kind: 'live' };

describe('PlayerController', () => {
  let controller: PlayerController;
  let video: VideoStub;

  beforeEach(() => {
    vi.useFakeTimers();
    hlsMock.state.supported = true;
    hlsMock.state.instances.length = 0;
    localStorage.clear();
    favorites.value = [];
    favoriteEntries.value = [];
    clearHistory();
    player.value = { ...initialPlayerState };
    saveSettings({ ...DEFAULT_SETTINGS, timeoutSec: 5, bufferSec: 30, autoplay: true });
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: ORIGINAL_UA });
    controller = new PlayerController();
    video = makeVideo();
    controller.attach(video);
  });

  afterEach(() => {
    controller.close();
    controller.detach();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: ORIGINAL_UA });
  });

  describe('open / close lifecycle', () => {
    it('opens a movie through the native engine and records history', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');

      expect(player.value.open).toBe(true);
      expect(player.value.status).toBe('loading');
      expect(player.value.item).toEqual(MOVIE);
      expect(player.value.queue).toHaveLength(1);
      expect(player.value.queueIndex).toBe(0);
      expect(player.value.live).toBe(false);
      expect(player.value.engine).toBe('native');
      expect(video.src).toContain('movie.mp4');
      expect(history.value[0]).toMatchObject({ itemId: 'm1', sourceId: 'src1', kind: 'movie' });
    });

    it('ignores an open request with an empty or out-of-range queue', () => {
      controller.open([], 0, 'src1', 'Source 1');
      expect(player.value.open).toBe(false);
      expect(player.value.status).toBe('idle');

      controller.open([MOVIE], 5, 'src1', 'Source 1');
      expect(player.value.open).toBe(false);
      expect(player.value.status).toBe('idle');
    });

    it('filters a mixed queue down to live channels when a live item starts', () => {
      controller.open([LIVE_A, MOVIE, LIVE_B], 0, 'src1', 'Source 1');
      expect(player.value.queue.map((item) => item.id)).toEqual(['l1', 'l2']);
      expect(player.value.queueIndex).toBe(0);
      expect(player.value.live).toBe(true);

      controller.open([LIVE_A, MOVIE, LIVE_B], 1, 'src1', 'Source 1');
      expect(player.value.queue).toHaveLength(3);
      expect(player.value.item?.id).toBe('m1');
    });

    it('closes and resets the playback state', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      controller.close();

      expect(player.value.open).toBe(false);
      expect(player.value.status).toBe('idle');
      expect(player.value.queue).toEqual([]);
      expect(player.value.queueIndex).toBe(-1);
      expect(player.value.currentTime).toBe(0);
      expect(player.value.duration).toBe(0);
      expect(player.value.live).toBe(false);
      expect(player.value.controls).toBe(false);
      expect(player.value.favorite).toBe(false);
      expect(video.src).toBe('');
    });

    it('fully resets the snapshot on close', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      controller.close();
      expect(player.value).toEqual({ ...initialPlayerState, open: false });
    });

    it('offers to continue a partially watched movie', () => {
      recordPlay('src1', MOVIE);
      updatePosition('src1|m1', 42, 100);

      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(player.value.resumeOffer).toEqual({ position: 42, duration: 100 });
      expect(player.value.currentTime).toBe(0);

      video.__setDuration(100);
      controller.chooseResume(true);
      expect(player.value.resumeOffer).toBeUndefined();
      expect(player.value.currentTime).toBe(42);
      expect(video.currentTime).toBe(42);
      expect(video.play).toHaveBeenCalled();
    });

    it('can dismiss the resume offer and start from the beginning', () => {
      recordPlay('src1', MOVIE);
      updatePosition('src1|m1', 42, 100);
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      controller.chooseResume(false);
      expect(player.value.resumeOffer).toBeUndefined();
      expect(player.value.currentTime).toBe(0);
      expect(video.currentTime).toBe(0);
    });

    it('does not offer resume near the end of a movie', () => {
      recordPlay('src1', MOVIE);
      updatePosition('src1|m1', 95, 100);
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(player.value.resumeOffer).toBeUndefined();
    });

    it('resumes a release file after a module rewrote the stream item', () => {
      const release: MediaItem = {
        id: 'rutor:42:file:2',
        name: 'Серия 02.mkv',
        url: 'http://TORRSERVE_IP:8090/stream/s02.mkv?link=abc&index=2&play',
        kind: 'movie',
        group: 'Файлы',
      };
      const list = {
        pageUrl: 'rutor://torrent/42',
        pageTitle: 'Тестовый сериал',
        itemId: release.id,
        index: 1,
      };
      recordPlay('src1', release, { list });
      updatePosition('src1|rutor:42:file:2', 42, 100);

      // The TorrServe handler opens a rewritten item with a fresh stream id.
      const stream: MediaItem = {
        id: 'hash-of-local-stream',
        name: 's02.mkv',
        url: 'http://127.0.0.1:8099/torrent/stream/s02.mkv?link=abc&index=2&room=8',
        kind: 'movie',
      };
      controller.setIntent({
        sourceId: 'src1',
        itemId: release.id,
        url: release.url,
        name: release.name,
        group: release.group,
        kind: release.kind,
        startAt: 0,
        list,
      });
      controller.open([stream], 0, 'src1', 'Source 1');

      expect(player.value.resumeOffer).toEqual({ position: 42, duration: 100 });
      // The entry keeps the catalog identity and context instead of spawning
      // a second history row for the stream hash.
      expect(history.value).toHaveLength(1);
      expect(history.value[0]).toMatchObject({ itemId: release.id, list });
      expect(history.value[0].url).toBe(stream.url);
    });

    it('offers the start position carried by a pending intent', () => {
      const stream: MediaItem = {
        id: 'hash-2',
        name: 's03.mkv',
        url: 'http://127.0.0.1:8099/torrent/stream/s03.mkv',
        kind: 'movie',
      };
      controller.setIntent({ sourceId: 'src1', itemId: 'rutor:42:file:3', url: 'http://TORRSERVE_IP/s03', startAt: 37 });
      controller.open([stream], 0, 'src1', 'Source 1');
      expect(player.value.resumeOffer).toEqual({ position: 37, duration: 0 });
    });

    it('saves the watch position on close for VOD', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.__setDuration(60);
      video.currentTime = 18;
      controller.close();

      expect(history.value[0].position).toBe(18);
      expect(history.value[0].duration).toBe(60);
    });

    it('does not save a position for live channels', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      video.__setDuration(60);
      video.currentTime = 18;
      controller.close();

      expect(history.value[0].position).toBe(0);
    });

    it('toggles the favorite flag and mirrors it after reopening', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(player.value.favorite).toBe(false);
      controller.toggleFavorite();
      expect(player.value.favorite).toBe(true);
      expect(favorites.value).toContain('src1|m1');
      expect(activeFavoriteEntries.value.some((e) => e.key === 'src1|m1' && e.item.name === MOVIE.name)).toBe(true);

      controller.close();
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(player.value.favorite).toBe(true);
    });

    it('persists live TV channel into playlists favorites and respects item.sourceId', () => {
      const chA: MediaItem = { ...LIVE_A, sourceId: 'srcA' };
      const chB: MediaItem = { ...LIVE_B, sourceId: 'srcB' };
      controller.open([chA, chB], 0, 'srcA', 'Source A');
      controller.toggleFavorite();
      expect(favorites.value).toContain('srcA|l1');
      expect(activeFavoriteEntries.value.find((e) => e.key === 'srcA|l1')?.category).toBe('playlists');

      controller.zap(1);
      expect(player.value.favorite).toBe(false);
      controller.toggleFavorite();
      expect(favorites.value).toContain('srcB|l2');
      expect(activeFavoriteEntries.value.find((e) => e.key === 'srcB|l2')?.category).toBe('playlists');
    });
  });

  describe('engine choice', () => {
    it('uses hls.js for HLS streams when the browser has no native HLS', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');

      expect(player.value.engine).toBe('hlsjs');
      expect(hlsMock.state.instances).toHaveLength(1);
      expect(lastHls()?.attachMedia).toHaveBeenCalledWith(video);
      expect(lastHls()?.loadSource).not.toHaveBeenCalled();
      emitHls('hlsMediaAttached');
      expect(lastHls()?.loadSource).toHaveBeenCalledWith('http://cdn.example/a.m3u8');
    });

    it('prefers native HLS on a webOS user agent in auto mode', () => {
      Object.defineProperty(window.navigator, 'userAgent', {
        configurable: true,
        value: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36',
      });
      vi.mocked(video.canPlayType).mockReturnValue('maybe');

      controller.open([LIVE_A], 0, 'src1', 'Source 1');

      expect(player.value.engine).toBe('native');
      expect(hlsMock.state.instances).toHaveLength(0);
      expect(video.src).toContain('a.m3u8');
    });

    it('honours the native engine preference when native HLS is supported', () => {
      saveSettings({ ...DEFAULT_SETTINGS, playerEngine: 'native', timeoutSec: 5 });
      vi.mocked(video.canPlayType).mockReturnValue('maybe');
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('native');
    });

    it('falls back to hls.js when native is requested but unavailable', () => {
      saveSettings({ ...DEFAULT_SETTINGS, playerEngine: 'native', timeoutSec: 5 });
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('hlsjs');
    });

    it('falls back to native when hls.js is requested but unsupported', () => {
      saveSettings({ ...DEFAULT_SETTINGS, playerEngine: 'hlsjs', timeoutSec: 5 });
      hlsMock.state.supported = false;
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('native');
      expect(video.src).toContain('a.m3u8');
    });

    it('always uses native for progressive media', () => {
      saveSettings({ ...DEFAULT_SETTINGS, playerEngine: 'hlsjs', timeoutSec: 5 });
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('native');
      expect(hlsMock.state.instances).toHaveLength(0);
    });

    it('switches engine via retryWithOtherEngine', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('hlsjs');
      controller.retryWithOtherEngine();
      expect(player.value.engine).toBe('native');
      expect(video.src).toContain('a.m3u8');
      controller.retryWithOtherEngine();
      expect(player.value.engine).toBe('hlsjs');
    });

    it('reports an error when the hls.js override cannot run', () => {
      saveSettings({ ...DEFAULT_SETTINGS, playerEngine: 'hlsjs', timeoutSec: 5 });
      hlsMock.state.supported = false;
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      // chooseEngine falls back to native while hls.js is unsupported.
      expect(player.value.engine).toBe('native');
      // The explicit "try the other engine" override bypasses the fallback and
      // loadCurrent() rejects the unusable engine.
      controller.retryWithOtherEngine();
      expect(player.value.status).toBe('error');
    });
  });

  describe('torrent MSE engine', () => {
    const TORRENT: MediaItem = {
      id: 't1',
      name: 'Torrent Movie',
      url: 'http://192.168.1.50:8977/torrent/stream/movie.mp4?link=magnet&index=0&play&room=tok',
      kind: 'movie',
    };
    const OriginalMediaSource = (globalThis as { MediaSource?: unknown }).MediaSource;
    const OriginalCreateObjectURL = URL.createObjectURL;
    const OriginalFetch = (globalThis as { fetch?: unknown }).fetch;

    afterEach(() => {
      (globalThis as { MediaSource?: unknown }).MediaSource = OriginalMediaSource;
      URL.createObjectURL = OriginalCreateObjectURL;
      (globalThis as { fetch?: unknown }).fetch = OriginalFetch;
    });

    function stubMediaSource(): void {
      class MsStub {
        static isTypeSupported(): boolean {
          return true;
        }
        readyState = 'closed';
        addEventListener(): void {}
        removeEventListener(): void {}
      }
      (globalThis as { MediaSource: unknown }).MediaSource = MsStub;
      URL.createObjectURL = vi.fn(() => 'blob:mock');
      (globalThis as { fetch: unknown }).fetch = vi.fn(async () => ({ ok: true, status: 206, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) }));
    }

    it('routes a local torrent stream through the MSE feeder when MSE is opted in', () => {
      stubMediaSource();
      saveSettings({ ...DEFAULT_SETTINGS, playerEngine: 'mse', timeoutSec: 5 });
      controller.open([TORRENT], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('mse-torrent');
      expect(video.src).toBe('blob:mock');
      expect(hlsMock.state.instances).toHaveLength(0);
    });

    it('plays a local torrent stream natively by default (original bytes, disk cache)', () => {
      stubMediaSource();
      saveSettings({ ...DEFAULT_SETTINGS, playerEngine: 'auto', timeoutSec: 5 });
      controller.open([TORRENT], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('native');
      expect(video.src).toContain('/torrent/stream/');
    });

    it('falls back to native for torrent when the native engine is forced', () => {
      stubMediaSource();
      saveSettings({ ...DEFAULT_SETTINGS, playerEngine: 'native', timeoutSec: 5 });
      controller.open([TORRENT], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('native');
      expect(video.src).toContain('/torrent/stream/');
    });

    it('still uses native for non-torrent progressive media', () => {
      stubMediaSource();
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(player.value.engine).toBe('native');
      expect(video.src).toContain('movie.mp4');
    });
  });

  describe('playback commands', () => {
    it('pauses and resumes playback', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.__setPaused(false);
      controller.togglePlay();
      expect(video.paused).toBe(true);
      expect(player.value.status).toBe('paused');

      controller.togglePlay();
      expect(video.play).toHaveBeenCalled();
    });

    it('respects the autoplay=off setting', () => {
      saveSettings({ ...DEFAULT_SETTINGS, autoplay: false, timeoutSec: 5 });
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(video.play).not.toHaveBeenCalled();
      expect(player.value.status).toBe('paused');
      expect(player.value.controls).toBe(true);

      // Watchdog must NOT kill a paused stream when autoplay is off.
      vi.advanceTimersByTime(10_000);
      expect(player.value.status).toBe('paused');
    });

    it('does not trigger startup timeout while paused on the resume offer', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1', 120);
      expect(player.value.resumeOffer).toBeDefined();
      video.__setPaused(false);
      video.dispatchEvent(new Event('playing'));
      expect(player.value.status).toBe('paused');

      vi.advanceTimersByTime(10_000);
      expect(player.value.status).toBe('paused');
      expect(player.value.error).toBeUndefined();
    });

    it('clears lastSeekTarget after 2.5s even if the decoder snapped > 1.5s to a keyframe', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.__setPaused(false);
      video.dispatchEvent(new Event('playing'));
      video.__setDuration(100);

      controller.seekToRatio(0.5); // target = 50
      video.currentTime = 46; // keyframe snapped 4s away (> 1.5s)
      video.dispatchEvent(new Event('timeupdate'));
      expect(player.value.currentTime).toBe(50);

      vi.advanceTimersByTime(2600);
      video.currentTime = 47;
      video.dispatchEvent(new Event('timeupdate'));
      expect(player.value.currentTime).toBe(47);
    });

    it('moves the slider while a seek key is held, commits on release and only falls back after 6 s', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      // Playback is running: the startup watchdog is off, so only the seek
      // fallback timer can commit the pending jump.
      video.__setPaused(false);
      video.dispatchEvent(new Event('playing'));
      video.__setDuration(100);
      video.currentTime = 95;
      controller.seekBy(10);
      // The preview moves immediately, but the video is untouched while the
      // key is held: no per-repeat seek, so no buffering at intermediate spots.
      expect(player.value.currentTime).toBe(99.5);
      expect(video.currentTime).toBe(95);
      // The old 850 ms debounce would have committed here; the fallback sits
      // well above a realistic hold.
      vi.advanceTimersByTime(850);
      expect(video.currentTime).toBe(95);

      // Key-up commits the accumulated seek once.
      controller.flushSeek();
      expect(video.currentTime).toBe(99.5);

      controller.seekBy(-100);
      controller.seekBy(-100);
      expect(video.currentTime).toBe(99.5);
      controller.flushSeek();
      expect(video.currentTime).toBe(0);

      // Auto-repeat without a key-up: the fallback commits at 6 s, not before.
      video.currentTime = 10;
      controller.seekBy(10);
      controller.seekBy(10);
      expect(video.currentTime).toBe(10);
      vi.advanceTimersByTime(5999);
      expect(video.currentTime).toBe(10);
      vi.advanceTimersByTime(1);
      expect(video.currentTime).toBe(30);

      controller.seekToRatio(0.5);
      expect(video.currentTime).toBe(50);

      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      video.currentTime = 5;
      controller.seekBy(10);
      expect(video.currentTime).toBe(5);
      controller.seekToRatio(0.5);
      expect(video.currentTime).toBe(5);
    });

    it('detects VOD duration on a live-typed HLS stream', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      expect(player.value.live).toBe(true);
      video.__setDuration(30);
      video.dispatchEvent(new Event('loadedmetadata'));

      expect(player.value.live).toBe(false);
      expect(player.value.duration).toBe(30);
      expect(player.value.width).toBe(1280);
      expect(player.value.height).toBe(720);
    });

    it('keeps live=true when the duration is not finite', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      video.__setDuration(Number.POSITIVE_INFINITY);
      video.dispatchEvent(new Event('loadedmetadata'));
      expect(player.value.live).toBe(true);
      expect(player.value.duration).toBe(0);
    });

    it('updates the timeline on timeupdate and hides controls only while playing', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.__setDuration(100);
      video.currentTime = 25;
      video.dispatchEvent(new Event('timeupdate'));
      expect(player.value.currentTime).toBe(25);
      expect(player.value.buffered).toBe(0); // buffer end (12) is behind the playhead

      video.__setPaused(false);
      video.dispatchEvent(new Event('playing'));
      expect(player.value.status).toBe('playing');
      controller.hideControls();
      expect(player.value.controls).toBe(false);
    });

    it('does not hide controls while the channel list is open', () => {
      controller.open([LIVE_A, LIVE_B], 0, 'src1', 'Source 1');
      video.__setPaused(false);
      video.dispatchEvent(new Event('playing'));
      controller.toggleChannelList();
      controller.hideControls();
      expect(player.value.controls).toBe(true);
    });

    it('rearms the auto-hide timer when the info panel closes', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.__setPaused(false);
      video.dispatchEvent(new Event('playing'));

      controller.toggleInfo();
      expect(player.value.info).toBe(true);
      // An open panel keeps the controls pinned; no timer may hide them.
      vi.advanceTimersByTime(10_000);
      expect(player.value.controls).toBe(true);

      controller.toggleInfo();
      expect(player.value.info).toBe(false);
      vi.advanceTimersByTime(3499);
      expect(player.value.controls).toBe(true);
      vi.advanceTimersByTime(1);
      expect(player.value.controls).toBe(false);
    });
  });

  describe('zapping and channel list', () => {
    it('does not wrap zapping at the queue edges', () => {
      controller.open([LIVE_A, LIVE_B], 0, 'src1', 'Source 1');
      controller.zap(-1);
      expect(player.value.queueIndex).toBe(0);
      controller.zap(1);
      expect(player.value.queueIndex).toBe(1);
      expect(player.value.item?.id).toBe('l2');
      controller.zap(1);
      expect(player.value.queueIndex).toBe(1);
      controller.zap(-1);
      expect(player.value.queueIndex).toBe(0);
    });

    it('does nothing when zapping a single-channel queue', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      controller.zap(1);
      expect(player.value.queueIndex).toBe(0);
      expect(hlsMock.state.instances).toHaveLength(1);
    });

    it('clamps channel-list selection and confirms it by zapping', () => {
      controller.open([LIVE_A, LIVE_B], 0, 'src1', 'Source 1');
      controller.toggleChannelList();
      controller.moveChannelSelection(-5);
      expect(player.value.channelSelection).toBe(0);
      controller.moveChannelSelection(50);
      expect(player.value.channelSelection).toBe(1);
      controller.confirmChannelSelection();
      expect(player.value.channelList).toBe(false);
      expect(player.value.item?.id).toBe('l2');
    });

    it('ignores the channel drawer for a single item', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.__setPaused(false);
      controller.toggleChannelList();
      expect(player.value.channelList).toBe(false);
      expect(video.paused).toBe(false);
      expect(player.value.status).toBe('loading');
    });

    it('closes overlays before closing the player', () => {
      controller.open([LIVE_A, LIVE_B], 0, 'src1', 'Source 1');
      controller.toggleInfo();
      expect(controller.closeOverlays()).toBe(true);
      expect(player.value.info).toBe(false);
      expect(controller.closeOverlays()).toBe(false);
    });
  });

  describe('tracks', () => {
    it('lists hls.js levels and applies the configured quality', () => {
      saveSettings({ ...DEFAULT_SETTINGS, quality: '720', timeoutSec: 5 });
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      const hls = lastHls()!;
      patchHls({
        levels: [
          { height: 1080, bitrate: 5_000_000 },
          { height: 720, bitrate: 2_500_000 },
          { height: 480, bitrate: 1_000_000 },
        ],
      });
      emitHls('hlsMediaAttached');
      emitHls('hlsManifestParsed');

      expect(player.value.levels.map((level) => level.label)).toEqual(['1080p', '720p', '480p']);
      expect(player.value.levelIndex).toBe(1);
      expect(hls.currentLevel).toBe(1);
      expect(video.play).toHaveBeenCalled();

      controller.setLevel(-1);
      expect(hls.currentLevel).toBe(-1);
      expect(player.value.levelIndex).toBe(-1);
    });

    it('keeps automatic quality when settings say auto', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      patchHls({ levels: [{ height: 1080, bitrate: 1 }, { height: 480, bitrate: 2 }] });
      emitHls('hlsMediaAttached');
      emitHls('hlsManifestParsed');
      expect(player.value.levelIndex).toBe(-1);
      expect(lastHls()?.currentLevel).toBe(-1);
    });

    it('exposes hls.js audio and subtitle tracks', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      patchHls({
        audioTracks: [{ name: 'Russian', lang: 'ru' }, { name: 'English', lang: 'en' }],
        subtitleTracks: [{ name: 'Forced', lang: 'ru' }],
        audioTrack: 1,
        subtitleTrack: 0,
      });
      emitHls('hlsAudioTracksUpdated');

      expect(player.value.audioTracks).toHaveLength(2);
      expect(player.value.audioTracks[1]).toMatchObject({ name: 'English', lang: 'en' });
      expect(player.value.audioIndex).toBe(1);
      expect(player.value.subtitleTracks).toHaveLength(1);
      expect(player.value.subtitleIndex).toBe(0);

      controller.setAudio(0);
      expect(lastHls()?.audioTrack).toBe(0);
      expect(player.value.audioIndex).toBe(0);

      controller.setSubtitle(-1);
      expect(lastHls()?.subtitleTrack).toBe(-1);
      expect(player.value.subtitleIndex).toBe(-1);
    });

    it('switches native text and audio tracks', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.dispatchEvent(new Event('loadedmetadata'));

      expect(player.value.subtitleTracks.map((track) => track.name)).toEqual(['English', 'Русский']);
      controller.setSubtitle(1);
      const cues = (video.textTracks as unknown as { mode: string }[]);
      expect(cues[0].mode).toBe('disabled');
      expect(cues[1].mode).toBe('showing');

      const nativeAudio = [{ label: 'Main', enabled: true }, { label: 'Commentary', enabled: false }];
      Object.defineProperty(video, 'audioTracks', { configurable: true, value: nativeAudio });
      controller.setAudio(1);
      expect(nativeAudio[0].enabled).toBe(false);
      expect(nativeAudio[1].enabled).toBe(true);
      expect(player.value.audioIndex).toBe(1);
    });
  });

  describe('failure handling', () => {
    it('shows an error for a broken native stream', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.dispatchEvent(new Event('error'));

      expect(player.value.status).toBe('error');
      expect(player.value.error).toBe('Ошибка встроенного плеера');
      expect(player.value.controls).toBe(true);
    });

    it('includes MediaError code and message in native stream errors when present', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      Object.defineProperty(video, 'error', {
        configurable: true,
        value: { code: 4, message: 'DEMUXER_ERROR_NO_SUPPORTED_STREAMS' },
      });
      video.dispatchEvent(new Event('error'));

      expect(player.value.status).toBe('error');
      expect(player.value.error).toContain('MEDIA_ERR_SRC_NOT_SUPPORTED (4)');
      expect(player.value.error).toContain('DEMUXER_ERROR_NO_SUPPORTED_STREAMS');
    });

    it('retries alternate URLs before giving up (native)', () => {
      const item: MediaItem = { ...MOVIE, altUrls: ['http://cdn.example/backup.mp4'] };
      controller.open([item], 0, 'src1', 'Source 1');
      expect(video.src).toContain('movie.mp4');

      video.dispatchEvent(new Event('error'));
      expect(video.src).toContain('backup.mp4');
      expect(player.value.status).toBe('loading');

      video.dispatchEvent(new Event('error'));
      expect(player.value.status).toBe('error');
    });

    it('retries alternate URLs before giving up (hls.js)', () => {
      const item: MediaItem = { ...LIVE_A, altUrls: ['http://cdn.example/backup.ts'] };
      controller.open([item], 0, 'src1', 'Source 1');
      emitHls('hlsMediaAttached');
      expect(lastHls()?.loadSource).toHaveBeenCalledWith('http://cdn.example/a.m3u8');

      // First fatal network error triggers a reload, not an URL switch.
      emitHls('hlsError', { fatal: true, type: 'networkError' });
      vi.advanceTimersByTime(1500);
      expect(lastHls()?.startLoad).toHaveBeenCalled();

      // Second fatal error escalates to the alternate URL. Because the .ts
      // fallback is progressive media, the controller switches to native.
      emitHls('hlsError', { fatal: true, type: 'networkError' });
      expect(player.value.engine).toBe('native');
      expect(video.src).toContain('backup.ts');
    });

    it('treats manifest parsing errors as fatal immediately', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      emitHls('hlsError', { fatal: true, type: 'otherError', details: 'manifestParsingError' });
      expect(player.value.status).toBe('error');
    });

    it('keeps the error state when a late native error fires', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.dispatchEvent(new Event('error'));
      expect(player.value.status).toBe('error');
      video.dispatchEvent(new Event('pause'));
      video.dispatchEvent(new Event('waiting'));
      expect(player.value.status).toBe('error');
    });

    it('fails after the startup watchdog timeout', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(player.value.status).toBe('loading');
      vi.advanceTimersByTime(5000);
      expect(player.value.status).toBe('error');
      expect(player.value.error).toContain('Таймаут');
    });

    it('does not fire the watchdog after playback starts', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.__setPaused(false);
      video.dispatchEvent(new Event('playing'));
      vi.advanceTimersByTime(20_000);
      expect(player.value.status).toBe('playing');
    });

    it('reset paths (retry) clear the error and start loading again', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      video.dispatchEvent(new Event('error'));
      expect(player.value.status).toBe('error');

      controller.retry();
      expect(player.value.status).toBe('loading');
      expect(player.value.error).toBeUndefined();
    });

    it('recovers a fatal media error exactly once per attempt', () => {
      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      emitHls('hlsMediaAttached');
      const hls = lastHls()!;
      emitHls('hlsError', { fatal: true, type: 'mediaError' });
      expect(hls.recoverMediaError).toHaveBeenCalledTimes(1);
    });
  });

  describe('stream info polling', () => {
    afterEach(() => {
      infoProviders.value = [];
    });

    it('clamps a provider interval below 500 ms to 500 ms', () => {
      const getInfo = vi.fn(async () => ({ title: 'ok' }));
      infoProviders.value = [
        { id: 'stats', moduleId: 't.stats', test: (url: string) => url === MOVIE.url, getInfo, intervalMs: 100 },
      ];
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(getInfo).toHaveBeenCalledTimes(1); // immediate poll
      vi.advanceTimersByTime(1500);
      // 100 ms would have fired ~15 times; the clamp fires once per 500 ms.
      expect(getInfo).toHaveBeenCalledTimes(4);
    });

    it('stops polling when the video element is detached', () => {
      const getInfo = vi.fn(async () => ({ title: 'ok' }));
      infoProviders.value = [
        { id: 'stats', moduleId: 't.stats', test: (url: string) => url === MOVIE.url, getInfo, intervalMs: 1000 },
      ];
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(getInfo).toHaveBeenCalledTimes(1); // immediate poll
      controller.detach();
      const calls = getInfo.mock.calls.length;
      vi.advanceTimersByTime(5000);
      // The interval is cleared: no further polls fire for the zombie player.
      expect(getInfo).toHaveBeenCalledTimes(calls);
      // The buffering-overlay state is cleaned up as well.
      expect(player.value.streamInfo).toBeUndefined();
    });

    it('restarts playback when re-attached while the player is still open', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(video.src).toContain('movie.mp4');
      controller.detach();
      expect(video.src).toBe('');
      controller.attach(video);
      expect(video.src).toContain('movie.mp4');
      expect(player.value.status).toBe('loading');
    });
  });

  describe('playback rate control', () => {
    it('steps and sets playback rate on VOD, reapplies on metadata, ignores live, and resets on close', () => {
      controller.open([MOVIE], 0, 'src1', 'Source 1');
      expect(player.value.playbackRate).toBe(1);

      expect(controller.stepPlaybackRate(1)).toBe(1.25);
      expect(player.value.playbackRate).toBe(1.25);
      expect(video.playbackRate).toBe(1.25);

      video.playbackRate = 1;
      video.__setDuration(120);
      video.dispatchEvent(new Event('loadedmetadata'));
      expect(video.playbackRate).toBe(1.25);

      expect(controller.stepPlaybackRate(-1)).toBe(1);
      expect(controller.stepPlaybackRate(-1)).toBe(0.75);
      expect(player.value.playbackRate).toBe(0.75);

      controller.close();
      expect(player.value.playbackRate).toBe(1);

      controller.open([LIVE_A], 0, 'src1', 'Source 1');
      expect(controller.setPlaybackRate(1.5)).toBe(1);
      expect(player.value.playbackRate).toBe(1);
    });
  });
});
