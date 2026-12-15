import { describe, expect, it } from 'vitest';
import { createFile } from 'mp4box';
import { MkvDemuxer } from '../../src/media/mkv-demux';
import { detectContainer } from '../../src/media/demuxer';

/**
 * Builds a minimal Matroska file by hand (EBML header, Segment/Info/Tracks and a
 * Cluster of SimpleBlocks) so the demuxer can be exercised deterministically
 * without external media. The emitted fMP4 is round-tripped through mp4box.
 */

// ─── EBML builder ───────────────────────────────────────────────────────────

function sizeVint(value: number): number[] {
  for (let len = 1; len <= 8; len++) {
    const max = Math.pow(2, 7 * len) - 1;
    if (value < max) {
      const marker = 1 << (8 - len);
      const out: number[] = new Array(len).fill(0);
      let v = value | (marker << (7 * (len - 1)));
      // write big-endian with marker in the first byte
      const full = value + marker * Math.pow(2, 8 * (len - 1));
      v = full;
      for (let i = len - 1; i >= 0; i--) {
        out[i] = v & 0xff;
        v = Math.floor(v / 256);
      }
      return out;
    }
  }
  throw new Error('size too large');
}

function elem(id: number[], data: number[]): number[] {
  return [...id, ...sizeVint(data.length), ...data];
}

function uintBytes(value: number): number[] {
  if (value === 0) return [0];
  const out: number[] = [];
  let v = value;
  while (v > 0) {
    out.unshift(v & 0xff);
    v = Math.floor(v / 256);
  }
  return out;
}

function strBytes(s: string): number[] {
  return Array.from(s).map((c) => c.charCodeAt(0));
}

const SPS = [0x67, 0x42, 0xc0, 0x1e, 0xd9, 0x00, 0xf0, 0x11, 0x7e, 0xf0];
const PPS = [0x68, 0xce, 0x3c, 0x80];
function avcC(): number[] {
  return [
    1, SPS[1], SPS[2], SPS[3], 0xff, 0xe1,
    (SPS.length >> 8) & 255, SPS.length & 255, ...SPS,
    1, (PPS.length >> 8) & 255, PPS.length & 255, ...PPS,
  ];
}

function buildMkv(): Uint8Array {
  const ebml = elem([0x1a, 0x45, 0xdf, 0xa3], [
    ...elem([0x42, 0x86], uintBytes(1)), // EBMLVersion
    ...elem([0x42, 0x82], uintBytes(4)), // EBMLMaxIDLength
    ...elem([0x42, 0x87], uintBytes(8)), // EBMLMaxSizeLength
    ...elem([0x42, 0x82], strBytes('matroska')), // DocType (reuse id loosely)
  ]);
  const info = elem([0x15, 0x49, 0xa9, 0x66], [
    ...elem([0x2a, 0xd7, 0xb1], uintBytes(1_000_000)), // TimecodeScale 1ms
    ...elem([0x44, 0x89], [0x40, 0x89, 0x00, 0x00]), // Duration float ~800 (ms units)
  ]);
  const video = elem([0xe0], [
    ...elem([0xb0], uintBytes(320)), // PixelWidth
    ...elem([0xba], uintBytes(240)), // PixelHeight
    ...elem([0x23, 0xe3, 0x83], uintBytes(40_000_000)), // DefaultDuration 40ms
  ]);
  const trackEntry = elem([0xae], [
    ...elem([0xd7], uintBytes(1)), // TrackNumber
    ...elem([0x83], uintBytes(1)), // TrackType video
    ...elem([0x86], strBytes('V_MPEG4/ISO/AVC')),
    ...elem([0x63, 0xa2], avcC()),
    ...video,
  ]);
  const tracks = elem([0x16, 0x54, 0xae, 0x6b], trackEntry);

  // Two SimpleBlocks: a keyframe at rel 0 and a non-key at rel 40 (ms).
  const nalu = [0x00, 0x00, 0x00, 0x02, 0x65, 0x88];
  const block = (rel: number, key: boolean): number[] => {
    const header = [...sizeVint(1), (rel >> 8) & 255, rel & 255, key ? 0x80 : 0x00];
    return elem([0xa3], [...header, ...nalu]);
  };
  const cluster = elem([0x1f, 0x43, 0xb6, 0x75], [
    ...elem([0xe7], uintBytes(0)), // Timecode 0
    ...block(0, true),
    ...block(40, false),
    ...block(80, false),
  ]);

  // Segment with unknown size (0x01FFFFFFFFFFFFFF sentinel encoded as 8-byte vint).
  const segmentBody = [...info, ...tracks, ...cluster];
  const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  const segment = [0x18, 0x53, 0x80, 0x67, ...unknownSize, ...segmentBody];
  return new Uint8Array([...ebml, ...segment]);
}

