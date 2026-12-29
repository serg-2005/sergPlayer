/**
 * AVI (RIFF) demuxer for the MSE torrent feeder.
 *
 * Handles the MSE-compatible subset: H.264 video ('H264'/'X264'/'AVC1') plus
 * MP3 (0x0055) or AAC (0x00FF) audio. H.264 chunks are Annex-B framed, so NALUs
 * are converted to AVCC and SPS/PPS build the avcC. MPEG-4 Part 2 (Xvid/DivX),
 * PCM and other codecs MSE cannot decode are reported unsupported so the player
 * falls back to the native engine.
 *
 * Video timing uses the stream's dwRate/dwScale; audio timing accumulates frame
 * durations. Seeking estimates a byte offset from the average bitrate and
 * resyncs to the next video keyframe chunk.
 */
import { Fmp4Muxer, type Fmp4Sample, type Fmp4TrackConfig } from './fmp4-muxer';
import type { Demuxer, DemuxerInfo } from './demuxer';
import { logger } from '../core/logger';

interface AviStream {
  index: number;
  kind: 'video' | 'audio';
  codec: string; // fourcc for video, format tag hex for audio
  scale: number;
  rate: number;
  width: number;
  height: number;
  sampleRate: number;
  channels: number;
  config?: Fmp4TrackConfig;
  samples: Fmp4Sample[];
  frameIndex: number;
  audioDts: number;
  avcC?: Uint8Array;
  sps?: Uint8Array;
  pps?: Uint8Array;
}

function fourcc(bytes: Uint8Array, pos: number): string {
  return String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
}
function u32le(bytes: Uint8Array, pos: number): number {
  return (bytes[pos] | (bytes[pos + 1] << 8) | (bytes[pos + 2] << 16) | (bytes[pos + 3] << 24)) >>> 0;
}
function u16le(bytes: Uint8Array, pos: number): number {
  return bytes[pos] | (bytes[pos + 1] << 8);
}

/** Split an Annex-B H.264 chunk into NALUs (without start codes). */
function splitNals(data: Uint8Array): Uint8Array[] {
  const nals: Uint8Array[] = [];
  let i = 0;
  let start = -1;
  const n = data.length;
  while (i < n) {
    // find next start code (00 00 01 or 00 00 00 01)
    if (i + 2 < n && data[i] === 0 && data[i + 1] === 0 && (data[i + 2] === 1 || (data[i + 2] === 0 && i + 3 < n && data[i + 3] === 1))) {
      const scLen = data[i + 2] === 1 ? 3 : 4;
      if (start >= 0) nals.push(data.subarray(start, i));
      i += scLen;
      start = i;
    } else {
      i++;
    }
  }
  if (start >= 0 && start < n) nals.push(data.subarray(start, n));
  return nals.filter((nal) => nal.length > 0);
}

/** Convert NALUs to an AVCC sample (4-byte length prefixes). */
function toAvcc(nals: Uint8Array[]): Uint8Array {
  let size = 0;
  for (const nal of nals) size += 4 + nal.length;
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  let off = 0;
  for (const nal of nals) {
    dv.setUint32(off, nal.length);
    out.set(nal, off + 4);
    off += 4 + nal.length;
  }
  return out;
}

function buildAvcC(sps: Uint8Array, pps: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + sps.length + 3 + pps.length);
  out.set([1, sps[1], sps[2], sps[3], 0xff, 0xe1], 0);
  out[6] = sps.length >> 8;
  out[7] = sps.length & 255;
  out.set(sps, 8);
  const o = 8 + sps.length;
  out[o] = 1;
  out[o + 1] = pps.length >> 8;
  out[o + 2] = pps.length & 255;
  out.set(pps, o + 3);
  return out;
}

export class AviDemuxer implements Demuxer {
  onReady?: (info: DemuxerInfo) => void;
  onSegment?: (buffer: ArrayBuffer) => void;
  onError?: (reason: string) => void;

  private pending = new Uint8Array(0);
  private pendingStart = 0;
  private cursor = 0;
  private fileSize = 0;
  private durationSec = 0;

