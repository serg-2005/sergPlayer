import { describe, expect, it } from 'vitest';
import { createFile } from 'mp4box';
import { Fmp4Muxer, type Fmp4Sample, type Fmp4TrackConfig } from '../../src/media/fmp4-muxer';

/**
 * The muxer's output must be valid fragmented MP4 that a real ISO BMFF parser
 * accepts. We round-trip init + media segments through mp4box.js (the same
 * parser the MP4 torrent path uses) and check the recovered track metadata and
 * sample timing.
 */

const SPS = new Uint8Array([0x67, 0x42, 0xc0, 0x1e, 0xd9, 0x00, 0xf0, 0x11, 0x7e, 0xf0]);
const PPS = new Uint8Array([0x68, 0xce, 0x3c, 0x80]);

function makeAvcC(): Uint8Array {
  const out = new Uint8Array(8 + SPS.length + 3 + PPS.length);
  out.set([1, SPS[1], SPS[2], SPS[3], 0xff, 0xe1], 0);
  out[6] = SPS.length >> 8;
  out[7] = SPS.length & 255;
  out.set(SPS, 8);
  const o = 8 + SPS.length;
  out[o] = 1;
  out[o + 1] = PPS.length >> 8;
  out[o + 2] = PPS.length & 255;
  out.set(PPS, o + 3);
  return out;
}

const VIDEO: Fmp4TrackConfig = {
  id: 1,
  kind: 'video',
  timescale: 90000,
  codec: 'avc1.42c01e',
  width: 320,
  height: 240,
  avcC: makeAvcC(),
};

const AUDIO: Fmp4TrackConfig = {
  id: 2,
  kind: 'audio',
  timescale: 44100,
  codec: 'mp4a.40.2',
  audio: { objectType: 0x40, sampleRate: 44100, channels: 2, asc: new Uint8Array([0x12, 0x10]) },
};

/** An AVCC sample: 4-byte length prefix + NALU. */
function nalu(type: number, size: number): Uint8Array {
  const out = new Uint8Array(4 + size);
  new DataView(out.buffer).setUint32(0, size);
  out[4] = type;
  return out;
}

function videoSamples(count: number, startDts: number): Fmp4Sample[] {
  const samples: Fmp4Sample[] = [];
  for (let i = 0; i < count; i++) {
    const dts = startDts + i * 3600;
    samples.push({
      data: nalu(i % 5 === 0 ? 0x65 : 0x41, 32),
      dts,
      pts: dts + 1800, // fixed B-frame reorder offset
      duration: 3600,
      keyframe: i % 5 === 0,
    });
  }
  return samples;
}

interface Parsed {
  info?: { videoTracks: unknown[]; audioTracks: unknown[] };
  samples: Record<number, Array<{ dts: number; cts: number; duration: number; is_sync: boolean; size: number }>>;
}

function parseSegments(init: ArrayBuffer, media: ArrayBuffer[]): Promise<Parsed> {
  return new Promise((resolve, reject) => {
    const file = createFile();
    const result: Parsed = { samples: {} };
    let offset = 0;
    file.onError = (m: string, msg: string) => reject(new Error(`${m}: ${msg}`));
    file.onReady = (info: unknown) => {
      result.info = info as Parsed['info'];
      const inf = info as { videoTracks: Array<{ id: number }>; audioTracks: Array<{ id: number }> };
      for (const t of [...inf.videoTracks, ...inf.audioTracks]) {
        result.samples[t.id] = [];
        file.setExtractionOptions(t.id, null, { nbSamples: 1000 });
      }
      file.onSamples = (id: number, _user: unknown, samples: Array<{ dts: number; cts: number; duration: number; is_sync: boolean; size: number }>) => {
        for (const s of samples) {
          result.samples[id].push({ dts: s.dts, cts: s.cts, duration: s.duration, is_sync: s.is_sync, size: s.size });
        }
      };
      file.start();
      // Feed media segments after the moov is parsed.
      for (const seg of media) {
        const buf = seg as ArrayBuffer & { fileStart: number };
        buf.fileStart = offset;
        offset += seg.byteLength;
        file.appendBuffer(buf);
      }
      file.flush();
      resolve(result);
    };
    const initBuf = init as ArrayBuffer & { fileStart: number };
    initBuf.fileStart = 0;
    offset = init.byteLength;
    file.appendBuffer(initBuf);
  });
}