interface ReadyInfo {
  codecs: string;
  width: number;
  height: number;
  initSegment: ArrayBuffer;
  videoCodec?: string;
}

function runDemuxer(bytes: Uint8Array, chunkSize = 64): Promise<{ info: ReadyInfo; segments: ArrayBuffer[] }> {
  return new Promise((resolve, reject) => {
    const demuxer = new MkvDemuxer();
    const segments: ArrayBuffer[] = [];
    let info: ReadyInfo | null = null;
    demuxer.onError = (r) => reject(new Error(r));
    demuxer.onReady = (i) => {
      info = i as ReadyInfo;
    };
    demuxer.onSegment = (s) => segments.push(s);
    demuxer.setFileSize(bytes.length);
    for (let off = 0; off < bytes.length; off += chunkSize) {
      const slice = bytes.slice(off, Math.min(off + chunkSize, bytes.length));
      const buf = slice.buffer as ArrayBuffer & { fileStart: number };
      buf.fileStart = off;
      demuxer.appendBuffer(buf, off + chunkSize >= bytes.length);
    }
    demuxer.flush();
    if (!info) reject(new Error('demuxer never became ready'));
    else resolve({ info, segments });
  });
}

function parseFmp4(init: ArrayBuffer, segments: ArrayBuffer[]): Promise<{ video: number; audio: number; samples: Array<{ dts: number; is_sync: boolean }> }> {
  return new Promise((resolve, reject) => {
    const file = createFile();
    const out = { video: 0, audio: 0, samples: [] as Array<{ dts: number; is_sync: boolean }> };
    let offset = 0;
    file.onError = (m: string, msg: string) => reject(new Error(`${m}: ${msg}`));
    file.onReady = (info: unknown) => {
      const inf = info as { videoTracks: Array<{ id: number }>; audioTracks: Array<{ id: number }> };
      out.video = inf.videoTracks.length;
      out.audio = inf.audioTracks.length;
      for (const t of inf.videoTracks) {
        file.setExtractionOptions(t.id, null, { nbSamples: 1000 });
      }
      file.onSamples = (_id: number, _u: unknown, samples: Array<{ dts: number; is_sync: boolean }>) => {
        for (const s of samples) out.samples.push({ dts: s.dts, is_sync: s.is_sync });
      };
      file.start();
      for (const seg of segments) {
        const buf = seg as ArrayBuffer & { fileStart: number };
        buf.fileStart = offset;
        offset += seg.byteLength;
        file.appendBuffer(buf);
      }
      file.flush();
      resolve(out);
    };
    const initBuf = init as ArrayBuffer & { fileStart: number };
    initBuf.fileStart = 0;
    offset = init.byteLength;
    file.appendBuffer(initBuf);
  });
}

describe('detectContainer', () => {
  it('recognises MKV, TS, AVI and MP4 signatures', () => {
    expect(detectContainer(buildMkv())).toBe('mkv');
    const ts = new Uint8Array(400);
    ts[0] = ts[188] = ts[376] = 0x47;
    expect(detectContainer(ts)).toBe('ts');
    const avi = new Uint8Array(16);
    avi.set([0x52, 0x49, 0x46, 0x46], 0);
    avi.set([0x41, 0x56, 0x49, 0x20], 8);
    expect(detectContainer(avi)).toBe('avi');
    const mp4 = new Uint8Array(16);
    mp4.set([0x66, 0x74, 0x79, 0x70], 4);
    expect(detectContainer(mp4)).toBe('mp4');
    expect(detectContainer(new Uint8Array(8))).toBe('unknown');
  });
});

