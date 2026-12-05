/**
 * Minimal fragmented-MP4 (ISO BMFF) muxer.
 *
 * Turns demuxed elementary-stream samples (H.264 NALUs in AVCC form, AAC/MP3
 * frames) into an MSE-ready init segment (`ftyp`+`moov`) and per-track media
 * segments (`moof`+`mdat`). Used by the MKV/AVI torrent demuxers, which cannot
 * rely on mp4box's progressive-MP4 parsing path because those containers have
 * no `moov`.
 *
 * Only the boxes MSE needs are written; sample tables in the init segment are
 * empty (all timing lives in the `moof`/`trun` of each media segment). Memory is
 * bounded by construction: a media segment is built from the caller's sample
 * batch and nothing is retained afterwards.
 */

export interface Fmp4AudioConfig {
  /** MPEG-4 ObjectTypeIndication: 0x40 = AAC-LC, 0x6B = MP3, 0x69 = MPEG-1 audio. */
  objectType: number;
  sampleRate: number;
  channels: number;
  /** AudioSpecificConfig bytes (AAC). Omit for MP3. */
  asc?: Uint8Array;
}

export interface Fmp4TrackConfig {
  id: number;
  kind: 'video' | 'audio';
  timescale: number;
  /** RFC 6381 codec string, e.g. `avc1.42c01e`, `mp4a.40.2`, `mp4a.6b`. */
  codec: string;
  width?: number;
  height?: number;
  /** AVCDecoderConfigurationRecord for H.264 video. */
  avcC?: Uint8Array;
  /** HEVCDecoderConfigurationRecord for H.265/HEVC video. */
  hvcC?: Uint8Array;
  audio?: Fmp4AudioConfig;
}

export interface Fmp4Sample {
  data: Uint8Array;
  /** Decode timestamp in the track timescale. */
  dts: number;
  /** Presentation timestamp in the track timescale. */
  pts: number;
  duration: number;
  keyframe: boolean;
}

// ─── byte writer ────────────────────────────────────────────────────────────

class Writer {
  private buf = new Uint8Array(1024);
  private len = 0;

  private ensure(extra: number): void {
    if (this.len + extra <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.len + extra) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }

  u8(v: number): this {
    this.ensure(1);
    this.buf[this.len++] = v & 0xff;
    return this;
  }

  u16(v: number): this {
    this.ensure(2);
    this.buf[this.len++] = (v >> 8) & 0xff;
    this.buf[this.len++] = v & 0xff;
    return this;
  }

  u24(v: number): this {
    this.ensure(3);
    this.buf[this.len++] = (v >> 16) & 0xff;
    this.buf[this.len++] = (v >> 8) & 0xff;
    this.buf[this.len++] = v & 0xff;
    return this;
  }

  u32(v: number): this {
    this.ensure(4);
    this.buf[this.len++] = (v >>> 24) & 0xff;
    this.buf[this.len++] = (v >>> 16) & 0xff;
    this.buf[this.len++] = (v >>> 8) & 0xff;
    this.buf[this.len++] = v & 0xff;
    return this;
  }

  u64(v: number): this {
    // Split into two 32-bit halves to stay exact beyond 2^32.
    const hi = Math.floor(v / 0x100000000);
    const lo = v >>> 0;
    return this.u32(hi).u32(lo);
  }

  bytes(arr: Uint8Array): this {
    this.ensure(arr.length);
    this.buf.set(arr, this.len);
    this.len += arr.length;
    return this;
  }

  ascii(s: string): this {
    this.ensure(s.length);
    for (let i = 0; i < s.length; i++) this.buf[this.len++] = s.charCodeAt(i) & 0xff;
    return this;
  }

  zeros(n: number): this {
    this.ensure(n);
    this.buf.fill(0, this.len, this.len + n);
    this.len += n;
    return this;
  }

