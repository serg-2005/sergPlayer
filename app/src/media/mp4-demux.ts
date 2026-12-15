/**
 * Progressive-MP4 demuxer: the original, TV-proven mp4box.js path wrapped in the
 * shared {@link Demuxer} contract. mp4box parses the file (discovering `moov`,
 * possibly at the tail via range jumps) and re-fragments samples into fMP4.
 * Behaviour is unchanged from the previous inline implementation.
 */
import { createFile, type ISOFile, type Movie, type Track } from 'mp4box';
import type { Demuxer, DemuxerInfo } from './demuxer';
import { logger } from '../core/logger';

const SAMPLES_PER_FRAGMENT = 60;

export class Mp4Demuxer implements Demuxer {
  onReady?: (info: DemuxerInfo) => void;
  onSegment?: (buffer: ArrayBuffer) => void;
  onError?: (reason: string) => void;

  private file: ISOFile;
  private moovReady = false;
  private videoTrack: Track | null = null;
  private audioTrack: Track | null = null;
  private duration = 0;
  private stopped = false;

  constructor() {
    this.file = createFile();
    this.file.onReady = this.onMoovReady;
    this.file.onError = (module: string, message: string) => {
      logger.warn('mp4-demux', `mp4box error ${module}: ${message}`);
    };
  }

  appendBuffer(buf: ArrayBuffer & { fileStart: number }, isLast: boolean): number | undefined {
    if (this.stopped) return undefined;
    return this.file.appendBuffer(buf, isLast);
  }

  mediaStartOffset(): number | null {
    // After moov discovery the media phase re-fetches from byte 0 (the header
    // pass may have jumped to the tail).
    return this.moovReady ? 0 : null;
  }

  seek(timeSec: number): number | null {
    if (!this.videoTrack) return 0;
    try {
      this.file.seek(timeSec, true);
      const trak = this.file.getTrackById(this.videoTrack.id);
      return this.file.seekTrack(timeSec, true, trak).offset;
    } catch (error) {
      logger.warn('mp4-demux', `seek failed: ${String(error)}`);
      return 0;
    }
  }

  flush(): void {
    try {
      this.file.flush();
    } catch {
      /* ignore */
    }
  }

  stop(): void {
    this.stopped = true;
    try {
      this.file.stop();
    } catch {
      /* ignore */
    }
  }

  private onMoovReady = (info: Movie): void => {
    if (this.stopped || this.moovReady) return;
    this.moovReady = true;
    this.videoTrack = info.videoTracks[0] || null;
    this.audioTrack = info.audioTracks[0] || null;
    this.duration = info.timescale ? info.duration / info.timescale : 0;
    const codecs = this.file.getCodecs();
    if (!this.videoTrack) {
      this.onError?.(`unsupported:${codecs}`);
      return;
    }
    if (info.audioTracks.length > 0) {
      const audioCodec = this.audioTrack?.codec || '';
      const mseAudioOk =
        Boolean(audioCodec) &&
        (typeof MediaSource === 'undefined' ||
          typeof MediaSource.isTypeSupported !== 'function' ||
          MediaSource.isTypeSupported(`audio/mp4; codecs="${audioCodec}"`));
      if (!mseAudioOk) {
        this.onError?.('unsupported:audio');
        return;
      }
    }
    const fragmentOpts = {
      nbSamplesPerFragment: SAMPLES_PER_FRAGMENT,
      rapAlignement: true,
      normalizeAudioSampleEntriesForMSE: true,
    };
    this.file.setSegmentOptions(this.videoTrack.id, { trackId: this.videoTrack.id }, fragmentOpts);
    if (this.audioTrack) {
      this.file.setSegmentOptions(this.audioTrack.id, { trackId: this.audioTrack.id }, fragmentOpts);
    }
    this.file.onSegment = (id: number, _user: unknown, buffer: ArrayBuffer, nextSample: number, _last: boolean) => {
      if (this.stopped) return;
      this.onSegment?.(buffer);
      try {
        this.file.releaseUsedSamples(id, nextSample);
      } catch {
        /* ignore */
      }
    };
    const init = this.file.initializeSegmentation();
    this.file.start();
    this.onReady?.({
      duration: this.duration,
      codecs,
      videoCodec: this.videoTrack.codec,
      audioCodec: this.audioTrack?.codec,
      width: this.videoTrack.video?.width || this.videoTrack.track_width || 0,
      height: this.videoTrack.video?.height || this.videoTrack.track_height || 0,
      initSegment: init.buffer,
    });
    logger.info('mp4-demux', `moov ready: ${codecs}, ${Math.round(this.duration)}s`);
  };
}