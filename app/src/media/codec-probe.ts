/**
 * Lightweight Range-based container probe for native torrent playback.
 *
 * When playing local-engine or TorrServe streams natively (`<video src=...>`),
 * webOS does not expose video/audio codec strings to JavaScript. Fetching just
 * the opening 256 KB (plus one range jump for trailing MP4 `moov`) recovers
 * human-readable codec labels without interfering with playback.
 */
import { createFile } from 'mp4box';
import { describeCodecs, type CodecLabels } from './codecs';
import { stripUrlCredentials } from '../core/utils';
import { detectContainer } from './demuxer';
import { isSeedpipeStreamUrl, isTorrentStreamUrl } from './mse-torrent';
import {
  parseMkvChaptersElement,
  parseMkvContainerInfo,
  parseMkvTracksElement,
  peekMkvChaptersByteLength,
  type MkvContainerInfo,
} from './mkv-subtitles';

const PROBE_BYTES = 256 * 1024;
const PROBE_TIMEOUT_MS = 15000;
const TRACKS_FETCH_BYTES = 512 * 1024;
const CHAPTERS_FETCH_BYTES = 64 * 1024;
const CHAPTERS_MAX_BYTES = 512 * 1024;

export interface ContainerProbeResult {
  videoCodec?: string;
  audioCodec?: string;
  mp4NextOffset?: number;
}

export interface StreamProbeResult {
  codecs: CodecLabels | null;
  mkv: MkvContainerInfo | null;
}

/** True for local-torrent, Seedpipe and TorrServe URLs that support small HTTP Range reads. */
export function isProbeableTorrentUrl(url: string): boolean {
  if (!url) return false;
  if (isTorrentStreamUrl(url) || isSeedpipeStreamUrl(url)) return true;
  return /\/stream(?:\/|\?|$)/i.test(url) && /[?&]link=/i.test(url);
}