describe('MkvDemuxer', () => {
  it('parses tracks and emits a ready init segment with the H.264 codec', async () => {
    const { info } = await runDemuxer(buildMkv());
    expect(info.codecs).toContain('avc1.42c01e');
    expect(info.width).toBe(320);
    expect(info.height).toBe(240);
    expect(info.initSegment.byteLength).toBeGreaterThan(0);
  });

  it('emits fMP4 media segments mp4box can parse with correct timing', async () => {
    const { info, segments } = await runDemuxer(buildMkv());
    expect(segments.length).toBeGreaterThan(0);
    const parsed = await parseFmp4(info.initSegment, segments);
    expect(parsed.video).toBe(1);
    expect(parsed.samples.length).toBe(3);
    expect(parsed.samples[0].dts).toBe(0);
    expect(parsed.samples[0].is_sync).toBe(true);
    expect(parsed.samples[1].dts).toBe(Math.round((40 * 1_000_000 * 90000) / 1e9)); // 3600
    expect(parsed.samples[1].is_sync).toBe(false);
  });

  it('works when bytes arrive one at a time (fragmented download)', async () => {
    const { info, segments } = await runDemuxer(buildMkv(), 1);
    expect(info.codecs).toContain('avc1');
    const parsed = await parseFmp4(info.initSegment, segments);
    expect(parsed.samples.length).toBe(3);
  });
});

// ─── B-frame / lacing regression (real-MKV structure) ───────────────────────
//
// Real Matroska files store blocks in DECODE order with PTS timecodes and use
// BlockGroups + ReferenceBlock for non-sync frames and lacing for audio. The
// old demuxer fed PTS straight through as DTS, which on B-frame streams produced
// non-monotonic DTS and overlapping fragment decode spans → Chrome SourceBuffer
// error. These tests build that structure by hand and round-trip it through
// mp4box, asserting monotonic DTS, recovered PTS and a signed (v1) trun.

function float64(v: number): number[] {
  const b = new DataView(new ArrayBuffer(8));
  b.setFloat64(0, v);
  return Array.from(new Uint8Array(b.buffer));
}

/**
 * Build a Matroska file with `gops` GOPs of I P B B (decode order), PTS
 * 0,3,1,2 / 4,7,5,6 / …, 25 fps (40 ms), plus a Xiph-laced AAC audio track.
 */