  out(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

/** Wrap payload bytes in a box: `[size:4][type:4][payload]`. */
function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  let size = 8;
  for (const p of parts) size += p.length;
  const w = new Writer();
  w.u32(size).ascii(type);
  for (const p of parts) w.bytes(p);
  return w.out();
}

/** FullBox: version(1) + flags(3) header before the payload. */
function fullBox(type: string, version: number, flags: number, ...parts: Uint8Array[]): Uint8Array {
  const header = new Uint8Array([(version >> 0) & 0xff, (flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff]);
  return box(type, header, ...parts);
}

function payload(fn: (w: Writer) => void): Uint8Array {
  const w = new Writer();
  fn(w);
  return w.out();
}

// ─── codec-specific sample entries ──────────────────────────────────────────

/** Visual sample entry (avc1/hvc1): identical layout, differing fourcc + config box. */
function visualEntry(track: Fmp4TrackConfig, fourcc: string, configFourcc: string, config: Uint8Array | undefined): Uint8Array {
  const width = track.width || 0;
  const height = track.height || 0;
  const body = payload((w) => {
    w.zeros(6); // reserved
    w.u16(1); // data_reference_index
    w.zeros(16); // pre_defined + reserved
    w.u16(width).u16(height);
    w.u32(0x00480000); // horizresolution 72 dpi
    w.u32(0x00480000); // vertresolution 72 dpi
    w.u32(0); // reserved
    w.u16(1); // frame_count
    w.zeros(32); // compressorname
    w.u16(0x0018); // depth
    w.u16(0xffff); // pre_defined
    if (config) w.bytes(box(configFourcc, config));
  });
  return box(fourcc, body);
}

function avc1Entry(track: Fmp4TrackConfig): Uint8Array {
  return visualEntry(track, 'avc1', 'avcC', track.avcC);
}

function hvc1Entry(track: Fmp4TrackConfig): Uint8Array {
  return visualEntry(track, 'hvc1', 'hvcC', track.hvcC);
}

/** Build an `esds` box (ES_Descriptor) for AAC or MP3 audio. */
function esdsBox(audio: Fmp4AudioConfig): Uint8Array {
  const descriptor = (tag: number, body: number[]): number[] => {
    const out = [tag];
    let len = body.length;
    const sizeBytes: number[] = [];
    do {
      sizeBytes.unshift(len & 0x7f);
      len >>= 7;
    } while (len);
    for (let i = 0; i < sizeBytes.length - 1; i++) sizeBytes[i] |= 0x80;
    out.push(...sizeBytes, ...body);
    return out;
  };
  const dsi = audio.asc ? descriptor(5, Array.from(audio.asc)) : [];
  // DecoderConfigDescriptor: objectType(1) + streamType(1, 0x15=audio) +
  // bufferSizeDB(3) + maxBitrate(4) + averageBitrate(4), then optional DSI.
  const dcd = descriptor(4, [audio.objectType, 0x15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...dsi]);
  const sl = descriptor(6, [0x02]);
  // ES_Descriptor: ES_ID(2), flags(1), dependsOn/streamPriority/etc, DecoderConfig, SLConfig
  const es = descriptor(3, [0, 0, 0, ...dcd, ...sl]);
  const body = new Uint8Array(es);
  return fullBox('esds', 0, 0, body);
}

function mp4aEntry(track: Fmp4TrackConfig): Uint8Array {
  const audio = track.audio!;
  const body = payload((w) => {
    w.zeros(6); // reserved
    w.u16(1); // data_reference_index
    w.zeros(8); // reserved
    w.u16(audio.channels);
    w.u16(16); // sample_size
    w.u16(0); // pre_defined
    w.u16(0); // reserved
    // sample_rate as 16.16 fixed point (rates > 65535 not representable here)
    w.u32(Math.min(audio.sampleRate, 65535) << 16);
    w.bytes(esdsBox(audio));
  });
  return box('mp4a', body);
}

// ─── init segment ───────────────────────────────────────────────────────────

const MATRIX = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000];

function tkhd(track: Fmp4TrackConfig): Uint8Array {
  return fullBox(
    'tkhd',
    0,
    7, // enabled | in_movie | in_preview
    payload((w) => {
      w.u32(0).u32(0); // creation/modification time
      w.u32(track.id);
      w.u32(0); // reserved
      w.u32(0); // duration
      w.zeros(8); // reserved
      w.u16(0); // layer
      w.u16(0); // alternate_group
      w.u16(track.kind === 'audio' ? 0x0100 : 0); // volume
      w.u16(0); // reserved
      for (const m of MATRIX) w.u32(m);
      w.u32((track.width || 0) << 16);
      w.u32((track.height || 0) << 16);
    }),
  );
}

function mdhd(track: Fmp4TrackConfig): Uint8Array {
  return fullBox(
    'mdhd',
    0,
    0,
    payload((w) => {
      w.u32(0).u32(0);
      w.u32(track.timescale);
      w.u32(0); // duration
      w.u16(0x55c4); // language 'und'
      w.u16(0); // pre_defined
    }),
  );
}

function hdlr(track: Fmp4TrackConfig): Uint8Array {
  return fullBox(
    'hdlr',
    0,
    0,
    payload((w) => {
      w.u32(0); // pre_defined
      w.ascii(track.kind === 'video' ? 'vide' : 'soun');
      w.zeros(12); // reserved
      w.ascii(track.kind === 'video' ? 'VideoHandler' : 'SoundHandler');
      w.u8(0);
    }),
  );
}

function stbl(track: Fmp4TrackConfig): Uint8Array {
  const entry =
    track.kind === 'video' ? (track.hvcC ? hvc1Entry(track) : avc1Entry(track)) : mp4aEntry(track);
  const stsd = fullBox('stsd', 0, 0, payload((w) => w.u32(1)), entry);
  const stts = fullBox('stts', 0, 0, payload((w) => w.u32(0)));
  const stsc = fullBox('stsc', 0, 0, payload((w) => w.u32(0)));
  const stsz = fullBox('stsz', 0, 0, payload((w) => w.u32(0).u32(0)));
  const stco = fullBox('stco', 0, 0, payload((w) => w.u32(0)));
  return box('stbl', stsd, stts, stsc, stsz, stco);
}

function minf(track: Fmp4TrackConfig): Uint8Array {
  const header =
    track.kind === 'video'
      ? fullBox('vmhd', 0, 1, payload((w) => w.u16(0).u16(0).u16(0).u16(0)))
      : fullBox('smhd', 0, 0, payload((w) => w.u16(0).u16(0)));
  const url = fullBox('url ', 0, 1);
  const dref = fullBox('dref', 0, 0, payload((w) => w.u32(1)), url);
  const dinf = box('dinf', dref);
  return box('minf', header, dinf, stbl(track));
}

function trak(track: Fmp4TrackConfig): Uint8Array {
  const mdia = box('mdia', mdhd(track), hdlr(track), minf(track));
  return box('trak', tkhd(track), mdia);
}

function trex(track: Fmp4TrackConfig): Uint8Array {
  return fullBox(
    'trex',
    0,
    0,
    payload((w) => {
      w.u32(track.id);
      w.u32(1); // default_sample_description_index
      w.u32(0); // default_sample_duration
      w.u32(0); // default_sample_size
      w.u32(0); // default_sample_flags
    }),
  );
}

function mvhd(nextTrackId: number): Uint8Array {
  return fullBox(
    'mvhd',
    0,
    0,
    payload((w) => {
      w.u32(0).u32(0); // creation/modification
      w.u32(1000); // timescale
      w.u32(0); // duration
      w.u32(0x00010000); // rate 1.0
      w.u16(0x0100); // volume 1.0
      w.zeros(10); // reserved
      for (const m of MATRIX) w.u32(m);
      w.zeros(24); // pre_defined
      w.u32(nextTrackId);
    }),
  );
}

// ─── media segment ──────────────────────────────────────────────────────────

/** sample_flags: depends_on=2 (I-frame) for sync, depends_on=1 + non-sync otherwise. */
function sampleFlags(kind: 'video' | 'audio', keyframe: boolean): number {
  if (kind === 'audio' || keyframe) return 0x02000000;
  return 0x01010000;
}

export class Fmp4Muxer {
  private tracks: Fmp4TrackConfig[];
  private sequence = 1;

