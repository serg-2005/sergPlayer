import { describe, expect, it } from 'vitest';
import { createFile } from 'mp4box';
import { AviDemuxer } from '../../src/media/avi-demux';
import { detectContainer } from '../../src/media/demuxer';

/**
 * Builds a minimal AVI (RIFF) with an H.264 video stream (Annex-B NALUs) and an
 * MP3 audio stream, so the demuxer's header parsing, Annex-B→AVCC conversion and
 * fMP4 output can be exercised deterministically.
 */

function le32(v: number): number[] {
  return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
}
function le16(v: number): number[] {
  return [v & 255, (v >> 8) & 255];
}
function cc(s: string): number[] {
  return Array.from(s).map((c) => c.charCodeAt(0));
}
function chunk(id: string, data: number[]): number[] {
  const pad = data.length & 1;
  return [...cc(id), ...le32(data.length), ...data, ...(pad ? [0] : [])];
}
function list(type: string, body: number[]): number[] {
  const data = [...cc(type), ...body];
  return chunk('LIST', data);
}

const SPS = [0x67, 0x42, 0xc0, 0x1e, 0xd9, 0x00, 0xf0, 0x11, 0x7e, 0xf0];
const PPS = [0x68, 0xce, 0x3c, 0x80];
const SC = [0x00, 0x00, 0x00, 0x01];

function videoChunk(key: boolean): number[] {
  const idr = [key ? 0x65 : 0x41, 0x88, 0x84, 0x21, 0xa0];
  const nals = key ? [...SC, ...SPS, ...SC, ...PPS, ...SC, ...idr] : [...SC, ...idr];
  return chunk('00dc', nals);
}

function mp3Chunk(): number[] {
  // MPEG1 Layer3, 128 kbps, 44100 Hz, no padding → 417-byte frame.
  const frame = [0xff, 0xfb, 0x90, 0x00, ...new Array(413).fill(0)];
  return chunk('01wb', frame);
}

function buildAvi(videoCodec = 'H264'): Uint8Array {
  const avih = chunk('avih', [
    ...le32(40000), // dwMicroSecPerFrame (25 fps)
    ...le32(0), ...le32(0), ...le32(0),
    ...le32(3), // dwTotalFrames
    ...le32(0), ...le32(0), ...le32(0), ...le32(0), ...le32(0), ...le32(0),
    ...le32(320), ...le32(240),
  ]);
  const vstrh = chunk('strh', [
    ...cc('vids'), ...cc(videoCodec),
    ...le32(0), ...le16(0), ...le16(0), ...le32(0),
    ...le32(1), ...le32(25), // dwScale, dwRate
    ...le32(0), ...le32(3), ...le32(0), ...le32(0), ...le32(0),
    ...le16(0), ...le16(0), ...le16(320), ...le16(240),
  ]);
  const vstrf = chunk('strf', [
    ...le32(40), ...le32(320), ...le32(240), ...le16(1), ...le16(24),
    ...cc(videoCodec), ...le32(0), ...le32(0), ...le32(0), ...le32(0), ...le32(0),
  ]);
  const astrh = chunk('strh', [
    ...cc('auds'), ...le32(0),
    ...le32(0), ...le16(0), ...le16(0), ...le32(0),
    ...le32(1), ...le32(44100), ...le32(0), ...le32(3), ...le32(0), ...le32(0), ...le32(0),
    ...le16(0), ...le16(0), ...le16(0), ...le16(0),
  ]);
  const astrf = chunk('strf', [
    ...le16(0x0055), ...le16(2), ...le32(44100), ...le32(16000), ...le16(1), ...le16(16), ...le16(0),
  ]);
  const hdrl = list('hdrl', [...avih, ...list('strl', [...vstrh, ...vstrf]), ...list('strl', [...astrh, ...astrf])]);
  const movi = list('movi', [...videoChunk(true), ...mp3Chunk(), ...videoChunk(false), ...videoChunk(false)]);
  const body = [...cc('AVI '), ...hdrl, ...movi];
  return new Uint8Array([...cc('RIFF'), ...le32(body.length), ...body]);
}

interface ReadyInfo { codecs: string; videoCodec?: string; width: number; height: number; initSegment: ArrayBuffer }

function run(bytes: Uint8Array, chunkSize = 64): Promise<{ info: ReadyInfo | null; segments: ArrayBuffer[]; error: string | null }> {
  return new Promise((resolve) => {
    const d = new AviDemuxer();
    const segments: ArrayBuffer[] = [];
    let info: ReadyInfo | null = null;
    let error: string | null = null;
    d.onReady = (i) => { info = i as ReadyInfo; };
    d.onSegment = (s) => segments.push(s);
    d.onError = (r) => { error = r; };
    d.setFileSize(bytes.length);
    for (let off = 0; off < bytes.length; off += chunkSize) {
      const slice = bytes.slice(off, Math.min(off + chunkSize, bytes.length));
      const buf = slice.buffer as ArrayBuffer & { fileStart: number };
      buf.fileStart = off;
      d.appendBuffer(buf, off + chunkSize >= bytes.length);
    }
    d.flush();
    resolve({ info, segments, error });
  });
}