  private streams: AviStream[] = [];
  private video: AviStream | null = null;
  private audio: AviStream | null = null;
  private muxer: Fmp4Muxer | null = null;
  private ready = false;
  private stopped = false;

  private headerDone = false;
  private configured = false;
  private inMovi = false;
  private moviEnd = -1;
  private resyncing = false;
  private unsupported = false;
  private skipBytes = 0;

  setFileSize(size: number): void {
    this.fileSize = size;
  }

  appendBuffer(buf: ArrayBuffer & { fileStart: number }, isLast: boolean): number | undefined {
    if (this.stopped || this.unsupported) return undefined;
    const incoming = new Uint8Array(buf);
    const frontier = this.pendingStart + this.pending.length;
    if (this.cursor >= this.pending.length || buf.fileStart !== frontier) {
      this.pending = incoming;
      this.pendingStart = buf.fileStart;
      this.cursor = 0;
    } else {
      const remaining = this.pending.subarray(this.cursor);
      const merged = new Uint8Array(remaining.length + incoming.length);
      merged.set(remaining, 0);
      merged.set(incoming, remaining.length);
      this.pendingStart += this.cursor;
      this.pending = merged;
      this.cursor = 0;
    }
    try {
      this.parse();
    } catch (error) {
      this.onError?.(`avi-parse:${String(error)}`);
    }
    if (isLast) this.flush();
    return undefined;
  }

  mediaStartOffset(): number | null {
    return null;
  }

  seek(timeSec: number): number | null {
    if (this.fileSize <= 0 || this.durationSec <= 0) return 0;
    const safeTime = Math.max(0, timeSec);
    const offset = Math.max(0, Math.floor((safeTime / this.durationSec) * this.fileSize) - 8192);
    this.pending = new Uint8Array(0);
    this.cursor = 0;
    this.inMovi = true; // assume we land inside movi
    this.moviEnd = -1;
    this.resyncing = true;
    this.skipBytes = 0;
    for (const s of this.streams) {
      s.samples = [];
      if (s.kind === 'video') {
        s.frameIndex = Math.round((safeTime * (s.rate || 25)) / (s.scale || 1));
      } else {
        s.audioDts = Math.round(safeTime * (s.sampleRate || 44100));
      }
    }
    return offset;
  }

  flush(): void {
    if (this.stopped) return;
    for (const s of this.streams) if (s.samples.length) this.emit(s, s.samples.splice(0));
  }

  stop(): void {
    this.stopped = true;
    this.skipBytes = 0;
    this.pending = new Uint8Array(0);
    this.streams = [];
    this.muxer = null;
  }

  // ─── parser ───────────────────────────────────────────────────────────────

  private parse(): void {
    for (;;) {
      if (this.stopped || this.unsupported) return;
      const bytes = this.pending;
      const pos = this.cursor;
      if (this.skipBytes > 0) {
        const avail = bytes.length - pos;
        const take = Math.min(this.skipBytes, avail);
        this.cursor = pos + take;
        this.skipBytes -= take;
        if (this.skipBytes > 0) {
          this.pendingStart += this.cursor;
          this.pending = new Uint8Array(0);
          this.cursor = 0;
          return;
        }
        this.compact();
        continue;
      }
      if (this.resyncing) {
        if (!this.resync()) return;
        continue;
      }
      if (!this.headerDone) {
        if (!this.parseHeader()) return;
        continue;
      }
      if (this.inMovi) {
        if (this.moviEnd >= 0 && this.pendingStart + this.cursor >= this.moviEnd) {
          this.inMovi = false;
          continue;
        }
        if (pos + 8 > bytes.length) return;
        const id = fourcc(bytes, pos);
        const size = u32le(bytes, pos + 4);
        if (id === 'LIST') {
          // nested LIST inside movi (rec); descend
          if (pos + 12 > bytes.length) return;
          this.cursor = pos + 12;
          this.compact();
          continue;
        }
        const dataStart = pos + 8;
        if (dataStart + size > bytes.length) return; // wait for full chunk
        this.handleChunk(id, bytes, dataStart, size);
        this.cursor = dataStart + size + (size & 1); // pad to even
        this.compact();
        continue;
      }
      // Header parsed but not inside movi: scan top-level chunks for the movi
      // LIST (enter it); skip anything else (JUNK, idx1, etc.).
      if (pos + 8 > bytes.length) return;
      const id = fourcc(bytes, pos);
      const size = u32le(bytes, pos + 4);
      const dataStart = pos + 8;
      if (id === 'LIST') {
        if (dataStart + 4 > bytes.length) return;
        if (fourcc(bytes, dataStart) === 'movi') {
          this.inMovi = true;
          this.moviEnd = this.pendingStart + dataStart + size;
          this.cursor = dataStart + 4;
          this.compact();
          continue;
        }
      }
      const paddedSize = size + (size & 1);
      if (dataStart + paddedSize > bytes.length) {
        const already = bytes.length - dataStart;
        if (already >= 0) {
          this.skipBytes = paddedSize - already;
          this.pendingStart += bytes.length;
          this.pending = new Uint8Array(0);
          this.cursor = 0;
        }
        return;
      }
      this.cursor = dataStart + paddedSize;
      this.compact();
    }
  }

