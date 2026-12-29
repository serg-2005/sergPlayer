/**
 * MSE feeder for local torrent streams.
 *
 * The native webOS `<video src=…>` player accumulates the ENTIRE back buffer of
 * a progressive torrent stream and never evicts it, so the media pipeline runs
 * out of memory on a long film (OOM kill). This feeder instead plays the stream
 * through MediaSource + a single SourceBuffer and explicitly removes the back
 * buffer (`sourceBuffer.remove(0, currentTime - backBufferSec)`), bounding the
 * player's memory regardless of film length.
 *
 * The torrent engine serves raw progressive files (HTTP Range). MSE needs
 * fragmented MP4, so the container is sniffed from the first bytes and routed to
 * a demuxer that re-packages it into an init segment + `moof`/`mdat` media
 * segments:
 *   - MP4  → mp4box.js parses moov (range-jumping if at the tail) and re-fragments;
 *   - MKV  → EBML demuxer extracts H.264/AAC/MP3 samples → fMP4 muxer;
 *   - TS   → mux.js Transmuxer (MPEG-TS → fMP4);
 *   - AVI  → RIFF demuxer (H.264/MP3/AAC) → fMP4 muxer.
 * Unsupported codecs/containers fall back to the native engine in the player.
 *
 * The download loop, append queue, back-buffer eviction and seek orchestration
 * are shared across all containers via the {@link Demuxer} contract.
 */
import { logger } from '../core/logger';
import { stripUrlCredentials } from '../core/utils';
import { detectContainer, type Demuxer, type DemuxerInfo } from './demuxer';
import { Mp4Demuxer } from './mp4-demux';
import { MkvDemuxer } from './mkv-demux';
import { TsDemuxer } from './ts-demux';
import { AviDemuxer } from './avi-demux';

/** URL of a stream served by the local torrent engine (Range-capable). */
export function isTorrentStreamUrl(url: string): boolean {
  return /\/torrent\/stream\//.test(url);
}

/** URL of a stream served by an external Seedpipe server (`/stream/<40-hex-ih>/<file>`). */
export function isSeedpipeStreamUrl(url: string): boolean {
  return /\/stream\/[0-9a-f]{40}\/\d+(?:\/|\?|$)/i.test(url);
}

/**
 * URL eligible for the opt-in MSE remux feeder (`playerEngine === 'mse'`):
 * local torrent engine, Seedpipe, TorrServe (`/stream/` / `/play?`), or direct HTTP(S)
 * progressive video files (MP4/MKV/TS/AVI). Excludes HLS playlists (handled by hls.js).
 */