/** True for probeable torrent streams and direct MKV files supporting Range reads. */
export function isProbeableStreamUrl(url: string): boolean {
  return isProbeableTorrentUrl(url) || /\.mkv(?:[?#]|$)/i.test(String(url || ''));
}

function ascii(bytes: Uint8Array, start: number, len: number): string {
  if (start < 0 || start + len > bytes.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) {
    const ch = bytes[start + i];
    if (ch === 0) break;
    out += String.fromCharCode(ch);
  }
  return out;
}

function u16le(bytes: Uint8Array, pos: number): number {
  return bytes[pos] | (bytes[pos + 1] << 8);
}

function u32le(bytes: Uint8Array, pos: number): number {
  return (bytes[pos] | (bytes[pos + 1] << 8) | (bytes[pos + 2] << 16) | (bytes[pos + 3] << 24)) >>> 0;
}

// ─── MKV / WebM (EBML) ────────────────────────────────────────────────────────

const EBML_SEGMENT = 0x18538067;
const EBML_TRACKS = 0x1654ae6b;
const EBML_TRACK_ENTRY = 0xae;
const EBML_TRACK_TYPE = 0x83;
const EBML_CODEC_ID = 0x86;
const EBML_CODEC_PRIVATE = 0x63a2;
const EBML_CLUSTER = 0x1f43b675;

function readEbmlId(bytes: Uint8Array, pos: number): { id: number; len: number } | null {
  if (pos >= bytes.length) return null;
  const first = bytes[pos];
  if (first === 0) return null;
  let len = 1;
  let mask = 0x80;
  while (len <= 4 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 4 || pos + len > bytes.length) return null;
  let id = 0;
  for (let i = 0; i < len; i++) id = id * 256 + bytes[pos + i];
  return { id, len };
}

function readEbmlSize(bytes: Uint8Array, pos: number): { value: number; len: number; unknown: boolean } | null {
  if (pos >= bytes.length) return null;
  const first = bytes[pos];
  if (first === 0) return null;
  let len = 1;
  let mask = 0x80;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 8 || pos + len > bytes.length) return null;
  let value = first & (mask - 1);
  let allOnes = value === mask - 1;
  for (let i = 1; i < len; i++) {
    const b = bytes[pos + i];
    if (b !== 0xff) allOnes = false;
    value = value * 256 + b;
  }
  return { value, len, unknown: allOnes };
}

function mapMkvVideoCodec(codecId: string, codecPrivate?: Uint8Array): string {
  const id = codecId.trim().toUpperCase();
  if (id === 'V_MPEG4/ISO/AVC') return 'avc1';
  if (id === 'V_MPEGH/ISO/HEVC') return 'hvc1';
  if (id === 'V_AV1') return 'av01';
  if (id === 'V_VP9') return 'vp09';
  if (id === 'V_VP8') return 'vp08';
  if (id === 'V_MPEG2' || id === 'V_MPEG1') return 'mpeg2';
  if (id.startsWith('V_MPEG4/')) return 'mp4v';
  if (id === 'V_MS/VFW/FOURCC' && codecPrivate && codecPrivate.length >= 20) {
    const fourcc = ascii(codecPrivate, 16, 4).trim();
    if (fourcc) return fourcc.toLowerCase();
  }
  return codecId.replace(/^V_/i, '').toLowerCase();
}

function mapMkvAudioCodec(codecId: string): string {
  const id = codecId.trim().toUpperCase();
  if (id.startsWith('A_AAC')) return 'aac';
  if (id === 'A_AC3' || id.startsWith('A_AC3/')) return 'ac-3';
  if (id === 'A_EAC3') return 'ec-3';
  if (id === 'A_DTS' || id.startsWith('A_DTS/')) return 'dts';
  if (id === 'A_TRUEHD' || id === 'A_MLP') return 'truehd';
  if (id === 'A_OPUS') return 'opus';
  if (id === 'A_VORBIS') return 'vorbis';
  if (id === 'A_FLAC') return 'flac';
  if (id === 'A_MPEG/L3') return 'mp3';
  if (id === 'A_MPEG/L2') return 'mp2';
  if (id.startsWith('A_PCM/')) return 'pcm';
  if (id === 'A_ALAC') return 'alac';
  return codecId.replace(/^A_/i, '').toLowerCase();
}

function probeMkv(bytes: Uint8Array): ContainerProbeResult {
  let pos = 0;
  let videoCodec: string | undefined;
  let audioCodec: string | undefined;

  const walkTracks = (start: number, end: number): void => {
    let p = start;
    while (p < end && (!videoCodec || !audioCodec)) {
      const id = readEbmlId(bytes, p);
      if (!id) break;
      const size = readEbmlSize(bytes, p + id.len);
      if (!size) break;
      const bodyStart = p + id.len + size.len;
      const bodyEnd = size.unknown ? end : Math.min(end, bodyStart + size.value);
      if (id.id === EBML_TRACK_ENTRY) {
        let ep = bodyStart;
        let trackType = 0;
        let codecId = '';
        let codecPrivate: Uint8Array | undefined;
        while (ep < bodyEnd) {
          const eid = readEbmlId(bytes, ep);
          if (!eid) break;
          const esize = readEbmlSize(bytes, ep + eid.len);
          if (!esize || esize.unknown) break;
          const eData = ep + eid.len + esize.len;
          const eEnd = eData + esize.value;
          if (eEnd > bodyEnd) break;
          if (eid.id === EBML_TRACK_TYPE && esize.value >= 1 && esize.value <= 4) {
            let v = 0;
            for (let i = 0; i < esize.value; i++) v = v * 256 + bytes[eData + i];
            trackType = v;
          } else if (eid.id === EBML_CODEC_ID) {
            codecId = ascii(bytes, eData, esize.value).trim();
          } else if (eid.id === EBML_CODEC_PRIVATE) {
            codecPrivate = bytes.subarray(eData, eEnd);
          }
          ep = eEnd;
        }
        if (trackType === 1 && !videoCodec && codecId) {
          videoCodec = mapMkvVideoCodec(codecId, codecPrivate);
        } else if (trackType === 2 && !audioCodec && codecId) {
          audioCodec = mapMkvAudioCodec(codecId);
        }
      }
      if (bodyEnd <= p) break;
      p = bodyEnd;
    }
  };

  while (pos < bytes.length) {
    const id = readEbmlId(bytes, pos);
    if (!id) break;
    const size = readEbmlSize(bytes, pos + id.len);
    if (!size) break;
    const dataStart = pos + id.len + size.len;
    if (id.id === EBML_SEGMENT) {
      pos = dataStart;
      continue;
    }
    if (id.id === EBML_CLUSTER) break;
    if (size.unknown) break;
    const dataEnd = dataStart + size.value;
    if (id.id === EBML_TRACKS) {
      walkTracks(dataStart, Math.min(bytes.length, dataEnd));
      break;
    }
    if (dataEnd > bytes.length || dataEnd <= pos) break;
    pos = dataEnd;
  }

  return { videoCodec, audioCodec };
}

// ─── AVI (RIFF) ───────────────────────────────────────────────────────────────

function mapAviAudioTag(tag: number): string | undefined {
  if (tag === 0x0055) return 'mp3';
  if (tag === 0x0050) return 'mp2';
  if (tag === 0x2000) return 'ac-3';
  if (tag === 0x2001) return 'dts';
  if (tag === 0x00ff || tag === 0x706d) return 'aac';
  if (tag === 0x0001 || tag === 0x0003 || tag === 0xfffe) return 'pcm';
  return undefined;
}

function probeAvi(bytes: Uint8Array): ContainerProbeResult {
  let videoCodec: string | undefined;
  let audioCodec: string | undefined;
  let pos = 12;
  const end = bytes.length;

  const parseStrl = (start: number, limit: number): void => {
    let sp = start;
    let streamType = '';
    let handler = '';
    while (sp + 8 <= limit) {
      const id = ascii(bytes, sp, 4);
      const size = u32le(bytes, sp + 4);
      const dataStart = sp + 8;
      const padded = dataStart + size + (size & 1);
      if (padded > limit || padded <= sp) break;
      if (id === 'strh' && size >= 8) {
        streamType = ascii(bytes, dataStart, 4);
        handler = ascii(bytes, dataStart + 4, 4);
      } else if (id === 'strf') {
        if (streamType === 'vids' && !videoCodec) {
          const compression = size >= 20 ? ascii(bytes, dataStart + 16, 4) : '';
          const raw = (handler || compression).trim().toLowerCase();
          if (raw) videoCodec = raw;
        } else if (streamType === 'auds' && !audioCodec && size >= 2) {
          audioCodec = mapAviAudioTag(u16le(bytes, dataStart));
        }
      }
      sp = padded;
    }
    if (streamType === 'vids' && !videoCodec && handler.trim()) {
      videoCodec = handler.trim().toLowerCase();
    }
  };

  while (pos + 8 <= end) {
    const id = ascii(bytes, pos, 4);
    const size = u32le(bytes, pos + 4);
    const dataStart = pos + 8;
    const padded = dataStart + size + (size & 1);
    if (id === 'LIST' && dataStart + 4 <= end) {
      const listType = ascii(bytes, dataStart, 4);
      if (listType === 'hdrl') {
        const hdrlEnd = Math.min(end, dataStart + size);
        let hp = dataStart + 4;
        while (hp + 8 <= hdrlEnd) {
          const cid = ascii(bytes, hp, 4);
          const csize = u32le(bytes, hp + 4);
          const cStart = hp + 8;
          const cEnd = Math.min(hdrlEnd, cStart + csize + (csize & 1));
          if (cid === 'LIST' && cStart + 4 <= hdrlEnd && ascii(bytes, cStart, 4) === 'strl') {
            parseStrl(cStart + 4, cEnd);
          }
          if (cEnd <= hp) break;
          hp = cEnd;
        }
        break;
      }
    }
    if (padded > end || padded <= pos) break;
    pos = padded;
  }

  return { videoCodec, audioCodec };
}

// ─── MPEG-TS (PAT / PMT) ──────────────────────────────────────────────────────

function mapTsVideoType(streamType: number): string | undefined {
  if (streamType === 0x1b) return 'avc1';
  if (streamType === 0x24) return 'hvc1';
  if (streamType === 0x02 || streamType === 0x01) return 'mpeg2';
  if (streamType === 0x10) return 'mp4v';
  return undefined;
}

function mapTsAudioType(streamType: number): string | undefined {
  if (streamType === 0x0f || streamType === 0x11) return 'aac';
  if (streamType === 0x81) return 'ac-3';
  if (streamType === 0x87) return 'ec-3';
  if (streamType === 0x82 || streamType === 0x86 || streamType === 0x85) return 'dts';
  if (streamType === 0x83) return 'truehd';
  if (streamType === 0x03 || streamType === 0x04) return 'mp3';
  return undefined;
}

function tsPayload(bytes: Uint8Array, pktStart: number): { data: Uint8Array; pusi: boolean } | null {
  if (pktStart + 188 > bytes.length || bytes[pktStart] !== 0x47) return null;
  const pusi = (bytes[pktStart + 1] & 0x40) !== 0;
  const afc = (bytes[pktStart + 3] >> 4) & 0x03;
  if ((afc & 0x01) === 0) return null; // no payload
  let off = pktStart + 4;
  if (afc & 0x02) {
    if (off >= pktStart + 188) return null;
    off += 1 + bytes[off];
  }
  if (off >= pktStart + 188) return null;
  return { data: bytes.subarray(off, pktStart + 188), pusi };
}

function probeTs(bytes: Uint8Array): ContainerProbeResult {
  let sync = -1;
  for (let i = 0; i < Math.min(188, bytes.length - 376); i++) {
    if (bytes[i] === 0x47 && bytes[i + 188] === 0x47 && bytes[i + 376] === 0x47) {
      sync = i;
      break;
    }
  }
  if (sync < 0) return {};

  let pmtPid = -1;
  let videoCodec: string | undefined;
  let audioCodec: string | undefined;

  for (let p = sync; p + 188 <= bytes.length; p += 188) {
    if (bytes[p] !== 0x47) break;
    const pid = ((bytes[p + 1] & 0x1f) << 8) | bytes[p + 2];
    const pkt = tsPayload(bytes, p);
    if (!pkt || !pkt.pusi) continue;
    const ptr = pkt.data[0];
    const secStart = 1 + ptr;
    if (secStart + 3 > pkt.data.length) continue;
    const sec = pkt.data.subarray(secStart);
    const tableId = sec[0];
    const sectionLen = ((sec[1] & 0x0f) << 8) | sec[2];
    const sectionEnd = Math.min(sec.length, 3 + sectionLen - 4); // exclude 4-byte CRC

    if (pid === 0 && tableId === 0x00 && pmtPid < 0) {
      for (let pos = 8; pos + 4 <= sectionEnd; pos += 4) {
        const progNum = (sec[pos] << 8) | sec[pos + 1];
        if (progNum !== 0) {
          pmtPid = ((sec[pos + 2] & 0x1f) << 8) | sec[pos + 3];
          break;
        }
      }
    } else if (pmtPid >= 0 && pid === pmtPid && tableId === 0x02 && sectionEnd >= 12) {
      const progInfoLen = ((sec[10] & 0x0f) << 8) | sec[11];
      let pos = 12 + progInfoLen;
      while (pos + 5 <= sectionEnd) {
        const streamType = sec[pos];
        const esInfoLen = ((sec[pos + 3] & 0x0f) << 8) | sec[pos + 4];
        const vc = mapTsVideoType(streamType);
        const ac = mapTsAudioType(streamType);
        if (vc && !videoCodec) videoCodec = vc;
        if (ac && !audioCodec) audioCodec = ac;
        pos += 5 + esInfoLen;
      }
      if (videoCodec || audioCodec) break;
    }
  }

  return { videoCodec, audioCodec };
}

// ─── MP4 / MOV (via mp4box) ───────────────────────────────────────────────────

function extractMp4Codecs(info: unknown): { videoCodec?: string; audioCodec?: string } {
  const inf = info as {
    videoTracks?: Array<{ codec?: string }>;
    audioTracks?: Array<{ codec?: string }>;
  };
  return {
    videoCodec: inf.videoTracks?.[0]?.codec,
    audioCodec: inf.audioTracks?.[0]?.codec,
  };
}

function probeMp4(bytes: Uint8Array): ContainerProbeResult {
  const file = createFile();
  let found: { videoCodec?: string; audioCodec?: string } | null = null;
  file.onReady = (info: unknown) => {
    found = extractMp4Codecs(info);
  };
  const buf = bytes.slice().buffer as ArrayBuffer & { fileStart: number };
  buf.fileStart = 0;
  let next: number | undefined;
  try {
    next = file.appendBuffer(buf);
  } catch {
    return {};
  }
  if (found) return found;
  return typeof next === 'number' && next > bytes.length ? { mp4NextOffset: next } : {};
}

/** Sniff container format and extract raw video/audio codec identifiers from `bytes`. */
export function probeContainerBytes(bytes: Uint8Array): ContainerProbeResult {
  const kind = detectContainer(bytes);
  if (kind === 'mkv') return probeMkv(bytes);
  if (kind === 'avi') return probeAvi(bytes);
  if (kind === 'ts') return probeTs(bytes);
  if (kind === 'mp4') return probeMp4(bytes);
  return {};
}

function totalSizeFromHeaders(response: Response): number {
  const range = response.headers.get('Content-Range');
  if (range) {
    const match = /\/(\d+)\s*$/.exec(range);
    if (match) return Number(match[1]);
  }
  if (response.status === 200) {
    const length = response.headers.get('Content-Length');
    return length ? Number(length) : 0;
  }
  return 0;
}

function buildProbeHeaders(headers: Record<string, string> | undefined, from: number, to: number): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (/^(user-agent|referer|host|range)$/i.test(key)) continue;
    merged[key] = value;
  }
  merged.Range = `bytes=${from}-${to}`;
  return merged;
}

