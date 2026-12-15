/**
 * MPEG-TS demuxer for the MSE torrent feeder, built on mux.js's Transmuxer.
 *
 * mux.js disassembles transport packets, reassembles PES and remuxes H.264 +
 * AAC/MP3 into fragmented MP4. It is segment-oriented, so for a progressive
 * torrent stream we push each downloaded chunk and flush; the emitted `moof`
 * base-media-decode times advance continuously, yielding a clean timeline that
 * appends to a single SourceBuffer. The init segment is parsed with mp4box to
 * recover the exact codec string and dimensions.
 *
 * Duration is estimated from the observed bitrate (TS has no global index);
 * seeking maps time → byte through that estimate and rebases mux.js's timeline.
 */
import muxjs, { type Transmuxer } from 'mux.js';
import { createFile } from 'mp4box';
import type { Demuxer, DemuxerInfo } from './demuxer';

const TS_TIMESCALE = 90000;
/** Accumulate at least this many bytes before flushing mux.js, so a flush covers
 * a whole GOP rather than a partial one (tiny flushes yield malformed segments). */
const FLUSH_THRESHOLD = 256 * 1024;

interface InitInfo {
  codecs: string;
  videoCodec?: string;
  audioCodec?: string;
  width: number;
  height: number;
}

function toOwnedBuffer(view: Uint8Array): ArrayBuffer {
  return view.byteOffset === 0 && view.byteLength === view.buffer.byteLength
    ? (view.buffer as ArrayBuffer)
    : (view.slice().buffer as ArrayBuffer);
}

/** Parse a mux.js init segment with mp4box to recover codecs and dimensions. */
function parseInit(init: Uint8Array): InitInfo | null {
  const file = createFile();
  let result: InitInfo | null = null;
  file.onReady = (info: unknown) => {
    const inf = info as {
      videoTracks: Array<{ codec: string; video?: { width: number; height: number }; track_width?: number; track_height?: number }>;
      audioTracks: Array<{ codec: string }>;
    };
    const v = inf.videoTracks[0];
    const a = inf.audioTracks[0];
    result = {
      codecs: file.getCodecs(),
      videoCodec: v?.codec,
      audioCodec: a?.codec,
      width: v?.video?.width || v?.track_width || 0,
      height: v?.video?.height || v?.track_height || 0,
    };
  };
  const buf = toOwnedBuffer(init) as ArrayBuffer & { fileStart: number };
  buf.fileStart = 0;
  file.appendBuffer(buf);
  return result;
}

export class TsDemuxer implements Demuxer {
  onReady?: (info: DemuxerInfo) => void;
  onSegment?: (buffer: ArrayBuffer) => void;
  onError?: (reason: string) => void;

  private transmuxer: Transmuxer | null;
  private ready = false;
  private stopped = false;
  private fileSize = 0;
  private bytesPushed = 0;
  private pendingSinceFlush = 0;
  private mediaEndTicks = 0;
  private readonly onTransmuxData = (segment: { initSegment: Uint8Array; data: Uint8Array }) => this.onData(segment);
  private readonly onTransmuxTiming = (info: { end: { dts: number } }) => this.trackTiming(info);

  constructor() {
    this.transmuxer = new muxjs.mp4.Transmuxer({ remux: true, keepOriginalTimestamps: false });
    this.transmuxer.on('data', this.onTransmuxData);
    this.transmuxer.on('videoSegmentTimingInfo', this.onTransmuxTiming);
    this.transmuxer.on('audioSegmentTimingInfo', this.onTransmuxTiming);
  }

  setFileSize(size: number): void {
    this.fileSize = size;
  }

  private trackTiming(info: { end: { dts: number } }): void {
    if (info.end.dts > this.mediaEndTicks) this.mediaEndTicks = info.end.dts;
  }

  appendBuffer(buf: ArrayBuffer & { fileStart: number }, isLast: boolean): number | undefined {
    if (this.stopped || !this.transmuxer) return undefined;
    this.bytesPushed += buf.byteLength;
    this.pendingSinceFlush += buf.byteLength;
    try {
      this.transmuxer.push(new Uint8Array(buf));
      if (this.pendingSinceFlush >= FLUSH_THRESHOLD || isLast) {
        this.transmuxer.flush();
        this.pendingSinceFlush = 0;
      }
    } catch (error) {
      this.onError?.(`ts-transmux:${String(error)}`);
    }
    if (isLast) this.flush();
    return undefined; // sequential
  }

  mediaStartOffset(): number | null {
    return null;
  }

  private onData(segment: { initSegment: Uint8Array; data: Uint8Array }): void {
    if (this.stopped) return;
    if (!this.ready) {
      const info = parseInit(segment.initSegment);
      if (!info || !info.videoCodec) {
        // Audio-only or unsupported video codec: let the player fall back.
        this.onError?.(`ts-unsupported:${info?.codecs || 'no-video'}`);
        return;
      }
      this.ready = true;
      this.onReady?.({
        duration: this.estimateDuration(),
        codecs: info.codecs,
        videoCodec: info.videoCodec,
        audioCodec: info.audioCodec,
        width: info.width,
        height: info.height,
        initSegment: toOwnedBuffer(segment.initSegment),
      });
    }
    if (segment.data && segment.data.byteLength > 0) {
      this.onSegment?.(toOwnedBuffer(segment.data));
    }
  }

  /** Estimate total duration from the average bitrate observed so far. */
  private estimateDuration(): number {
    if (this.fileSize <= 0) return 0;
    const mediaSec = this.mediaEndTicks / TS_TIMESCALE;
    if (mediaSec > 0.5 && this.bytesPushed > 0) {
      const bytesPerSec = this.bytesPushed / mediaSec;
      return this.fileSize / bytesPerSec;
    }
    // Fallback: assume ~2 Mbps until enough media has been measured.
    return (this.fileSize * 8) / 2_000_000;
  }

  seek(timeSec: number): number | null {
    const duration = this.estimateDuration();
    let offset = 0;
    if (this.fileSize > 0 && duration > 0) {
      offset = Math.max(0, Math.floor((timeSec / duration) * this.fileSize) - 188 * 64);
    }
    // Rebase the transmuxer timeline so the next segment starts at the target.
    const targetTicks = Math.max(0, Math.round(timeSec * TS_TIMESCALE));
    try {
      this.transmuxer?.reset();
      this.transmuxer?.setBaseMediaDecodeTime(targetTicks);
    } catch {
      /* ignore */
    }
    this.pendingSinceFlush = 0;
    this.mediaEndTicks = targetTicks;
    return offset;
  }

  flush(): void {
    if (this.stopped || !this.transmuxer) return;
    try {
      this.transmuxer.flush();
    } catch {
      /* ignore */
    }
  }

  stop(): void {
    this.stopped = true;
    const transmuxer = this.transmuxer as (Transmuxer & {
      off?: (event: string, listener: (...args: unknown[]) => void) => void;
    }) | null;
    this.transmuxer = null;
    if (!transmuxer) return;
    try {
      transmuxer.off?.('data', this.onTransmuxData as (...args: unknown[]) => void);
      transmuxer.off?.('videoSegmentTimingInfo', this.onTransmuxTiming as (...args: unknown[]) => void);
      transmuxer.off?.('audioSegmentTimingInfo', this.onTransmuxTiming as (...args: unknown[]) => void);
    } catch {
      /* ignore */
    }
    try {
      transmuxer.reset();
    } catch {
      /* ignore */
    }
  }
}