function buildBFrameMkv(gops = 6): Uint8Array {
  const ebml = elem([0x1a, 0x45, 0xdf, 0xa3], [
    ...elem([0x42, 0x86], uintBytes(1)),
    ...elem([0x42, 0xf7], uintBytes(1)),
    ...elem([0x42, 0xf2], uintBytes(4)),
    ...elem([0x42, 0xf3], uintBytes(8)),
    ...elem([0x42, 0x82], strBytes('matroska')),
    ...elem([0x42, 0x87], uintBytes(4)),
    ...elem([0x42, 0x85], uintBytes(2)),
  ]);
  const totalMs = gops * 4 * 40;
  const info = elem([0x15, 0x49, 0xa9, 0x66], [
    ...elem([0x2a, 0xd7, 0xb1], uintBytes(1_000_000)),
    ...elem([0x44, 0x89], float64(totalMs)),
  ]);
  const videoEntry = elem([0xae], [
    ...elem([0xd7], uintBytes(1)),
    ...elem([0x83], uintBytes(1)),
    ...elem([0x86], strBytes('V_MPEG4/ISO/AVC')),
    ...elem([0x63, 0xa2], avcC()),
    ...elem([0x23, 0xe3, 0x83], uintBytes(40_000_000)),
    ...elem([0xe0], [...elem([0xb0], uintBytes(320)), ...elem([0xba], uintBytes(240))]),
  ]);
  // AAC-LC 48 kHz stereo ASC.
  const audioEntry = elem([0xae], [
    ...elem([0xd7], uintBytes(2)),
    ...elem([0x83], uintBytes(2)),
    ...elem([0x86], strBytes('A_AAC')),
    ...elem([0x63, 0xa2], [0x11, 0x90]),
    ...elem([0xe1], [...elem([0xb5], float64(48000)), ...elem([0x9f], uintBytes(2))]),
  ]);
  const tracks = elem([0x16, 0x54, 0xae, 0x6b], [...videoEntry, ...audioEntry]);

  const nalu = [0x00, 0x00, 0x00, 0x02, 0x65, 0x88];
  const children: number[] = [];
  // One cluster per GOP (cluster timecode = GOP start ms).
  const clusters: number[] = [];
  for (let g = 0; g < gops; g++) {
    const base = g * 4 * 40;
    const body: number[] = [...elem([0xe7], uintBytes(base))];
    // decode order I(0) P(3) B(1) B(2), PTS relative to cluster.
    const frames = [
      { rel: 0, key: true },
      { rel: 3 * 40, key: false },
      { rel: 1 * 40, key: false },
      { rel: 2 * 40, key: false },
    ];
    for (const f of frames) {
      const header = [...sizeVint(1), (f.rel >> 8) & 255, f.rel & 255, f.key ? 0x80 : 0x00];
      if (f.key) {
        body.push(...elem([0xa3], [...header, ...nalu]));
      } else {
        const block = elem([0xa1], [...header, ...nalu]);
        const ref = elem([0xfb], [0xff]); // ReferenceBlock -1
        const dur = elem([0x9b], uintBytes(40));
        body.push(...elem([0xa0], [...block, ...ref, ...dur]));
      }
    }
    // Xiph-laced audio: 4 AAC frames per block, 2 blocks per GOP (~85 ms).
    for (let b = 0; b < 2; b++) {
      const rel = b * 4 * 21; // ~85 ms apart (4 * 1024/48000 s)
      const sizes = [3, 3, 3]; // 3 laced size bytes for 4 frames
      const audio = [0xaa, 0xbb, 0xcc];
      const header = [...sizeVint(2), (rel >> 8) & 255, rel & 255, 0x82]; // key + Xiph
      const payload = [3, ...sizes, ...audio, ...audio, ...audio, ...audio];
      body.push(...elem([0xa3], [...header, ...payload]));
    }
    clusters.push(...elem([0x1f, 0x43, 0xb6, 0x75], body));
  }
  void children;
  const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  const segment = [0x18, 0x53, 0x80, 0x67, ...unknownSize, ...info, ...tracks, ...clusters];
  return new Uint8Array([...ebml, ...segment]);
}

interface FullParsed {
  video: number;
  audio: number;
  samples: Array<{ dts: number; cts: number; duration: number; is_sync: boolean }>;
  audioSamples: Array<{ dts: number; cts: number }>;
}

function parseFull(init: ArrayBuffer, segments: ArrayBuffer[]): Promise<FullParsed> {
  return new Promise((resolve, reject) => {
    const file = createFile();
    const out: FullParsed = { video: 0, audio: 0, samples: [], audioSamples: [] };
    let offset = 0;
    let vid = -1;
    let aid = -1;
    file.onError = (m: string, msg: string) => reject(new Error(`${m}: ${msg}`));
    file.onReady = (info: unknown) => {
      const inf = info as { videoTracks: Array<{ id: number }>; audioTracks: Array<{ id: number }> };
      out.video = inf.videoTracks.length;
      out.audio = inf.audioTracks.length;
      vid = inf.videoTracks[0]?.id;
      aid = inf.audioTracks[0]?.id;
      for (const t of inf.videoTracks) file.setExtractionOptions(t.id, 'v', { nbSamples: 100000 });
      for (const t of inf.audioTracks) file.setExtractionOptions(t.id, 'a', { nbSamples: 100000 });
      file.onSamples = (_id: number, user: unknown, samples: Array<{ dts: number; cts: number; duration: number; is_sync: boolean }>) => {
        for (const s of samples) {
          if (user === 'v') out.samples.push({ dts: s.dts, cts: s.cts, duration: s.duration, is_sync: s.is_sync });
          else out.audioSamples.push({ dts: s.dts, cts: s.cts });
        }
      };
      file.start();
      for (const seg of segments) {
        const buf = seg as ArrayBuffer & { fileStart: number };
        buf.fileStart = offset;
        offset += seg.byteLength;
        file.appendBuffer(buf);
      }
      file.flush();
      resolve(out);
    };
    const initBuf = init as ArrayBuffer & { fileStart: number };
    initBuf.fileStart = 0;
    offset = init.byteLength;
    file.appendBuffer(initBuf);
    void vid; void aid;
  });
}

