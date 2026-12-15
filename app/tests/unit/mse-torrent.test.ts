import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The feeder relies on mp4box.js (real media parsing) and MediaSource (absent in
 * jsdom). Both are replaced with controllable stubs so the test exercises the
 * feeder's own logic: range download, init/media appending, back-buffer eviction
 * and seek restart.
 */
interface MockFile {
  onReady?: (info: unknown) => void;
  onError?: (module: string, message: string) => void;
  onSegment?: (id: number, user: unknown, buffer: ArrayBuffer, nextSample: number, last: boolean) => void;
  appendBuffer: ReturnType<typeof vi.fn>;
  getCodecs: ReturnType<typeof vi.fn>;
  setSegmentOptions: ReturnType<typeof vi.fn>;
  initializeSegmentation: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  flush: ReturnType<typeof vi.fn>;
  seek: ReturnType<typeof vi.fn>;
  seekTrack: ReturnType<typeof vi.fn>;
  getTrackById: ReturnType<typeof vi.fn>;
  releaseUsedSamples: ReturnType<typeof vi.fn>;
}

const mp4Mock = vi.hoisted(() => {
  const state = { files: [] as MockFile[], codecs: 'avc1.640028,mp4a.40.2', supported: true };
  function createFile(): MockFile {
    const file: MockFile = {
      appendBuffer: vi.fn((ab: ArrayBuffer & { fileStart: number }) => ab.fileStart + ab.byteLength),
      getCodecs: vi.fn(() => state.codecs),
      setSegmentOptions: vi.fn(),
      initializeSegmentation: vi.fn(() => ({ buffer: new ArrayBuffer(16), tracks: [] })),
      start: vi.fn(),
      stop: vi.fn(),
      flush: vi.fn(),
      seek: vi.fn(() => ({ offset: 0, time: 0 })),
      seekTrack: vi.fn(() => ({ offset: 5_000_000, time: 10 })),
      getTrackById: vi.fn(() => ({ id: 1 })),
      releaseUsedSamples: vi.fn(),
    };
    state.files.push(file);
    return file;
  }
  return { state, createFile };
});

vi.mock('mp4box', () => ({ createFile: mp4Mock.createFile }));

import { MseTorrentFeeder, isTorrentStreamUrl } from '../../src/media/mse-torrent';

class MockSourceBuffer {
  updating = false;
  appended: ArrayBuffer[] = [];
  removed: [number, number][] = [];
  abort = vi.fn();
  private listeners: Record<string, Array<() => void>> = {};
  appendBuffer = vi.fn((buf: ArrayBuffer) => {
    this.appended.push(buf);
    this.updating = true;
  });
  remove = vi.fn((start: number, end: number) => {
    this.removed.push([start, end]);
    this.updating = true;
  });
  addEventListener(event: string, fn: () => void): void {
    (this.listeners[event] ||= []).push(fn);
  }
  removeEventListener(): void {}
  finishUpdate(): void {
    this.updating = false;
    for (const fn of this.listeners['updateend'] || []) fn();
  }
}

class MockMediaSource {
  static isTypeSupported = vi.fn(() => mp4Mock.state.supported);
  readyState = 'closed';
  duration = Number.NaN;
  sb: MockSourceBuffer | null = null;
  endOfStream = vi.fn();
  removeSourceBuffer = vi.fn();
  private listeners: Record<string, Array<() => void>> = {};
  addSourceBuffer = vi.fn(() => {
    this.sb = new MockSourceBuffer();
    return this.sb;
  });
  addEventListener(event: string, fn: () => void): void {
    (this.listeners[event] ||= []).push(fn);
  }
  removeEventListener(): void {}
  open(): void {
    this.readyState = 'open';
    for (const fn of this.listeners['sourceopen'] || []) fn();
  }
}

const TORRENT_URL = 'http://192.168.1.50:8977/torrent/stream/movie.mp4?link=magnet&index=0&play&room=tok';

function lastFile(): MockFile {
  return mp4Mock.state.files[mp4Mock.state.files.length - 1];
}

const INFO = {
  duration: 5467_000,
  timescale: 1000,
  videoTracks: [{ id: 1, codec: 'avc1.640028', timescale: 15360, video: { width: 1920, height: 1080 }, track_width: 1920, track_height: 1080 }],
  audioTracks: [{ id: 2, codec: 'mp4a.40.2', timescale: 44100 }],
};

