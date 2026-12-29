/**
 * Embedded Matroska (MKV/WebM) text subtitle parser & live Range reader.
 *
 * LG webOS `<video>` populates `audioTracks` for MKV files but leaves `textTracks`
 * empty for container-embedded subtitle streams (`S_TEXT/UTF8`, `S_TEXT/ASS`,
 * `S_TEXT/SSA`, `S_TEXT/WEBVTT`). This module discovers text subtitle tracks and
 * audio track labels from the EBML header and streams subtitle blocks ahead of
 * the playback position using bounded HTTP Range requests.
 */
import { inflateSync, unzlibSync } from 'fflate';
import { cleanCueText, type SubtitleCue } from './subtitles';

export interface MkvSubtitleTrackInfo {
  trackNumber: number;
  codecId: string;
  format: 'srt' | 'ass' | 'vtt';
  label: string;
  lang?: string;
  forced?: boolean;
  isDefault?: boolean;
  compression: 'none' | 'zlib' | 'headerStrip';
  headerStripBytes?: Uint8Array;
}

export interface MkvAudioTrackInfo {
  trackNumber: number;
  lang?: string;
  name?: string;
  codecId: string;
  codecShort: string;
  channels: number;
  sampleRateHz: number;
  bitDepth: number;
  isDefault?: boolean;
  label: string;
}

export interface MkvChapterInfo {
  startSec: number;
  endSec?: number;
  title: string;
}

export interface MkvContainerInfo {
  segmentDataStart: number;
  timestampScale: number;
  durationSec?: number;
  firstClusterPos: number;
  tracksPos: number;
  tracksIncomplete?: boolean;
  cuesPos: number;
  chaptersPos?: number;
  chapters?: MkvChapterInfo[];
  fileSize: number;
  subtitleTracks: MkvSubtitleTrackInfo[];
  audioLabels: string[];
  audioTracks: MkvAudioTrackInfo[];
  cueIndex?: MkvCuePoint[];
  cuesLoaded?: boolean;
}

export interface MkvCuePoint {
  timeSec: number;
  offset: number;
}

const EBML_HEADER = 0x1a45dfa3;
const EBML_SEGMENT = 0x18538067;
const EBML_SEEKHEAD = 0x114d9b74;
const EBML_SEEK = 0x4dbb;
const EBML_SEEK_ID = 0x53ab;
const EBML_SEEK_POS = 0x53ac;
const EBML_INFO = 0x1549a966;
const EBML_TIMESTAMP_SCALE = 0x2ad7b1;
const EBML_DURATION = 0x4489;
const EBML_TRACKS = 0x1654ae6b;
const EBML_TRACK_ENTRY = 0xae;
const EBML_TRACK_NUMBER = 0xd7;
const EBML_TRACK_TYPE = 0x83;
const EBML_FLAG_DEFAULT = 0x88;
const EBML_FLAG_FORCED = 0x55aa;
const EBML_NAME = 0x536e;
const EBML_LANGUAGE = 0x22b59c;
const EBML_LANGUAGE_BCP47 = 0x22b59d;
const EBML_CODEC_ID = 0x86;
const EBML_AUDIO = 0xe1;
const EBML_CHANNELS = 0x9f;
const EBML_SAMPLING_FREQ = 0xb5;
const EBML_BIT_DEPTH = 0x6264;
const EBML_CONTENT_ENCODINGS = 0x6d80;
const EBML_CONTENT_ENCODING = 0x6240;
const EBML_CONTENT_ENCODING_SCOPE = 0x5031;
const EBML_CONTENT_ENCODING_TYPE = 0x5033;
const EBML_CONTENT_COMPRESSION = 0x5034;
const EBML_CONTENT_COMP_ALGO = 0x4254;
const EBML_CONTENT_COMP_SETTINGS = 0x4255;
const EBML_CUES = 0x1c53bb6b;
const EBML_CUE_POINT = 0xbb;
const EBML_CUE_TIME = 0xb3;
const EBML_CUE_TRACK_POSITIONS = 0xb7;
const EBML_CUE_CLUSTER_POSITION = 0xf1;
const EBML_CHAPTERS = 0x1043a770;
const EBML_EDITION_ENTRY = 0x45b9;
const EBML_CHAPTER_ATOM = 0xb6;
const EBML_CHAPTER_TIME_START = 0x91;
const EBML_CHAPTER_TIME_END = 0x92;
const EBML_CHAPTER_DISPLAY = 0x80;
const EBML_CHAP_STRING = 0x85;
const EBML_CLUSTER = 0x1f43b675;
const EBML_CLUSTER_TIMECODE = 0xe7;
const EBML_SIMPLE_BLOCK = 0xa3;
const EBML_BLOCK_GROUP = 0xa0;
const EBML_BLOCK = 0xa1;
const EBML_BLOCK_DURATION = 0x9b;

const CHUNK_BYTES = 1024 * 1024;
const READ_AHEAD_SEC = 25;
const SEEK_MARGIN_SEC = 8;
const MAX_CUES = 2000;
const PRUNE_BEHIND_SEC = 300;
const REQUEST_TIMEOUT_MS = 12_000;
const CUES_TIMEOUT_MS = 4_500;
const MAX_CHUNKS_PER_PUMP = 24;

const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

