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

  private transmuxer: Transmuxer | null = null;
  private ready = false;
  private stopped = false;
  private fileSize = 0;
  private bytesPushed = 0;
  private pendingSinceFlush = 0;
  private mediaEndTicks = 0;
  private originBytes = 0;
  private originTicks = 0;
  private lastBytesPerSec = 0;
  private patPacket: Uint8Array | null = null;
  private pmtPid = 0;
  private pmtPacket: Uint8Array | null = null;
  private awaitingOriginTicks = true;
  private readonly onTransmuxData = (segment: { initSegment: Uint8Array; data: Uint8Array }) => this.onData(segment);
  private readonly onTransmuxTiming = (info: { start?: { dts: number }; end: { dts: number } }) => this.trackTiming(info);

  constructor() {
    this.transmuxer = this.createTransmuxer(0);
  }

  private createTransmuxer(baseMediaDecodeTime: number): Transmuxer {
    const transmuxer = new muxjs.mp4.Transmuxer({ remux: true, keepOriginalTimestamps: false });
    if (baseMediaDecodeTime > 0) {
      // Must be set before any PAT/PMT packets are pushed so mux.js initializes
      // track.timelineStartInfo.baseMediaDecodeTime to the target seek time.
      transmuxer.setBaseMediaDecodeTime(baseMediaDecodeTime);
    }
    transmuxer.on('data', this.onTransmuxData);
    transmuxer.on('videoSegmentTimingInfo', this.onTransmuxTiming);
    transmuxer.on('audioSegmentTimingInfo', this.onTransmuxTiming);
    return transmuxer;
  }

  private disposeTransmuxer(): void {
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

  private parsePatPmtPid(packet: Uint8Array): number {
    if (packet.length < 188 || packet[0] !== 0x47) return 0;
    const pusi = (packet[1] & 0x40) !== 0;
    if (!pusi) return 0;
    const afc = (packet[3] >> 4) & 0x03;
    let off = 4;
    if (afc === 2) return 0;
    if (afc === 3) {
      off += 1 + packet[off];
    }
    if (off >= 188) return 0;
    const pointer = packet[off];
    off += 1 + pointer;
    if (off + 8 > 188 || packet[off] !== 0x00) return 0;
    const sectionLen = ((packet[off + 1] & 0x0f) << 8) | packet[off + 2];
    const sectionEnd = Math.min(188, off + 3 + sectionLen - 4);
    let pos = off + 8;
    while (pos + 4 <= sectionEnd) {
      const programNum = (packet[pos] << 8) | packet[pos + 1];
      const pid = ((packet[pos + 2] & 0x1f) << 8) | packet[pos + 3];
      if (programNum !== 0 && pid !== 0) return pid;
      pos += 4;
    }
    return 0;
  }

  private capturePsi(data: Uint8Array): void {
    if (this.patPacket && this.pmtPacket) return;
    let start = -1;
    for (let i = 0; i < data.length; i++) {
      if (data[i] === 0x47 && (i + 188 >= data.length || data[i + 188] === 0x47)) {
        start = i;
        break;
      }
    }
    if (start < 0) return;
    for (let i = start; i + 188 <= data.length; i += 188) {
      if (data[i] !== 0x47) continue;
      const pid = ((data[i + 1] & 0x1f) << 8) | data[i + 2];
      if (pid === 0 && !this.patPacket) {
        const pkt = data.slice(i, i + 188);
        this.patPacket = pkt;
        this.pmtPid = this.parsePatPmtPid(pkt);
      } else if (this.pmtPid > 0 && pid === this.pmtPid && !this.pmtPacket) {
        this.pmtPacket = data.slice(i, i + 188);
        if (this.patPacket) return;
      }
    }
  }

  setFileSize(size: number): void {
    this.fileSize = size;
  }

  private trackTiming(info: { start?: { dts: number }; end: { dts: number } }): void {
    if (this.awaitingOriginTicks) {
      const startDts = typeof info.start?.dts === 'number' ? info.start.dts : this.originTicks;
      this.originTicks = startDts;
      this.mediaEndTicks = Math.max(startDts, info.end.dts);
      this.awaitingOriginTicks = false;
      return;
    }
    if (info.end.dts > this.mediaEndTicks) this.mediaEndTicks = info.end.dts;
  }

  appendBuffer(buf: ArrayBuffer & { fileStart: number }, isLast: boolean): number | undefined {
    if (this.stopped || !this.transmuxer) return undefined;
    const chunk = new Uint8Array(buf);
    this.capturePsi(chunk);
    this.bytesPushed += buf.byteLength;
    this.pendingSinceFlush += buf.byteLength;
    try {
      this.transmuxer.push(chunk);
      if (this.pendingSinceFlush >= FLUSH_THRESHOLD || isLast) {
        this.transmuxer.flush();
        this.pendingSinceFlush = 0;
      }
    } catch (error) {
      this.onError?.(`ts-transmux:${String(error)}`);
    }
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
    const deltaBytes = this.bytesPushed - this.originBytes;
    const deltaSec = (this.mediaEndTicks - this.originTicks) / TS_TIMESCALE;
    if (deltaSec > 0.5 && deltaBytes > 0) {
      this.lastBytesPerSec = deltaBytes / deltaSec;
      return this.fileSize / this.lastBytesPerSec;
    }
    if (this.lastBytesPerSec > 0) {
      return this.fileSize / this.lastBytesPerSec;
    }
    // Fallback: assume ~2 Mbps until enough media has been measured.
    return (this.fileSize * 8) / 2_000_000;
  }

  seek(timeSec: number): number | null {
    const duration = this.estimateDuration();
    let offset = 0;
    if (this.fileSize > 0 && duration > 0) {
      const raw = Math.max(0, Math.floor((timeSec / duration) * this.fileSize) - 188 * 64);
      offset = raw - (raw % 188);
    }
    // Recreate the transmuxer so mux.js sets timelineStartInfo.baseMediaDecodeTime
    // to targetTicks on the next segment (reset()/setBaseMediaDecodeTime leaves tfdt stale).
    const targetTicks = Math.max(0, Math.round(timeSec * TS_TIMESCALE));
    this.disposeTransmuxer();
    if (!this.stopped) {
      this.transmuxer = this.createTransmuxer(targetTicks);
      if (this.patPacket && this.pmtPacket) {
        try {
          this.transmuxer.push(this.patPacket);
          this.transmuxer.push(this.pmtPacket);
        } catch {
          /* ignore */
        }
      }
    }
    this.pendingSinceFlush = 0;
    this.originBytes = this.bytesPushed;
    this.originTicks = targetTicks;
    this.mediaEndTicks = targetTicks;
    this.awaitingOriginTicks = true;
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
    this.disposeTransmuxer();
  }
}