/** Minimal typings for the parts of mux.js used by the TS torrent demuxer. */
declare module 'mux.js' {
  export interface TransmuxerSegment {
    type: 'combined' | 'video' | 'audio';
    initSegment: Uint8Array;
    data: Uint8Array;
  }
  export interface SegmentTimingInfo {
    start: { dts: number; pts: number };
    end: { dts: number; pts: number };
    baseMediaDecodeTime: number;
  }
  export class Transmuxer {
    constructor(options?: { remux?: boolean; keepOriginalTimestamps?: boolean; baseMediaDecodeTime?: number });
    push(data: Uint8Array): void;
    flush(): void;
    reset(): void;
    setBaseMediaDecodeTime(time: number): void;
    on(event: 'data', cb: (segment: TransmuxerSegment) => void): void;
    on(event: 'done', cb: (data?: unknown) => void): void;
    on(event: 'videoSegmentTimingInfo' | 'audioSegmentTimingInfo', cb: (info: SegmentTimingInfo) => void): void;
    on(event: string, cb: (...args: unknown[]) => void): void;
  }
  const muxjs: { mp4: { Transmuxer: typeof Transmuxer } };
  export default muxjs;
}