interface VideoStub extends HTMLVideoElement {
  __buffered: { start: number; end: number }[];
  __setCurrentTime: (t: number) => void;
}

function makeVideo(): VideoStub {
  const video = document.createElement('video') as VideoStub;
  let currentTime = 0;
  video.__buffered = [];
  Object.defineProperties(video, {
    currentTime: { configurable: true, get: () => currentTime, set: (v: number) => { currentTime = v; } },
    buffered: {
      configurable: true,
      get: () => ({
        length: video.__buffered.length,
        start: (i: number) => video.__buffered[i].start,
        end: (i: number) => video.__buffered[i].end,
      }),
    },
    pause: { configurable: true, value: vi.fn() },
    load: { configurable: true, value: vi.fn() },
  });
  video.__setCurrentTime = (t) => { currentTime = t; };
  return video;
}

let fetchMock: ReturnType<typeof vi.fn>;
let createdSources: MockMediaSource[];
const OriginalMediaSource = (globalThis as { MediaSource?: unknown }).MediaSource;
const OriginalCreateObjectURL = URL.createObjectURL;
const OriginalRevokeObjectURL = URL.revokeObjectURL;

function startFeeder(video: VideoStub, bufferSec = 30): { feeder: MseTorrentFeeder; ms: MockMediaSource; onError: ReturnType<typeof vi.fn>; onReady: ReturnType<typeof vi.fn> } {
  const onError = vi.fn();
  const onReady = vi.fn();
  // Report a full forward buffer so the media download loop quiesces once the
  // moov is parsed (the mock fetch resolves asynchronously).
  video.__buffered = [{ start: 0, end: 1000 }];
  const feeder = new MseTorrentFeeder(video, TORRENT_URL, { bufferSec, backBufferSec: 25, onError, onReady });
  feeder.start();
  const ms = createdSources[createdSources.length - 1];
  ms.open();
  return { feeder, ms, onError, onReady };
}

/** Drive the feeder to the "moov parsed, source buffer ready" state. */
function makeReady(video: VideoStub, bufferSec = 30) {
  const ctx = startFeeder(video, bufferSec);
  // Parse the moov synchronously (before the in-flight header fetch resolves),
  // switching the feeder to the media phase.
  lastFile().onReady?.(INFO);
  const sb = ctx.ms.sb!;
  sb.finishUpdate(); // init segment appended
  return { ...ctx, sb };
}

