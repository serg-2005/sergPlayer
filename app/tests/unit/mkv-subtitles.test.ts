import { describe, expect, it, vi } from 'vitest';
import { zlibSync } from 'fflate';
import { probeTorrentStream } from '../../src/media/codec-probe';
import { humanizeTrackName, MkvSubtitleReader, parseMkvContainerInfo } from '../../src/media/mkv-subtitles';
import { findActiveSubtitleText, type SubtitleCue } from '../../src/media/subtitles';

function ebmlIdBytes(id: number): Uint8Array {
  const bytes: number[] = [];
  let v = id;
  while (v > 0) {
    bytes.unshift(v & 0xff);
    v = Math.floor(v / 256);
  }
  return new Uint8Array(bytes.length ? bytes : [0]);
}

function ebmlSize4(len: number): Uint8Array {
  const out = new Uint8Array(4);
  out[0] = 0x10 | ((len >>> 24) & 0x0f);
  out[1] = (len >>> 16) & 0xff;
  out[2] = (len >>> 8) & 0xff;
  out[3] = len & 0xff;
  return out;
}

function ebmlEl(id: number, payload: Uint8Array): Uint8Array {
  const idB = ebmlIdBytes(id);
  const szB = ebmlSize4(payload.length);
  const out = new Uint8Array(idB.length + szB.length + payload.length);
  out.set(idB, 0);
  out.set(szB, idB.length);
  out.set(payload, idB.length + szB.length);
  return out;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function u8(val: number): Uint8Array {
  return new Uint8Array([val & 0xff]);
}

function u32be(val: number): Uint8Array {
  return new Uint8Array([(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff]);
}

function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function makeBlock(trackNum: number, relTsMs: number, payload: Uint8Array): Uint8Array {
  const rel = relTsMs & 0xffff;
  const header = new Uint8Array([0x80 | trackNum, (rel >>> 8) & 0xff, rel & 0xff, 0x00]);
  return concatBytes(header, payload);
}

function buildSyntheticMkv(): Uint8Array {
  const ebmlHeader = ebmlEl(0x1a45dfa3, concatBytes(ebmlEl(0x4286, u8(1)), ebmlEl(0x4282, utf8('matroska'))));

  const info = ebmlEl(0x1549a966, ebmlEl(0x2ad7b1, u32be(1_000_000)));

  const videoTrack = ebmlEl(
    0xae,
    concatBytes(ebmlEl(0xd7, u8(1)), ebmlEl(0x83, u8(1)), ebmlEl(0x86, utf8('V_MPEG4/ISO/AVC'))),
  );
  const audioTrack = ebmlEl(
    0xae,
    concatBytes(
      ebmlEl(0xd7, u8(2)),
      ebmlEl(0x83, u8(2)),
      ebmlEl(0x86, utf8('A_AC3')),
      ebmlEl(0x22b59c, utf8('rus')),
      ebmlEl(0x536e, utf8('DUB, Flarrow Films')),
      ebmlEl(0xe1, ebmlEl(0x9f, u8(6))),
    ),
  );
  const subUtf8Forced = ebmlEl(
    0xae,
    concatBytes(
      ebmlEl(0xd7, u8(3)),
      ebmlEl(0x83, u8(17)),
      ebmlEl(0x86, utf8('S_TEXT/UTF8')),
      ebmlEl(0x22b59c, utf8('rus')),
      ebmlEl(0x55aa, u8(1)),
      ebmlEl(0x536e, utf8('Надписи')),
    ),
  );
  // zlib ContentCompression with omitted ContentCompAlgo (Matroska default = 0 zlib)
  const subAssZlib = ebmlEl(
    0xae,
    concatBytes(
      ebmlEl(0xd7, u8(4)),
      ebmlEl(0x83, u8(17)),
      ebmlEl(0x86, utf8('S_TEXT/ASS')),
      ebmlEl(0x22b59c, utf8('eng')),
      ebmlEl(0x536e, utf8('SDH')),
      ebmlEl(0x6d80, ebmlEl(0x6240, ebmlEl(0x5034, new Uint8Array(0)))),
    ),
  );
  const subPgs = ebmlEl(
    0xae,
    concatBytes(ebmlEl(0xd7, u8(5)), ebmlEl(0x83, u8(17)), ebmlEl(0x86, utf8('S_HDMV/PGS'))),
  );

  const tracks = ebmlEl(0x1654ae6b, concatBytes(videoTrack, audioTrack, subUtf8Forced, subAssZlib, subPgs));

  // Cluster at t=1000ms (1.0s)
  const bgUtf8 = ebmlEl(
    0xa0,
    concatBytes(
      ebmlEl(0xa1, makeBlock(3, 500, utf8('{\\an8}Первая строка\\NВторая строка'))),
      ebmlEl(0x9b, u32be(2500)),
    ),
  );
  const assCompressedPayload = zlibSync(utf8('12,0,Default,Actor,0,0,0,,{\\i1}Hello\\Nworld!'));
  const bgAss = ebmlEl(
    0xa0,
    concatBytes(
      ebmlEl(0xa1, makeBlock(4, 1200, assCompressedPayload)),
      ebmlEl(0x9b, u32be(3000)),
    ),
  );
  const sbVideo = ebmlEl(0xa3, makeBlock(1, 0, new Uint8Array([1, 2, 3, 4])));
  const cluster = ebmlEl(0x1f43b675, concatBytes(ebmlEl(0xe7, u32be(1000)), sbVideo, bgUtf8, bgAss));

  const segment = ebmlEl(0x18538067, concatBytes(info, tracks, cluster));
  return concatBytes(ebmlHeader, segment);
}

describe('mkv-subtitles', () => {
  it('discovers text subtitle tracks (UTF8 + zlib ASS) and audio labels while skipping bitmap PGS', () => {
    const mkvBytes = buildSyntheticMkv();
    const info = parseMkvContainerInfo(mkvBytes, mkvBytes.length);
    expect(info).not.toBeNull();
    expect(info!.audioLabels).toEqual(['Русский · DUB, Flarrow Films (AC3 5.1)']);
    expect(humanizeTrackName(undefined, 'rus', 'Трек 1')).toBe('Русский');
    expect(humanizeTrackName('Track 2', 'ukr', 'Трек 2')).toBe('Украинский');
    expect(info!.subtitleTracks).toHaveLength(2);
    expect(info!.subtitleTracks[0]).toMatchObject({
      trackNumber: 3,
      format: 'srt',
      lang: 'rus',
      forced: true,
      compression: 'none',
      label: 'Русский · Надписи · Forced',
    });
    expect(info!.subtitleTracks[1]).toMatchObject({
      trackNumber: 4,
      format: 'ass',
      lang: 'eng',
      compression: 'zlib',
      label: 'English · SDH',
    });
  });

  it('extracts plain UTF-8 and zlib-compressed ASS cues via Range requests', async () => {
    const mkvBytes = buildSyntheticMkv();
    const info = parseMkvContainerInfo(mkvBytes, mkvBytes.length)!;

    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const rangeHeader = (init?.headers as Record<string, string>)?.Range || '';
      const m = /bytes=(\d+)-(\d+)/.exec(rangeHeader);
      const from = m ? Number(m[1]) : 0;
      const to = m ? Math.min(mkvBytes.length - 1, Number(m[2])) : mkvBytes.length - 1;
      const slice = mkvBytes.slice(from, to + 1);
      return {
        ok: true,
        status: 206,
        headers: { get: (k: string) => (k.toLowerCase() === 'content-range' ? `bytes ${from}-${to}/${mkvBytes.length}` : null) },
        arrayBuffer: async () => slice.buffer,
      } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      // Track 3: UTF-8
      let latestUtf8: SubtitleCue[] = [];
      const readerUtf8 = new MkvSubtitleReader('http://127.0.0.1:8977/torrent/stream/movie.mkv?link=x&index=0', info, info.subtitleTracks[0], {
        onCues: (cues) => {
          latestUtf8 = cues;
        },
      });
      readerUtf8.start(0);
      await vi.waitFor(() => expect(latestUtf8.length).toBeGreaterThan(0));
      expect(latestUtf8[0].start).toBeCloseTo(1.5, 2);
      expect(latestUtf8[0].end).toBeCloseTo(4.0, 2);
      expect(latestUtf8[0].text).toBe('Первая строка\nВторая строка');
      expect(findActiveSubtitleText(latestUtf8, 2.0)).toBe('Первая строка\nВторая строка');
      expect(findActiveSubtitleText(latestUtf8, 4.5)).toBe('');
      readerUtf8.destroy();

      // Track 4: zlib-compressed ASS
      let latestAss: SubtitleCue[] = [];
      const readerAss = new MkvSubtitleReader('http://127.0.0.1:8977/torrent/stream/movie.mkv?link=x&index=0', info, info.subtitleTracks[1], {
        onCues: (cues) => {
          latestAss = cues;
        },
      });
      readerAss.start(0);
      await vi.waitFor(() => expect(latestAss.length).toBeGreaterThan(0));
      expect(latestAss[0].start).toBeCloseTo(2.2, 2);
      expect(latestAss[0].end).toBeCloseTo(5.2, 2);
      expect(latestAss[0].text).toBe('Hello\nworld!');
      expect(findActiveSubtitleText(latestAss, 3.0)).toBe('Hello\nworld!');
      readerAss.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('recovers full Segment size and extracts subtitles when CORS hides Content-Range on 206', async () => {
    const mkvBytes = buildSyntheticMkv();
    // Simulate a truncated initial 206 probe where Content-Range is stripped by CORS and Content-Length is only the slice size.
    const headLen = Math.min(180, mkvBytes.length - 40);
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const rangeHeader = (init?.headers as Record<string, string>)?.Range || '';
      const m = /bytes=(\d+)-(\d+)/.exec(rangeHeader);
      const from = m ? Number(m[1]) : 0;
      const reqTo = m ? Number(m[2]) : mkvBytes.length - 1;
      const to = from === 0 && reqTo >= 262143 ? headLen - 1 : Math.min(mkvBytes.length - 1, reqTo);
      if (from >= mkvBytes.length) {
        return { ok: false, status: 416, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) } as unknown as Response;
      }
      const slice = mkvBytes.slice(from, to + 1);
      return {
        ok: true,
        status: 206,
        headers: { get: (k: string) => (k.toLowerCase() === 'content-length' ? String(slice.length) : null) },
        arrayBuffer: async () => slice.buffer,
      } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const probed = await probeTorrentStream('http://127.0.0.1:8977/torrent/stream/movie.mkv?link=x&index=0');
      expect(probed.mkv).not.toBeNull();
      expect(probed.mkv!.fileSize).toBe(mkvBytes.length);
      expect(probed.mkv!.subtitleTracks.length).toBe(2);

      let cues: SubtitleCue[] = [];
      const reader = new MkvSubtitleReader(
        'http://127.0.0.1:8977/torrent/stream/movie.mkv?link=x&index=0',
        probed.mkv!,
        probed.mkv!.subtitleTracks[0],
        { onCues: (c) => { cues = c; } },
      );
      reader.start(0);
      await vi.waitFor(() => expect(cues.length).toBeGreaterThan(0));
      expect(cues[0].text).toBe('Первая строка\nВторая строка');
      reader.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