/** Find the trun version byte inside the first video moof of a segment set. */
function firstVideoTrunVersion(segments: ArrayBuffer[]): number | null {
  for (const seg of segments) {
    const u8 = new Uint8Array(seg);
    const dv = new DataView(seg);
    let pos = 0;
    while (pos + 8 <= u8.length) {
      const size = dv.getUint32(pos);
      const type = String.fromCharCode(u8[pos + 4], u8[pos + 5], u8[pos + 6], u8[pos + 7]);
      if (size < 8) break;
      if (type === 'moof') {
        let p = pos + 8;
        const end = pos + size;
        while (p + 8 <= end) {
          const sz = dv.getUint32(p);
          const ty = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
          if (sz < 8) break;
          if (ty === 'traf') {
            let q = p + 8;
            const te = p + sz;
            let trackId = 0;
            let ver: number | null = null;
            while (q + 8 <= te) {
              const qz = dv.getUint32(q);
              const qt = String.fromCharCode(u8[q + 4], u8[q + 5], u8[q + 6], u8[q + 7]);
              if (qz < 8) break;
              if (qt === 'tfhd') trackId = dv.getUint32(q + 12);
              if (qt === 'trun') ver = u8[q + 8];
              q += qz;
            }
            if (trackId === 1 && ver !== null) return ver;
          }
          p += sz;
        }
      }
      pos += size;
    }
  }
  return null;
}

describe('MkvDemuxer B-frame / lacing (real-MKV structure)', () => {
  it('reconstructs monotonic DTS and preserves PTS for I P B B decode order', async () => {
    const gops = 6;
    const { info, segments } = await runDemuxer(buildBFrameMkv(gops), 64);
    expect(info.codecs).toContain('avc1');
    expect(info.codecs).toContain('mp4a.40.2');
    const parsed = await parseFull(info.initSegment, segments);
    expect(parsed.video).toBe(1);
    expect(parsed.audio).toBe(1);
    expect(parsed.samples.length).toBe(gops * 4);
    // PTS in decode order per GOP: 0,3,1,2 (×40 ms → ×3600 ticks at 90 kHz).
    const ptsPattern = [0, 3, 1, 2];
    for (let i = 0; i < parsed.samples.length; i++) {
      const g = Math.floor(i / 4);
      const expectedPts = (g * 4 + ptsPattern[i % 4]) * 3600;
      expect(parsed.samples[i].cts).toBe(expectedPts);
      // DTS is the running decode clock: 0,1,2,3,… (×3600).
      expect(parsed.samples[i].dts).toBe(i * 3600);
      expect(parsed.samples[i].duration).toBe(3600);
      expect(parsed.samples[i].is_sync).toBe(i % 4 === 0);
    }
    // Strictly increasing DTS across the whole stream (the MSE requirement).
    for (let i = 1; i < parsed.samples.length; i++) {
      expect(parsed.samples[i].dts).toBeGreaterThan(parsed.samples[i - 1].dts);
    }
  });

  it('writes a version-1 trun for negative B-frame composition offsets', async () => {
    const { segments } = await runDemuxer(buildBFrameMkv(6), 64);
    expect(firstVideoTrunVersion(segments)).toBe(1);
  });

  it('splits Xiph-laced audio into individual 1024-tick frames', async () => {
    const { info, segments } = await runDemuxer(buildBFrameMkv(6), 64);
    const parsed = await parseFull(info.initSegment, segments);
    // 2 laced blocks × 4 frames × 6 GOPs = 48 audio frames.
    expect(parsed.audioSamples.length).toBe(48);
    for (let i = 1; i < parsed.audioSamples.length; i++) {
      expect(parsed.audioSamples[i].dts).toBeGreaterThan(parsed.audioSamples[i - 1].dts);
    }
  });

  it('tiles fragment decode spans without overlap (tfdt + durations)', async () => {
    const { segments } = await runDemuxer(buildBFrameMkv(8), 64);
    // Walk video moofs: each fragment's [tfdt, tfdt+Σduration) must not overlap
    // the next fragment's tfdt.
    const frags: Array<{ base: number; span: number }> = [];
    for (const seg of segments) {
      const u8 = new Uint8Array(seg);
      const dv = new DataView(seg);
      let pos = 0;
      while (pos + 8 <= u8.length) {
        const size = dv.getUint32(pos);
        const type = String.fromCharCode(u8[pos + 4], u8[pos + 5], u8[pos + 6], u8[pos + 7]);
        if (size < 8) break;
        if (type === 'moof') {
          let p = pos + 8;
          const end = pos + size;
          let trackId = 0;
          let base = 0;
          let span = 0;
          while (p + 8 <= end) {
            const sz = dv.getUint32(p);
            const ty = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
            if (sz < 8) break;
            if (ty === 'traf') {
              let q = p + 8;
              const te = p + sz;
              while (q + 8 <= te) {
                const qz = dv.getUint32(q);
                const qt = String.fromCharCode(u8[q + 4], u8[q + 5], u8[q + 6], u8[q + 7]);
                if (qz < 8) break;
                if (qt === 'tfhd') trackId = dv.getUint32(q + 12);
                else if (qt === 'tfdt') base = Number(dv.getBigUint64(q + 12));
                else if (qt === 'trun') {
                  const flags = dv.getUint32(q + 8) & 0xffffff;
                  const count = dv.getUint32(q + 12);
                  let r = q + 16;
                  if (flags & 0x000001) r += 4;
                  for (let i = 0; i < count; i++) {
                    if (flags & 0x000100) { span += dv.getUint32(r); r += 4; }
                    if (flags & 0x000200) r += 4;
                    if (flags & 0x000400) r += 4;
                    if (flags & 0x000800) r += 4;
                  }
                }
                q += qz;
              }
            }
            p += sz;
          }
          if (trackId === 1) frags.push({ base, span });
        }
        pos += size;
      }
    }
    expect(frags.length).toBeGreaterThan(1);
    for (let i = 1; i < frags.length; i++) {
      expect(frags[i].base).toBeGreaterThanOrEqual(frags[i - 1].base + frags[i - 1].span);
    }
  });
});