describe('Fmp4Muxer', () => {
  it('produces an init segment mp4box parses with the right tracks and codecs', async () => {
    const muxer = new Fmp4Muxer([VIDEO, AUDIO]);
    const init = muxer.initSegment();
    const parsed = await parseSegments(init, []);
    expect(parsed.info).toBeTruthy();
    expect(parsed.info!.videoTracks).toHaveLength(1);
    expect(parsed.info!.audioTracks).toHaveLength(1);
    expect(muxer.codecString()).toBe('avc1.42c01e,mp4a.40.2');
  });

  it('produces video media segments with correct DTS/PTS/duration and sync flags', async () => {
    const muxer = new Fmp4Muxer([VIDEO, AUDIO]);
    const init = muxer.initSegment();
    const samples = videoSamples(10, 900000);
    const media = muxer.mediaSegment(1, samples);
    const parsed = await parseSegments(init, [media]);
    const got = parsed.samples[1];
    expect(got).toHaveLength(10);
    expect(got[0].dts).toBe(900000);
    expect(got[0].cts).toBe(900000 + 1800);
    expect(got[0].duration).toBe(3600);
    expect(got[0].is_sync).toBe(true);
    expect(got[1].is_sync).toBe(false);
    expect(got[5].is_sync).toBe(true);
    expect(got[9].dts).toBe(900000 + 9 * 3600);
  });

  it('produces audio media segments (no composition offset)', async () => {
    const muxer = new Fmp4Muxer([VIDEO, AUDIO]);
    const init = muxer.initSegment();
    const samples: Fmp4Sample[] = [];
    for (let i = 0; i < 20; i++) {
      samples.push({ data: new Uint8Array(64), dts: i * 1024, pts: i * 1024, duration: 1024, keyframe: true });
    }
    const media = muxer.mediaSegment(2, samples);
    const parsed = await parseSegments(init, [media]);
    const got = parsed.samples[2];
    expect(got).toHaveLength(20);
    expect(got[0].dts).toBe(0);
    expect(got[0].cts).toBe(0);
    expect(got[19].dts).toBe(19 * 1024);
  });

  it('continues baseMediaDecodeTime across multiple video segments', async () => {
    const muxer = new Fmp4Muxer([VIDEO]);
    const init = muxer.initSegment();
    const seg1 = muxer.mediaSegment(1, videoSamples(5, 0));
    const seg2 = muxer.mediaSegment(1, videoSamples(5, 5 * 3600));
    const parsed = await parseSegments(init, [seg1, seg2]);
    const got = parsed.samples[1];
    expect(got).toHaveLength(10);
    expect(got[5].dts).toBe(5 * 3600);
    expect(got[9].dts).toBe(9 * 3600);
  });

  it('returns an empty segment for an unknown track or empty batch', () => {
    const muxer = new Fmp4Muxer([VIDEO]);
    expect(muxer.mediaSegment(99, videoSamples(1, 0)).byteLength).toBe(0);
    expect(muxer.mediaSegment(1, []).byteLength).toBe(0);
  });

  it('writes a version-1 trun and recovers negative composition offsets (B-frames)', async () => {
    const muxer = new Fmp4Muxer([VIDEO]);
    const init = muxer.initSegment();
    // Decode order I P B B with PTS 0,3,1,2 → cts offsets 0,+2,-1,-1.
    const pts = [0, 3, 1, 2];
    const samples: Fmp4Sample[] = pts.map((p, i) => ({
      data: nalu(i === 0 ? 0x65 : 0x41, 32),
      dts: i * 3600,
      pts: p * 3600,
      duration: 3600,
      keyframe: i === 0,
    }));
    const media = muxer.mediaSegment(1, samples);
    // trun version byte must be 1 (signed composition offsets).
    const u8 = new Uint8Array(media);
    const dv = new DataView(media);
    let version = -1;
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
            while (q + 8 <= te) {
              const qz = dv.getUint32(q);
              const qt = String.fromCharCode(u8[q + 4], u8[q + 5], u8[q + 6], u8[q + 7]);
              if (qz < 8) break;
              if (qt === 'trun') version = u8[q + 8];
              q += qz;
            }
          }
          p += sz;
        }
      }
      pos += size;
    }
    expect(version).toBe(1);
    const parsed = await parseSegments(init, [media]);
    const got = parsed.samples[1];
    expect(got).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      expect(got[i].dts).toBe(i * 3600);
      expect(got[i].cts).toBe(pts[i] * 3600);
    }
  });
});