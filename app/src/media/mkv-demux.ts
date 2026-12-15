/**
 * Matroska/WebM (EBML) demuxer for the MSE torrent feeder.
 *
 * Parses the EBML container incrementally as bytes arrive, extracts H.264
 * (V_MPEG4/ISO/AVC), AAC (A_AAC) and MP3 (A_MPEG/L3) elementary streams and
 * re-packages them into fragmented MP4 via {@link Fmp4Muxer}. Matroska blocks
 * already carry AVCC-framed H.264 and raw AAC/MP3 frames, so no bitstream
 * conversion is needed. Block timecodes are PTS in decode order, so video DTS
 * is reconstructed online (see {@link REORDER_DEPTH}) to stay monotonic across
 * fragments — feeding PTS straight through as DTS breaks MSE on B-frame streams.
 *
 * Seeking uses the Info.Duration plus the file size to estimate a byte offset,
 * then scans forward to the next Cluster boundary; Matroska timestamps are
 * absolute, so segments land at the correct media time without rebasing.
 */
import { Fmp4Muxer, type Fmp4Sample, type Fmp4TrackConfig } from './fmp4-muxer';
import type { Demuxer, DemuxerInfo } from './demuxer';
import { logger } from '../core/logger';

// EBML element IDs (kept with their length-marker bits).
const ID_SEGMENT = 0x18538067;
const ID_INFO = 0x1549a966;
const ID_TIMECODE_SCALE = 0x2ad7b1;
const ID_DURATION = 0x4489;
const ID_TRACKS = 0x1654ae6b;
const ID_TRACK_ENTRY = 0xae;
const ID_TRACK_NUMBER = 0xd7;
const ID_TRACK_TYPE = 0x83;
const ID_CODEC_ID = 0x86;
const ID_CODEC_PRIVATE = 0x63a2;
const ID_VIDEO = 0xe0;
const ID_PIXEL_WIDTH = 0xb0;
const ID_PIXEL_HEIGHT = 0xba;
const ID_DEFAULT_DURATION = 0x23e383;
const ID_AUDIO = 0xe1;
const ID_SAMPLING_FREQ = 0xb5;
const ID_CHANNELS = 0x9f;
const ID_CLUSTER = 0x1f43b675;
const ID_TIMECODE = 0xe7;
const ID_SIMPLE_BLOCK = 0xa3;
const ID_BLOCK_GROUP = 0xa0;
const ID_BLOCK = 0xa1;
const ID_BLOCK_DURATION = 0x9b;
const ID_REFERENCE_BLOCK = 0xfb;

const VIDEO_TIMESCALE = 90000;
const UNKNOWN_SIZE = 0x01ffffffffffffff;
/**
 * H.264 allows at most 16 frames of reordering (SPS max_num_reorder_frames).
 * Video DTS is reconstructed by assigning, to each frame in decode order, the
 * smallest PTS seen so far that has not been used yet — but only once 16 further
 * frames have arrived, so every B-frame that could precede it in presentation
 * order is already in the pool. This keeps DTS strictly monotonic across fragment
 * boundaries (an MSE requirement) while PTS stays exactly as Matroska wrote it.
 */
const REORDER_DEPTH = 16;

interface MkvTrack {
  number: number;
  type: 'video' | 'audio';
  codecId: string;
  codecPrivate?: Uint8Array;
  width: number;
  height: number;
  defaultDurationNs: number;
  sampleRate: number;
  channels: number;
  /** Effective AAC object type (2=LC, 5=HE-AAC/SBR, 29=HE-AACv2/PS). */
  aacObjectType: number;
  config?: Fmp4TrackConfig;
  samples: Fmp4Sample[];
  lastDts: number;
  /** Video frames arrived but not yet assigned a DTS (reorder window). */
  pending: Fmp4Sample[];
  /** PTS values of the pending frames, kept sorted ascending. */
  ptsPool: number[];
  /** Last DTS-assigned sample, whose duration is set when the next one lands. */
  lastAssigned: Fmp4Sample | null;
}

/** Read an EBML variable-size integer (size field), stripping the length marker. */
function readSize(bytes: Uint8Array, pos: number): { value: number; length: number } | null {
  if (pos >= bytes.length) return null;
  const first = bytes[pos];
  if (first === 0) return null;
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && !(first & mask)) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || pos + length > bytes.length) return null;
  let value = first & (mask - 1);
  for (let i = 1; i < length; i++) value = value * 256 + bytes[pos + i];
  // Detect the "unknown size" sentinel (all value bits set).
  const allOnes = value === Math.pow(2, 7 * length) - 1;
  return { value: allOnes ? UNKNOWN_SIZE : value, length };
}