  /** Checks whether a candidate video chunk is a decodable IDR keyframe (Annex-B H.264). */
  private isAnnexBKeyframe(bytes: Uint8Array, start: number, size: number): boolean {
    const payload = bytes.subarray(start, start + size);
    const hasStartCode =
      (payload.length >= 4 && payload[0] === 0 && payload[1] === 0 && payload[2] === 0 && payload[3] === 1) ||
      (payload.length >= 3 && payload[0] === 0 && payload[1] === 0 && payload[2] === 1);
    if (!hasStartCode) return false;
    const nals = splitNals(payload);
    for (const nal of nals) {
      if (!nal.length) continue;
      const type = nal[0] & 0x1f;
      if (type === 5) return true;
    }
    return false;
  }

  private isPlausibleChunkHeader(bytes: Uint8Array, pos: number): boolean {
    if (pos + 4 > bytes.length) return false;
    const c0 = bytes[pos];
    const c1 = bytes[pos + 1];
    const c2 = bytes[pos + 2];
    const c3 = bytes[pos + 3];
    if (
      c0 >= 0x30 && c0 <= 0x39 &&
      c1 >= 0x30 && c1 <= 0x39 &&
      ((c2 === 0x64 && (c3 === 0x63 || c3 === 0x62)) || // ##dc / ##db
        (c2 === 0x77 && c3 === 0x62) || // ##wb
        (c2 === 0x70 && c3 === 0x63)) // ##pc
    ) {
      return true;
    }
    const id = String.fromCharCode(c0, c1, c2, c3);
    return id === 'JUNK' || id === 'LIST' || id === 'idx1' || id === 'rec ';
  }

  /** Scan for the next video chunk keyframe after a seek. */
  private resync(): boolean {
    const bytes = this.pending;
    // Look for a '##dc'/'##db' chunk whose data begins with an SPS/IDR start code.
    for (let i = this.cursor; i + 8 <= bytes.length; i++) {
      const c0 = bytes[i];
      const c1 = bytes[i + 1];
      const c2 = bytes[i + 2];
      const c3 = bytes[i + 3];
      if (
        c0 >= 0x30 && c0 <= 0x39 &&
        c1 >= 0x30 && c1 <= 0x39 &&
        c2 === 0x64 &&
        (c3 === 0x63 || c3 === 0x62)
      ) {
        // '##dc' or '##db'
        const size = u32le(bytes, i + 4);
        if (size > 0 && size < 8 * 1024 * 1024) {
          // Reject random '##dc'/'##db' byte patterns before buffering up to 8 MB.
          if (i + 12 <= bytes.length) {
            const p = i + 8;
            const startsAnnexB =
              (bytes[p] === 0 && bytes[p + 1] === 0 && bytes[p + 2] === 1) ||
              (bytes[p] === 0 && bytes[p + 1] === 0 && bytes[p + 2] === 0 && bytes[p + 3] === 1);
            if (!startsAnnexB) continue;
          }
          if (i + 8 + size > bytes.length) {
            if (bytes.length - i < 8 * 1024 * 1024) {
              if (i > 0) {
                this.pendingStart += i;
                this.pending = bytes.slice(i);
                this.cursor = 0;
              }
              return false;
            }
            continue;
          }
          if (this.isAnnexBKeyframe(bytes, i + 8, size)) {
            this.cursor = i;
            this.resyncing = false;
            return true;
          }
          const paddedSize = (size + 1) & ~1;
          if (this.isPlausibleChunkHeader(bytes, i + 8 + paddedSize)) {
            i += 7 + paddedSize;
          }
        }
      }
    }
    if (bytes.length > 8) {
      this.pendingStart += bytes.length - 8;
      this.pending = bytes.slice(bytes.length - 8);
      this.cursor = 0;
    }
    return false;
  }