// ─── HEVC (H.265) ───────────────────────────────────────────────────────────
//
// V_MPEGH/ISO/HEVC must produce an hvc1 sample entry + hvcC box and the RFC 6381
// hvc1 codec string. HEVC samples are length-prefixed NALUs (AVCC-like), so the
// same DTS-reconstruction path as H.264 applies.

// Minimal HEVCDecoderConfigurationRecord (VPS/SPS/PPS) from a real x265 encode:
// Main profile, level 93, compat 0x60000000, constraint 0x90.
const HVCC = [1, 1, 96, 0, 0, 0, 144, 0, 0, 0, 0, 0, 93, 0, 0, 252, 253, 248, 248, 0, 0, 15, 3, 32, 0, 1, 0, 24, 64, 1, 12, 1, 255, 255, 1, 96, 0, 0, 3, 0, 144, 0, 0, 3, 0, 0, 3, 0, 93, 149, 152, 9, 33, 0, 1, 0, 41, 66, 1, 1, 1, 96, 0, 0, 3, 0, 144, 0, 0, 3, 0, 0, 3, 0, 93, 160, 2, 128, 128, 45, 22, 89, 89, 164, 147, 43, 192, 64, 64, 0, 0, 3, 0, 64, 0, 0, 7, 130, 34, 0, 1, 0, 7, 68, 1, 193, 114, 180, 98, 64];

