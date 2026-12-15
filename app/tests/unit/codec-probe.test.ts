import { afterEach, describe, expect, it, vi } from 'vitest';
import { isProbeableTorrentUrl, probeContainerBytes, probeTorrentCodecs } from '../../src/media/codec-probe';
import { describeCodecs } from '../../src/media/codecs';

function ebmlVintLen(len: number): number[] {
  if (len < 0x7f) return [0x80 | len];
  if (len < 0x3fff) return [0x40 | (len >> 8), len & 0xff];
  return [0x20 | (len >> 16), (len >> 8) & 0xff, len & 0xff];
}

function ebmlElem(id: number[], body: number[]): number[] {
  return [...id, ...ebmlVintLen(body.length), ...body];
}

function asciiBytes(text: string): number[] {
  return Array.from(text).map((ch) => ch.charCodeAt(0));
}

function buildMkvProbeSample(videoCodecId: string, audioCodecId: string): Uint8Array {
  const ebml = ebmlElem([0x1a, 0x45, 0xdf, 0xa3], ebmlElem([0x42, 0x82], asciiBytes('matroska')));
  const videoEntry = ebmlElem([0xae], [
    ...ebmlElem([0x83], [1]),
    ...ebmlElem([0x86], asciiBytes(videoCodecId)),
  ]);
  const audioEntry = ebmlElem([0xae], [
    ...ebmlElem([0x83], [2]),
    ...ebmlElem([0x86], asciiBytes(audioCodecId)),
  ]);
  const tracks = ebmlElem([0x16, 0x54, 0xae, 0x6b], [...videoEntry, ...audioEntry]);
  const segment = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...tracks];
  return new Uint8Array([...ebml, ...segment]);
}

function le32(v: number): number[] {
  return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
}

function le16(v: number): number[] {
  return [v & 255, (v >> 8) & 255];
}

function riffChunk(id: string, body: number[]): number[] {
  return [...asciiBytes(id), ...le32(body.length), ...body, ...(body.length & 1 ? [0] : [])];
}

function riffList(type: string, body: number[]): number[] {
  return riffChunk('LIST', [...asciiBytes(type), ...body]);
}

function buildAviSample(videoFourcc: string, audioTag: number): Uint8Array {
  const vstrh = riffChunk('strh', [...asciiBytes('vids'), ...asciiBytes(videoFourcc), ...new Array(40).fill(0)]);
  const vstrf = riffChunk('strf', [...new Array(16).fill(0), ...asciiBytes(videoFourcc), ...new Array(20).fill(0)]);
  const astrh = riffChunk('strh', [...asciiBytes('auds'), ...le32(0), ...new Array(40).fill(0)]);
  const astrf = riffChunk('strf', [...le16(audioTag), ...le16(2), ...le32(48000), ...new Array(10).fill(0)]);
  const hdrl = riffList('hdrl', [...riffList('strl', [...vstrh, ...vstrf]), ...riffList('strl', [...astrh, ...astrf])]);
  const body = [...asciiBytes('AVI '), ...hdrl];
  return new Uint8Array([...asciiBytes('RIFF'), ...le32(body.length), ...body]);
}

function buildTsSample(videoType: number, audioType: number): Uint8Array {
  const buf = new Uint8Array(188 * 3).fill(0xff);
  // PAT (PID 0) -> PMT PID 0x0100
  buf[0] = 0x47; buf[1] = 0x40; buf[2] = 0x00; buf[3] = 0x10;
  buf[4] = 0x00; // pointer_field
  buf[5] = 0x00; buf[6] = 0xb0; buf[7] = 13; // section_length = 13 (5 hdr + 4 entry + 4 CRC)
  buf[13] = 0x00; buf[14] = 0x01; // program 1
  buf[15] = 0xe1; buf[16] = 0x00; // PMT PID 0x0100

  // PMT (PID 0x0100)
  const p = 188;
  buf[p] = 0x47; buf[p + 1] = 0x41; buf[p + 2] = 0x00; buf[p + 3] = 0x10;
  buf[p + 4] = 0x00;
  buf[p + 5] = 0x02; buf[p + 6] = 0xb0; buf[p + 7] = 23; // section_length = 23 (9 + 2*5 + 4)
  buf[p + 15] = 0xf0; buf[p + 16] = 0x00; // program_info_length = 0
  // stream 1 (video)
  buf[p + 17] = videoType; buf[p + 18] = 0xe1; buf[p + 19] = 0x01; buf[p + 20] = 0xf0; buf[p + 21] = 0x00;
  // stream 2 (audio)
  buf[p + 22] = audioType; buf[p + 23] = 0xe1; buf[p + 24] = 0x02; buf[p + 25] = 0xf0; buf[p + 26] = 0x00;

  // Third sync marker for detectContainer()
  buf[376] = 0x47; buf[377] = 0x01; buf[378] = 0x01; buf[379] = 0x10;
  return buf;
}