async function fetchRange(
  url: string,
  from: number,
  to: number,
  signal: AbortSignal,
  headers?: Record<string, string>,
): Promise<{ bytes: Uint8Array; total: number } | null> {
  const { cleanUrl, authHeader } = stripUrlCredentials(url);
  const reqHeaders = buildProbeHeaders(headers, from, to);
  if (authHeader && !Object.keys(reqHeaders).some((key) => key.toLowerCase() === 'authorization')) {
    reqHeaders.Authorization = authHeader;
  }
  const response = await fetch(cleanUrl, {
    headers: reqHeaders,
    signal,
    cache: 'no-store',
  });
  if (!response.ok && response.status !== 206) return null;
  const total = totalSizeFromHeaders(response);
  if (response.status === 200) {
    if (from > 0) {
      response.body?.cancel?.().catch(() => undefined);
      return null;
    }
    const wanted = Math.max(0, to - from + 1);
    const declaredLen = Number(response.headers.get('content-length')) || 0;
    if (declaredLen > 0 && declaredLen <= wanted + 65536) {
      const ab = await response.arrayBuffer();
      return { bytes: new Uint8Array(ab), total };
    }
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let got = 0;
      try {
        while (got < wanted) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          chunks.push(value);
          got += value.byteLength;
        }
      } finally {
        reader.cancel().catch(() => undefined);
      }
      const out = new Uint8Array(Math.min(got, wanted));
      let offset = 0;
      for (const chunk of chunks) {
        const take = Math.min(chunk.byteLength, out.byteLength - offset);
        if (take <= 0) break;
        out.set(chunk.subarray(0, take), offset);
        offset += take;
      }
      return { bytes: out, total };
    }
    return null;
  }
  const ab = await response.arrayBuffer();
  return { bytes: new Uint8Array(ab), total };
}