  private compact(): void {
    if (this.cursor > 256 * 1024) {
      this.pendingStart += this.cursor;
      this.pending = this.pending.slice(this.cursor);
      this.cursor = 0;
    }
  }

  private parseHeader(): boolean {
    const bytes = this.pending;
    const pos = this.cursor;
    if (pos + 12 > bytes.length) return false;
    if (fourcc(bytes, pos) !== 'RIFF') {
      // Not at a RIFF boundary (e.g. resync); advance to find one.
      this.cursor = pos + 1;
      return true;
    }
    // Walk top-level chunks until hdrl is parsed and movi located.
    let p = pos + 12;
    for (;;) {
      if (p + 8 > bytes.length) return false;
      const id = fourcc(bytes, p);
      const size = u32le(bytes, p + 4);
      const dataStart = p + 8;
      if (id === 'LIST') {
        if (dataStart + 4 > bytes.length) return false;
        const listType = fourcc(bytes, dataStart);
        if (listType === 'hdrl') {
          if (dataStart + size > bytes.length) return false; // wait for full hdrl
          this.parseHdrl(bytes, dataStart + 4, size - 4);
          this.headerDone = true;
          this.cursor = dataStart + size + (size & 1);
          this.compact();
          this.maybeReady();
          return true;
        }
        if (listType === 'movi') {
          this.inMovi = true;
          this.moviEnd = this.pendingStart + dataStart + size;
          this.cursor = dataStart + 4;
          this.compact();
          return true;
        }
      }
      if (dataStart + size > bytes.length) return false;
      p = dataStart + size + (size & 1);
    }
  }

  private parseHdrl(bytes: Uint8Array, start: number, len: number): void {
    let pos = start;
    const end = start + len;
    let current: AviStream | null = null;
    while (pos + 8 <= end) {
      const id = fourcc(bytes, pos);
      const size = u32le(bytes, pos + 4);
      const ds = pos + 8;
      if (id === 'LIST' && ds + 4 <= end && fourcc(bytes, ds) === 'strl') {
        current = { index: this.streams.length, kind: 'video', codec: '', scale: 1, rate: 25, width: 0, height: 0, sampleRate: 0, channels: 2, samples: [], frameIndex: 0, audioDts: 0 };
        this.parseStrl(bytes, ds + 4, size - 4, current);
        if (current.codec) this.streams.push(current);
        pos = ds + size + (size & 1);
        continue;
      }
      if (id === 'avih' && size >= 40) {
        const microSecPerFrame = u32le(bytes, ds);
        const totalFrames = u32le(bytes, ds + 16);
        if (microSecPerFrame > 0 && totalFrames > 0) this.durationSec = (microSecPerFrame * totalFrames) / 1e6;
      }
      pos = ds + size + (size & 1);
    }
  }