/** Read an EBML element ID (keeps marker bits), returning its numeric value. */
function readId(bytes: Uint8Array, pos: number): { id: number; length: number } | null {
  if (pos >= bytes.length) return null;
  const first = bytes[pos];
  if (first === 0) return null;
  let length = 1;
  if (first & 0x80) length = 1;
  else if (first & 0x40) length = 2;
  else if (first & 0x20) length = 3;
  else if (first & 0x10) length = 4;
  else return null;
  if (pos + length > bytes.length) return null;
  let id = 0;
  for (let i = 0; i < length; i++) id = id * 256 + bytes[pos + i];
  return { id, length };
}

function readUint(bytes: Uint8Array, pos: number, len: number): number {
  let v = 0;
  for (let i = 0; i < len; i++) v = v * 256 + bytes[pos + i];
  return v;
}

function readFloat(bytes: Uint8Array, pos: number, len: number): number {
  const dv = new DataView(bytes.buffer, bytes.byteOffset + pos, len);
  return len === 4 ? dv.getFloat32(0) : len === 8 ? dv.getFloat64(0) : 0;
}

function readString(bytes: Uint8Array, pos: number, len: number): string {
  let s = '';
  for (let i = 0; i < len; i++) {
    const c = bytes[pos + i];
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

/**
 * Parse an AudioSpecificConfig. Returns the core object type / sample rate /
 * channels plus the *effective* object type and output sample rate: HE-AAC
 * (SBR, objectType 5) and HE-AAC v2 (PS, objectType 29) carry a 24 kHz LC core
 * but decode to 48 kHz output. Signalling them as plain LC (mp4a.40.2) makes the
 * decoder reject the SBR frames ("Failed to send audio packet for decoding"),
 * so the extension is detected here and surfaced as mp4a.40.5 / mp4a.40.29.
 */
function parseAsc(asc: Uint8Array): { objectType: number; sampleRate: number; channels: number; outputSampleRate: number } {
  const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  let bit = 0;
  const read = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const byte = asc[bit >> 3] || 0;
      v = (v << 1) | ((byte >> (7 - (bit & 7))) & 1);
      bit++;
    }
    return v;
  };
  const rateAt = (idx: number): number => (idx === 15 ? read(24) : idx < rates.length ? rates[idx] : 44100);
  let aot = read(5);
  if (aot === 31) aot = 32 + read(6);
  const sampleRate = rateAt(read(4));
  const channels = read(4);
  let effective = aot;
  let outputSampleRate = sampleRate;
  if (aot === 2) {
    // GASpecificConfig: frameLengthFlag, dependsOnCoreCoder, extensionFlag.
    read(1); read(1); read(1);
    // Explicit backward-compatible SBR/PS extension.
    if (bit + 11 <= asc.length * 8) {
      const sync = read(11);
      if (sync === 0x2b7) {
        const extAot = read(5);
        if (extAot === 5) {
          if (read(1)) {
            // sbrPresentFlag
            effective = 5;
            outputSampleRate = rateAt(read(4));
            if (bit + 11 <= asc.length * 8 && read(11) === 0x548) {
              if (read(5) === 22 && read(1)) effective = 29; // psPresentFlag
            }
          }
        } else if (extAot === 22) {
          if (read(1)) {
            effective = 29;
            outputSampleRate = rateAt(read(4));
          }
        }
      }
    }
  }
  return { objectType: effective === 31 ? 2 : effective, sampleRate, channels: channels || 2, outputSampleRate };
}

/**
 * RFC 6381 HEVC codec string from an HEVCDecoderConfigurationRecord (hvcC).
 * Mirrors mp4box's getCodec(): profile_space prefix (A/B/C), profile_idc,
 * bit-reversed 32-bit profile_compatibility flags (hex), tier (L/H) + level_idc,
 * then the constraint_indicator bytes (hex, trailing zero bytes trimmed).
 */
function hevcCodecString(hvcC: Uint8Array): string {
  const profileSpace = (hvcC[1] >> 6) & 0x03;
  const tier = (hvcC[1] >> 5) & 0x01;
  const profileIdc = hvcC[1] & 0x1f;
  const compat = ((hvcC[2] << 24) | (hvcC[3] << 16) | (hvcC[4] << 8) | hvcC[5]) >>> 0;
  let reversed = 0;
  let val = compat;
  for (let i = 0; i < 32; i++) {
    reversed |= val & 1;
    if (i === 31) break;
    reversed <<= 1;
    val >>= 1;
  }
  const level = hvcC[12];
  let constraint = '';
  let hasByte = false;
  for (let i = 5; i >= 0; i--) {
    const b = hvcC[6 + i];
    if (b || hasByte) {
      constraint = '.' + b.toString(16) + constraint;
      hasByte = true;
    }
  }
  const spacePrefix = profileSpace === 1 ? 'A' : profileSpace === 2 ? 'B' : profileSpace === 3 ? 'C' : '';
  return `hvc1.${spacePrefix}${profileIdc}.${(reversed >>> 0).toString(16)}.${tier ? 'H' : 'L'}${level}${constraint}`;
}