  constructor(tracks: Fmp4TrackConfig[]) {
    this.tracks = tracks;
  }

  /** Combined RFC 6381 codec string for the SourceBuffer MIME type. */
  codecString(): string {
    return this.tracks.map((t) => t.codec).join(',');
  }

  initSegment(): ArrayBuffer {
    const ftyp = box(
      'ftyp',
      payload((w) => {
        w.ascii('isom');
        w.u32(0x200);
        w.ascii('isom').ascii('iso2').ascii('avc1').ascii('mp41');
      }),
    );
    const nextTrackId = this.tracks.reduce((m, t) => Math.max(m, t.id), 0) + 1;
    const mvex = box('mvex', ...this.tracks.map(trex));
    const moov = box('moov', mvhd(nextTrackId), ...this.tracks.map(trak), mvex);
    const out = new Uint8Array(ftyp.length + moov.length);
    out.set(ftyp, 0);
    out.set(moov, ftyp.length);
    return out.buffer;
  }

  /**
   * Build a `moof`+`mdat` media segment for one track's sample batch.
   * `baseMediaDecodeTime` is taken from the first sample's DTS.
   */
  mediaSegment(trackId: number, samples: Fmp4Sample[]): ArrayBuffer {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track || samples.length === 0) return new ArrayBuffer(0);
    const baseMediaDecodeTime = samples[0].dts;
    const hasCts = track.kind === 'video';
    // B-frame streams have negative composition offsets (pts < dts); those
    // require a version-1 trun, whose sample_composition_time_offset is signed.
    const trunVersion = hasCts && samples.some((s) => s.pts < s.dts) ? 1 : 0;
    // trun flags: data-offset | sample-duration | sample-size | sample-flags [| cts-offset]
    const trunFlags = 0x000001 | 0x000100 | 0x000200 | 0x000400 | (hasCts ? 0x000800 : 0);