export function readEbmlId(bytes: Uint8Array, pos: number): { id: number; len: number } | null {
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

export function readEbmlSize(bytes: Uint8Array, pos: number): { value: number; len: number; unknown: boolean } | null {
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

export function readEbmlVint(bytes: Uint8Array, pos: number): { value: number; len: number } | null {
  const s = readEbmlSize(bytes, pos);
  if (!s) return null;
  return { value: s.value, len: s.len };
}

export function readUintBE(bytes: Uint8Array, pos: number, len: number): number {
  if (pos < 0 || len <= 0 || pos + len > bytes.length || len > 7) return 0;
  let val = 0;
  for (let i = 0; i < len; i++) {
    val = val * 256 + bytes[pos + i];
  }
  return val;
}

/** Reads up to 8-byte unsigned big-endian integers (used for MKV chapter nanosecond timestamps). */
function readUint64Approx(bytes: Uint8Array, pos: number, len: number): number {
  if (pos < 0 || len <= 0 || pos + len > bytes.length || len > 8) return 0;
  let val = 0;
  for (let i = 0; i < len; i++) {
    val = val * 256 + bytes[pos + i];
  }
  return val;
}

function readFloatBE(bytes: Uint8Array, pos: number, len: number): number {
  if (pos < 0 || pos + len > bytes.length || (len !== 4 && len !== 8)) return 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset + pos, len);
  const val = len === 4 ? view.getFloat32(0, false) : view.getFloat64(0, false);
  return Number.isFinite(val) ? val : 0;
}

export function readUtf8(bytes: Uint8Array, start: number, end: number): string {
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(bytes.length, Math.max(safeStart, end));
  const slice = bytes.subarray(safeStart, safeEnd);
  if (utf8Decoder) {
    try {
      return utf8Decoder.decode(slice).replace(/\0+$/g, '');
    } catch {
      /* fallback below */
    }
  }
  let out = '';
  for (let i = 0; i < slice.length; i++) {
    if (slice[i] === 0) break;
    out += String.fromCharCode(slice[i]);
  }
  return out;
}

const LANG_NAMES: Record<string, string> = {
  rus: 'Русский',
  ru: 'Русский',
  eng: 'English',
  en: 'English',
  ukr: 'Украинский',
  uk: 'Украинский',
  jpn: 'Японский',
  ja: 'Японский',
  deu: 'Немецкий',
  ger: 'Немецкий',
  de: 'Немецкий',
  fra: 'Французский',
  fre: 'Французский',
  fr: 'Французский',
  spa: 'Испанский',
  es: 'Испанский',
  ita: 'Итальянский',
  it: 'Итальянский',
  kor: 'Корейский',
  ko: 'Корейский',
  zho: 'Китайский',
  chi: 'Китайский',
  zh: 'Китайский',
  por: 'Португальский',
  pt: 'Португальский',
  pol: 'Польский',
  pl: 'Польский',
  tur: 'Турецкий',
  tr: 'Турецкий',
};

export function langDisplayName(rawLang: string): string {
  const clean = rawLang.trim().toLowerCase().split(/[-_]/)[0] || '';
  if (!clean || clean === 'und' || clean === 'unk' || clean === 'unknown') return '';
  return LANG_NAMES[clean] || rawLang.trim().toUpperCase();
}

export function humanizeTrackName(rawLabel: string | undefined, rawLang: string | undefined, fallback: string): string {
  const rawName = String(rawLabel || '').trim();
  const langStr = String(rawLang || '').trim();
  const isGeneric = /^(?:track\s*\d+|audio\s*\d+|subtitle\s*\d+|und|unk|unknown)$/i.test(rawName);
  let cleanName = isGeneric ? '' : rawName;
  if (cleanName && /^[a-z]{2,3}(?:[-_][a-z]{2,4})?$/i.test(cleanName)) {
    const asLang = langDisplayName(cleanName);
    if (asLang) cleanName = '';
  }
  const effectiveLang = langStr || (/^[a-z]{2,3}(?:[-_][a-z]{2,4})?$/i.test(rawName) ? rawName : '');
  const langName = langDisplayName(effectiveLang);
  if (langName && cleanName) {
    const lowLang = langName.toLowerCase();
    const lowName = cleanName.toLowerCase();
    const alreadyContainsLang =
      lowName.includes(lowLang) ||
      (effectiveLang.length >= 2 &&
        new RegExp(`\\b${effectiveLang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(cleanName));
    return alreadyContainsLang ? cleanName : `${langName} · ${cleanName}`;
  }
  return langName || cleanName || fallback;
}

function mapMkvAudioShort(codecId: string): string {
  const id = codecId.trim().toUpperCase();
  if (id === 'A_AC3' || id.startsWith('A_AC3/')) return 'AC3';
  if (id === 'A_EAC3') return 'E-AC3';
  if (id === 'A_DTS' || id.startsWith('A_DTS/')) return 'DTS';
  if (id.startsWith('A_AAC')) return 'AAC';
  if (id === 'A_TRUEHD') return 'TrueHD';
  if (id === 'A_MLP') return 'MLP';
  if (id === 'A_OPUS') return 'Opus';
  if (id === 'A_FLAC') return 'FLAC';
  if (id === 'A_VORBIS') return 'Vorbis';
  if (id === 'A_MPEG/L3') return 'MP3';
  if (id.startsWith('A_PCM/')) return 'PCM';
  return '';
}

function formatChannelLayout(channels: number): string {
  if (channels === 8) return '7.1';
  if (channels === 6) return '5.1';
  if (channels === 2) return '2.0';
  if (channels === 1) return '1.0';
  return channels > 0 ? `${channels}ch` : '';
}

function formatAudioTrackLabel(
  langRaw: string,
  nameRaw: string,
  codecId: string,
  channels: number,
  fallbackIndex: number,
): string {
  const base = formatTrackLabel(langRaw, nameRaw, false, fallbackIndex);
  const codecShort = mapMkvAudioShort(codecId);
  const chanLabel = formatChannelLayout(channels);
  const hasCodec = codecShort
    ? new RegExp(codecShort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(base)
    : false;
  const hasCh = chanLabel ? base.includes(chanLabel) : false;
  const tech = [hasCodec ? '' : codecShort, hasCh ? '' : chanLabel].filter(Boolean).join(' ');
  return tech ? `${base} (${tech})` : base;
}

function formatTrackLabel(langRaw: string, nameRaw: string, forced: boolean, fallbackIndex: number): string {
  const langName = langDisplayName(langRaw);
  const cleanName = nameRaw.trim();
  const hasForcedWord = /forced|форсир/i.test(cleanName);
  let label = '';

  if (langName && cleanName) {
    const lowLang = langName.toLowerCase();
    const lowName = cleanName.toLowerCase();
    const alreadyContainsLang =
      lowName.includes(lowLang) ||
      (langRaw.trim().length >= 2 && new RegExp(`\\b${langRaw.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(cleanName));
    label = alreadyContainsLang ? cleanName : `${langName} · ${cleanName}`;
  } else {
    label = langName || cleanName || `Трек ${fallbackIndex}`;
  }

  if (forced && !hasForcedWord) {
    label = `${label} · Forced`;
  }
  return label;
}

function mapTextSubtitleFormat(codecId: string): 'srt' | 'ass' | 'vtt' | null {
  const id = codecId.trim().toUpperCase();
  if (id === 'S_TEXT/UTF8' || id === 'S_TEXT/ASCII') return 'srt';
  if (id === 'S_TEXT/ASS' || id === 'S_TEXT/SSA' || id === 'S_ASS' || id === 'S_SSA') return 'ass';
  if (id === 'S_TEXT/WEBVTT') return 'vtt';
  return null;
}

interface ParsedCompression {
  supported: boolean;
  compression: 'none' | 'zlib' | 'headerStrip';
  headerStripBytes?: Uint8Array;
}

function parseContentEncodings(bytes: Uint8Array, start: number, end: number): ParsedCompression {
  let p = start;
  let compression: 'none' | 'zlib' | 'headerStrip' = 'none';
  let headerStripBytes: Uint8Array | undefined;
  let encodingCount = 0;

  while (p < end) {
    const id = readEbmlId(bytes, p);
    if (!id) break;
    const size = readEbmlSize(bytes, p + id.len);
    if (!size || size.unknown) break;
    const dataStart = p + id.len + size.len;
    const dataEnd = Math.min(end, dataStart + size.value);
    if (id.id === EBML_CONTENT_ENCODING) {
      encodingCount++;
      if (encodingCount > 1) return { supported: false, compression: 'none' };
      let ep = dataStart;
      let encScope = 1;
      let encType = 0;
      let compAlgo = -1;
      let hasComp = false;
      let compSettings: Uint8Array | undefined;
      while (ep < dataEnd) {
        const cid = readEbmlId(bytes, ep);
        if (!cid) break;
        const csize = readEbmlSize(bytes, ep + cid.len);
        if (!csize || csize.unknown) break;
        const cData = ep + cid.len + csize.len;
        const cEnd = Math.min(dataEnd, cData + csize.value);
        if (cid.id === EBML_CONTENT_ENCODING_SCOPE) {
          encScope = readUintBE(bytes, cData, csize.value);
        } else if (cid.id === EBML_CONTENT_ENCODING_TYPE) {
          encType = readUintBE(bytes, cData, csize.value);
        } else if (cid.id === EBML_CONTENT_COMPRESSION) {
          hasComp = true;
          // Per Matroska spec, ContentCompAlgo defaults to 0 (zlib) if omitted inside ContentCompression.
          compAlgo = 0;
          let cp = cData;
          while (cp < cEnd) {
            const pid = readEbmlId(bytes, cp);
            if (!pid) break;
            const psize = readEbmlSize(bytes, cp + pid.len);
            if (!psize || psize.unknown) break;
            const pData = cp + pid.len + psize.len;
            const pEnd = Math.min(cEnd, pData + psize.value);
            if (pid.id === EBML_CONTENT_COMP_ALGO) {
              compAlgo = readUintBE(bytes, pData, psize.value);
            } else if (pid.id === EBML_CONTENT_COMP_SETTINGS) {
              compSettings = bytes.slice(pData, pEnd);
            }
            if (pEnd <= cp) break;
            cp = pEnd;
          }
        }
        if (cEnd <= ep) break;
        ep = cEnd;
      }
      if (encType !== 0) return { supported: false, compression: 'none' };
      if (hasComp && (encScope & 1) !== 0) {
        if (compAlgo === 0) {
          compression = 'zlib';
        } else if (compAlgo === 3) {
          compression = 'headerStrip';
          headerStripBytes = compSettings;
        } else {
          return { supported: false, compression: 'none' };
        }
      }
    }
    if (dataEnd <= p) break;
    p = dataEnd;
  }

  return { supported: true, compression, headerStripBytes };
}

function parseTracksChildren(bytes: Uint8Array, start: number, end: number): {
  subtitleTracks: MkvSubtitleTrackInfo[];
  audioLabels: string[];
  audioTracks: MkvAudioTrackInfo[];
} {
  const subtitleTracks: MkvSubtitleTrackInfo[] = [];
  const audioLabels: string[] = [];
  const audioTracks: MkvAudioTrackInfo[] = [];
  let p = start;

  while (p < end) {
    const id = readEbmlId(bytes, p);
    if (!id) break;
    const size = readEbmlSize(bytes, p + id.len);
    if (!size) break;
    const bodyStart = p + id.len + size.len;
    const bodyEnd = size.unknown ? end : Math.min(end, bodyStart + size.value);

    if (id.id === EBML_TRACK_ENTRY) {
      let ep = bodyStart;
      let trackNumber = 0;
      let trackType = 0;
      let codecId = '';
      let name = '';
      let lang = '';
      let bcp47 = '';
      let isDefault = false;
      let forced = false;
      let channels = 0;
      let sampleRateHz = 0;
      let bitDepth = 0;
      let enc: ParsedCompression = { supported: true, compression: 'none' };

      while (ep < bodyEnd) {
        const eid = readEbmlId(bytes, ep);
        if (!eid) break;
        const esize = readEbmlSize(bytes, ep + eid.len);
        if (!esize || esize.unknown) break;
        const eData = ep + eid.len + esize.len;
        const eEnd = eData + esize.value;
        if (eEnd > bodyEnd) break;

        if (eid.id === EBML_TRACK_NUMBER) {
          trackNumber = readUintBE(bytes, eData, esize.value);
        } else if (eid.id === EBML_TRACK_TYPE) {
          trackType = readUintBE(bytes, eData, esize.value);
        } else if (eid.id === EBML_CODEC_ID) {
          codecId = readUtf8(bytes, eData, eEnd).trim();
        } else if (eid.id === EBML_NAME) {
          name = readUtf8(bytes, eData, eEnd).trim();
        } else if (eid.id === EBML_LANGUAGE) {
          lang = readUtf8(bytes, eData, eEnd).trim();
        } else if (eid.id === EBML_LANGUAGE_BCP47) {
          bcp47 = readUtf8(bytes, eData, eEnd).trim();
        } else if (eid.id === EBML_FLAG_DEFAULT) {
          isDefault = readUintBE(bytes, eData, esize.value) !== 0;
        } else if (eid.id === EBML_FLAG_FORCED) {
          forced = readUintBE(bytes, eData, esize.value) !== 0;
        } else if (eid.id === EBML_AUDIO) {
          let ap = eData;
          while (ap < eEnd) {
            const aid = readEbmlId(bytes, ap);
            if (!aid) break;
            const asz = readEbmlSize(bytes, ap + aid.len);
            if (!asz || asz.unknown) break;
            const aData = ap + aid.len + asz.len;
            const aEnd = Math.min(eEnd, aData + asz.value);
            if (aid.id === EBML_CHANNELS) {
              channels = readUintBE(bytes, aData, asz.value);
            } else if (aid.id === EBML_SAMPLING_FREQ) {
              sampleRateHz = Math.round(readFloatBE(bytes, aData, asz.value));
            } else if (aid.id === EBML_BIT_DEPTH) {
              bitDepth = readUintBE(bytes, aData, asz.value);
            }
            if (aEnd <= ap) break;
            ap = aEnd;
          }
        } else if (eid.id === EBML_CONTENT_ENCODINGS) {
          enc = parseContentEncodings(bytes, eData, eEnd);
        }

        if (eEnd <= ep) break;
        ep = eEnd;
      }

      const effectiveLang = bcp47 || lang;
      if (trackType === 2) {
        const label = formatAudioTrackLabel(effectiveLang, name, codecId, channels, audioLabels.length + 1);
        audioLabels.push(label);
        audioTracks.push({
          trackNumber: trackNumber || audioTracks.length + 1,
          ...(effectiveLang && effectiveLang !== 'und' ? { lang: effectiveLang } : {}),
          ...(name ? { name } : {}),
          codecId,
          codecShort: mapMkvAudioShort(codecId),
          channels,
          sampleRateHz,
          bitDepth,
          ...(isDefault ? { isDefault: true } : {}),
          label,
        });
      } else if (trackType === 17 && trackNumber > 0) {
        const format = mapTextSubtitleFormat(codecId);
        if (format && enc.supported) {
          const isForced = forced || /\b(?:forced|signs?)\b|форсир|надпис/i.test(name);
          subtitleTracks.push({
            trackNumber,
            codecId,
            format,
            label: formatTrackLabel(effectiveLang, name, isForced, subtitleTracks.length + 1),
            ...(effectiveLang && effectiveLang !== 'und' ? { lang: effectiveLang } : {}),
            ...(isForced ? { forced: true } : {}),
            ...(isDefault ? { isDefault: true } : {}),
            compression: enc.compression,
            ...(enc.headerStripBytes ? { headerStripBytes: enc.headerStripBytes } : {}),
          });
        }
      }
    }

    if (bodyEnd <= p) break;
    p = bodyEnd;
  }

  // Disambiguate identical subtitle labels (e.g. multiple "Русский · Full" or "Русский · Forced" tracks).
  const subLabelCounts = new Map<string, number>();
  for (const s of subtitleTracks) subLabelCounts.set(s.label, (subLabelCounts.get(s.label) || 0) + 1);
  const subLabelSeen = new Map<string, number>();
  for (const s of subtitleTracks) {
    if ((subLabelCounts.get(s.label) || 0) > 1) {
      const n = (subLabelSeen.get(s.label) || 0) + 1;
      subLabelSeen.set(s.label, n);
      s.label = `${s.label} #${n}`;
    }
  }

  return { subtitleTracks, audioLabels, audioTracks };
}

export function parseMkvTracksElement(bytes: Uint8Array): {
  subtitleTracks: MkvSubtitleTrackInfo[];
  audioLabels: string[];
  audioTracks: MkvAudioTrackInfo[];
} {
  if (!bytes.length) return { subtitleTracks: [], audioLabels: [], audioTracks: [] };
  const first = readEbmlId(bytes, 0);
  if (first && first.id === EBML_TRACKS) {
    const size = readEbmlSize(bytes, first.len);
    if (size) {
      const dataStart = first.len + size.len;
      const dataEnd = size.unknown ? bytes.length : Math.min(bytes.length, dataStart + size.value);
      return parseTracksChildren(bytes, dataStart, dataEnd);
    }
  }
  return parseTracksChildren(bytes, 0, bytes.length);
}

function parseChaptersChildren(bytes: Uint8Array, start: number, end: number): MkvChapterInfo[] {
  let p = start;
  while (p < end) {
    const id = readEbmlId(bytes, p);
    if (!id) break;
    const size = readEbmlSize(bytes, p + id.len);
    if (!size) break;
    const dataStart = p + id.len + size.len;
    const dataEnd = size.unknown ? end : Math.min(end, dataStart + size.value);
    if (id.id === EBML_EDITION_ENTRY) {
      const editionChapters: MkvChapterInfo[] = [];
      let ep = dataStart;
      while (ep < dataEnd) {
        const eid = readEbmlId(bytes, ep);
        if (!eid) break;
        const esize = readEbmlSize(bytes, ep + eid.len);
        if (!esize) break;
        const eData = ep + eid.len + esize.len;
        const eEnd = esize.unknown ? dataEnd : Math.min(dataEnd, eData + esize.value);
        if (eid.id === EBML_CHAPTER_ATOM) {
          let startNs = -1;
          let endNs = -1;
          let title = '';
          let ap = eData;
          while (ap < eEnd) {
            const aid = readEbmlId(bytes, ap);
            if (!aid) break;
            const asize = readEbmlSize(bytes, ap + aid.len);
            if (!asize || asize.unknown) break;
            const aData = ap + aid.len + asize.len;
            const aEnd = Math.min(eEnd, aData + asize.value);
            if (aid.id === EBML_CHAPTER_TIME_START) {
              startNs = readUint64Approx(bytes, aData, asize.value);
            } else if (aid.id === EBML_CHAPTER_TIME_END) {
              endNs = readUint64Approx(bytes, aData, asize.value);
            } else if (aid.id === EBML_CHAPTER_DISPLAY && !title) {
              let dp = aData;
              while (dp < aEnd) {
                const did = readEbmlId(bytes, dp);
                if (!did) break;
                const dsize = readEbmlSize(bytes, dp + did.len);
                if (!dsize || dsize.unknown) break;
                const dData = dp + did.len + dsize.len;
                const dEnd = Math.min(aEnd, dData + dsize.value);
                if (did.id === EBML_CHAP_STRING) {
                  title = readUtf8(bytes, dData, dEnd).trim();
                  break;
                }
                if (dEnd <= dp) break;
                dp = dEnd;
              }
            }
            if (aEnd <= ap) break;
            ap = aEnd;
          }
          if (startNs >= 0 && title) {
            const startSec = startNs / 1_000_000_000;
            const endSec = endNs > startNs ? endNs / 1_000_000_000 : undefined;
            editionChapters.push({
              startSec,
              ...(endSec != null ? { endSec } : {}),
              title,
            });
          }
        }
        if (eEnd <= ep) break;
        ep = eEnd;
      }
      if (editionChapters.length) {
        editionChapters.sort((a, b) => a.startSec - b.startSec);
        for (let i = 0; i < editionChapters.length - 1; i++) {
          const cur = editionChapters[i];
          const next = editionChapters[i + 1];
          if (cur.endSec == null && next.startSec > cur.startSec) {
            cur.endSec = next.startSec;
          }
        }
        return editionChapters;
      }
    }
    if (dataEnd <= p) break;
    p = dataEnd;
  }
  return [];
}

/** Returns the full declared byte length of a top-level EBML Chapters element, or 0 if unknown/absent. */
export function peekMkvChaptersByteLength(bytes: Uint8Array): number {
  if (!bytes.length) return 0;
  const first = readEbmlId(bytes, 0);
  if (!first || first.id !== EBML_CHAPTERS) return 0;
  const size = readEbmlSize(bytes, first.len);
  if (!size || size.unknown) return 0;
  return first.len + size.len + size.value;
}

export function parseMkvChaptersElement(bytes: Uint8Array): MkvChapterInfo[] {
  if (!bytes.length) return [];
  const first = readEbmlId(bytes, 0);
  if (first && first.id === EBML_CHAPTERS) {
    const size = readEbmlSize(bytes, first.len);
    if (size) {
      const dataStart = first.len + size.len;
      const dataEnd = size.unknown ? bytes.length : Math.min(bytes.length, dataStart + size.value);
      return parseChaptersChildren(bytes, dataStart, dataEnd);
    }
  }
  return parseChaptersChildren(bytes, 0, bytes.length);
}

function parseSeekHead(bytes: Uint8Array, start: number, end: number, segmentDataStart: number): {
  tracksPos: number;
  cuesPos: number;
  chaptersPos: number;
} {
  let tracksPos = 0;
  let cuesPos = 0;
  let chaptersPos = 0;
  let p = start;
  while (p < end) {
    const id = readEbmlId(bytes, p);
    if (!id) break;
    const size = readEbmlSize(bytes, p + id.len);
    if (!size || size.unknown) break;
    const dataStart = p + id.len + size.len;
    const dataEnd = Math.min(end, dataStart + size.value);
    if (id.id === EBML_SEEK) {
      let sp = dataStart;
      let seekId = 0;
      let seekRelPos = -1;
      while (sp < dataEnd) {
        const sid = readEbmlId(bytes, sp);
        if (!sid) break;
        const ssize = readEbmlSize(bytes, sp + sid.len);
        if (!ssize || ssize.unknown) break;
        const sData = sp + sid.len + ssize.len;
        const sEnd = Math.min(dataEnd, sData + ssize.value);
        if (sid.id === EBML_SEEK_ID) seekId = readUintBE(bytes, sData, ssize.value);
        else if (sid.id === EBML_SEEK_POS) seekRelPos = readUintBE(bytes, sData, ssize.value);
        if (sEnd <= sp) break;
        sp = sEnd;
      }
      if (seekRelPos >= 0) {
        if (seekId === EBML_TRACKS && !tracksPos) tracksPos = segmentDataStart + seekRelPos;
        else if (seekId === EBML_CUES && !cuesPos) cuesPos = segmentDataStart + seekRelPos;
        else if (seekId === EBML_CHAPTERS && !chaptersPos) chaptersPos = segmentDataStart + seekRelPos;
      }
    }
    if (dataEnd <= p) break;
    p = dataEnd;
  }
  return { tracksPos, cuesPos, chaptersPos };
}

function parseInfoElement(bytes: Uint8Array, start: number, end: number): { timestampScale: number; durationSec?: number } {
  let timestampScale = 1_000_000;
  let rawDuration = 0;
  let p = start;
  while (p < end) {
    const id = readEbmlId(bytes, p);
    if (!id) break;
    const size = readEbmlSize(bytes, p + id.len);
    if (!size || size.unknown) break;
    const dataStart = p + id.len + size.len;
    const dataEnd = Math.min(end, dataStart + size.value);
    if (id.id === EBML_TIMESTAMP_SCALE) {
      const ts = readUintBE(bytes, dataStart, size.value);
      if (ts > 0) timestampScale = ts;
    } else if (id.id === EBML_DURATION) {
      rawDuration = readFloatBE(bytes, dataStart, size.value);
    }
    if (dataEnd <= p) break;
    p = dataEnd;
  }
  const durationSec = rawDuration > 0 ? (rawDuration * timestampScale) / 1_000_000_000 : undefined;
  return { timestampScale, durationSec };
}

export function parseMkvContainerInfo(bytes: Uint8Array, fileSize: number): MkvContainerInfo | null {
  if (!bytes || bytes.length < 16) return null;
  const headerId = readEbmlId(bytes, 0);
  if (!headerId || headerId.id !== EBML_HEADER) return null;
  const headerSize = readEbmlSize(bytes, headerId.len);
  if (!headerSize || headerSize.unknown) return null;

  let pos = headerId.len + headerSize.len + headerSize.value;
  let segmentDataStart = 0;
  let segmentEnd = bytes.length;
  let segmentFileSize = 0;

  while (pos < bytes.length) {
    const id = readEbmlId(bytes, pos);
    if (!id) break;
    const size = readEbmlSize(bytes, pos + id.len);
    if (!size) break;
    const dataStart = pos + id.len + size.len;
    if (id.id === EBML_SEGMENT) {
      segmentDataStart = dataStart;
      segmentEnd = size.unknown ? bytes.length : Math.min(bytes.length, dataStart + size.value);
      if (!size.unknown) segmentFileSize = dataStart + size.value;
      pos = dataStart;
      break;
    }
    if (size.unknown) break;
    const nextPos = dataStart + size.value;
    if (nextPos <= pos) break;
    pos = nextPos;
  }

  if (!segmentDataStart) return null;

  let timestampScale = 1_000_000;
  let durationSec: number | undefined;
  let firstClusterPos = 0;
  let tracksPos = 0;
  let tracksIncomplete = false;
  let cuesPos = 0;
  let chaptersPos = 0;
  let chapters: MkvChapterInfo[] = [];
  let subtitleTracks: MkvSubtitleTrackInfo[] = [];
  let audioLabels: string[] = [];
  let audioTracks: MkvAudioTrackInfo[] = [];

  while (pos < segmentEnd) {
    const id = readEbmlId(bytes, pos);
    if (!id) break;
    const size = readEbmlSize(bytes, pos + id.len);
    if (!size) break;
    const dataStart = pos + id.len + size.len;

    if (id.id === EBML_CLUSTER) {
      firstClusterPos = pos;
      break;
    }
    if (size.unknown) break;
    const dataEnd = dataStart + size.value;
    if (dataEnd > segmentEnd) {
      if (id.id === EBML_TRACKS) {
        tracksPos = pos;
        tracksIncomplete = true;
        const partial = parseTracksChildren(bytes, dataStart, segmentEnd);
        subtitleTracks = partial.subtitleTracks;
        audioLabels = partial.audioLabels;
        audioTracks = partial.audioTracks;
      } else if (id.id === EBML_CUES && !cuesPos) {
        cuesPos = pos;
      } else if (id.id === EBML_CHAPTERS && !chaptersPos) {
        chaptersPos = pos;
      }
      break;
    }

    if (id.id === EBML_SEEKHEAD) {
      const sh = parseSeekHead(bytes, dataStart, dataEnd, segmentDataStart);
      if (sh.tracksPos && !tracksPos) tracksPos = sh.tracksPos;
      if (sh.cuesPos && !cuesPos) cuesPos = sh.cuesPos;
      if (sh.chaptersPos && !chaptersPos) chaptersPos = sh.chaptersPos;
    } else if (id.id === EBML_INFO) {
      const info = parseInfoElement(bytes, dataStart, dataEnd);
      timestampScale = info.timestampScale;
      if (info.durationSec) durationSec = info.durationSec;
    } else if (id.id === EBML_TRACKS) {
      tracksPos = pos;
      const parsed = parseTracksChildren(bytes, dataStart, dataEnd);
      subtitleTracks = parsed.subtitleTracks;
      audioLabels = parsed.audioLabels;
      audioTracks = parsed.audioTracks;
    } else if (id.id === EBML_CUES && !cuesPos) {
      cuesPos = pos;
    } else if (id.id === EBML_CHAPTERS) {
      chaptersPos = pos;
      chapters = parseChaptersChildren(bytes, dataStart, dataEnd);
    }

    if (dataEnd <= pos) break;
    pos = dataEnd;
  }

  const resolvedFileSize = fileSize > bytes.length ? fileSize : (segmentFileSize || (fileSize > 0 ? fileSize : 0));

  return {
    segmentDataStart,
    timestampScale,
    ...(durationSec ? { durationSec } : {}),
    firstClusterPos: firstClusterPos || pos,
    tracksPos,
    ...(tracksIncomplete ? { tracksIncomplete: true } : {}),
    cuesPos,
    ...(chaptersPos ? { chaptersPos } : {}),
    ...(chapters.length ? { chapters } : {}),
    fileSize: resolvedFileSize,
    subtitleTracks,
    audioLabels,
    audioTracks,
  };
}

export function parseMkvCues(bytes: Uint8Array, segmentDataStart: number, timestampScale: number): MkvCuePoint[] {
  if (!bytes.length) return [];
  let p = 0;
  let end = bytes.length;
  const first = readEbmlId(bytes, 0);
  if (first && first.id === EBML_CUES) {
    const sz = readEbmlSize(bytes, first.len);
    if (sz) {
      p = first.len + sz.len;
      if (!sz.unknown) end = Math.min(bytes.length, p + sz.value);
    }
  }

  const out: MkvCuePoint[] = [];
  while (p < end) {
    const id = readEbmlId(bytes, p);
    if (!id) break;
    const sz = readEbmlSize(bytes, p + id.len);
    if (!sz || sz.unknown) break;
    const dataStart = p + id.len + sz.len;
    const dataEnd = dataStart + sz.value;
    if (dataEnd > end) break;

    if (id.id === EBML_CUE_POINT) {
      let cp = dataStart;
      let cueTime = -1;
      let clusterRelPos = -1;
      while (cp < dataEnd) {
        const cid = readEbmlId(bytes, cp);
        if (!cid) break;
        const csz = readEbmlSize(bytes, cp + cid.len);
        if (!csz || csz.unknown) break;
        const cData = cp + cid.len + csz.len;
        const cEnd = Math.min(dataEnd, cData + csz.value);
        if (cid.id === EBML_CUE_TIME) {
          cueTime = readUintBE(bytes, cData, csz.value);
        } else if (cid.id === EBML_CUE_TRACK_POSITIONS && clusterRelPos < 0) {
          let tp = cData;
          while (tp < cEnd) {
            const tid = readEbmlId(bytes, tp);
            if (!tid) break;
            const tsz = readEbmlSize(bytes, tp + tid.len);
            if (!tsz || tsz.unknown) break;
            const tData = tp + tid.len + tsz.len;
            const tEnd = Math.min(cEnd, tData + tsz.value);
            if (tid.id === EBML_CUE_CLUSTER_POSITION) {
              clusterRelPos = readUintBE(bytes, tData, tsz.value);
              break;
            }
            if (tEnd <= tp) break;
            tp = tEnd;
          }
        }
        if (cEnd <= cp) break;
        cp = cEnd;
      }
      if (cueTime >= 0 && clusterRelPos >= 0) {
        out.push({
          timeSec: (cueTime * timestampScale) / 1_000_000_000,
          offset: segmentDataStart + clusterRelPos,
        });
      }
    }

    if (dataEnd <= p) break;
    p = dataEnd;
  }

  out.sort((a, b) => a.timeSec - b.timeSec || a.offset - b.offset);
  return out;
}

function stripAssBlockPrefix(raw: string): string {
  // MKV stores ASS blocks as `ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text`.
  let pos = 0;
  for (let i = 0; i < 8; i++) {
    const comma = raw.indexOf(',', pos);
    if (comma < 0) return raw;
    pos = comma + 1;
  }
  return raw.slice(pos);
}

function decodeBlockPayload(payload: Uint8Array, track: MkvSubtitleTrackInfo): string {
  let bytes = payload;
  if (track.compression === 'zlib') {
    try {
      bytes = unzlibSync(payload);
    } catch {
      try {
        bytes = inflateSync(payload);
      } catch {
        return '';
      }
    }
  } else if (track.compression === 'headerStrip' && track.headerStripBytes?.length) {
    const merged = new Uint8Array(track.headerStripBytes.length + payload.length);
    merged.set(track.headerStripBytes, 0);
    merged.set(payload, track.headerStripBytes.length);
    bytes = merged;
  }
  const decoded = readUtf8(bytes, 0, bytes.length);
  let body = track.format === 'ass' ? stripAssBlockPrefix(decoded) : decoded;
  // Strip ASS vector drawing blocks (`\p1`..`\pN` ... `\p0`) before `{...}` removal without dropping nearby dialogue text.
  if (track.format === 'ass') {
    body = body.replace(/\{[^}]*\\p[1-9]\d*(?:[^a-z0-9}][^}]*)?\}[^{]*(?:\{[^}]*\\p0(?:[^a-z0-9}][^}]*)?\})?/gi, '');
  }
  return cleanCueText(body);
}