/** Derive an RFC 6381 codec string for a Matroska CodecID + CodecPrivate. */
function codecString(track: MkvTrack): string | null {
  if (track.codecId === 'V_MPEG4/ISO/AVC' && track.codecPrivate && track.codecPrivate.length >= 4) {
    const p = track.codecPrivate;
    const hex = (b: number) => b.toString(16).padStart(2, '0');
    return `avc1.${hex(p[1])}${hex(p[2])}${hex(p[3])}`;
  }
  if (track.codecId === 'V_MPEGH/ISO/HEVC' && track.codecPrivate && track.codecPrivate.length >= 13) {
    return hevcCodecString(track.codecPrivate);
  }
  if (track.codecId === 'A_AAC' && track.codecPrivate && track.codecPrivate.length >= 2) {
    const { objectType } = parseAsc(track.codecPrivate);
    return `mp4a.40.${objectType}`;
  }
  if (track.codecId === 'A_MPEG/L3') return 'mp4a.6b';
  return null;
}

export class MkvDemuxer implements Demuxer {
  onReady?: (info: DemuxerInfo) => void;
  onSegment?: (buffer: ArrayBuffer) => void;
  onError?: (reason: string) => void;

  private pending = new Uint8Array(0);
  private pendingStart = 0;
  private cursor = 0; // index into pending
  private fileSize = 0;

  private timecodeScaleNs = 1_000_000;
  private durationSec = 0;
  private tracks: MkvTrack[] = [];
  private muxer: Fmp4Muxer | null = null;
  private ready = false;
  private stopped = false;

  private inCluster = false;
  private clusterEnd = -1; // absolute offset; -1 = unknown size
  private clusterTimecode = 0;
  private resyncing = false;
  private skipBytes = 0;
  // After a seek the byte estimate can land mid-GOP; the first fragment must
  // start at a random-access point or MSE cannot decode it. Drop leading
  // non-keyframes until the first keyframe of the new position.
  private awaitingKeyframe = false;
  private tracksParsed = false;
  private hasSourceAudio = false;

  setFileSize(size: number): void {
    this.fileSize = size;
  }

  appendBuffer(buf: ArrayBuffer & { fileStart: number }, isLast: boolean): number | undefined {
    if (this.stopped) return undefined;
    const incoming = new Uint8Array(buf);
    const frontier = this.pendingStart + this.pending.length;
    if (this.cursor >= this.pending.length || buf.fileStart !== frontier) {
      // Fresh start or a range jump (seek): begin a new buffer at this offset.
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
      this.onError?.(`mkv-parse:${String(error)}`);
    }
    if (isLast) this.flush();
    return undefined; // sequential
  }

  mediaStartOffset(): number | null {
    return null;
  }

  seek(timeSec: number): number | null {
    if (this.fileSize <= 0 || this.durationSec <= 0) return 0;
    const frac = Math.max(0, Math.min(1, timeSec / this.durationSec));
    // Estimate a byte offset from the average bitrate, then back off by several
    // seconds so resync (which scans FORWARD to the next Cluster ID) lands on the
    // cluster whose keyframe is at or before the target. A tiny back-off would
    // skip the current cluster's keyframe and start decoding after the target,
    // leaving MSE unable to reach the seek position. Track configs and the muxer
    // are kept; Matroska timestamps are absolute so segments land at the right time.
    const backoff = Math.floor((this.fileSize / this.durationSec) * 8);
    const offset = Math.max(0, Math.floor(frac * this.fileSize) - backoff);
    this.pending = new Uint8Array(0);
    this.cursor = 0;
    this.inCluster = false;
    this.clusterEnd = -1;
    this.resyncing = true;
    this.skipBytes = 0;
    this.awaitingKeyframe = true;
    for (const track of this.tracks) {
      track.samples = [];
      track.pending = [];
      track.ptsPool = [];
      track.lastAssigned = null;
      track.lastDts = -1;
    }
    return offset;
  }

  flush(): void {
    if (this.stopped) return;
    for (const track of this.tracks) this.flushTrack(track, true);
  }

  stop(): void {
    this.stopped = true;
    this.skipBytes = 0;
    this.pending = new Uint8Array(0);
    this.tracks = [];
    this.muxer = null;
  }

