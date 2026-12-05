import { computed, signal } from '@preact/signals';
import type { MediaItem } from '../data/models';
import type { StreamInfo } from '../modules/types';

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'error';

export interface PlayerTrack {
  id: number | string;
  name: string;
  lang?: string;
}

export interface PlayerLevel {
  index: number;
  label: string;
  bitrate?: number;
}

export interface PlayerSnapshot {
  open: boolean;
  status: PlayerStatus;
  item?: MediaItem;
  sourceId?: string;
  sourceName?: string;
  engine?: 'native' | 'hlsjs' | 'mse-torrent';
  error?: string;
  currentTime: number;
  duration: number;
  live: boolean;
  controls: boolean;
  channelList: boolean;
  channelSelection: number;
  info: boolean;
  audioTracks: PlayerTrack[];
  audioIndex: number;
  subtitleTracks: PlayerTrack[];
  /** -1 = subtitles off. */
  subtitleIndex: number;
  levels: PlayerLevel[];
  /** -1 = automatic level selection. */
  levelIndex: number;
  buffered: number;
  width: number;
  height: number;
  /** Human-readable selected video/audio codecs, when the engine reports them. */
  videoCodec?: string;
  audioCodec?: string;
  /** HW/SW decode estimate for the info overlay (platform hint + dropped frames). */
  decode?: { mode: 'hw' | 'sw' | 'unknown'; dropped?: number; total?: number };
  /** System CPU load and temperature from the local phone service. */
  sysInfo?: { load1: number; cpuTempC: number | null };
  queue: MediaItem[];
  queueIndex: number;
  favorite: boolean;
  /**
   * Live buffering overlay data for the current stream, published by the
   * module info provider that claimed the URL.
   */
  streamInfo?: { info: StreamInfo | null; error?: string };
  /** Module-provided card shown between the click and player mount. */
  preparing?: StreamInfo | null;
  /** Offer to continue a partially watched VOD. */
  resumeOffer?: { position: number; duration: number };
}

export const initialPlayerState: PlayerSnapshot = {
  open: false,
  status: 'idle',
  currentTime: 0,
  duration: 0,
  live: false,
  controls: false,
  channelList: false,
  channelSelection: 0,
  info: false,
  audioTracks: [],
  audioIndex: 0,
  subtitleTracks: [],
  subtitleIndex: -1,
  levels: [],
  levelIndex: -1,
  buffered: 0,
  width: 0,
  height: 0,
  videoCodec: undefined,
  audioCodec: undefined,
  decode: undefined,
  sysInfo: undefined,
  queue: [],
  queueIndex: -1,
  favorite: false,
  streamInfo: undefined,
  preparing: undefined,
  resumeOffer: undefined,
};

export const player = signal<PlayerSnapshot>({ ...initialPlayerState });
export const playerOpen = computed(() => player.value.open);

export function patchPlayer(patch: Partial<PlayerSnapshot>): void {
  player.value = { ...player.value, ...patch };
}