describe('mse-torrent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mp4Mock.state.files.length = 0;
    mp4Mock.state.codecs = 'avc1.640028,mp4a.40.2';
    mp4Mock.state.supported = true;
    createdSources = [];
    (globalThis as { MediaSource: unknown }).MediaSource = class extends MockMediaSource {
      constructor() {
        super();
        createdSources.push(this);
      }
    };
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
    fetchMock = vi.fn(async () => ({
      ok: true,
      status: 206,
      headers: { get: (h: string) => (h === 'Content-Length' ? '1024' : null) },
      arrayBuffer: async () => new ArrayBuffer(1024),
    }));
    (globalThis as { fetch: unknown }).fetch = fetchMock;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    (globalThis as { MediaSource?: unknown }).MediaSource = OriginalMediaSource;
    URL.createObjectURL = OriginalCreateObjectURL;
    URL.revokeObjectURL = OriginalRevokeObjectURL;
  });

  describe('isTorrentStreamUrl', () => {
    it('matches local engine stream URLs only', () => {
      expect(isTorrentStreamUrl(TORRENT_URL)).toBe(true);
      expect(isTorrentStreamUrl('http://host/torrent/stream/file.mkv?link=x')).toBe(true);
      expect(isTorrentStreamUrl('http://cdn.example/movie.mp4')).toBe(false);
      expect(isTorrentStreamUrl('http://host/a.m3u8')).toBe(false);
      expect(isTorrentStreamUrl('magnet:?xt=urn:btih:abc')).toBe(false);
    });
  });

  describe('startup', () => {
    it('attaches a MediaSource and starts a ranged download on sourceopen', async () => {
      const video = makeVideo();
      const { feeder, ms } = startFeeder(video);
      expect(video.src).toBe('blob:mock');
      expect(mp4Mock.state.files).toHaveLength(1);
      await vi.waitFor(() => expect(lastFile().appendBuffer).toHaveBeenCalled());
      const headers = fetchMock.mock.calls[0][1].headers;
      expect(headers.Range).toBe('bytes=0-524287');
      feeder.destroy();
      expect(ms.removeSourceBuffer).not.toHaveBeenCalled(); // no source buffer yet
    });

    it('creates a source buffer with the parsed codecs and appends the init segment', () => {
      const video = makeVideo();
      const { feeder, ms, onReady } = makeReady(video);
      expect(ms.addSourceBuffer).toHaveBeenCalledWith('video/mp4; codecs="avc1.640028,mp4a.40.2"');
      expect(ms.duration).toBeCloseTo(5467);
      expect(lastFile().setSegmentOptions).toHaveBeenCalledTimes(2);
      expect(lastFile().start).toHaveBeenCalled();
      expect(ms.sb!.appended).toHaveLength(1); // init segment
      expect(onReady).toHaveBeenCalledWith(expect.objectContaining({ codecs: 'avc1.640028,mp4a.40.2', width: 1920, height: 1080 }));
      feeder.destroy();
    });

    it('reports an error for unsupported codecs so the player can fall back', () => {
      mp4Mock.state.supported = false;
      const video = makeVideo();
      const { feeder, onError } = startFeeder(video);
      lastFile().onReady?.(INFO);
      expect(onError).toHaveBeenCalledWith(expect.stringContaining('unsupported'));
      feeder.destroy();
    });
  });

  describe('media segments', () => {
    it('appends fragments produced by mp4box and releases their samples', () => {
      const video = makeVideo();
      const { feeder, sb } = makeReady(video);
      const seg = new ArrayBuffer(64);
      lastFile().onSegment?.(1, {}, seg, 60, false);
      expect(sb.appended).toHaveLength(2); // init + fragment
      expect(lastFile().releaseUsedSamples).toHaveBeenCalledWith(1, 60);
      feeder.destroy();
    });
  });

  describe('back-buffer eviction', () => {
    it('removes the buffer behind currentTime - backBufferSec', () => {
      const video = makeVideo();
      const { feeder, sb } = makeReady(video);
      video.__buffered = [{ start: 0, end: 330 }];
      video.__setCurrentTime(320);
      video.dispatchEvent(new Event('timeupdate'));
      // removeEnd = 320 - 25 = 295 > start 0 → evict [0, 295]
      expect(sb.remove).toHaveBeenCalledWith(0, 295);
      feeder.destroy();
    });

    it('does not evict while the playhead is near the buffer start', () => {
      const video = makeVideo();
      const { feeder, sb } = makeReady(video);
      video.__buffered = [{ start: 0, end: 40 }];
      video.__setCurrentTime(10);
      video.dispatchEvent(new Event('timeupdate'));
      expect(sb.remove).not.toHaveBeenCalled();
      feeder.destroy();
    });

    it('does not evict while the source buffer is updating', () => {
      const video = makeVideo();
      const { feeder, sb } = makeReady(video);
      video.__buffered = [{ start: 0, end: 330 }];
      video.__setCurrentTime(320);
      sb.updating = true;
      video.dispatchEvent(new Event('timeupdate'));
      expect(sb.remove).not.toHaveBeenCalled();
      feeder.destroy();
    });
  });

  describe('seeking', () => {
    it('restarts the download from the keyframe byte offset on seek', async () => {
      const video = makeVideo();
      const { feeder } = makeReady(video);
      fetchMock.mockClear();
      // After a seek the old forward buffer is gone; report a near-empty buffer
      // so the download loop is not paced off.
      video.__buffered = [{ start: 120, end: 125 }];
      video.__setCurrentTime(120);
      video.dispatchEvent(new Event('seeking'));
      vi.advanceTimersByTime(200);
      expect(lastFile().seek).toHaveBeenCalledWith(120, true);
      expect(lastFile().seekTrack).toHaveBeenCalled();
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      const headers = fetchMock.mock.calls[0][1].headers;
      expect(headers.Range).toBe('bytes=5000000-5524287');
      feeder.destroy();
    });

    it('evicts a stale forward range left behind by a backward seek', () => {
      const video = makeVideo();
      const { feeder, sb } = makeReady(video);
      // A stale forward range far ahead of the new playhead (98s).
      video.__buffered = [{ start: 380, end: 434 }];
      video.__setCurrentTime(98);
      video.dispatchEvent(new Event('seeking'));
      vi.advanceTimersByTime(200);
      video.dispatchEvent(new Event('timeupdate'));
      // The stale range is removed (it is beyond currentTime + bufferSec + 10).
      expect(sb.remove).toHaveBeenCalledWith(380, 434);
      feeder.destroy();
    });

    it('does not pace off the download when only a stale forward range is buffered', async () => {
      const video = makeVideo();
      const { feeder } = makeReady(video);
      fetchMock.mockClear();
      video.__buffered = [{ start: 380, end: 434 }];
      video.__setCurrentTime(98);
      video.dispatchEvent(new Event('seeking'));
      vi.advanceTimersByTime(200);
      // bufferedAhead ignores the non-covering stale range, so a fetch happens.
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      feeder.destroy();
    });

    it('sets downloadOffset before sb.abort() can trigger updateend synchronously', async () => {
      const video = makeVideo();
      const { feeder, sb } = makeReady(video);
      fetchMock.mockClear();
      sb.updating = true;
      sb.abort.mockImplementationOnce(() => {
        sb.finishUpdate();
      });
      video.__buffered = [{ start: 120, end: 125 }];
      video.__setCurrentTime(120);
      video.dispatchEvent(new Event('seeking'));
      vi.advanceTimersByTime(200);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      const headers = fetchMock.mock.calls[0][1].headers;
      expect(headers.Range).toBe('bytes=5000000-5524287');
      feeder.destroy();
    });

    it('recovers from QuotaExceededError early in playback without deadlocking', () => {
      const video = makeVideo();
      const { feeder, sb } = makeReady(video);
      video.__buffered = [];
      video.__setCurrentTime(1);

      const seg = new ArrayBuffer(64);
      sb.appendBuffer.mockImplementationOnce(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
      lastFile().onSegment?.(1, {}, seg, 60, false);
      expect(sb.appended).toHaveLength(1); // only init so far

      vi.advanceTimersByTime(500);
      expect(sb.appended).toHaveLength(2); // retried via fallback timer
      feeder.destroy();
    });

    it('prevents an aborted download from clobbering the new seek download state', async () => {
      const video = makeVideo();
      let rejectFirst!: (reason?: unknown) => void;
      const firstFetch = new Promise<Response>((_res, rej) => {
        rejectFirst = rej;
      });
      const secondFetch = new Promise<Response>(() => {});
      fetchMock
        .mockReset()
        .mockImplementationOnce(() => firstFetch)
        .mockImplementationOnce(() => secondFetch);

      const { feeder } = startFeeder(video, 30);
      lastFile().onReady?.(INFO);
      const ms = createdSources[createdSources.length - 1];
      ms.sb!.finishUpdate();

      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Seek spawns the second fetch while the first is still rejecting asynchronously.
      video.__buffered = [];
      video.__setCurrentTime(120);
      video.dispatchEvent(new Event('seeking'));
      vi.advanceTimersByTime(200);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

      // Rejecting the aborted first fetch must NOT clear `downloading` or trigger a third fetch.
      rejectFirst(new DOMException('aborted', 'AbortError'));
      await Promise.resolve();
      await Promise.resolve();
      video.dispatchEvent(new Event('timeupdate'));
      expect(fetchMock).toHaveBeenCalledTimes(2);
      feeder.destroy();
    });
  });

  describe('destroy', () => {
    it('revokes the object URL, clears the video source, stops mp4box and clears __mseDbg', () => {
      localStorage.setItem('asp4.debug', '1');
      const video = makeVideo();
      const { feeder, ms } = makeReady(video);
      expect((window as unknown as { __mseDbg?: unknown }).__mseDbg).toBeDefined();
      feeder.destroy();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock');
      expect(video.src).toBe('');
      expect(lastFile().stop).toHaveBeenCalled();
      expect(ms.endOfStream).toHaveBeenCalled();
      expect((window as unknown as { __mseDbg?: unknown }).__mseDbg).toBeUndefined();
      localStorage.removeItem('asp4.debug');
      // Idempotent.
      feeder.destroy();
    });
  });
});