  // ─── parser ───────────────────────────────────────────────────────────────

  private absPos(): number {
    return this.pendingStart + this.cursor;
  }

  /** Scan forward to the next Cluster ID (1F 43 B6 75) after a seek. */
  private resync(): boolean {
    const bytes = this.pending;
    for (let i = this.cursor; i + 4 <= bytes.length; i++) {
      if (bytes[i] === 0x1f && bytes[i + 1] === 0x43 && bytes[i + 2] === 0xb6 && bytes[i + 3] === 0x75) {
        this.cursor = i;
        this.pendingStart += 0; // cursor is relative; absPos handles it
        this.resyncing = false;
        return true;
      }
    }
    // Keep the last 3 bytes so a Cluster ID split across chunks is not missed.
    if (bytes.length > 3) {
      const keep = 3;
      this.pendingStart += bytes.length - keep;
      this.pending = bytes.slice(bytes.length - keep);
      this.cursor = 0;
    }
    return false;
  }

  private parse(): void {
    for (;;) {
      if (this.stopped) return;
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
      if (this.resyncing && !this.resync()) return;
      const activeBytes = this.pending;
      const activePos = this.cursor;
      if (activePos >= activeBytes.length) return;

      if (this.inCluster) {
        // Exit a sized cluster once we reach its end.
        if (this.clusterEnd >= 0 && this.absPos() >= this.clusterEnd) {
          this.inCluster = false;
          continue;
        }
        const id = readId(activeBytes, activePos);
        if (!id) return;
        // For unknown-size clusters, a top-level ID marks the cluster's end.
        if (this.clusterEnd < 0 && isTopLevel(id.id)) {
          this.inCluster = false;
          continue;
        }
        const size = readSize(activeBytes, activePos + id.length);
        if (!size) return;
        const dataStart = activePos + id.length + size.length;
        const dataEnd = dataStart + size.value;
        if (size.value !== UNKNOWN_SIZE && dataEnd > activeBytes.length) return; // wait for full child
        this.handleClusterChild(id.id, activeBytes, dataStart, size.value);
        this.cursor = size.value === UNKNOWN_SIZE ? dataStart : dataEnd;
        this.compact();
        continue;
      }

      const id = readId(activeBytes, activePos);
      if (!id) return;
      const size = readSize(activeBytes, activePos + id.length);
      if (!size) return;
      const headerLen = id.length + size.length;
      const dataStart = activePos + headerLen;

      if (id.id === ID_SEGMENT) {
        this.cursor = dataStart; // descend into Segment children
        this.compact();
        continue;
      }
      if (id.id === ID_CLUSTER) {
        this.clusterTimecode = 0;
        this.inCluster = true;
        this.clusterEnd = size.value === UNKNOWN_SIZE ? -1 : this.pendingStart + dataStart + size.value;
        this.cursor = dataStart;
        this.compact();
        continue;
      }
      // Info/Tracks must be buffered for parsing (capped at 16 MB); large skippable
      // elements (Void, Attachments, Cues, Tags) are discarded incrementally.
      if (id.id === ID_INFO || id.id === ID_TRACKS) {
        if (size.value !== UNKNOWN_SIZE && size.value > 16 * 1024 * 1024) {
          this.onError?.('mkv-oversize-header');
          this.stopped = true;
          return;
        }
        if (size.value !== UNKNOWN_SIZE && dataStart + size.value > activeBytes.length) return;
      } else if (size.value !== UNKNOWN_SIZE && dataStart + size.value > activeBytes.length) {
        const already = activeBytes.length - dataStart;
        this.skipBytes = size.value - already;
        this.pendingStart += activeBytes.length;
        this.pending = new Uint8Array(0);
        this.cursor = 0;
        return;
      }
      const bodyLen = size.value === UNKNOWN_SIZE ? 0 : size.value;
      if (id.id === ID_INFO) this.parseInfo(activeBytes, dataStart, bodyLen);
      else if (id.id === ID_TRACKS) this.parseTracks(activeBytes, dataStart, bodyLen);
      // EBML header, SeekHead, Cues, Tags, etc. are skipped.
      this.cursor = dataStart + bodyLen;
      this.compact();
      if (!this.ready) this.maybeReady();
    }
  }

  private compact(): void {
    if (this.cursor > 256 * 1024) {
      this.pendingStart += this.cursor;
      this.pending = this.pending.slice(this.cursor);
      this.cursor = 0;
    }
  }