function buildRangeHeaders(headers: Record<string, string> | undefined, from: number, to: number): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (/^(user-agent|referer|host|range)$/i.test(key)) continue;
    merged[key] = value;
  }
  merged.Range = `bytes=${from}-${to}`;
  return merged;
}

interface InternalCue extends SubtitleCue {
  estimated?: boolean;
}

export class MkvSubtitleReader {
  private readonly url: string;
  private readonly info: MkvContainerInfo;
  private readonly tracksByNum = new Map<number, MkvSubtitleTrackInfo>();
  private readonly headers?: Record<string, string>;
  private readonly onCues: (cues: SubtitleCue[]) => void;

  private activeTrackNumber: number;
  private destroyed = false;
  private started = false;
  private version = 0;
  private abortCtrl: AbortController | null = null;
  private inFlight = false;

  private cuesByTrack = new Map<number, InternalCue[]>();
  private windowStartSec = 0;
  private bufferedUntilSec = 0;
  private targetWindowSec = 0;
  private needsBacktrackCheck = false;
  private backtrackAttempts = 0;
  private lastSeenTimeSec = -1;
  private cursorOffset = 0;
  private inCluster = false;
  private inClusterTs = 0;
  private inClusterEnd = Number.MAX_SAFE_INTEGER;
  private eofReached = false;
  private cuesAttempted = false;
  private lastPumpFailAt = 0;

