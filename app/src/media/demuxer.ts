/**
 * Container-agnostic demuxer contract for the MSE torrent feeder.
 *
 * The torrent engine serves raw progressive files (MP4/MKV/TS/AVI). MSE only
 * accepts fragmented MP4, so each container needs a demuxer that re-packages its
 * elementary streams into an init segment + `moof`/`mdat` media segments. Every
 * demuxer conforms to this interface so the feeder can share one download loop,
 * append queue, back-buffer eviction and seek orchestration across formats.
 */

export interface DemuxerInfo {
  /** Total duration in seconds (0 when unknown). */
  duration: number;
  /** Combined RFC 6381 codec string for the SourceBuffer MIME type. */
  codecs: string;
  videoCodec?: string;
  audioCodec?: string;
  width: number;
  height: number;
  /** fragmented-MP4 initialization segment (`ftyp`+`moov`). */
  initSegment: ArrayBuffer;
}

export interface Demuxer {
  onReady?: (info: DemuxerInfo) => void;
  onSegment?: (buffer: ArrayBuffer) => void;
  onError?: (reason: string) => void;
  /**
   * Feed raw file bytes located at `buf.fileStart`. Returns the next byte offset
   * the feeder should fetch (a range jump, e.g. MP4 `moov` at the tail), or
   * `undefined` to continue sequentially from the end of this chunk.
   */
  appendBuffer(buf: ArrayBuffer & { fileStart: number }, isLast: boolean): number | undefined;
  /**
   * Where to (re)start the media download once the demuxer is ready, or `null`
   * to keep downloading from the current frontier. Progressive MP4 returns 0
   * (the header pass may have jumped to the tail to find `moov`); sequential
   * containers return null.
   */
  mediaStartOffset(): number | null;
  /** Optional: inform the demuxer of the total file size (for bitrate-based seek). */
  setFileSize?(size: number): void;
  /** Map a seek target (seconds) to a byte offset to restart from, or null for 0. */
  seek(timeSec: number): number | null;
  /** Flush any buffered samples at end of file. */
  flush(): void;
  stop(): void;
}

export type Container = 'mp4' | 'mkv' | 'ts' | 'avi' | 'unknown';

/** Sniff the container from the first bytes of the file. */
export function detectContainer(bytes: Uint8Array): Container {
  const n = bytes.length;
  // Matroska/WebM: EBML header magic 1A 45 DF A3.
  if (n >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'mkv';
  }
  // AVI: 'RIFF' .... 'AVI '.
  if (
    n >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x41 && bytes[9] === 0x56 && bytes[10] === 0x49 && bytes[11] === 0x20
  ) {
    return 'avi';
  }
  // MPEG-TS: 0x47 sync byte every 188 bytes (also 192-byte M2TS with a 4-byte prefix).
  if (n >= 377 && bytes[0] === 0x47 && bytes[188] === 0x47 && bytes[376] === 0x47) return 'ts';
  if (n >= 389 && bytes[4] === 0x47 && bytes[196] === 0x47 && bytes[388] === 0x47) return 'ts';
  // MP4: 'ftyp' (or another top-level box) at offset 4.
  if (n >= 8) {
    const tag = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (tag === 'ftyp' || tag === 'moov' || tag === 'mdat' || tag === 'free' || tag === 'skip' || tag === 'styp') {
      return 'mp4';
    }
  }
  return 'unknown';
}