  private handleClusterChild(id: number, bytes: Uint8Array, start: number, len: number): void {
    if (id === ID_TIMECODE) {
      this.clusterTimecode = readUint(bytes, start, len);
    } else if (id === ID_SIMPLE_BLOCK) {
      this.parseBlock(bytes, start, len, true);
    } else if (id === ID_BLOCK_GROUP) {
      this.parseBlockGroup(bytes, start, len);
    }
  }

  private parseBlockGroup(bytes: Uint8Array, start: number, len: number): void {
    let pos = start;
    const end = start + len;
    let blockStart = -1;
    let blockLen = 0;
    let duration = 0;
    let hasReference = false;
    while (pos < end) {
      const id = readId(bytes, pos);
      if (!id) break;
      const size = readSize(bytes, pos + id.length);
      if (!size) break;
      const ds = pos + id.length + size.length;
      if (id.id === ID_BLOCK) {
        blockStart = ds;
        blockLen = size.value;
      } else if (id.id === ID_BLOCK_DURATION) {
        duration = readUint(bytes, ds, size.value);
      } else if (id.id === ID_REFERENCE_BLOCK) {
        hasReference = true;
      }
      pos = ds + size.value;
    }
    if (blockStart >= 0) {
      this.parseBlock(bytes, blockStart, blockLen, false, !hasReference, duration);
    }
  }