function buildHevcMkv(): Uint8Array {
  const ebml = elem([0x1a, 0x45, 0xdf, 0xa3], [
    ...elem([0x42, 0x86], uintBytes(1)),
    ...elem([0x42, 0xf2], uintBytes(4)),
    ...elem([0x42, 0xf3], uintBytes(8)),
    ...elem([0x42, 0x82], strBytes('matroska')),
  ]);
  const info = elem([0x15, 0x49, 0xa9, 0x66], [
    ...elem([0x2a, 0xd7, 0xb1], uintBytes(1_000_000)),
    ...elem([0x44, 0x89], float64(120)),
  ]);
  const videoEntry = elem([0xae], [
    ...elem([0xd7], uintBytes(1)),
    ...elem([0x83], uintBytes(1)),
    ...elem([0x86], strBytes('V_MPEGH/ISO/HEVC')),
    ...elem([0x63, 0xa2], HVCC),
    ...elem([0x23, 0xe3, 0x83], uintBytes(40_000_000)),
    ...elem([0xe0], [...elem([0xb0], uintBytes(320)), ...elem([0xba], uintBytes(240))]),
  ]);
  const tracks = elem([0x16, 0x54, 0xae, 0x6b], videoEntry);
  // length-prefixed NALU sample (4-byte length + NALU header + payload)
  const nalu = (type: number): number[] => [0x00, 0x00, 0x00, 0x04, type << 1, 0x01, 0x02, 0x03];
  const block = (rel: number, key: boolean): number[] => {
    const header = [...sizeVint(1), (rel >> 8) & 255, rel & 255, key ? 0x80 : 0x00];
    return elem([0xa3], [...header, ...nalu(key ? 19 : 1)]); // IDR_W_RADL=19, TRAIL_R=1
  };
  const cluster = elem([0x1f, 0x43, 0xb6, 0x75], [
    ...elem([0xe7], uintBytes(0)),
    ...block(0, true),
    ...block(40, false),
    ...block(80, false),
  ]);
  const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  const segment = [0x18, 0x53, 0x80, 0x67, ...unknownSize, ...info, ...tracks, ...cluster];
  return new Uint8Array([...ebml, ...segment]);
}

describe('MkvDemuxer HEVC', () => {
  it('emits an hvc1 codec string and init segment mp4box parses', async () => {
    const { info, segments } = await runDemuxer(buildHevcMkv(), 64);
    expect(info.codecs).toBe('hvc1.1.6.L93.90');
    const parsed = await parseFull(info.initSegment, segments);
    expect(parsed.video).toBe(1);
    expect(parsed.samples.length).toBe(3);
    expect(parsed.samples[0].is_sync).toBe(true);
    expect(parsed.samples[0].dts).toBe(0);
    for (let i = 1; i < parsed.samples.length; i++) {
      expect(parsed.samples[i].dts).toBeGreaterThan(parsed.samples[i - 1].dts);
    }
  });

  it('writes an hvc1 sample entry with an hvcC box', async () => {
    const { info } = await runDemuxer(buildHevcMkv(), 64);
    const u8 = new Uint8Array(info.initSegment);
    const s = Buffer.from(u8).toString('latin1');
    expect(s.includes('hvc1')).toBe(true);
    expect(s.includes('hvcC')).toBe(true);
    expect(s.includes('avcC')).toBe(false);
  });
});

// ─── seek keyframe alignment ────────────────────────────────────────────────
//
// A seek byte-estimate can land mid-GOP. The first fragment after a seek must
// start at a keyframe (MSE random-access point); leading non-keyframes are
// dropped until the first keyframe of the new position.

function buildMidGopMkv(): Uint8Array {
  const ebml = elem([0x1a, 0x45, 0xdf, 0xa3], [
    ...elem([0x42, 0x86], uintBytes(1)),
    ...elem([0x42, 0x82], strBytes('matroska')),
  ]);
  const info = elem([0x15, 0x49, 0xa9, 0x66], [
    ...elem([0x2a, 0xd7, 0xb1], uintBytes(1_000_000)),
    ...elem([0x44, 0x89], float64(200)),
  ]);
  const videoEntry = elem([0xae], [
    ...elem([0xd7], uintBytes(1)),
    ...elem([0x83], uintBytes(1)),
    ...elem([0x86], strBytes('V_MPEG4/ISO/AVC')),
    ...elem([0x63, 0xa2], avcC()),
    ...elem([0x23, 0xe3, 0x83], uintBytes(40_000_000)),
    ...elem([0xe0], [...elem([0xb0], uintBytes(320)), ...elem([0xba], uintBytes(240))]),
  ]);
  const tracks = elem([0x16, 0x54, 0xae, 0x6b], videoEntry);
  const nalu = [0x00, 0x00, 0x00, 0x02, 0x65, 0x88];
  const block = (rel: number, key: boolean): number[] => {
    const header = [...sizeVint(1), (rel >> 8) & 255, rel & 255, key ? 0x80 : 0x00];
    return elem([0xa3], [...header, ...nalu]);
  };
  // Cluster starts mid-GOP: two non-keyframes precede the first keyframe.
  const cluster = elem([0x1f, 0x43, 0xb6, 0x75], [
    ...elem([0xe7], uintBytes(0)),
    ...block(0, false),
    ...block(40, false),
    ...block(80, true),
    ...block(120, false),
    ...block(160, true),
  ]);
  const unknownSize = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
  const segment = [0x18, 0x53, 0x80, 0x67, ...unknownSize, ...info, ...tracks, ...cluster];
  return new Uint8Array([...ebml, ...segment]);
}