describe('isProbeableTorrentUrl', () => {
  it('matches local-torrent and TorrServe URLs only', () => {
    expect(isProbeableTorrentUrl('http://127.0.0.1:8977/torrent/stream/movie.mkv?link=abc&index=0')).toBe(true);
    expect(isProbeableTorrentUrl('http://192.168.1.10:8090/stream/movie.mkv?link=abc&index=1&play')).toBe(true);
    expect(isProbeableTorrentUrl('https://cdn.example.com/live/master.m3u8')).toBe(false);
    expect(isProbeableTorrentUrl('')).toBe(false);
  });
});

describe('probeContainerBytes', () => {
  it('extracts video and audio codecs from MKV containers', () => {
    const hevcAc3 = probeContainerBytes(buildMkvProbeSample('V_MPEGH/ISO/HEVC', 'A_AC3'));
    expect(describeCodecs(hevcAc3.videoCodec, hevcAc3.audioCodec)).toEqual({ video: 'H.265', audio: 'AC-3' });

    const avcDts = probeContainerBytes(buildMkvProbeSample('V_MPEG4/ISO/AVC', 'A_DTS'));
    expect(describeCodecs(avcDts.videoCodec, avcDts.audioCodec)).toEqual({ video: 'H.264', audio: 'DTS' });

    const av1Opus = probeContainerBytes(buildMkvProbeSample('V_AV1', 'A_OPUS'));
    expect(describeCodecs(av1Opus.videoCodec, av1Opus.audioCodec)).toEqual({ video: 'AV1', audio: 'Opus' });
  });

  it('extracts video and audio codecs from AVI containers', () => {
    const xvidAc3 = probeContainerBytes(buildAviSample('XVID', 0x2000));
    expect(describeCodecs(xvidAc3.videoCodec, xvidAc3.audioCodec)).toEqual({ video: 'MPEG-4', audio: 'AC-3' });

    const h264Mp3 = probeContainerBytes(buildAviSample('H264', 0x0055));
    expect(describeCodecs(h264Mp3.videoCodec, h264Mp3.audioCodec)).toEqual({ video: 'H.264', audio: 'MP3' });
  });

  it('extracts video and audio codecs from MPEG-TS PAT/PMT tables', () => {
    const ts = probeContainerBytes(buildTsSample(0x24, 0x87));
    expect(describeCodecs(ts.videoCodec, ts.audioCodec)).toEqual({ video: 'H.265', audio: 'E-AC-3' });
  });
});

describe('probeTorrentCodecs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches opening Range chunk and returns human-readable codec labels', async () => {
    const sample = buildMkvProbeSample('V_MPEGH/ISO/HEVC', 'A_EAC3');
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 206,
      headers: new Headers({ 'Content-Range': `bytes 0-${sample.length - 1}/1000000` }),
      arrayBuffer: async () => sample.slice().buffer,
    }));
    vi.stubGlobal('fetch', fetchMock);

    const labels = await probeTorrentCodecs('http://127.0.0.1:8977/torrent/stream/film.mkv?link=magnet&index=0');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(labels).toEqual({ video: 'H.265', audio: 'E-AC-3' });
  });

  it('ignores non-torrent URLs without making network requests', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await probeTorrentCodecs('https://cdn.example.com/movie.mp4')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