  private parseBlock(bytes: Uint8Array, start: number, len: number, simple: boolean, keyframeOverride?: boolean, blockDuration = 0): void {
    if (len < 4) return;
    const trackNum = readSize(bytes, start);
    if (!trackNum) return;
    const relTimecode = new DataView(bytes.buffer, bytes.byteOffset + start + trackNum.length, 2).getInt16(0);
    const flags = bytes[start + trackNum.length + 2];
    const frameStart = start + trackNum.length + 3;
    const frameLen = len - trackNum.length - 3;
    const track = this.tracks.find((t) => t.number === trackNum.value);
    if (!track || !track.config || frameLen <= 0) return;

    const keyframe = simple ? (flags & 0x80) !== 0 : (keyframeOverride ?? true);
    const absoluteNs = (this.clusterTimecode + relTimecode) * this.timecodeScaleNs;
    const frames = this.splitLacing(bytes, frameStart, frameLen, flags);

    if (track.type === 'video') {
      // Matroska block timecodes are PTS and blocks arrive in DECODE order.
      // With B-frames PTS is non-monotonic, so DTS is reconstructed online in
      // assignVideoDts() once the reorder window has drained past this frame.
      const pts = Math.round((absoluteNs * VIDEO_TIMESCALE) / 1e9);
      // After a seek, skip leading non-keyframes so the first fragment begins at
      // a random-access point (MSE cannot start decoding mid-GOP).
      if (this.awaitingKeyframe) {
        if (!keyframe) return;
        this.awaitingKeyframe = false;
      }
      track.pending.push({ data: frames[0], dts: 0, pts, duration: 0, keyframe });
      // Insert PTS into the sorted pool (binary insert; pool stays <= 17 long).
      const pool = track.ptsPool;
      let lo = 0;
      let hi = pool.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pool[mid] < pts) lo = mid + 1;
        else hi = mid;
      }
      pool.splice(lo, 0, pts);
      this.assignVideoDts(track, false);
    } else {
      const rate = track.sampleRate || 44100;
      const frameDuration =
        track.codecId === 'A_MPEG/L3' ? 1152 : track.aacObjectType === 5 || track.aacObjectType === 29 ? 2048 : 1024;
      const blockDts = Math.round((absoluteNs * rate) / 1e9);
      // Audio frames are exactly frameDuration ticks apart; the ms-rounded block
      // timecode drifts by a few ticks per block. Snap to the continuous grid so
      // fragment decode spans tile without overlap/gap (a genuine gap or a seek,
      // where lastDts is reset to -1, still re-anchors from the timecode).
      let dts =
        track.lastDts >= 0 && Math.abs(blockDts - track.lastDts) < frameDuration
          ? track.lastDts
          : blockDts;
      for (let i = 0; i < frames.length; i++) {
        track.samples.push({ data: frames[i], dts, pts: dts, duration: frameDuration, keyframe: true });
        dts += frameDuration;
      }
      track.lastDts = dts;
      if (track.samples.length >= 64) this.emit(track, track.samples.splice(0));
    }
    void blockDuration;
  }

  /** Split a laced block into individual frames (no lacing / Xiph / fixed / EBML). */
  private splitLacing(bytes: Uint8Array, start: number, len: number, flags: number): Uint8Array[] {
    const lacing = (flags >> 1) & 0x03;
    if (lacing === 0) return [bytes.slice(start, start + len)];
    const numFrames = bytes[start] + 1;
    // A laced block must hold at least one byte per frame; anything else is a
    // corrupt/mislaced block — treat it as a single frame rather than slicing
    // garbage that the audio decoder would reject.
    if (numFrames < 2 || numFrames > len) return [bytes.slice(start, start + len)];
    let pos = start + 1;
    const sizes: number[] = [];
    if (lacing === 1) {
      // Xiph: each size is a run of 0xff bytes terminated by a non-0xff byte.
      for (let i = 0; i < numFrames - 1; i++) {
        let size = 0;
        while (pos < start + len && bytes[pos] === 0xff) {
          size += 255;
          pos++;
        }
        if (pos < start + len) size += bytes[pos++];
        sizes.push(size);
      }
    } else if (lacing === 3) {
      // Fixed: all frames equal size.
      const remaining = len - (pos - start);
      const each = Math.floor(remaining / numFrames);
      for (let i = 0; i < numFrames - 1; i++) sizes.push(each);
    } else if (lacing === 2) {
      // EBML: first size is a full vint, subsequent are signed deltas.
      let prev = 0;
      for (let i = 0; i < numFrames - 1; i++) {
        const v = readSize(bytes, pos);
        if (!v) break;
        pos += v.length;
        let size: number;
        if (i === 0) {
          size = v.value;
        } else {
          const bits = 7 * v.length;
          const signed = v.value - (Math.pow(2, bits - 1) - 1);
          size = prev + signed;
        }
        prev = size;
        sizes.push(size);
      }
    }
    // Validate the decoded sizes: every frame must be positive and fit in the
    // remaining bytes. Real-world files occasionally flag a block with a lacing
    // type whose size header does not match the payload (e.g. an EBML-flagged
    // block that actually holds equal-size frames); decoding it literally yields
    // a giant oversized "frame" that Chrome rejects with "Failed to prepare AAC
    // sample for decode". Fall back to an equal (fixed) split in that case.
    const available = start + len - pos;
    let sum = 0;
    let valid = sizes.length === numFrames - 1;
    if (valid) {
      for (const s of sizes) {
        if (s <= 0 || s > available) { valid = false; break; }
        sum += s;
      }
      if (sum > available) valid = false;
    }
    const frames: Uint8Array[] = [];
    if (!valid) {
      const dataLen = len - 1;
      const each = Math.floor(dataLen / numFrames);
      let p = start + 1;
      for (let i = 0; i < numFrames - 1; i++) {
        frames.push(bytes.slice(p, p + each));
        p += each;
      }
      frames.push(bytes.slice(p, start + len));
      return frames.filter((f) => f.length > 0);
    }
    for (const s of sizes) {
      frames.push(bytes.slice(pos, pos + s));
      pos += s;
    }
    frames.push(bytes.slice(pos, start + len));
    return frames.filter((f) => f.length > 0);
  }

  private emit(track: MkvTrack, samples: Fmp4Sample[]): void {
    if (!this.muxer || samples.length === 0) return;
    const seg = this.muxer.mediaSegment(track.config!.id, samples);
    if (seg.byteLength) this.onSegment?.(seg);
  }

  /**
   * Move frames whose reorder window has closed from `pending` to `samples`,
   * assigning each the smallest unused PTS as its DTS. The k-th frame in decode
   * order thereby gets the k-th smallest PTS of the stream: DTS is strictly
   * monotonic (a hard MSE requirement — the old pts-as-dts mapping produced
   * overlapping fragment decode spans on B-frame streams, which Chrome rejects
   * with a SourceBuffer error) while PTS is preserved exactly. Composition
   * offsets (pts - dts) may be negative for B-frames; the muxer writes those as
   * a version-1 trun. At EOF (`final`) the whole window is drained.
   */
  private assignVideoDts(track: MkvTrack, final: boolean): void {
    while (track.pending.length > (final ? 0 : REORDER_DEPTH)) {
      const s = track.pending.shift()!;
      const dts = track.ptsPool.shift()!;
      s.dts = dts;
      if (track.lastAssigned) track.lastAssigned.duration = Math.max(1, dts - track.lastAssigned.dts);
      track.lastAssigned = s;
      track.samples.push(s);
      // Emit a fragment when a keyframe starts (or the batch grows). The just
      // assigned sample `s` is held back: its own duration is not known until
      // the next frame lands, while the emitted batch's last sample already had
      // its exact duration patched when `s` was assigned — so fragment decode
      // spans tile perfectly (no overlap/gap at the boundary).
      if (s.keyframe && track.samples.length > 1) {
        this.emitVideoBatch(track, track.samples.splice(0, track.samples.length - 1));
      } else if (track.samples.length >= 120) {
        this.emitVideoBatch(track, track.samples.splice(0, track.samples.length - 1));
      }
    }
  }

  /** Finalize durations and emit a batch of DTS-assigned video samples. */
  private emitVideoBatch(track: MkvTrack, samples: Fmp4Sample[]): void {
    if (samples.length === 0) return;
    const last = samples[samples.length - 1];
    // Only the final flush sample lacks a next frame to fix its duration.
    if (!last.duration) {
      const defaultTicks = track.defaultDurationNs
        ? Math.round((track.defaultDurationNs * VIDEO_TIMESCALE) / 1e9)
        : 0;
      last.duration =
        defaultTicks ||
        (samples.length > 1 ? Math.max(1, last.dts - samples[samples.length - 2].dts) : 3600);
    }
    track.lastDts = last.dts;
    this.emit(track, samples);
  }

  private flushTrack(track: MkvTrack, _final: boolean): void {
    if (track.type === 'video') {
      this.assignVideoDts(track, true);
      if (track.samples.length) this.emitVideoBatch(track, track.samples.splice(0));
      return;
    }
    if (track.samples.length) this.emit(track, track.samples.splice(0));
  }

  // ─── header parsing ───────────────────────────────────────────────────────

  private parseInfo(bytes: Uint8Array, start: number, len: number): void {
    let pos = start;
    const end = start + len;
    while (pos < end) {
      const id = readId(bytes, pos);
      if (!id) break;
      const size = readSize(bytes, pos + id.length);
      if (!size) break;
      const ds = pos + id.length + size.length;
      if (id.id === ID_TIMECODE_SCALE) this.timecodeScaleNs = readUint(bytes, ds, size.value) || 1_000_000;
      else if (id.id === ID_DURATION) {
        const d = readFloat(bytes, ds, size.value);
        this.durationSec = (d * this.timecodeScaleNs) / 1e9;
      }
      pos = ds + size.value;
    }
  }

  private parseTracks(bytes: Uint8Array, start: number, len: number): void {
    let pos = start;
    const end = start + len;
    while (pos < end) {
      const id = readId(bytes, pos);
      if (!id) break;
      const size = readSize(bytes, pos + id.length);
      if (!size) break;
      const ds = pos + id.length + size.length;
      if (id.id === ID_TRACK_ENTRY) this.parseTrackEntry(bytes, ds, size.value);
      pos = ds + size.value;
    }
    this.tracksParsed = true;
    this.maybeReady();
  }

  private parseTrackEntry(bytes: Uint8Array, start: number, len: number): void {
    const track: MkvTrack = {
      number: 0,
      type: 'video',
      codecId: '',
      width: 0,
      height: 0,
      defaultDurationNs: 0,
      sampleRate: 0,
      channels: 2,
      aacObjectType: 2,
      samples: [],
      lastDts: -1,
      pending: [],
      ptsPool: [],
      lastAssigned: null,
    };
    let pos = start;
    const end = start + len;
    while (pos < end) {
      const id = readId(bytes, pos);
      if (!id) break;
      const size = readSize(bytes, pos + id.length);
      if (!size) break;
      const ds = pos + id.length + size.length;
      switch (id.id) {
        case ID_TRACK_NUMBER: track.number = readUint(bytes, ds, size.value); break;
        case ID_TRACK_TYPE: track.type = readUint(bytes, ds, size.value) === 2 ? 'audio' : 'video'; break;
        case ID_CODEC_ID: track.codecId = readString(bytes, ds, size.value); break;
        case ID_CODEC_PRIVATE: track.codecPrivate = bytes.slice(ds, ds + size.value); break;
        case ID_VIDEO: this.parseVideo(bytes, ds, size.value, track); break;
        case ID_AUDIO: this.parseAudio(bytes, ds, size.value, track); break;
        default: break;
      }
      pos = ds + size.value;
    }
    if (!track.number || !track.codecId) return;
    if (track.type === 'audio') this.hasSourceAudio = true;
    const codec = codecString(track);
    if (!codec) {
      logger.warn('mkv-demux', `unsupported codec ${track.codecId} (track ${track.number})`);
      return; // skip unsupported tracks (e.g. HEVC, subtitles)
    }
    const id = this.tracks.length + 1;
    if (track.type === 'video') {
      const isHevc = track.codecId === 'V_MPEGH/ISO/HEVC';
      track.config = {
        id,
        kind: 'video',
        timescale: VIDEO_TIMESCALE,
        codec,
        width: track.width || 320,
        height: track.height || 240,
        avcC: isHevc ? undefined : track.codecPrivate,
        hvcC: isHevc ? track.codecPrivate : undefined,
      };
    } else {
      let objectType = 0x40;
      let asc: Uint8Array | undefined;
      if (track.codecId === 'A_AAC' && track.codecPrivate) {
        const parsed = parseAsc(track.codecPrivate);
        objectType = 0x40;
        asc = track.codecPrivate;
        track.aacObjectType = parsed.objectType;
        // HE-AAC decodes to the output rate (e.g. 48 kHz from a 24 kHz core);
        // timestamp and signal the audio at that rate so the decoder accepts it.
        track.sampleRate = parsed.outputSampleRate;
        track.channels = parsed.channels;
      } else if (track.codecId === 'A_MPEG/L3') {
        objectType = 0x6b;
        track.sampleRate = track.sampleRate || 44100;
      }
      track.config = {
        id,
        kind: 'audio',
        timescale: track.sampleRate || 44100,
        codec,
        audio: { objectType, sampleRate: track.sampleRate || 44100, channels: track.channels || 2, asc },
      };
    }
    this.tracks.push(track);
  }

  private parseVideo(bytes: Uint8Array, start: number, len: number, track: MkvTrack): void {
    let pos = start;
    const end = start + len;
    while (pos < end) {
      const id = readId(bytes, pos);
      if (!id) break;
      const size = readSize(bytes, pos + id.length);
      if (!size) break;
      const ds = pos + id.length + size.length;
      if (id.id === ID_PIXEL_WIDTH) track.width = readUint(bytes, ds, size.value);
      else if (id.id === ID_PIXEL_HEIGHT) track.height = readUint(bytes, ds, size.value);
      else if (id.id === ID_DEFAULT_DURATION) track.defaultDurationNs = readUint(bytes, ds, size.value);
      pos = ds + size.value;
    }
  }

  private parseAudio(bytes: Uint8Array, start: number, len: number, track: MkvTrack): void {
    let pos = start;
    const end = start + len;
    while (pos < end) {
      const id = readId(bytes, pos);
      if (!id) break;
      const size = readSize(bytes, pos + id.length);
      if (!size) break;
      const ds = pos + id.length + size.length;
      if (id.id === ID_SAMPLING_FREQ) track.sampleRate = Math.round(readFloat(bytes, ds, size.value));
      else if (id.id === ID_CHANNELS) track.channels = readUint(bytes, ds, size.value);
      pos = ds + size.value;
    }
  }

  private maybeReady(): void {
    if (this.ready || this.stopped) return;
    const configs = this.tracks.map((t) => t.config).filter((c): c is Fmp4TrackConfig => !!c);
    const video = configs.find((c) => c.kind === 'video');
    if (!video) {
      // Tracks parsed but no MSE-supported video track (e.g. VP9/AV1): fail
      // fast so the player falls back to native instead of buffering forever
      // and downloading the whole file into a dead end.
      if (this.tracksParsed) this.onError?.('unsupported-video');
      return;
    }
    // HE-AAC (SBR/PS) audio: webOS's MSE pipeline accepts the init (isTypeSupported
    // is true) but silently fails to decode the SBR frames (readyState stalls at
    // HAVE_METADATA with a full buffer), and can crash on seek. The native engine
    // decodes HE-AAC correctly, so reject the MSE path here and let the player
    // fall back to native instead of feeding a stream that will never play.
    const heAac = this.tracks.find(
      (t) => t.type === 'audio' && (t.aacObjectType === 5 || t.aacObjectType === 29),
    );
    if (heAac) {
      if (this.tracksParsed) this.onError?.('unsupported-audio-he-aac');
      return;
    }
    // Never play silent video when the MKV has audio tracks (AC3/EAC3/DTS/etc.)
    // that MSE cannot decode: fail fast so the player falls back to native with sound.
    if (this.hasSourceAudio && !this.tracks.some((t) => t.type === 'audio')) {
      if (this.tracksParsed) this.onError?.('unsupported:audio');
      return;
    }
    this.muxer = new Fmp4Muxer(configs);
    this.ready = true;
    const audio = configs.find((c) => c.kind === 'audio');
    this.onReady?.({
      duration: this.durationSec,
      codecs: this.muxer.codecString(),
      videoCodec: video.codec,
      audioCodec: audio?.codec,
      width: video.width || 0,
      height: video.height || 0,
      initSegment: this.muxer.initSegment(),
    });
  }
}

function isTopLevel(id: number): boolean {
  return (
    id === ID_SEGMENT || id === ID_CLUSTER || id === ID_INFO || id === ID_TRACKS ||
    id === 0x1c53bb6b /* Cues */ || id === 0x1f43b675 || id === 0x1254cf37 /* Tags */ ||
    id === 0x114d9b74 /* SeekHead */ || id === 0x1941a469 /* Attachments */
  );
}