export function isMseStreamableUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  if (/\.m3u8?(?:$|[?#])/i.test(url)) return false;
  if (isTorrentStreamUrl(url)) return true;
  if (isSeedpipeStreamUrl(url)) return true;
  if (/\/stream\/[^?]*\?/i.test(url) || /\/play\?/i.test(url)) return true;
  return /\.(?:mp4|m4v|mkv|ts|m2ts|avi)(?:$|[?#])/i.test(url);
}

export interface MseTorrentInfo {
  duration: number;
  codecs: string;
  videoCodec?: string;
  audioCodec?: string;
  width: number;
  height: number;
}

export interface MseTorrentOptions {
  /** Target forward buffer, seconds (from settings.bufferSec). */
  bufferSec: number;
  /** Back buffer to keep behind the playhead, seconds. */
  backBufferSec?: number;
  headers?: Record<string, string>;
  onReady?: (info: MseTorrentInfo) => void;
  /** Fired once the first media segment is buffered — safe to start playback. */
  onCanStart?: () => void;
  onError?: (message: string) => void;
}

/** Download chunk: large enough to keep request count low, small enough that a
 * seek aborts quickly and memory stays bounded. */
const CHUNK_BYTES = 512 * 1024;
/** Cap on queued (not yet appended) segments so a fast download cannot pile up
 * unbounded media data in JS memory. */
const MAX_QUEUE = 6;
const SEEK_DEBOUNCE_MS = 120;

export class MseTorrentFeeder {
  private video: HTMLVideoElement;
  private url: string;
  private opts: MseTorrentOptions;
  private backBufferSec: number;

  private mediaSource: MediaSource | null = null;
  private sourceBuffer: SourceBuffer | null = null;
  private objectUrl = '';
  private demuxer: Demuxer | null = null;
  private detected = false;
  private fileSize = 0;

  private duration = 0;

  private destroyed = false;
  private ready = false;
  private started = false;
  private ended = false;
  private downloading = false;
  private downloadOffset = 0;
  private fetchController: AbortController | null = null;

  private queue: ArrayBuffer[] = [];
  private appendCount = 0;
  private startSignaled = false;
  private seekTimer: ReturnType<typeof setTimeout> | undefined;
  private pumpTimer: ReturnType<typeof setInterval> | undefined;
  private retryAppendTimer: ReturnType<typeof setTimeout> | undefined;
  private fatal = false;

  constructor(video: HTMLVideoElement, url: string, opts: MseTorrentOptions) {
    this.video = video;
    this.url = url;
    this.opts = opts;
    this.backBufferSec = Math.max(5, opts.backBufferSec ?? 25);
  }

  static isSupported(): boolean {
    return typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function';
  }

  start(): void {
    if (this.destroyed) return;
    try {
      const ms = new MediaSource();
      this.mediaSource = ms;
      this.objectUrl = URL.createObjectURL(ms);
      ms.addEventListener('sourceopen', this.onSourceOpen);
      this.video.src = this.objectUrl;
      this.video.addEventListener('seeking', this.onSeeking);
      this.video.addEventListener('timeupdate', this.onTimeUpdate);
      this.video.addEventListener('waiting', this.onStall);
      this.video.addEventListener('stalled', this.onStall);
      // Periodic pump: when playback stalls, timeupdate/updateend stop firing,
      // so the download would never resume (buffer drains → deadlock). A steady
      // timer keeps the forward buffer filling regardless of playback events.
      this.pumpTimer = setInterval(() => {
        if (this.destroyed || this.fatal) return;
        this.evict(false);
        void this.pumpDownload();
      }, 1000);
      // load() is not called: assigning src starts the MediaSource attach.
    } catch (error) {
      this.fail(`MSE init: ${String(error)}`);
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = undefined;
    if (this.pumpTimer) clearInterval(this.pumpTimer);
    this.pumpTimer = undefined;
    if (this.retryAppendTimer) clearTimeout(this.retryAppendTimer);
    this.retryAppendTimer = undefined;
    this.fetchController?.abort();
    this.fetchController = null;
    this.queue = [];
    const video = this.video;
    video.removeEventListener('seeking', this.onSeeking);
    video.removeEventListener('timeupdate', this.onTimeUpdate);
    video.removeEventListener('waiting', this.onStall);
    video.removeEventListener('stalled', this.onStall);
    const sb = this.sourceBuffer;
    const ms = this.mediaSource;
    if (ms) ms.removeEventListener('sourceopen', this.onSourceOpen);
    if (sb) {
      sb.removeEventListener('updateend', this.onUpdateEnd);
      sb.removeEventListener('error', this.onSourceBufferError);
    }
    this.sourceBuffer = null;
    this.mediaSource = null;
    try {
      if (sb && ms && ms.readyState === 'open') {
        sb.abort();
        ms.removeSourceBuffer(sb);
      }
    } catch {
      /* ignore */
    }
    try {
      if (ms && ms.readyState === 'open') ms.endOfStream();
    } catch {
      /* ignore */
    }
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* ignore */
    }
    if (this.objectUrl) {
      try {
        URL.revokeObjectURL(this.objectUrl);
      } catch {
        /* ignore */
      }
      this.objectUrl = '';
    }
    this.demuxer?.stop();
    this.demuxer = null;
    try {
      delete (window as unknown as { __mseDbg?: unknown }).__mseDbg;
    } catch {
      /* ignore */
    }
  }

  // ─── MediaSource lifecycle ────────────────────────────────────────────────

  private onSourceOpen = (): void => {
    if (this.destroyed || !this.mediaSource) return;
    this.mediaSource.removeEventListener('sourceopen', this.onSourceOpen);
    // Default to the MP4 demuxer; the first chunk's signature may swap it for a
    // MKV/TS/AVI demuxer before any bytes are fed.
    this.demuxer = new Mp4Demuxer();
    this.wireDemuxer(this.demuxer);
    this.downloadOffset = 0;
    void this.pumpDownload();
  };

  private wireDemuxer(demuxer: Demuxer): void {
    demuxer.onReady = this.onDemuxerReady;
    demuxer.onSegment = (buffer: ArrayBuffer) => this.enqueue(buffer);
    demuxer.onError = (reason: string) => this.fail(reason);
  }

  private onDemuxerReady = (info: DemuxerInfo): void => {
    if (this.destroyed || this.ready || !this.mediaSource) return;
    const mime = `video/mp4; codecs="${info.codecs}"`;
    if (!MediaSource.isTypeSupported(mime)) {
      // Unsupported codec (e.g. HEVC): let the player fall back to native.
      this.fail(`unsupported:${info.codecs}`);
      return;
    }
    try {
      const sb = this.mediaSource.addSourceBuffer(mime);
      this.sourceBuffer = sb;
      sb.addEventListener('updateend', this.onUpdateEnd);
      sb.addEventListener('error', this.onSourceBufferError);
      this.duration = info.duration;
      if (this.duration > 0) {
        try {
          this.mediaSource.duration = this.duration;
        } catch {
          /* ignore */
        }
      }
      this.ready = true;
      this.started = true;
      this.enqueue(info.initSegment);
      this.opts.onReady?.({
        duration: info.duration,
        codecs: info.codecs,
        videoCodec: info.videoCodec,
        audioCodec: info.audioCodec,
        width: info.width,
        height: info.height,
      });
      logger.info('mse-torrent', `ready: ${info.codecs}, ${Math.round(info.duration)}s`);
    } catch (error) {
      this.fail(`addSourceBuffer: ${String(error)}`);
    }
  };

  // ─── append queue ─────────────────────────────────────────────────────────

  private enqueue(buffer: ArrayBuffer): void {
    if (this.destroyed || buffer.byteLength === 0) return;
    // Optional segment capture for offline validation (cdp_segments.py). Off by
    // default; enable with localStorage 'asp4.debug' = '1'.
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('asp4.debug') === '1') {
        const w = window as unknown as { __mseDbg?: { init?: ArrayBuffer; segs: ArrayBuffer[] } };
        if (!w.__mseDbg) w.__mseDbg = { segs: [] };
        if (this.appendCount === 0 && !w.__mseDbg.init) w.__mseDbg.init = buffer;
        else if (w.__mseDbg.segs.length < 3) w.__mseDbg.segs.push(buffer);
      }
    } catch { /* ignore */ }
    this.queue.push(buffer);
    this.pumpAppend();
  }

  private pumpAppend(): void {
    const sb = this.sourceBuffer;
    if (this.destroyed || !sb || sb.updating || this.queue.length === 0) return;
    const next = this.queue.shift()!;
    try {
      sb.appendBuffer(next);
      this.appendCount++;
    } catch (error) {
      // QuotaExceededError: the buffer is full — evict and retry shortly.
      logger.warn('mse-torrent', `appendBuffer failed: ${String(error)}`);
      this.queue.unshift(next);
      const removed = this.evict(true);
      if (!removed && !this.retryAppendTimer) {
        this.retryAppendTimer = setTimeout(() => {
          this.retryAppendTimer = undefined;
          if (this.destroyed || this.fatal) return;
          this.evict(true);
          this.pumpAppend();
        }, 500);
      }
    }
  }

  private onUpdateEnd = (): void => {
    if (this.destroyed) return;
    // Start playback only once the element has playable data at the playhead.
    // The first media segment is usually audio-only; calling play() before any
    // video frame is buffered rejects (and never recovers), so gate on actual
    // buffered data and re-check on every updateend until it fires.
    if (!this.startSignaled && this.appendCount >= 2 && this.playable()) {
      this.startSignaled = true;
      this.opts.onCanStart?.();
    }
    this.pumpAppend();
    this.evict(false);
    void this.pumpDownload();
    this.maybeEnd();
  }

  /** True once buffered data covers the playhead (or the element reports enough
   * data to advance), i.e. play() can actually start instead of rejecting. */
  private playable(): boolean {
    const v = this.video;
    try {
      if (v.readyState >= 3 /* HAVE_FUTURE_DATA */) return true;
      const b = v.buffered;
      const t = v.currentTime;
      for (let i = 0; i < b.length; i++) {
        if (b.start(i) <= t && b.end(i) > t + 0.25) return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  // ─── back-buffer eviction ─────────────────────────────────────────────────

  private evict(force: boolean): boolean {
    const sb = this.sourceBuffer;
    if (this.destroyed || !sb || sb.updating) return false;
    let start = 0;
    try {
      if (!this.video.buffered.length) return false;
      start = this.video.buffered.start(0);
    } catch {
      return false;
    }
    const t = this.video.currentTime;
    const removeEnd = t - this.backBufferSec;
    if (removeEnd > start + 1 || (force && removeEnd > start)) {
      try {
        sb.remove(start, removeEnd);
        return true;
      } catch {
        /* ignore */
      }
      return false;
    }
    if (force && t - 2 > start) {
      try {
        sb.remove(start, t - 2);
        return true;
      } catch {
        /* ignore */
      }
      return false;
    }
    // Drop a stale range left far ahead of the playhead by a previous seek so
    // memory does not accumulate across seeks (one range per updateend).
    try {
      const b = this.video.buffered;
      const aheadLimit = t + this.opts.bufferSec + 10;
      for (let i = 0; i < b.length; i++) {
        if (b.start(i) > aheadLimit) {
          sb.remove(b.start(i), b.end(i));
          return true;
        }
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  private onTimeUpdate = (): void => {
    if (this.destroyed) return;
    this.evict(false);
    void this.pumpDownload();
  }

  /** Playback stalled/waiting: kick the download immediately so the forward
   * buffer refills even though timeupdate has stopped firing. */
  private onStall = (): void => {
    if (this.destroyed || this.fatal) return;
    void this.pumpDownload();
  };

  // ─── download ─────────────────────────────────────────────────────────────

  private bufferedAhead(): number {
    try {
      const b = this.video.buffered;
      const t = this.video.currentTime;
      // Only count the range that actually covers the playhead. After a seek an
      // old (stale) range may still be buffered elsewhere; counting it would
      // pace off the download for the new position (notably a backward seek).
      for (let i = 0; i < b.length; i++) {
        if (b.start(i) <= t && t <= b.end(i)) return Math.max(0, b.end(i) - t);
      }
      return 0;
    } catch {
      return 0;
    }
  }

  /** Sniff the container from the first chunk and select the matching demuxer. */
  private selectDemuxer(bytes: Uint8Array): void {
    this.detected = true;
    const container = detectContainer(bytes);
    if (container === 'mkv' || container === 'ts' || container === 'avi') {
      this.demuxer?.stop();
      const next = container === 'mkv' ? new MkvDemuxer() : container === 'ts' ? new TsDemuxer() : new AviDemuxer();
      this.wireDemuxer(next);
      if (this.fileSize > 0) next.setFileSize?.(this.fileSize);
      this.demuxer = next;
      logger.info('mse-torrent', `container: ${container}`);
    }
    // mp4 / unknown: keep the default Mp4Demuxer (unknown falls back to native
    // if mp4box cannot parse it, preserving the previous behaviour).
  }

  private async pumpDownload(): Promise<void> {
    if (this.destroyed || this.downloading || this.ended || this.fatal) return;
    if (!this.demuxer) return;
    // Bound the forward buffer and the queued segments.
    if (this.started && this.bufferedAhead() >= this.opts.bufferSec) return;
    if (this.queue.length >= MAX_QUEUE) return;
    this.downloading = true;
    const controller = new AbortController();
    this.fetchController = controller;
    const start = this.downloadOffset;
    const end = start + CHUNK_BYTES - 1;
    try {
      const headers: Record<string, string> = {
        Range: `bytes=${start}-${end}`,
        // The torrent engine enables its MKV cues handling only for these
        // requests; the native player path stays untouched.
        'X-Requested-With': 'mse-torrent',
      };
      for (const [key, value] of Object.entries(this.opts.headers || {})) {
        if (/user-agent|referer|range/i.test(key)) continue;
        headers[key] = value;
      }
      const { cleanUrl, authHeader } = stripUrlCredentials(this.url);
      if (authHeader && !Object.keys(headers).some((key) => key.toLowerCase() === 'authorization')) {
        headers.Authorization = authHeader;
      }
      const response = await fetch(cleanUrl, { headers, signal: controller.signal });
      if (this.destroyed || controller.signal.aborted) return;
      if (!response.ok && response.status !== 206 && response.status !== 200) {
        // 416 past EOF: the media is fully downloaded (only meaningful once the
        // media phase has started; during header discovery it just stops).
        if (response.status === 416) {
          if (this.started) {
            this.downloadOffset = Number.MAX_SAFE_INTEGER;
            this.ended = true;
            this.maybeEnd();
          } else {
            this.fail('no-moov');
          }
          return;
        }
        this.fail(`http:${response.status}`);
        return;
      }
      if (response.status === 200) {
        const declaredLen = Number(response.headers.get('content-length')) || 0;
        if (start > 0 || !declaredLen || declaredLen > CHUNK_BYTES * 2) {
          response.body?.cancel?.().catch(() => undefined);
          this.fail('no-range');
          return;
        }
      }
      const ab = await response.arrayBuffer();
      if (this.destroyed || controller.signal.aborted) return;
      const total = this.totalFromResponse(response);
      if (total > 0 && this.fileSize !== total) {
        this.fileSize = total;
        this.demuxer?.setFileSize?.(total);
      }
      const bytes = new Uint8Array(ab);
      if (!this.detected) this.selectDemuxer(bytes);
      const demuxer = this.demuxer!;
      const buf = ab as ArrayBuffer & { fileStart: number };
      buf.fileStart = start;
      const isLast = total > 0 && start + ab.byteLength >= total;
      const wasReady = this.ready;
      // appendBuffer may fire onDemuxerReady synchronously (header parsed in this
      // chunk), which can switch the download to the media phase.
      const next = demuxer.appendBuffer(buf, isLast);
      const becameReady = !wasReady && this.ready;
      if (becameReady) {
        const restart = demuxer.mediaStartOffset();
        if (restart !== null) {
          // MP4: re-fetch media from the start; this chunk's EOF is not the end.
          this.downloadOffset = restart;
        } else {
          this.downloadOffset = next !== undefined ? next : start + ab.byteLength;
          if (isLast || ab.byteLength === 0) {
            this.ended = true;
            demuxer.flush();
            this.maybeEnd();
          }
        }
      } else {
        // Honour range jumps (MP4 moov after mdat → next points near EOF).
        this.downloadOffset = next !== undefined ? next : start + ab.byteLength;
        if (ab.byteLength === 0 || isLast) {
          if (!this.ready) {
            // Reached EOF without a parseable header: not a container we can
            // feed. Stop and let the player fall back to native.
            this.fail('no-moov');
          } else {
            this.ended = true;
            demuxer.flush();
            this.maybeEnd();
          }
        }
      }
    } catch (error) {
      if (this.destroyed || controller.signal.aborted) return;
      this.fail(`fetch:${String(error)}`);
      return;
    } finally {
      if (this.fetchController === controller) {
        this.downloading = false;
        this.fetchController = null;
      }
    }
    // Keep filling until the buffer target is reached.
    if (!this.destroyed && !this.ended && !controller.signal.aborted) void this.pumpDownload();
  }

  private totalFromResponse(response: Response): number {
    const range = response.headers.get('Content-Range');
    if (range) {
      const match = /\/(\d+)\s*$/.exec(range);
      if (match) return Number(match[1]);
    }
    const length = response.headers.get('Content-Length');
    return length ? Number(length) : 0;
  }

  private maybeEnd(): void {
    if (this.destroyed || !this.ended || this.queue.length > 0) return;
    const sb = this.sourceBuffer;
    const ms = this.mediaSource;
    if (!sb || !ms || sb.updating || ms.readyState !== 'open') return;
    try {
      ms.endOfStream();
      logger.info('mse-torrent', 'end of stream');
    } catch {
      /* ignore */
    }
  }

  // ─── seeking ──────────────────────────────────────────────────────────────

  private onSeeking = (): void => {
    if (this.destroyed || !this.ready || !this.demuxer) return;
    const target = this.video.currentTime;
    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => this.restartAt(target), SEEK_DEBOUNCE_MS);
  }

  private restartAt(target: number): void {
    if (this.destroyed || !this.demuxer) return;
    if (this.retryAppendTimer) {
      clearTimeout(this.retryAppendTimer);
      this.retryAppendTimer = undefined;
    }
    // Abort the in-flight download and drop queued segments from the old spot.
    this.fetchController?.abort();
    this.fetchController = null;
    this.downloading = false;
    this.queue = [];
    this.ended = false;
    // Re-arm the start signal so playback re-triggers (play()) once the new
    // range is playable at the seek target; otherwise a paused/stalled element
    // never resumes after a seek.
    this.startSignaled = false;
    const offset = this.demuxer.seek(target) ?? 0;
    this.downloadOffset = offset;
    const sb = this.sourceBuffer;
    try {
      if (sb && sb.updating) sb.abort();
    } catch {
      /* ignore */
    }
    logger.info('mse-torrent', `seek ${Math.round(target)}s → byte ${offset}`);
    // bufferedAhead() ignores stale ranges that do not cover the new playhead,
    // so the download resumes even when an old forward range is still buffered;
    // evict() cleans those stale ranges up afterwards.
    void this.pumpDownload();
  }

  // ─── errors ───────────────────────────────────────────────────────────────

  private onSourceBufferError = (): void => {
    this.fail('sourcebuffer');
  };

  private fail(reason: string): void {
    if (this.destroyed || this.fatal) return;
    this.fatal = true;
    logger.warn('mse-torrent', `fatal: ${reason}`);
    this.opts.onError?.(reason);
  }
}