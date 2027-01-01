import { computed, signal } from '@preact/signals';
import type { MediaItem, PlaybackListContext } from '../data/models';
import type { StreamInfo } from '../modules/types';

export interface PlaybackIntentSnapshot {
  sourceId: string;
  itemId: string;
  url: string;
  name?: string;
  group?: string;
  logo?: string;
  kind?: MediaItem['kind'];
  startAt: number;
  list?: PlaybackListContext;
}

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'error';

export type VideoAspectMode = 'contain' | 'zoom' | 'cover' | 'fill' | '4:3';
export const VIDEO_ASPECT_MODES: readonly VideoAspectMode[] = ['contain', 'zoom', 'cover', 'fill', '4:3'];

export interface SkipOffer {
  kind: 'intro' | 'recap' | 'preview' | 'recap_intro';
  startSec: number;
  endSec: number;
  remainingSec: number;
  /** 0..1 progress of the auto-skip Cancel button fill. */
  progress: number;
}

export interface NextEpisodeOffer {
  nextIndex: number;
  title: string;
  remainingSec: number;
  /** 0..1 progress of the auto-advance Cancel button fill. */
  progress: number;
}

export interface PlayerChapter {
  startSec: number;
  endSec?: number;
  title: string;
}

export interface PlayerTrack {
  id: number | string;
  name: string;
  lang?: string;
  detail?: string;
  channels?: number;
  codec?: string;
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
  /** Currently active external subtitle text rendered over video. */
  subtitleText?: string;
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
  /** System CPU load, temperature and memory usage from the local phone service. */
  sysInfo?: {
    load1: number | null;
    cpuTempC: number | null;
    memTotalMb?: number | null;
    memUsedMb?: number | null;
    memFreeMb?: number | null;
    appRssMb?: number | null;
    svcRssMb?: number | null;
  };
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
  /** Active video aspect ratio / zoom mode. */
  aspectMode: VideoAspectMode;
  /** Floating prompt offering to play the next episode near the end of playback. */
  nextEpisodeOffer?: NextEpisodeOffer;
  /** Floating prompt offering to skip an active intro or recap segment. */
  skipOffer?: SkipOffer;
  /** Embedded container chapters (MKV) for timeline ticks and quick scene jumping. */
  chapters: PlayerChapter[];
  /** Whether the chapters side drawer is currently open. */
  chaptersOpen: boolean;
  /** Highlighted row index inside the chapters drawer. */
  chapterSelection: number;
  /** True when a local UI overlay inside PlayerLayer (e.g. subtitle settings) is open. */
  uiOverlayOpen: boolean;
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
  subtitleText: '',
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
  aspectMode: 'contain',
  nextEpisodeOffer: undefined,
  skipOffer: undefined,
  chapters: [],
  chaptersOpen: false,
  chapterSelection: 0,
  uiOverlayOpen: false,
};

export const player = signal<PlayerSnapshot>({ ...initialPlayerState });
export const playerOpen = computed(() => player.value.open);

let preparingCancelHandler: (() => void) | null = null;

export function setPreparingCancel(handler: (() => void) | null): void {
  preparingCancelHandler = handler;
}

export function cancelPreparing(): boolean {
  const handler = preparingCancelHandler;
  preparingCancelHandler = null;
  pendingIntentSnapshot = null;
  patchPlayer({ preparing: undefined });
  if (handler) {
    try {
      handler();
    } catch {
      /* ignore */
    }
    return true;
  }
  return false;
}

export function patchPlayer(patch: Partial<PlayerSnapshot>): void {
  player.value = { ...player.value, ...patch };
}

let pendingIntentSnapshot: { at: number; value: PlaybackIntentSnapshot } | null = null;
const PENDING_INTENT_TTL_MS = 300_000;

export function setPendingPlaybackIntent(intent: PlaybackIntentSnapshot | null): void {
  pendingIntentSnapshot = intent ? { at: Date.now(), value: intent } : null;
}

export function peekPendingPlaybackIntent(): PlaybackIntentSnapshot | null {
  if (!pendingIntentSnapshot || Date.now() - pendingIntentSnapshot.at > PENDING_INTENT_TTL_MS) {
    return null;
  }
  return pendingIntentSnapshot.value;
}