  private parseStrl(bytes: Uint8Array, start: number, len: number, stream: AviStream): void {
    let pos = start;
    const end = start + len;
    while (pos + 8 <= end) {
      const id = fourcc(bytes, pos);
      const size = u32le(bytes, pos + 4);
      const ds = pos + 8;
      if (id === 'strh' && size >= 48) {
        const type = fourcc(bytes, ds);
        stream.kind = type === 'auds' ? 'audio' : 'video';
        stream.codec = fourcc(bytes, ds + 4); // fccHandler
        stream.scale = u32le(bytes, ds + 20) || 1;
        stream.rate = u32le(bytes, ds + 24) || 25;
      } else if (id === 'strf') {
        if (stream.kind === 'video' && size >= 40) {
          stream.width = u32le(bytes, ds + 4);
          stream.height = u32le(bytes, ds + 8);
          const compression = fourcc(bytes, ds + 16);
          if (compression !== '\0\0\0\0') stream.codec = compression;
          // Some muxers put the AVCDecoderConfigurationRecord in strf extradata.
          if (size > 40 && bytes[ds + 40] === 1 && size - 40 >= 7) {
            stream.avcC = bytes.slice(ds + 40, ds + size);
          }
        } else if (stream.kind === 'audio' && size >= 16) {
          const tag = u16le(bytes, ds);
          stream.codec = tag.toString(16).padStart(4, '0');
          stream.channels = u16le(bytes, ds + 2);
          stream.sampleRate = u32le(bytes, ds + 4);
        }
      }
      pos = ds + size + (size & 1);
    }
  }

  private handleChunk(id: string, bytes: Uint8Array, start: number, size: number): void {
    if (size <= 0 || id.length < 4) return;
    const streamNum = parseInt(id.substring(0, 2), 10);
    const type = id.substring(2);
    const stream = this.streams.find((s) => s.index === streamNum);
    if (!stream || !stream.config) return;
    const data = bytes.subarray(start, start + size);
    if (stream.kind === 'video' && (type === 'dc' || type === 'db')) {
      this.handleVideo(stream, data);
    } else if (stream.kind === 'audio' && type === 'wb') {
      this.handleAudio(stream, data);
    }
  }

  private handleVideo(stream: AviStream, data: Uint8Array): void {
    const nals = splitNals(data);
    if (nals.length === 0) return;
    let keyframe = false;
    for (const nal of nals) {
      const nalType = nal[0] & 0x1f;
      if (nalType === 7) stream.sps = nal;
      else if (nalType === 8) stream.pps = nal;
      else if (nalType === 5) keyframe = true;
    }
    if (!stream.avcC && stream.sps && stream.pps) {
      stream.avcC = buildAvcC(stream.sps, stream.pps);
      if (stream.config) {
        stream.config.avcC = stream.avcC;
        const hex = (b: number) => b.toString(16).padStart(2, '0');
        stream.config.codec = `avc1.${hex(stream.avcC[1])}${hex(stream.avcC[2])}${hex(stream.avcC[3])}`;
      }
      this.emitReady();
    }
    const dts = stream.frameIndex * (stream.scale || 1);
    const duration = stream.scale || 1;
    stream.frameIndex++;
    const avcc = toAvcc(nals);
    stream.samples.push({ data: avcc, dts, pts: dts, duration, keyframe });
    if (keyframe && stream.samples.length > 1) {
      this.emit(stream, stream.samples.splice(0, stream.samples.length - 1));
    } else if (stream.samples.length >= 120) {
      this.emit(stream, stream.samples.splice(0));
    }
  }

  private handleAudio(stream: AviStream, data: Uint8Array): void {
    const isMp3 = stream.codec === '0055';
    const frameDuration = isMp3 ? 1152 : 1024;
    // An AVI audio chunk may hold several frames; for MP3 split on sync words.
    const frames = isMp3 ? this.splitMp3(data) : [data];
    for (const frame of frames) {
      stream.samples.push({ data: frame, dts: stream.audioDts, pts: stream.audioDts, duration: frameDuration, keyframe: true });
      stream.audioDts += frameDuration;
    }
    if (this.ready && stream.samples.length >= 64) {
      this.emit(stream, stream.samples.splice(0));
    } else if (!this.ready && stream.samples.length > 256) {
      stream.samples.splice(0, stream.samples.length - 256);
    }
  }