/**
 * Fetches the opening chunk (and, for MP4 with trailing `moov` or MKV with
 * delayed `Tracks`, at most one follow-up Range chunk) of a stream and returns
 * codec labels plus parsed MKV container/subtitle metadata.
 */
export async function probeTorrentStream(
  url: string,
  options: { signal?: AbortSignal; headers?: Record<string, string> } = {},
): Promise<StreamProbeResult> {
  const empty: StreamProbeResult = { codecs: null, mkv: null };
  if (!isProbeableStreamUrl(url)) return empty;
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) return empty;
    options.signal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const head = await fetchRange(url, 0, PROBE_BYTES - 1, controller.signal, options.headers);
    if (!head || head.bytes.length === 0) return empty;

    const kind = detectContainer(head.bytes);
    if (kind === 'mp4') {
      const file = createFile();
      let found: { videoCodec?: string; audioCodec?: string } | null = null;
      file.onReady = (info: unknown) => {
        found = extractMp4Codecs(info);
      };
      const headBuf = head.bytes.slice().buffer as ArrayBuffer & { fileStart: number };
      headBuf.fileStart = 0;
      const next = file.appendBuffer(headBuf);
      if (!found && typeof next === 'number' && head.total > 0 && next > head.bytes.length && next < head.total) {
        const tailEnd = Math.min(head.total - 1, next + PROBE_BYTES - 1);
        const tail = await fetchRange(url, next, tailEnd, controller.signal, options.headers);
        if (tail && tail.bytes.length > 0) {
          const tailBuf = tail.bytes.slice().buffer as ArrayBuffer & { fileStart: number };
          tailBuf.fileStart = next;
          file.appendBuffer(tailBuf);
        }
      }
      if (!found) return empty;
      const labels = describeCodecs((found as { videoCodec?: string }).videoCodec, (found as { audioCodec?: string }).audioCodec);
      return { codecs: labels.video || labels.audio ? labels : null, mkv: null };
    }

    let mkv: MkvContainerInfo | null = null;
    if (kind === 'mkv') {
      mkv = parseMkvContainerInfo(head.bytes, head.total);
      const needsTracksFetch = Boolean(
        mkv &&
        mkv.tracksPos > 0 &&
        (mkv.tracksIncomplete || (mkv.subtitleTracks.length === 0 && mkv.tracksPos >= head.bytes.length)) &&
        (mkv.fileSize === 0 || mkv.tracksPos < mkv.fileSize),
      );
      if (mkv && needsTracksFetch) {
        const trackEnd = mkv.fileSize > 0 ? Math.min(mkv.fileSize - 1, mkv.tracksPos + TRACKS_FETCH_BYTES - 1) : mkv.tracksPos + TRACKS_FETCH_BYTES - 1;
        const tracksChunk = await fetchRange(url, mkv.tracksPos, trackEnd, controller.signal, options.headers);
        if (tracksChunk && tracksChunk.bytes.length > 0) {
          const parsedTracks = parseMkvTracksElement(tracksChunk.bytes);
          if (parsedTracks.subtitleTracks.length >= mkv.subtitleTracks.length) {
            mkv.subtitleTracks = parsedTracks.subtitleTracks;
          }
          if (parsedTracks.audioLabels.length >= mkv.audioLabels.length) {
            mkv.audioLabels = parsedTracks.audioLabels;
          }
          if (parsedTracks.audioTracks.length >= mkv.audioTracks.length) {
            mkv.audioTracks = parsedTracks.audioTracks;
          }
          delete mkv.tracksIncomplete;
        }
      }
      const needsChaptersFetch = Boolean(
        mkv &&
        mkv.chaptersPos &&
        mkv.chaptersPos > 0 &&
        (!mkv.chapters || mkv.chapters.length === 0) &&
        (mkv.fileSize === 0 || mkv.chaptersPos < mkv.fileSize),
      );
      if (mkv && needsChaptersFetch && mkv.chaptersPos) {
        try {
          const chapEnd = mkv.fileSize > 0
            ? Math.min(mkv.fileSize - 1, mkv.chaptersPos + CHAPTERS_FETCH_BYTES - 1)
            : mkv.chaptersPos + CHAPTERS_FETCH_BYTES - 1;
          let chaptersChunk = await fetchRange(url, mkv.chaptersPos, chapEnd, controller.signal, options.headers);
          if (chaptersChunk && chaptersChunk.bytes.length > 0) {
            const declaredLen = peekMkvChaptersByteLength(chaptersChunk.bytes);
            if (declaredLen > chaptersChunk.bytes.length) {
              const fullLen = Math.min(CHAPTERS_MAX_BYTES, declaredLen);
              const fullEnd = mkv.fileSize > 0
                ? Math.min(mkv.fileSize - 1, mkv.chaptersPos + fullLen - 1)
                : mkv.chaptersPos + fullLen - 1;
              if (fullEnd > chapEnd) {
                const expanded = await fetchRange(url, mkv.chaptersPos, fullEnd, controller.signal, options.headers);
                if (expanded && expanded.bytes.length > chaptersChunk.bytes.length) {
                  chaptersChunk = expanded;
                }
              }
            }
            const parsedChapters = parseMkvChaptersElement(chaptersChunk.bytes);
            if (parsedChapters.length) {
              mkv.chapters = parsedChapters;
            }
          }
        } catch {
          /* chapters are optional — keep codecs and tracks */
        }
      }
    }

    const result = probeContainerBytes(head.bytes);
    const labels = result.videoCodec || result.audioCodec ? describeCodecs(result.videoCodec, result.audioCodec) : null;
    const codecs = labels && (labels.video || labels.audio) ? labels : null;
    return { codecs, mkv };
  } catch {
    return empty;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Fetches the opening chunk (and, for MP4 with trailing `moov`, at most one
 * seek chunk) of a torrent stream and returns human-readable codec labels.
 */
export async function probeTorrentCodecs(
  url: string,
  options: { signal?: AbortSignal; headers?: Record<string, string> } = {},
): Promise<CodecLabels | null> {
  if (!isProbeableTorrentUrl(url)) return null;
  const res = await probeTorrentStream(url, options);
  return res.codecs;
}