describe('AviDemuxer', () => {
  it('detects the AVI signature', () => {
    expect(detectContainer(buildAvi())).toBe('avi');
  });

  it('parses H.264 + MP3 and emits a ready init segment', async () => {
    const { info, error } = await run(buildAvi());
    expect(error).toBeNull();
    expect(info).toBeTruthy();
    expect(info!.codecs).toMatch(/avc1/);
    expect(info!.codecs).toContain('mp4a.6b');
    expect(info!.width).toBe(320);
  });

  it('emits fMP4 video segments mp4box can parse', async () => {
    const { info, segments } = await run(buildAvi());
    expect(segments.length).toBeGreaterThan(0);
    const file = createFile();
    const dts: number[] = [];
    let offset = 0;
    await new Promise<void>((resolve, reject) => {
      file.onError = (m: string, msg: string) => reject(new Error(`${m}: ${msg}`));
      file.onReady = (inf: unknown) => {
        const v = (inf as { videoTracks: Array<{ id: number }> }).videoTracks;
        for (const t of v) file.setExtractionOptions(t.id, null, { nbSamples: 1000 });
        file.onSamples = (_id: number, _u: unknown, samples: Array<{ dts: number }>) => {
          for (const s of samples) dts.push(s.dts);
        };
        file.start();
        for (const seg of segments) {
          const b = seg as ArrayBuffer & { fileStart: number };
          b.fileStart = offset;
          offset += seg.byteLength;
          file.appendBuffer(b);
        }
        file.flush();
        resolve();
      };
      const ib = info!.initSegment as ArrayBuffer & { fileStart: number };
      ib.fileStart = 0;
      offset = info!.initSegment.byteLength;
      file.appendBuffer(ib);
    });
    expect(dts.length).toBe(3);
    expect(dts[0]).toBe(0);
  });

  it('reports unsupported codecs (Xvid) so the player falls back', async () => {
    const { info, error } = await run(buildAvi('XVID'));
    expect(info).toBeNull();
    expect(error).toContain('avi-unsupported');
  });

  it('rebases video frameIndex and audioDts on seek', async () => {
    const bytes = buildAvi();
    const d = new AviDemuxer();
    let ready = false;
    let afterSeek = false;
    const postSeekDts: number[] = [];
    d.onReady = () => {
      ready = true;
    };
    d.onSegment = (seg) => {
      if (ready && afterSeek) {
        // Parse the emitted moof tfdt baseMediaDecodeTime.
        const view = new DataView(seg);
        for (let i = 0; i + 16 <= view.byteLength; i++) {
          if (
            view.getUint8(i) === 0x74 &&
            view.getUint8(i + 1) === 0x66 &&
            view.getUint8(i + 2) === 0x64 &&
            view.getUint8(i + 3) === 0x74
          ) {
            // version 1 tfdt: 4 byte size + 'tfdt' + 4 byte version/flags + 8 byte baseMediaDecodeTime
            const hi = view.getUint32(i + 8);
            const lo = view.getUint32(i + 12);
            postSeekDts.push(hi * 0x100000000 + lo);
            break;
          }
        }
      }
    };
    d.setFileSize(bytes.length);
    const buf = bytes.slice().buffer as ArrayBuffer & { fileStart: number };
    buf.fileStart = 0;
    d.appendBuffer(buf, false);
    expect(ready).toBe(true);

    // Seek to 10s (25 fps => frameIndex 250, 44100 Hz => audioDts 441000).
    afterSeek = true;
    d.seek(10);
    // Feed unaligned garbage bytes followed by movi chunks so resync() skips noise and locks onto '00dc'.
    const moviStart = bytes.findIndex((_, idx) =>
      idx + 4 < bytes.length &&
      bytes[idx] === 0x6d && bytes[idx + 1] === 0x6f && bytes[idx + 2] === 0x76 && bytes[idx + 3] === 0x69,
    );
    const tailSlice = bytes.slice(moviStart + 4);
    const tail = new Uint8Array(4 + tailSlice.length);
    tail.set([0xaa, 0xbb, 0xcc, 0xdd], 0);
    tail.set(tailSlice, 4);
    const tailBuf = tail.buffer as ArrayBuffer & { fileStart: number };
    tailBuf.fileStart = moviStart;
    d.appendBuffer(tailBuf, true);
    d.flush();

    expect(postSeekDts).toContain(250);
    expect(postSeekDts).toContain(441000);
  });

  it('ignores SPS-only chunks and does not skip past a real IDR after a false chunk header', () => {
    const bytes = buildAvi();
    const d = new AviDemuxer();
    let ready = false;
    let afterSeek = false;
    const postSeekDts: number[] = [];
    d.onReady = () => {
      ready = true;
    };
    d.onSegment = (seg) => {
      if (ready && afterSeek) {
        const view = new DataView(seg);
        for (let i = 0; i + 16 <= view.byteLength; i++) {
          if (
            view.getUint8(i) === 0x74 &&
            view.getUint8(i + 1) === 0x66 &&
            view.getUint8(i + 2) === 0x64 &&
            view.getUint8(i + 3) === 0x74
          ) {
            postSeekDts.push(view.getUint32(i + 8) * 0x100000000 + view.getUint32(i + 12));
            break;
          }
        }
      }
    };
    d.setFileSize(bytes.length);
    const initBuf = bytes.slice().buffer as ArrayBuffer & { fileStart: number };
    initBuf.fileStart = 0;
    d.appendBuffer(initBuf, false);
    expect(ready).toBe(true);

    afterSeek = true;
    d.seek(2); // 25 fps => frameIndex 50
    // Build: SPS-only 00dc (must NOT trigger keyframe) + false 00dc claiming 64 bytes + real IDR chunk immediately after.
    const spsOnlyChunk = chunk('00dc', [...SC, ...SPS]);
    const realIdrChunk = videoChunk(true);
    const fakeHeader = [...cc('00dc'), ...le32(64), 0x00, 0x00, 0x01, 0x41];
    const combined = new Uint8Array([...spsOnlyChunk, ...fakeHeader, ...realIdrChunk, ...mp3Chunk()]);
    const tailBuf = combined.buffer as ArrayBuffer & { fileStart: number };
    tailBuf.fileStart = 0;
    d.appendBuffer(tailBuf, true);
    d.flush();

    expect(postSeekDts).toContain(50);
  });
});