describe('MkvDemuxer seek', () => {
  it('drops leading non-keyframes after a seek so the first fragment is a random-access point', async () => {
    const bytes = buildMidGopMkv();
    const demuxer = new MkvDemuxer();
    const segments: ArrayBuffer[] = [];
    let info: { initSegment: ArrayBuffer } | null = null;
    demuxer.onReady = (i) => { info = i as { initSegment: ArrayBuffer }; };
    demuxer.onSegment = (s) => segments.push(s);
    demuxer.setFileSize(bytes.length);
    const feed = (from: number): void => {
      for (let off = from; off < bytes.length; off += 64) {
        const slice = bytes.slice(off, Math.min(off + 64, bytes.length));
        const buf = slice.buffer as ArrayBuffer & { fileStart: number };
        buf.fileStart = off;
        demuxer.appendBuffer(buf, off + 64 >= bytes.length);
      }
    };
    feed(0);
    expect(info).toBeTruthy();
    // Seek back to the start; resync lands mid-GOP (leading non-keyframes).
    segments.length = 0;
    demuxer.seek(0);
    feed(0);
    demuxer.flush();
    expect(segments.length).toBeGreaterThan(0);
    const parsed = await parseFull(info!.initSegment, segments);
    expect(parsed.samples.length).toBeGreaterThan(0);
    expect(parsed.samples[0].is_sync).toBe(true);
  });

  it('skips large unbuffered top-level elements incrementally without retaining them in RAM', async () => {
    const voidSize = 512 * 1024;
    // 4-byte EBML VINT for 512*1024 = 0x10080000
    const voidElem = new Uint8Array(1 + 4 + voidSize);
    voidElem[0] = 0xec;
    voidElem[1] = 0x10;
    voidElem[2] = 0x08;
    voidElem[3] = 0x00;
    voidElem[4] = 0x00;

    // Locate Segment unknown-size header (18 53 80 67 01 FF FF FF FF FF FF FF) in buildMkv()
    const full = buildMkv();
    const segIdx = full.findIndex(
      (_, i) => full[i] === 0x18 && full[i + 1] === 0x53 && full[i + 2] === 0x80 && full[i + 3] === 0x67,
    );
    expect(segIdx).toBeGreaterThan(0);
    // Find size VINT length right after 4-byte Segment ID
    const vintFirst = full[segIdx + 4];
    let vintLen = 1;
    for (let b = 0x80; b > 0; b >>= 1) {
      if (vintFirst & b) break;
      vintLen++;
    }
    const splitAt = segIdx + 4 + vintLen;
    // Rebuild as unknown-size Segment so inserting 512 KB Void does not invalidate outer Segment size
    const unknownSeg = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
    const head = full.slice(0, segIdx);
    const body = full.slice(splitAt);
    const combined = new Uint8Array(head.length + unknownSeg.length + voidElem.length + body.length);
    combined.set(head, 0);
    combined.set(unknownSeg, head.length);
    combined.set(voidElem, head.length + unknownSeg.length);
    combined.set(body, head.length + unknownSeg.length + voidElem.length);

    const { info, segments } = await runDemuxer(combined, 64 * 1024);
    expect(info.codecs).toContain('avc1.42c01e');
    const parsed = await parseFmp4(info.initSegment, segments);
    expect(parsed.samples.length).toBe(3);
  });
});