  private splitMp3(data: Uint8Array): Uint8Array[] {
    const frames: Uint8Array[] = [];
    let i = 0;
    while (i + 4 <= data.length) {
      if (data[i] === 0xff && (data[i + 1] & 0xe0) === 0xe0) {
        const bitrateIndex = (data[i + 2] >> 4) & 0x0f;
        const srIndex = (data[i + 2] >> 2) & 0x03;
        const padding = (data[i + 2] >> 1) & 0x01;
        const version = (data[i + 1] >> 3) & 0x03;
        const bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
        const rates = version === 3 ? [44100, 48000, 32000] : [22050, 24000, 16000];
        const bitrate = bitrates[bitrateIndex] * 1000;
        const sr = rates[srIndex] || 44100;
        if (bitrate > 0 && sr > 0) {
          const frameLen = Math.floor((144 * bitrate) / sr) + padding;
          if (frameLen > 4 && i + frameLen <= data.length) {
            frames.push(data.subarray(i, i + frameLen));
            i += frameLen;
            continue;
          }
        }
      }
      i++;
    }
    return frames.length ? frames : [data];
  }

  private emit(stream: AviStream, samples: Fmp4Sample[]): void {
    if (!this.ready || !this.muxer || samples.length === 0 || !stream.config) {
      // Buffer until the init segment has been emitted.
      if (!this.ready && samples.length) stream.samples.push(...samples);
      return;
    }
    const seg = this.muxer.mediaSegment(stream.config.id, samples);
    if (seg.byteLength) this.onSegment?.(seg);
  }

  private maybeReady(): void {
    if (this.ready || this.stopped) return;
    this.video = this.streams.find((s) => s.kind === 'video') || null;
    this.audio = this.streams.find((s) => s.kind === 'audio') || null;
    if (!this.video) return;
    const vcodec = this.video.codec.toUpperCase();
    const isH264 = vcodec.includes('H264') || vcodec.includes('X264') || vcodec.includes('AVC1');
    if (!isH264) {
      this.unsupported = true;
      this.onError?.(`avi-unsupported:${this.video.codec}`);
      return;
    }
    const configs: Fmp4TrackConfig[] = [];
    const vid = this.video;
    vid.config = { id: 1, kind: 'video', timescale: vid.rate || 25, codec: 'avc1.42c01e', width: vid.width || 320, height: vid.height || 240, avcC: vid.avcC };
    configs.push(vid.config);
    if (this.audio) {
      if (this.audio.codec !== '0055' && this.audio.codec !== '00ff') {
        this.unsupported = true;
        this.onError?.('unsupported:audio');
        return;
      }
      const aud = this.audio;
      const isMp3 = aud.codec === '0055';
      const audioCodec = isMp3 ? 'mp4a.6b' : 'mp4a.40.2';
      if (
        typeof MediaSource !== 'undefined' &&
        typeof MediaSource.isTypeSupported === 'function' &&
        !MediaSource.isTypeSupported(`audio/mp4; codecs="${audioCodec}"`)
      ) {
        this.unsupported = true;
        this.onError?.('unsupported:audio');
        return;
      }
      aud.config = {
        id: 2,
        kind: 'audio',
        timescale: aud.sampleRate || 44100,
        codec: audioCodec,
        audio: { objectType: isMp3 ? 0x6b : 0x40, sampleRate: aud.sampleRate || 44100, channels: aud.channels || 2, asc: isMp3 ? undefined : new Uint8Array([0x12, 0x10]) },
      };
      configs.push(aud.config);
    }
    this.muxer = new Fmp4Muxer(configs);
    this.configured = true;
    // The init segment needs avcC; if it was not in strf extradata, wait for the
    // first video chunk to supply SPS/PPS before emitting ready.
    if (vid.avcC) this.emitReady();
  }

  private emitReady(): void {
    if (this.ready || !this.configured || !this.muxer || !this.video?.config) return;
    this.ready = true;
    this.onReady?.({
      duration: this.durationSec,
      codecs: this.muxer.codecString(),
      videoCodec: this.video.config.codec,
      audioCodec: this.audio?.config?.codec,
      width: this.video.width || 0,
      height: this.video.height || 0,
      initSegment: this.muxer.initSegment(),
    });
    logger.info('avi-demux', `ready ${this.muxer.codecString()}`);
    if (this.audio?.samples.length) {
      this.emit(this.audio, this.audio.samples.splice(0));
    }
  }
}