    const trun = fullBox(
      'trun',
      trunVersion,
      trunFlags,
      payload((w) => {
        w.u32(samples.length);
        w.u32(0); // data_offset placeholder, patched below
        for (const s of samples) {
          w.u32(s.duration);
          w.u32(s.data.length);
          w.u32(sampleFlags(track.kind, s.keyframe));
          if (hasCts) w.u32(s.pts - s.dts); // two's complement when negative (v1)
        }
      }),
    );
    const tfdt = fullBox('tfdt', 1, 0, payload((w) => w.u64(baseMediaDecodeTime)));
    const tfhd = fullBox('tfhd', 0, 0x020000, payload((w) => w.u32(trackId))); // default-base-is-moof
    const mfhd = fullBox('mfhd', 0, 0, payload((w) => w.u32(this.sequence++)));
    const traf = box('traf', tfhd, tfdt, trun);
    const moof = box('moof', mfhd, traf);

    // mdat header (8 bytes) + concatenated sample data.
    let dataSize = 0;
    for (const s of samples) dataSize += s.data.length;
    const mdat = new Uint8Array(8 + dataSize);
    const mdv = new DataView(mdat.buffer);
    mdv.setUint32(0, mdat.length);
    mdat[4] = 0x6d; mdat[5] = 0x64; mdat[6] = 0x61; mdat[7] = 0x74; // 'mdat'
    let off = 8;
    for (const s of samples) {
      mdat.set(s.data, off);
      off += s.data.length;
    }

    // Patch trun data_offset = moof.size + 8 (start of mdat payload, relative to moof start).
    const dataOffset = moof.length + 8;
    const trunDataOffsetPos = findTrunDataOffset(moof);
    const dv = new DataView(moof.buffer, moof.byteOffset, moof.byteLength);
    dv.setUint32(trunDataOffsetPos, dataOffset);

    const out = new Uint8Array(moof.length + mdat.length);
    out.set(moof, 0);
    out.set(mdat, moof.length);
    return out.buffer;
  }
}

/** Locate the trun data_offset field inside a serialized moof (after mfhd/traf/tfhd/tfdt). */
function findTrunDataOffset(moof: Uint8Array): number {
  const dv = new DataView(moof.buffer, moof.byteOffset, moof.byteLength);
  // Walk boxes: moof header(8) → mfhd → traf → tfhd → tfdt → trun.
  let pos = 8; // inside moof
  const end = moof.length;
  while (pos + 8 <= end) {
    const size = dv.getUint32(pos);
    const type = String.fromCharCode(moof[pos + 4], moof[pos + 5], moof[pos + 6], moof[pos + 7]);
    if (type === 'traf') {
      // descend into traf (skip its 8-byte header)
      let inner = pos + 8;
      const trafEnd = pos + size;
      while (inner + 8 <= trafEnd) {
        const isize = dv.getUint32(inner);
        const itype = String.fromCharCode(moof[inner + 4], moof[inner + 5], moof[inner + 6], moof[inner + 7]);
        if (itype === 'trun') {
          // trun: header(8) + version/flags(4) + sample_count(4) + data_offset(4)
          return inner + 8 + 4 + 4;
        }
        inner += isize;
      }
    }
    pos += size;
  }
  throw new Error('fmp4-muxer: trun not found in moof');
}