  constructor(
    url: string,
    info: MkvContainerInfo,
    track: MkvSubtitleTrackInfo,
    options: { headers?: Record<string, string>; onCues: (cues: SubtitleCue[]) => void },
  ) {
    this.url = url;
    this.info = info;
    this.activeTrackNumber = track.trackNumber;
    this.headers = options.headers;
    this.onCues = options.onCues;
    for (const sub of info.subtitleTracks || []) {
      this.tracksByNum.set(sub.trackNumber, sub);
      this.cuesByTrack.set(sub.trackNumber, []);
    }
    if (!this.tracksByNum.has(track.trackNumber)) {
      this.tracksByNum.set(track.trackNumber, track);
      this.cuesByTrack.set(track.trackNumber, []);
    }
  }

  private emitActiveCues(): void {
    const list = this.cuesByTrack.get(this.activeTrackNumber) || [];
    this.onCues(list.map(({ start, end, text }) => ({ start, end, text })));
  }

  setActiveTrack(trackNumber: number, timeSec?: number): void {
    if (this.destroyed || !this.tracksByNum.has(trackNumber)) return;
    this.activeTrackNumber = trackNumber;
    this.emitActiveCues();
    if (timeSec != null) this.update(timeSec);
  }

  start(timeSec: number): void {
    if (this.destroyed) return;
    const t = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);
    this.started = true;
    this.lastSeenTimeSec = t;
    this.windowStartSec = Math.max(0, t - SEEK_MARGIN_SEC);
    this.bufferedUntilSec = t;
    const v = ++this.version;
    this.abortInFlight();
    void this.initAndPump(t, v);
  }

  update(timeSec: number): void {
    if (this.destroyed || !this.started) return;
    const t = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);
    const jumped = this.lastSeenTimeSec >= 0 && Math.abs(t - this.lastSeenTimeSec) > 8;
    const outsideIdle = !this.inFlight && (t < this.windowStartSec - 2 || t > this.bufferedUntilSec + 8);
    this.lastSeenTimeSec = t;
    if (jumped || outsideIdle) {
      if (!jumped && Date.now() - this.lastPumpFailAt < 2500) return;
      const v = ++this.version;
      this.abortInFlight();
      if (t >= 45 && this.info.cuesPos > 0 && !this.info.cuesLoaded && !this.cuesAttempted) {
        void this.initAndPump(t, v);
      } else {
        this.resetWindowAtTime(t);
        void this.pumpUntil(t + READ_AHEAD_SEC, v);
      }
      return;
    }
    this.pruneOldCues(t);
    if (!this.inFlight && !this.eofReached && this.bufferedUntilSec < t + READ_AHEAD_SEC) {
      void this.pumpUntil(t + READ_AHEAD_SEC, this.version);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.version++;
    this.abortInFlight();
    this.cuesByTrack.clear();
  }

  private abortInFlight(): void {
    if (this.abortCtrl) {
      try { this.abortCtrl.abort(); } catch { /* ignore */ }
      this.abortCtrl = null;
    }
    this.inFlight = false;
  }

  private async fetchBytes(
    from: number,
    to: number,
    signal: AbortSignal,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<{ bytes: Uint8Array; total: number; eof?: boolean } | null> {
    if (from > to || from < 0) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onParent = () => ctrl.abort();
    signal.addEventListener('abort', onParent, { once: true });
    try {
      const resp = await fetch(this.url, {
        headers: buildRangeHeaders(this.headers, from, to),
        signal: ctrl.signal,
        cache: 'no-store',
      });
      if (resp.status === 416) {
        return { bytes: new Uint8Array(0), total: this.info.fileSize, eof: true };
      }
      if (!resp.ok && resp.status !== 206) return null;
      const ab = await resp.arrayBuffer();
      const cr = resp.headers.get('content-range');
      let total = this.info.fileSize;
      if (cr) {
        const m = /\/(\d+)/.exec(cr);
        if (m) total = Number(m[1]) || total;
      }
      return { bytes: new Uint8Array(ab), total };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onParent);
    }
  }

  private async initAndPump(timeSec: number, v: number): Promise<void> {
    if (timeSec >= 45 && this.info.cuesPos > 0 && !this.info.cuesLoaded && !this.cuesAttempted) {
      this.cuesAttempted = true;
      const ctrl = new AbortController();
      this.abortCtrl = ctrl;
      this.inFlight = true;
      const maxEnd = this.info.fileSize > 0
        ? Math.min(this.info.fileSize - 1, this.info.cuesPos + 512 * 1024 - 1)
        : this.info.cuesPos + 512 * 1024 - 1;
      const head = await this.fetchBytes(this.info.cuesPos, maxEnd, ctrl.signal, CUES_TIMEOUT_MS);
      if (this.destroyed || v !== this.version) return;
      this.inFlight = false;
      this.abortCtrl = null;
      if (head && head.bytes.length > 0) {
        let cuesBytes = head.bytes;
        const cid = readEbmlId(head.bytes, 0);
        const csz = cid && cid.id === EBML_CUES ? readEbmlSize(head.bytes, cid.len) : null;
        if (csz && !csz.unknown) {
          const fullLen = cid!.len + csz.len + csz.value;
          if (fullLen > head.bytes.length && fullLen <= 2 * 1024 * 1024) {
            const ctrl2 = new AbortController();
            this.abortCtrl = ctrl2;
            this.inFlight = true;
            const more = await this.fetchBytes(
              this.info.cuesPos,
              Math.min((this.info.fileSize || this.info.cuesPos + fullLen) - 1, this.info.cuesPos + fullLen - 1),
              ctrl2.signal,
            );
            if (this.destroyed || v !== this.version) return;
            this.inFlight = false;
            this.abortCtrl = null;
            if (more && more.bytes.length > cuesBytes.length) cuesBytes = more.bytes;
          }
        }
        this.info.cueIndex = parseMkvCues(cuesBytes, this.info.segmentDataStart, this.info.timestampScale);
      }
      if (head !== null) {
        this.info.cuesLoaded = true;
      }
    }

    if (this.destroyed || v !== this.version) return;
    const effectiveTime = Math.max(timeSec, this.lastSeenTimeSec >= 0 ? this.lastSeenTimeSec : timeSec);
    this.resetWindowAtTime(effectiveTime);
    await this.pumpUntil(effectiveTime + READ_AHEAD_SEC, v);
  }

  private resetWindowAtTime(timeSec: number): void {
    const targetSec = Math.max(0, timeSec - SEEK_MARGIN_SEC);
    for (const arr of this.cuesByTrack.values()) arr.length = 0;
    this.eofReached = false;
    this.inCluster = false;
    this.inClusterTs = 0;
    this.inClusterEnd = Number.MAX_SAFE_INTEGER;
    this.windowStartSec = targetSec;
    this.bufferedUntilSec = targetSec;
    this.targetWindowSec = targetSec;
    this.needsBacktrackCheck = false;
    this.backtrackAttempts = 0;

    const cueIndex = this.info.cueIndex || [];
    if (cueIndex.length > 0) {
      let chosen = cueIndex[0];
      for (const cp of cueIndex) {
        if (cp.timeSec <= targetSec) chosen = cp;
        else break;
      }
      this.cursorOffset = Math.max(this.info.firstClusterPos, chosen.offset);
      this.windowStartSec = Math.min(targetSec, chosen.timeSec);
      this.bufferedUntilSec = chosen.timeSec;
    } else if (targetSec > 5 && this.info.durationSec && this.info.durationSec > 10 && this.info.fileSize > this.info.firstClusterPos) {
      const span = this.info.fileSize - this.info.firstClusterPos;
      const ratio = Math.min(0.95, targetSec / this.info.durationSec);
      this.cursorOffset = this.info.firstClusterPos + Math.floor(span * ratio);
      this.needsBacktrackCheck = true;
    } else {
      this.cursorOffset = this.info.firstClusterPos;
    }
  }

  private async pumpUntil(targetSec: number, v: number): Promise<void> {
    if (this.inFlight || this.destroyed || v !== this.version) return;
    this.inFlight = true;
    let chunksRead = 0;

    try {
      while (
        !this.destroyed &&
        v === this.version &&
        !this.eofReached &&
        this.bufferedUntilSec < targetSec &&
        chunksRead < MAX_CHUNKS_PER_PUMP
      ) {
        chunksRead++;
        const from = this.cursorOffset;
        const maxByte = this.info.fileSize > 0 ? this.info.fileSize - 1 : from + CHUNK_BYTES - 1;
        const to = Math.min(maxByte, from + CHUNK_BYTES - 1);
        if (from > to) {
          this.eofReached = true;
          break;
        }

        const ctrl = new AbortController();
        this.abortCtrl = ctrl;
        const chunk = await this.fetchBytes(from, to, ctrl.signal);
        if (this.destroyed || v !== this.version) return;
        this.abortCtrl = null;

        if (!chunk) {
          this.lastPumpFailAt = Date.now();
          break;
        }
        if (chunk.eof || chunk.bytes.length === 0) {
          this.eofReached = true;
          break;
        }
        if (chunk.total > 0 && chunk.total !== this.info.fileSize) {
          this.info.fileSize = chunk.total;
        }

        const prevCursor = this.cursorOffset;
        const prevBacktracks = this.backtrackAttempts;
        const added = this.consumeChunk(from, chunk.bytes);
        if (this.info.fileSize > 0 && from + chunk.bytes.length >= this.info.fileSize && this.cursorOffset >= this.info.fileSize) {
          this.eofReached = true;
        }
        if (added) {
          this.emitActiveCues();
        }
        if (this.backtrackAttempts === prevBacktracks && this.cursorOffset <= prevCursor) {
          // Guard against stalled cursor when a corrupted or oversized element cannot advance.
          this.cursorOffset = from + chunk.bytes.length;
        }
      }
    } finally {
      if (v === this.version) {
        this.inFlight = false;
        this.abortCtrl = null;
      }
    }
  }

  private consumeChunk(baseOffset: number, bytes: Uint8Array): boolean {
    let pos = 0;
    let added = false;

    if (!this.inCluster) {
      // Find Cluster ID 0x1F 0x43 0xB6 0x75 when starting at a linear seek estimate.
      let sync = 0;
      const firstId = readEbmlId(bytes, 0);
      if (!firstId || firstId.id !== EBML_CLUSTER) {
        while (sync + 4 <= bytes.length) {
          if (bytes[sync] === 0x1f && bytes[sync + 1] === 0x43 && bytes[sync + 2] === 0xb6 && bytes[sync + 3] === 0x75) {
            break;
          }
          sync++;
        }
        if (sync + 4 > bytes.length) {
          this.cursorOffset = baseOffset + Math.max(1, bytes.length - 4);
          return false;
        }
        pos = sync;
      }
    }

    while (pos < bytes.length) {
      if (!this.inCluster || baseOffset + pos >= this.inClusterEnd) {
        const cid = readEbmlId(bytes, pos);
        if (!cid) {
          this.cursorOffset = baseOffset + pos;
          return added;
        }
        const csz = readEbmlSize(bytes, pos + cid.len);
        if (!csz) {
          this.cursorOffset = baseOffset + pos;
          return added;
        }
        const cStart = pos + cid.len + csz.len;
        if (cid.id === EBML_CLUSTER) {
          this.inCluster = true;
          this.inClusterTs = 0;
          this.inClusterEnd = csz.unknown ? Number.MAX_SAFE_INTEGER : baseOffset + cStart + csz.value;
          pos = cStart;
          continue;
        }
        if (csz.unknown) {
          this.cursorOffset = baseOffset + bytes.length;
          return added;
        }
        // Skip non-Cluster top-level element (e.g. Tags/SeekHead/Cues at tail).
        const nextAbs = baseOffset + cStart + csz.value;
        this.inCluster = false;
        this.inClusterEnd = Number.MAX_SAFE_INTEGER;
        if (nextAbs > baseOffset + bytes.length) {
          this.cursorOffset = nextAbs;
          return added;
        }
        pos = cStart + csz.value;
        continue;
      }

      const eid = readEbmlId(bytes, pos);
      if (!eid) {
        this.cursorOffset = baseOffset + pos;
        return added;
      }
      const esz = readEbmlSize(bytes, pos + eid.len);
      if (!esz) {
        this.cursorOffset = baseOffset + pos;
        return added;
      }
      const dataStart = pos + eid.len + esz.len;

      // Encountered next Cluster inside an unknown-size Cluster.
      if (eid.id === EBML_CLUSTER) {
        this.inCluster = false;
        this.inClusterEnd = Number.MAX_SAFE_INTEGER;
        continue;
      }

      if (esz.unknown) {
        this.cursorOffset = baseOffset + bytes.length;
        return added;
      }
      const dataEnd = dataStart + esz.value;

      if (eid.id === EBML_SIMPLE_BLOCK) {
        // Fast check of track number BEFORE waiting for full video/audio SimpleBlock payload!
        if (dataStart < bytes.length) {
          const trackVint = readEbmlVint(bytes, dataStart);
          if (trackVint && !this.tracksByNum.has(trackVint.value)) {
            const absEnd = baseOffset + dataEnd;
            if (dataEnd > bytes.length) {
              this.cursorOffset = absEnd;
              return added;
            }
            pos = dataEnd;
            continue;
          }
        }
        if (dataEnd > bytes.length) {
          if (esz.value > CHUNK_BYTES) {
            this.cursorOffset = baseOffset + dataEnd;
          } else {
            this.cursorOffset = baseOffset + pos;
          }
          return added;
        }
        if (this.parseBlockIntoCues(bytes, dataStart, dataEnd, -1)) added = true;
        pos = dataEnd;
        continue;
      }

      if (dataEnd > bytes.length) {
        if (esz.value > CHUNK_BYTES) {
          this.cursorOffset = baseOffset + dataEnd;
        } else {
          this.cursorOffset = baseOffset + pos;
        }
        return added;
      }

      if (eid.id === EBML_CLUSTER_TIMECODE) {
        this.inClusterTs = readUintBE(bytes, dataStart, esz.value);
        const clusterSec = (this.inClusterTs * this.info.timestampScale) / 1_000_000_000;
        if (this.needsBacktrackCheck) {
          this.needsBacktrackCheck = false;
          if (clusterSec > this.targetWindowSec + 5 && this.backtrackAttempts < 5 && baseOffset > this.info.firstClusterPos) {
            const span = baseOffset - this.info.firstClusterPos;
            const desiredRatio = Math.max(0, (this.targetWindowSec - 5) / Math.max(1, clusterSec));
            const nextOffset = Math.max(
              this.info.firstClusterPos,
              Math.min(baseOffset - CHUNK_BYTES, this.info.firstClusterPos + Math.floor(span * desiredRatio)),
            );
            this.backtrackAttempts++;
            this.cursorOffset = nextOffset;
            this.needsBacktrackCheck = nextOffset > this.info.firstClusterPos;
            this.inCluster = false;
            this.inClusterTs = 0;
            this.inClusterEnd = Number.MAX_SAFE_INTEGER;
            return added;
          }
        }
        if (clusterSec > this.bufferedUntilSec) this.bufferedUntilSec = clusterSec;
      } else if (eid.id === EBML_BLOCK_GROUP) {
        if (this.parseBlockGroupIntoCues(bytes, dataStart, dataEnd)) added = true;
      }

      pos = dataEnd;
    }

    this.cursorOffset = baseOffset + pos;
    return added;
  }

  private parseBlockGroupIntoCues(bytes: Uint8Array, start: number, end: number): boolean {
    let p = start;
    let blockStart = -1;
    let blockEnd = -1;
    let blockDur = -1;

    while (p < end) {
      const id = readEbmlId(bytes, p);
      if (!id) break;
      const sz = readEbmlSize(bytes, p + id.len);
      if (!sz || sz.unknown) break;
      const dStart = p + id.len + sz.len;
      const dEnd = Math.min(end, dStart + sz.value);
      if (id.id === EBML_BLOCK) {
        // Skip immediately if not a known subtitle track.
        const tv = readEbmlVint(bytes, dStart);
        if (!tv || !this.tracksByNum.has(tv.value)) return false;
        blockStart = dStart;
        blockEnd = dEnd;
      } else if (id.id === EBML_BLOCK_DURATION) {
        blockDur = readUintBE(bytes, dStart, sz.value);
      }
      if (dEnd <= p) break;
      p = dEnd;
    }

    if (blockStart >= 0 && blockEnd > blockStart) {
      return this.parseBlockIntoCues(bytes, blockStart, blockEnd, blockDur);
    }
    return false;
  }

  private parseBlockIntoCues(bytes: Uint8Array, start: number, end: number, blockDurationTicks: number): boolean {
    const tv = readEbmlVint(bytes, start);
    if (!tv) return false;
    const matchedTrack = this.tracksByNum.get(tv.value);
    if (!matchedTrack) return false;
    const hdrPos = start + tv.len;
    if (hdrPos + 3 > end) return false;

    const rawRel = (bytes[hdrPos] << 8) | bytes[hdrPos + 1];
    const relTs = rawRel >= 0x8000 ? rawRel - 0x10000 : rawRel;
    const startSec = Math.max(0, ((this.inClusterTs + relTs) * this.info.timestampScale) / 1_000_000_000);
    if (startSec > this.bufferedUntilSec) this.bufferedUntilSec = startSec;

    const payload = bytes.subarray(hdrPos + 3, end);
    const text = decodeBlockPayload(payload, matchedTrack);
    if (!text) return false;

    const trackCues = this.cuesByTrack.get(matchedTrack.trackNumber);
    if (!trackCues) return false;

    const estimated = blockDurationTicks <= 0;
    const durSec = estimated ? 5 : Math.max(0.2, (blockDurationTicks * this.info.timestampScale) / 1_000_000_000);
    const endSec = startSec + durSec;

    // Clamp previous estimated SimpleBlock cue so consecutive lines don't linger artificially for 5s.
    if (estimated && trackCues.length > 0) {
      const prev = trackCues[trackCues.length - 1];
      if (prev.estimated && startSec > prev.start && prev.end > startSec) {
        prev.end = Math.max(prev.start + 0.3, startSec);
      }
    }

    const dup = trackCues.some((c) => Math.abs(c.start - startSec) < 0.01 && c.text === text);
    if (!dup) {
      trackCues.push({ start: startSec, end: endSec, text, estimated });
      trackCues.sort((a, b) => a.start - b.start || a.end - b.end);
      if (trackCues.length > MAX_CUES) {
        trackCues.splice(0, trackCues.length - MAX_CUES);
      }
      return matchedTrack.trackNumber === this.activeTrackNumber;
    }
    return false;
  }

  private pruneOldCues(timeSec: number): void {
    const cutoff = timeSec - PRUNE_BEHIND_SEC;
    if (cutoff <= 0) return;
    let prunedAny = false;
    for (const list of this.cuesByTrack.values()) {
      if (list.length < 200) continue;
      while (list.length > 0 && list[0].end < cutoff) {
        list.shift();
        prunedAny = true;
      }
    }
    if (prunedAny) {
      this.windowStartSec = Math.max(this.windowStartSec, cutoff);
    }
  }
}
