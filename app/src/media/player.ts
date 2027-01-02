import Hls from 'hls.js';
import type { ErrorData } from 'hls.js';
import type { ExternalSubtitle, MediaItem, PlaybackListContext } from '../data/models';
import {
  cleanCueText,
  decodeSubtitleBytes,
  fetchSubtitleBuffer,
  findActiveSubtitleText,
  parseSubtitles,
  type SubtitleCue,
} from './subtitles';
import { logger } from '../core/logger';
import { settings } from '../core/settings';
import { platformInfo } from '../core/platform';
import { launchWebosExternalPlayer, openWebosPlayerPicker } from '../core/external-players';
import { isHlsUrl } from '../core/utils';
import { describeFetchError, fetchText } from '../data/fetch';
import { emitModuleEvent } from '../modules/events';
import { providerForUrl } from '../modules/registry';
import type { StreamInfo } from '../modules/types';
import { startPhoneServer } from '../core/phone-service';
import { isFavorite, toggleFavorite } from '../store/favorites';
import { getSource } from '../store/sources';
import {
  findResumeFromSeriesProgress,
  findResumeHistoryEntry,
  flushHistoryPersist,
  history,
  markEntryWatched,
  recordPlay,
  seriesProgress,
  updatePosition,
} from '../store/history';
import { hasDialog, toast } from '../store/ui';
import { lang, t } from '../core/i18n';
import { describeCodecs } from './codecs';
import { isProbeableStreamUrl, probeTorrentStream } from './codec-probe';
import {
  MkvSubtitleReader,
  humanizeTrackName,
  langDisplayName,
  type MkvAudioTrackInfo,
  type MkvContainerInfo,
  type MkvSubtitleTrackInfo,
} from './mkv-subtitles';
import { MseTorrentFeeder, isMseStreamableUrl, isSeedpipeStreamUrl } from './mse-torrent';
import {
  VIDEO_ASPECT_MODES,
  initialPlayerState,
  patchPlayer,
  peekPendingPlaybackIntent,
  player,
  setPendingPlaybackIntent,
  setPreparingCancel,
  type NextEpisodeOffer,
  type PlaybackIntentSnapshot,
  type PlayerChapter,
  type PlayerLevel,
  type PlayerTrack,
  type SkipOffer,
  type VideoAspectMode,
} from './player-state';
import {
  extractSkipSegmentsFromChapters,
  fetchRemoteSkipSegments,
  mergeSkipSegments,
  parseSeasonEpisodeFromName,
  resolveCreditsTriggerSec,
  resolveEffectivePreviewEnabled,
  resolveOpeningCountdownSec,
  resolveSkipWindows,
  type SkipSegment,
} from './skip-segments';
import {
  buildSeriesSkipKey,
  isValidManualSkipRange,
  loadManualSkipRanges,
  type ManualSeriesSkipRanges,
  type ManualSkipRange,
} from './series-skip-prefs';
import {
  buildSeriesTrackKey,
  loadSeriesTrackPref,
  matchAudioTrackIndex,
  matchSubtitleTrackIndex,
  saveSeriesTrackPref,
  stripTrackPrefix,
} from './series-track-prefs';

const HIDE_DELAY = 3500;
const NEXT_EPISODE_LEAD_SEC = 35;
const NEXT_EPISODE_MIN_DURATION_SEC = 180;
/** A URL handler may spend seconds resolving a torrent; keep the pending
 *  intent only for this long so a stale one cannot tilt an unrelated open. */
const INTENT_TTL = 300_000;
const GENERIC_TITLE_RE = /^(torrent|торрент|смотреть|watch|file|файл|stream|поток|video|видео)$/i;

const EPISODE_S_E_RE = /(?:^|[^a-zа-яё0-9])s(\d{1,3})\s*[._x-]?\s*e(\d{1,4})(?:[^a-zа-яё0-9]|$)/i;
const EPISODE_RU_RE = /(\d{1,3})\s*сезон[^\d]{0,12}(\d{1,4})\s*сер/i;
const EPISODE_NUM_RE =
  /(?:^|[^a-zа-яё0-9])(?:(?:e|ep|episode)\s*\.?\s*(\d{1,4})|(\d{1,4})\s*(?:серия|сер\.?|ep|episode))(?:[^a-zа-яё0-9]|$)/i;

export function parseEpisodeOrderKey(name: string | undefined): number | null {
  if (!name) return null;
  const se = name.match(EPISODE_S_E_RE);
  if (se) return Number(se[1]) * 10000 + Number(se[2]);
  const ru = name.match(EPISODE_RU_RE);
  if (ru) return Number(ru[1]) * 10000 + Number(ru[2]);
  const ep = name.match(EPISODE_NUM_RE);
  if (ep) return Number(ep[1] || ep[2]);
  return null;
}

/**
 * Computes the next queue index for VOD auto-advance on `ended`.
 * Normally advances forward (`currentIndex + 1`). When the queue is ordered
 * newest-first (e.g. "10 серия, 9 серия, ..., 1 серия"), advances toward the
 * higher episode number (`currentIndex - 1`) and stops after the latest one.
 */
export function resolveNextAutoIndex(queue: readonly MediaItem[], currentIndex: number): number | null {
  if (!queue.length || currentIndex < 0 || currentIndex >= queue.length) return null;
  const curKey = parseEpisodeOrderKey(queue[currentIndex]?.name);
  if (curKey != null) {
    const prevKey = currentIndex > 0 ? parseEpisodeOrderKey(queue[currentIndex - 1]?.name) : null;
    const nextKey = currentIndex < queue.length - 1 ? parseEpisodeOrderKey(queue[currentIndex + 1]?.name) : null;
    const isDescending =
      (nextKey != null && nextKey < curKey) ||
      (prevKey != null && prevKey > curKey);
    if (isDescending) {
      return currentIndex > 0 ? currentIndex - 1 : null;
    }
  }
  return currentIndex < queue.length - 1 ? currentIndex + 1 : null;
}

/**
 * What the user actually chose before a module URL handler took over. A
 * TorrServe handler rewrites the catalog item into a stream URL with a new id,
 * so the player cannot find the history entry from the rewritten item alone.
 */
export interface PlaybackIntent {
  sourceId: string;
  itemId: string;
  url: string;
  name?: string;
  group?: string;
  logo?: string;
  kind?: MediaItem['kind'];
  startAt: number;
  /** Release/file-list page the item was picked from. */
  list?: PlaybackListContext;
}

/**
 * Some TV firmwares stub `decodingInfo()` and answer `powerEfficient: false`
 * for everything (even 480p AVC, which is hardware everywhere). A 480p AVC
 * baseline answers `false` → the API is a stub and its hint must not be used.
 */
let mediaCapsProbe: Promise<boolean> | null = null;
function mediaCapabilitiesHonest(): Promise<boolean> {
  if (mediaCapsProbe) return mediaCapsProbe;
  mediaCapsProbe = (async () => {
    try {
      const mc = navigator.mediaCapabilities;
      if (!mc || typeof mc.decodingInfo !== 'function') return false;
      const info = await mc.decodingInfo({
        type: 'file',
        video: {
          contentType: 'video/mp4; codecs="avc1.42E01E"',
          width: 640,
          height: 480,
          bitrate: 1_000_000,
          framerate: 25,
        },
      });
      return info.powerEfficient === true;
    } catch {
      return false;
    }
  })();
  return mediaCapsProbe;
}

interface AndroidPlayerHost {
  nativePlayerPlay?: (
    url: string,
    startAtSec: number,
    headersJson: string,
    subtitlesJson: string,
    startPaused: boolean,
  ) => void;
  nativePlayerPause?: () => void;
  nativePlayerResume?: () => void;
  nativePlayerSeek?: (sec: number) => void;
  nativePlayerSetRate?: (rate: number) => void;
  nativePlayerSelectAudio?: (index: number) => void;
  nativePlayerSelectSubtitle?: (index: number) => void;
  nativePlayerSelectQuality?: (index: number) => void;
  nativePlayerStop?: () => void;
  openExternalPlayer?: (url: string, title: string) => boolean;
}

interface AndroidPlayerTrackPayload {
  id: number;
  name: string;
  lang?: string;
  detail?: string;
}

interface AndroidPlayerLevelPayload {
  index: number;
  label: string;
  bitrate?: number;
}

interface AndroidPlayerEvent {
  type: 'state' | 'time' | 'tracks' | 'error';
  state?: 'buffering' | 'playing' | 'paused' | 'ended';
  currentTime?: number;
  duration?: number;
  buffered?: number;
  live?: boolean;
  audioTracks?: AndroidPlayerTrackPayload[];
  audioIndex?: number;
  subtitleTracks?: AndroidPlayerTrackPayload[];
  subtitleIndex?: number;
  levels?: AndroidPlayerLevelPayload[];
  levelIndex?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoCodec?: string;
  audioCodec?: string;
  decoderMode?: 'hw' | 'sw' | 'unknown';
  code?: string;
  message?: string;
}

interface SubtitleEntry {
  kind: 'hls' | 'native' | 'external' | 'mkv' | 'android';
  nativeIdx?: number;
  external?: ExternalSubtitle;
  mkvTrack?: MkvSubtitleTrackInfo;
}

function getAndroidHost(): AndroidPlayerHost | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { AndroidHost?: AndroidPlayerHost }).AndroidHost;
}

export function activeChapterIndex(chapters: readonly PlayerChapter[], currentTime: number): number {
  if (!chapters.length) return -1;
  let active = 0;
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].startSec <= currentTime + 0.5) active = i;
    else break;
  }
  return active;
}

export class PlayerController {
  private video: HTMLVideoElement | null = null;
  private hls: Hls | null = null;
  private mseFeeder: MseTorrentFeeder | null = null;
  private queue: MediaItem[] = [];
  private index = -1;
  private sourceId = '';
  private item: MediaItem | null = null;
  private historyKey = '';
  private generation = 0;
  private attempts = 0;
  private altIndex = 0;
  private engineOverride: 'native' | 'hlsjs' | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | undefined;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  private watchdogEngine: 'native' | 'hlsjs' = 'native';
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private stallTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setInterval> | undefined;
  private streamInfoTimer: ReturnType<typeof setInterval> | undefined;
  private streamInfoController: AbortController | null = null;
  private lastSaved = 0;
  private resumeAt = 0;
  private promptingResume = false;
  private intent: PlaybackIntent | null = null;
  private intentAt = 0;
  private historyIntent: { itemId: string; list?: PlaybackListContext; index: number } | null = null;
  private favIntent: { item: MediaItem; list?: PlaybackListContext; index: number } | null = null;
  private seriesContext: PlaybackListContext | null = null;
  private pendingSeek: number | null = null;
  private lastSeekTarget: number | null = null;
  private seekAppliedAt = 0;
  private seekTimer: ReturnType<typeof setTimeout> | undefined;
  private ignoreNativeError = false;
  private pendingOpen = false;
  private recoveries = 0;
  private controlsPinned = false;
  /** HW/SW decode estimate for the info overlay. */
  private decodeTimer: ReturnType<typeof setInterval> | undefined;
  private decodeHint: 'hw' | 'sw' | null = null;
  private vfcMode: 'hw' | 'sw' | null = null;
  private vfcBusy = false;
  private vfcUnsupported = false;
  private vfcFallbackTimer: ReturnType<typeof setTimeout> | undefined;
  private lastDecodeKey = '';
  /** CPU load/temperature poller (local phone service). */
  private sysInfoTimer: ReturnType<typeof setInterval> | undefined;
  private sysServer: { port: number; token: string; ips: string[] } | null = null;
  private currentStreamUrl = '';
  private codecProbed = false;
  private codecProbeAttempts = 0;
  private codecProbeController: AbortController | null = null;
  private codecProbeDelayTimer: ReturnType<typeof setTimeout> | undefined;
  private mkvInfo: MkvContainerInfo | null = null;
  private mkvSubReader: MkvSubtitleReader | null = null;
  private activeTextTrack: TextTrack | null = null;
  private subtitleEntries: SubtitleEntry[] = [];
  private externalCues: SubtitleCue[] = [];
  private subtitleAbort: AbortController | null = null;
  private audioPrefApplied = false;
  private audioPrefAppliedWithMkv = false;
  private subPrefApplied = false;
  private nextEpisodeDismissed = false;
  private mkvSkipSegments: SkipSegment[] = [];
  private remoteSkipSegments: SkipSegment[] = [];
  private skipSegments: SkipSegment[] = [];
  private dismissedSkipKeys = new Set<string>();
  private dismissedSkipRanges: Array<{ startSec: number; endSec: number }> = [];
  private openingAutoSkipSuppressedByRewind = false;
  private previewTestOverride = false;
  private introEditorOpen = false;
  private currentSeason = 0;
  private currentEpisode = 0;
  private seriesSkipKey: string | null = null;
  private skipFetchController: AbortController | null = null;
  private offerCountdownTimer: ReturnType<typeof setInterval> | undefined;
  private offerCountdownKind: 'skip' | 'next' | null = null;
  private offerCountdownKey = '';
  private offerCountdownTotalMs = 6_000;
  private offerCountdownElapsedMs = 0;
  private offerCountdownLastTick = 0;
  private lastSubtitleText = '';
  private bufferingMediaPos: number | null = null;
  private lastStreamInfo: StreamInfo | null = null;
  private waitingDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  private playbackWatchTimer: ReturnType<typeof setInterval> | undefined;
  private hasAdvancedInPlay = false;
  private lastPlayCheckPos: number | null = null;
  private lastPlayCheckAt = 0;
  private freezeDetectedAtPos: number | null = null;
  private androidActive = false;
  private androidPaused = false;
  private androidCurrentTime = 0;
  private androidDuration = 0;
  private androidBuffered = 0;

  private onTrackListChanged = (): void => {
    this.syncAllTracks();
  };

  private onCanPlay = (): void => {
    this.syncAllTracks();
    const video = this.video;
    if (
      video &&
      player.value.open &&
      !this.ignoreNativeError &&
      !this.promptingResume &&
      player.value.status === 'buffering' &&
      !video.paused &&
      !video.seeking &&
      video.readyState >= 3 &&
      (this.freezeDetectedAtPos == null || Math.abs((video.currentTime || 0) - this.freezeDetectedAtPos) > 0.15)
    ) {
      this.onPlaying();
    }
  };

  private onSeeked = (): void => {
    const video = this.video;
    if (!video || !player.value.open || this.ignoreNativeError || this.promptingResume) return;
    if (
      player.value.status === 'buffering' &&
      !video.paused &&
      !video.seeking &&
      video.readyState >= 3 &&
      (this.freezeDetectedAtPos == null || Math.abs((video.currentTime || 0) - this.freezeDetectedAtPos) > 0.15)
    ) {
      this.onPlaying();
    }
  };

  attach(video: HTMLVideoElement): void {
    this.video = video;
    video.addEventListener('loadedmetadata', this.onLoadedMetadata);
    video.addEventListener('canplay', this.onCanPlay);
    video.addEventListener('seeked', this.onSeeked);
    video.addEventListener('timeupdate', this.onTimeUpdate);
    video.addEventListener('playing', this.onPlaying);
    video.addEventListener('pause', this.onPause);
    video.addEventListener('waiting', this.onWaiting);
    video.addEventListener('progress', this.onProgress);
    video.addEventListener('ended', this.onEnded);
    video.addEventListener('error', this.onNativeError);
    try {
      const tt = video.textTracks as EventTarget | undefined;
      tt?.addEventListener?.('addtrack', this.onTrackListChanged);
      tt?.addEventListener?.('removetrack', this.onTrackListChanged);
      tt?.addEventListener?.('change', this.onTrackListChanged);
    } catch {
      /* ignore */
    }
    try {
      const at = (video as HTMLVideoElement & { audioTracks?: EventTarget }).audioTracks;
      at?.addEventListener?.('addtrack', this.onTrackListChanged);
      at?.addEventListener?.('removetrack', this.onTrackListChanged);
      at?.addEventListener?.('change', this.onTrackListChanged);
    } catch {
      /* ignore */
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('beforeunload', this.onPageHide);
    }
    if (this.pendingOpen) {
      this.pendingOpen = false;
      void this.loadCurrent();
      return;
    }
    // Re-attach after a detach (player layer remounted, e.g. the gate-lock
    // screen closed): the player state is still open but the detached video
    // element lost its source — restart playback instead of leaving a zombie.
    if (player.value.open && !video.src) {
      void this.loadCurrent();
    }
  }

  detach(): void {
    const video = this.video;
    if (video) {
      video.removeEventListener('loadedmetadata', this.onLoadedMetadata);
      video.removeEventListener('canplay', this.onCanPlay);
      video.removeEventListener('seeked', this.onSeeked);
      video.removeEventListener('timeupdate', this.onTimeUpdate);
      video.removeEventListener('playing', this.onPlaying);
      video.removeEventListener('pause', this.onPause);
      video.removeEventListener('waiting', this.onWaiting);
      video.removeEventListener('progress', this.onProgress);
      video.removeEventListener('ended', this.onEnded);
      video.removeEventListener('error', this.onNativeError);
      try {
        const tt = video.textTracks as EventTarget | undefined;
        tt?.removeEventListener?.('addtrack', this.onTrackListChanged);
        tt?.removeEventListener?.('removetrack', this.onTrackListChanged);
        tt?.removeEventListener?.('change', this.onTrackListChanged);
      } catch {
        /* ignore */
      }
      try {
        const at = (video as HTMLVideoElement & { audioTracks?: EventTarget }).audioTracks;
        at?.removeEventListener?.('addtrack', this.onTrackListChanged);
        at?.removeEventListener?.('removetrack', this.onTrackListChanged);
        at?.removeEventListener?.('change', this.onTrackListChanged);
      } catch {
        /* ignore */
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pagehide', this.onPageHide);
    window.removeEventListener('beforeunload', this.onPageHide);
      }
      const hadSrc = video.hasAttribute('src') || Boolean(video.src);
      if (hadSrc) {
        try {
          video.pause();
          video.removeAttribute('src');
          this.scheduleVideoReset(video, this.generation);
        } catch {
          /* ignore */
        }
      }
    }
    this.video = null;
    this.teardownEngine(true);
    // The element is gone: polling streamInfo and the save interval have
    // nothing to update, so stop them or the timers keep the controller
    // (and the UI state it patches) alive as a zombie.
    this.clearTimers();
    this.lastStreamInfo = null;
    this.stopStreamInfo();
  }

  /**
   * Remembers the user's choice for the next `open()`. Module URL handlers
   * (torrent streams) rewrite the item and open the player themselves, so the
   * resume position and the release/page context must travel separately.
   */
  setIntent(intent: PlaybackIntent): void {
    this.intent = intent;
    this.intentAt = Date.now();
    setPendingPlaybackIntent(intent);
  }

  peekIntent(): PlaybackIntent | null {
    if (!this.intent || Date.now() - this.intentAt > INTENT_TTL) return peekPendingPlaybackIntent();
    return this.intent;
  }

  private takeIntent(sourceId: string): PlaybackIntent | undefined {
    const intent = this.intent;
    this.intent = null;
    setPendingPlaybackIntent(null);
    if (!intent || Date.now() - this.intentAt > INTENT_TTL) return undefined;
    // Handlers normally pass the source id through; an empty one is trusted.
    if (sourceId && intent.sourceId && sourceId !== intent.sourceId) return undefined;
    return intent;
  }

  private resolveStreamUrl(rawUrl: string): string {
    const udpxy = settings.value.udpxyUrl?.trim();
    const udpMatch = udpxy ? rawUrl.match(/^(udp|rtp):\/\/@?([^/?#\s]+)(.*)$/i) : null;
    return udpMatch
      ? `${/^https?:\/\//i.test(udpxy) ? udpxy : `http://${udpxy}`}/${udpMatch[1].toLowerCase()}/${udpMatch[2]}${udpMatch[3] || ''}`
      : rawUrl;
  }

  private async dispatchWebosExternal(
    appId: string,
    appName: string,
    url: string,
    item: MediaItem,
    positionSec = 0,
  ): Promise<boolean> {
    toast(t('player.externalLaunching', { name: appName }), 'info', 2500);
    const res = await launchWebosExternalPlayer(appId, {
      url,
      title: item.name,
      poster: item.logo,
      positionSec,
    });
    if (!res.launched) {
      toast(t('player.externalFailed', { name: appName }), 'error', 3000);
      return false;
    }
    if (res.mode === 'kodi' && res.rpcOk === false) {
      toast(t('player.externalKodiHint'), 'info', 6000);
    }
    return true;
  }

  private recordExternalLaunch(
    queue: MediaItem[],
    index: number,
    sourceId: string,
    initialRaw: MediaItem,
    intent: PlaybackIntentSnapshot | null,
    startPos: number,
  ): void {
    const historySourceId = initialRaw.sourceId || sourceId || intent?.sourceId || '';
    const poster = initialRaw.logo || intent?.list?.poster || intent?.logo;
    const rawIntentTitle = intent?.list?.seriesTitle || intent?.list?.pageTitle || intent?.name;
    const cleanIntentTitle =
      rawIntentTitle && !GENERIC_TITLE_RE.test(rawIntentTitle.trim()) ? rawIntentTitle.trim() : undefined;
    const cleanGroup =
      initialRaw.group && !GENERIC_TITLE_RE.test(initialRaw.group.trim()) ? initialRaw.group : undefined;
    const enrichedItem: MediaItem = {
      ...initialRaw,
      logo: poster,
      group: cleanGroup || cleanIntentTitle || initialRaw.group,
    };
    const listCtx: PlaybackListContext | undefined = intent?.list
      ? {
          ...intent.list,
          itemId: intent.itemId || initialRaw.id,
          index,
          poster: intent.list.poster || poster,
          seriesTitle: intent.list.seriesTitle || cleanIntentTitle,
          totalEpisodes:
            Math.max(intent.list.totalEpisodes || 0, queue.length > 1 ? queue.length : 0) || undefined,
        }
      : undefined;
    const entry = recordPlay(historySourceId, enrichedItem, {
      itemId: intent?.itemId,
      list: listCtx,
    });
    // External webOS players do not report progress back to sergPlayer, so
    // record a minimal position so standalone movies show up in «Вы смотрели»
    // and newly opened series episodes clear their "new episode" badge.
    if (entry.kind !== 'live' && entry.kind !== 'page' && entry.position <= 5) {
      updatePosition(entry.key, Math.max(startPos, 6), entry.duration || 0, true);
    }
  }

  open(queue: MediaItem[], index: number, sourceId: string, sourceName: string, startAt = 0, forceBuiltin = false): void {
    setPreparingCancel(null);
    patchPlayer({ preparing: undefined });
    this.seriesContext = null;
    const intent = this.takeIntent(sourceId);
    const initialRaw = queue[index];
    if (!initialRaw) {
      logger.warn('player', 'Пустая очередь воспроизведения');
      return;
    }
    if (!forceBuiltin && platformInfo().isWebOS && settings.value.externalPlayerId && initialRaw.url) {
      const targetUrl = this.resolveStreamUrl(initialRaw.url);
      const historySourceId = sourceId || intent?.sourceId || '';
      const wantedId = intent?.itemId || initialRaw.id;
      const savedEntry = findResumeHistoryEntry(history.value, {
        sourceId: historySourceId,
        wantedId,
        itemId: initialRaw.id,
        url: initialRaw.url,
        intentUrl: intent?.url,
        pageUrl: intent?.list?.pageUrl,
        cardId: intent?.list?.cardId,
        kpId: intent?.list?.kpId,
        name: intent?.name || initialRaw.name,
      });
      const startPos = Math.max(startAt, intent?.startAt ?? 0, savedEntry?.position ?? 0);
      const configured = settings.value.externalPlayerId;
      if (configured === 'ask') {
        void openWebosPlayerPicker({
          title: t('player.externalChooseTitle'),
          selectedId: '__builtin__',
          includeBuiltin: true,
          onSelect: (choice) => {
            if (choice.id === '__builtin__') {
              this.open(queue, index, sourceId, sourceName, startAt, true);
              return;
            }
            this.recordExternalLaunch(queue, index, sourceId, initialRaw, intent ?? null, startPos);
            void this.dispatchWebosExternal(choice.id, choice.title, targetUrl, initialRaw, startPos);
          },
        });
        return;
      }
      this.recordExternalLaunch(queue, index, sourceId, initialRaw, intent ?? null, startPos);
      const appName = settings.value.externalPlayerName || configured;
      void this.dispatchWebosExternal(configured, appName, targetUrl, initialRaw, startPos).then((ok) => {
        if (!ok) this.open(queue, index, sourceId, sourceName, startAt, true);
      });
      return;
    }
    const intentPoster = intent?.list?.poster || intent?.logo;
    const rawIntentTitle = intent?.list?.seriesTitle || intent?.list?.pageTitle || intent?.name;
    const intentTitle = rawIntentTitle && !GENERIC_TITLE_RE.test(rawIntentTitle.trim()) ? rawIntentTitle.trim() : undefined;
    let list = (intentPoster || intentTitle)
      ? queue.map((entry) => {
          const cleanGroup = entry.group && !GENERIC_TITLE_RE.test(entry.group.trim()) ? entry.group : undefined;
          return {
            ...entry,
            logo: entry.logo || intentPoster,
            group: cleanGroup || intentTitle || entry.group,
          };
        })
      : queue;
    let chosen = index;
    const initial = list[chosen];
    if (initial.kind === 'live') {
      const live = list.filter((item) => item.kind === 'live');
      const liveIndex = live.findIndex((item) => item.id === initial.id && item.url === initial.url);
      if (live.length && liveIndex >= 0) {
        list = live;
        chosen = liveIndex;
      }
    }
    if (intent?.list) {
      this.seriesContext = {
        ...intent.list,
        seriesTitle:
          (intent.list.seriesTitle && !GENERIC_TITLE_RE.test(intent.list.seriesTitle.trim())
            ? intent.list.seriesTitle
            : intentTitle) || intent.list.seriesTitle,
        poster: intentPoster || intent.list.poster,
        totalEpisodes: Math.max(intent.list.totalEpisodes || 0, list.length > 1 ? list.length : 0) || undefined,
      };
    } else if (intent && (intentTitle || intentPoster || list.length > 1)) {
      this.seriesContext = {
        pageTitle: intentTitle,
        seriesTitle: intentTitle,
        poster: intentPoster,
        totalEpisodes: list.length > 1 ? list.length : undefined,
      };
    }
    this.queue = list;
    this.index = chosen;
    this.sourceId = sourceId;
    this.attempts = 0;
    this.altIndex = 0;
    this.recoveries = 0;
    this.engineOverride = null;
    this.controlsPinned = false;
    this.pendingSeek = null;
    this.lastSeekTarget = null;
    this.seekAppliedAt = 0;
    this.resumeAt = 0;
    this.audioPrefApplied = false;
    this.audioPrefAppliedWithMkv = false;
    this.subPrefApplied = false;
    this.nextEpisodeDismissed = false;
    this.resetSkipSegments();
    // The catalog identity (release-file id) wins over the rewritten stream
    // item, so a module-resolved URL still resumes the entry the user picked.
    const historySourceId = sourceId || intent?.sourceId || '';
    const wantedId = intent?.itemId || initial.id;
    const resumeQuery = {
      sourceId: historySourceId,
      wantedId,
      itemId: initial.id,
      url: initial.url,
      intentUrl: intent?.url,
      pageUrl: intent?.list?.pageUrl,
      cardId: intent?.list?.cardId,
      kpId: intent?.list?.kpId,
      seriesTitle: intent?.list?.seriesTitle || intent?.list?.pageTitle,
      name: intent?.name || initial.name,
    };
    const saved = findResumeHistoryEntry(history.value, resumeQuery);
    const seriesFallback =
      !saved || (saved.position ?? 0) <= 10
        ? findResumeFromSeriesProgress(seriesProgress.value, resumeQuery)
        : undefined;
    const savedDuration = saved?.duration || seriesFallback?.duration || 0;
    const offered = Math.max(startAt, intent?.startAt ?? 0, saved?.position ?? 0, seriesFallback?.position ?? 0);
    this.historyIntent = intent
      ? { itemId: intent.itemId, list: intent.list, index: chosen }
      : null;
    this.favIntent = intent
      ? {
          index: chosen,
          list: intent.list,
          item: {
            ...initial,
            id: intent.itemId || initial.id,
            url: intent.url || initial.url,
            name: intent.name || initial.name,
            group: intent.group ?? initial.group,
            logo: intent.logo ?? initial.logo,
            kind: intent.kind ?? initial.kind,
          },
        }
      : null;
    const favTarget = this.favoriteTargetFor(initial, chosen);
    const canResume =
      !initial.noHistory &&
      (initial.kind !== 'live' || savedDuration > 10) &&
      offered > 10 &&
      (!savedDuration || offered < savedDuration - 5);
    this.promptingResume = canResume;
    patchPlayer({
      open: true,
      status: 'loading',
      item: initial,
      sourceId,
      sourceName,
      live: initial.kind === 'live',
      controls: true,
      channelList: false,
      channelSelection: chosen,
      info: false,
      error: undefined,
      currentTime: 0,
      duration: 0,
      buffered: 0,
      width: 0,
      height: 0,
      videoCodec: undefined,
      audioCodec: undefined,
      queue: list,
      queueIndex: chosen,
      favorite: favTarget ? isFavorite(favTarget.sourceId, favTarget.item.id) : false,
      audioTracks: [],
      audioIndex: 0,
      subtitleTracks: [],
      subtitleIndex: -1,
      levels: [],
      levelIndex: -1,
      streamInfo: undefined,
      resumeOffer: canResume
        ? { position: offered, duration: savedDuration }
        : undefined,
      aspectMode: 'contain',
      nextEpisodeOffer: undefined,
      skipOffer: undefined,
      chapters: [],
      chaptersOpen: false,
      chapterSelection: 0,
    });
    this.item = null;
    this.historyKey = '';
    logger.info('player', `Открыт ${initial.name}`, { engine: settings.value.playerEngine, url: initial.url });
    emitModuleEvent('playback:start', { url: initial.url, sourceId: sourceId || undefined });
    if (this.video) void this.loadCurrent();
    else this.pendingOpen = true;
  }

  close(): void {
    const pendingPosition =
      this.pendingSeek ??
      (this.lastSeekTarget != null && Date.now() - this.seekAppliedAt < 3000
        ? this.lastSeekTarget
        : null);
    if (pendingPosition != null) this.commitSeek();
    this.savePosition(true, pendingPosition ?? undefined);
    flushHistoryPersist();
    this.historyKey = '';
    this.intent = null;
    this.historyIntent = null;
    this.favIntent = null;
    this.seriesContext = null;
    this.generation++;
    this.pendingOpen = false;
    this.promptingResume = false;
    this.teardownEngine(true);
    this.clearTimers();
    this.lastStreamInfo = null;
    this.stopStreamInfo();
    this.controlsPinned = false;
    this.currentStreamUrl = '';
    this.codecProbed = false;
    this.codecProbeAttempts = 0;
    this.audioPrefApplied = false;
    this.audioPrefAppliedWithMkv = false;
    this.subPrefApplied = false;
    this.nextEpisodeDismissed = false;
    this.resetSkipSegments();
    this.queue = [];
    this.index = -1;
    this.item = null;
    patchPlayer({
      ...initialPlayerState,
      open: false,
      item: undefined,
      sourceId: undefined,
      sourceName: undefined,
      engine: undefined,
      error: undefined,
      resumeOffer: undefined,
      aspectMode: 'contain',
      nextEpisodeOffer: undefined,
      skipOffer: undefined,
      chapters: [],
      chaptersOpen: false,
      chapterSelection: 0,
    });
    logger.info('player', 'Плеер закрыт');
  }

  togglePlay(): void {
    if (this.androidActive) {
      const host = getAndroidHost();
      if (!host) return;
      if (this.pendingSeek != null) this.commitSeek();
      if (this.androidPaused || player.value.status === 'paused') {
        this.androidPaused = false;
        host.nativePlayerResume?.();
        patchPlayer({ controls: true });
        this.scheduleHide();
      } else {
        this.androidPaused = true;
        host.nativePlayerPause?.();
        patchPlayer({ status: 'paused', controls: true });
        this.clearHideTimer();
      }
      return;
    }
    const video = this.video;
    if (!video) return;
    if (this.pendingSeek != null) this.commitSeek();
    if (video.paused) {
      void video.play().catch(() => {
        patchPlayer({ status: 'paused', controls: true });
      });
      patchPlayer({ controls: true });
      this.scheduleHide();
    } else {
      video.pause();
      patchPlayer({ status: 'paused', controls: true });
      this.clearHideTimer();
    }
  }

  chooseResume(continuePlayback: boolean): void {
    const offer = player.value.resumeOffer;
    if (!offer) return;
    const target = continuePlayback ? offer.position : 0;
    if (!continuePlayback && this.historyKey) {
      const dur = this.androidActive ? this.androidDuration : (this.video?.duration ?? 0);
      updatePosition(this.historyKey, 0, Number.isFinite(dur) ? dur : 0, true, true);
    }
    this.promptingResume = false;
    this.resumeAt = 0;
    patchPlayer({ resumeOffer: undefined, controls: true, currentTime: target });
    if (this.androidActive) {
      const host = getAndroidHost();
      if (target > 0) {
        this.lastSeekTarget = target;
        this.seekAppliedAt = Date.now();
        host?.nativePlayerSeek?.(target);
      }
      this.androidPaused = false;
      host?.nativePlayerResume?.();
      this.scheduleHide();
      return;
    }
    const video = this.video;
    if (!video) {
      if (target > 0) this.resumeAt = target;
      return;
    }
    if (Number.isFinite(video.duration) && video.duration > 0) {
      try {
        video.currentTime = Math.max(0, Math.min(video.duration - 0.5, target));
      } catch {
        /* ignore */
      }
    } else if (target > 0) {
      this.resumeAt = target;
    }
    void video.play().catch(() => patchPlayer({ status: 'paused', controls: true }));
  }

  seekBy(seconds: number): void {
    const dur = this.androidActive ? this.androidDuration : this.video?.duration ?? 0;
    const cur = this.androidActive ? this.androidCurrentTime : this.video?.currentTime ?? 0;
    if ((!this.androidActive && !this.video) || player.value.live || !Number.isFinite(dur) || dur <= 0) return;
    const base = this.pendingSeek ?? cur;
    const target = Math.max(0, Math.min(dur - 0.5, base + seconds));
    this.pendingSeek = target;
    this.lastSeekTarget = target;
    if (!this.introEditorOpen && target < cur - 1.5) {
      this.suppressOpeningSkipForRewind();
    }
    patchPlayer({ currentTime: target, controls: true });
    this.showControls();
    // Several remote presses should add up before the player starts buffering.
    // While the button is held only the slider moves; the actual seek is
    // committed on key-up (flushSeek). This timer is only a fallback for a
    // LOST key-up, so it must sit well above any realistic hold duration —
    // otherwise it fires mid-hold and starts buffering before the user
    // releases (the old 800 ms caused a seek+download at every pause in the
    // auto-repeat, buffering at positions the user was still seeking past).
    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => this.commitSeek(), this.androidActive ? 900 : 6000);
  }

  /** Commit a held seek immediately (called on key-up of the seek button). */
  flushSeek(): void {
    if (this.pendingSeek != null) this.commitSeek();
  }

  seekToRatio(ratio: number): void {
    const dur = this.androidActive ? this.androidDuration : this.video?.duration ?? 0;
    if ((!this.androidActive && !this.video) || player.value.live || !Number.isFinite(dur) || dur <= 0) return;
    this.cancelPendingSeek();
    const cur = this.androidActive ? this.androidCurrentTime : this.video?.currentTime ?? 0;
    const target = Math.max(0, Math.min(dur - 0.5, dur * ratio));
    if (!this.introEditorOpen && target < cur - 1.5) {
      this.suppressOpeningSkipForRewind();
    }
    this.lastSeekTarget = target;
    this.seekAppliedAt = Date.now();
    if (this.androidActive) {
      this.androidCurrentTime = target;
      patchPlayer({ currentTime: target });
      getAndroidHost()?.nativePlayerSeek?.(target);
      this.showControls();
      return;
    }
    if (this.video) {
      this.syncSeekBuffering(this.video, target);
      this.video.currentTime = target;
    }
    this.showControls();
  }

  private resetSkipSegments(): void {
    this.stopOfferCountdown();
    this.skipFetchController?.abort();
    this.skipFetchController = null;
    this.mkvSkipSegments = [];
    this.remoteSkipSegments = [];
    this.skipSegments = [];
    this.dismissedSkipKeys.clear();
    this.dismissedSkipRanges = [];
    this.openingAutoSkipSuppressedByRewind = false;
    this.previewTestOverride = false;
    this.introEditorOpen = false;
    this.currentSeason = 0;
    this.currentEpisode = 0;
    this.seriesSkipKey = null;
  }

  private suppressOpeningSkipForRewind(): void {
    this.openingAutoSkipSuppressedByRewind = true;
    if (this.offerCountdownKind === 'skip') this.stopOfferCountdown();
    if (player.value.skipOffer) {
      patchPlayer({ skipOffer: undefined });
    }
  }

  private detectIsAnime(item: MediaItem): boolean {
    const haystack = [
      item.group,
      item.description,
      player.value.sourceName,
      this.seriesContext?.pageTitle,
      this.seriesContext?.seriesTitle,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return /\banime\b|аниме|anilibria|anidub|shiki/i.test(haystack);
  }

  private getCurrentManualSkipRanges(): ManualSeriesSkipRanges {
    return loadManualSkipRanges(this.seriesSkipKey);
  }

  getIntroEditorContext(): {
    seriesKey: string | null;
    season: number;
    episode: number;
    manualRanges: ManualSeriesSkipRanges;
  } {
    return {
      seriesKey: this.seriesSkipKey,
      season: this.currentSeason,
      episode: this.currentEpisode,
      manualRanges: this.getCurrentManualSkipRanges(),
    };
  }

  setIntroEditorOpen(open: boolean): void {
    this.introEditorOpen = open;
    if (open) {
      if (this.offerCountdownKind === 'skip') this.stopOfferCountdown();
      this.clearHideTimer();
      patchPlayer({ uiOverlayOpen: true, controls: false, skipOffer: undefined });
    } else {
      patchPlayer({ uiOverlayOpen: false });
      this.rebuildSkipSegments();
    }
  }

  seekFromEditor(targetSec: number): void {
    const dur = this.androidActive ? this.androidDuration : this.video?.duration ?? 0;
    if ((!this.androidActive && !this.video) || player.value.live || !Number.isFinite(dur) || dur <= 0) return;
    this.cancelPendingSeek();
    const bounded = Math.max(0, Math.min(dur - 0.5, targetSec));
    this.lastSeekTarget = bounded;
    this.seekAppliedAt = Date.now();
    if (this.androidActive) {
      this.androidCurrentTime = bounded;
      patchPlayer({ currentTime: bounded });
      getAndroidHost()?.nativePlayerSeek?.(bounded);
      return;
    }
    const video = this.video;
    if (video) {
      try {
        video.currentTime = bounded;
      } catch {
        /* ignore */
      }
    }
    patchPlayer({ currentTime: bounded });
  }

  reloadManualSkipRanges(): void {
    this.rebuildSkipSegments();
  }

  runSkipTest(tab: 'intro' | 'preview', range: ManualSkipRange): void {
    this.introEditorOpen = false;
    this.openingAutoSkipSuppressedByRewind = false;
    this.dismissedSkipKeys.clear();
    this.dismissedSkipRanges = [];
    this.previewTestOverride = tab === 'preview';
    const startFrom = Math.max(0, range.startSec - 25);
    this.rebuildSkipSegments();
    patchPlayer({ uiOverlayOpen: false, controls: false, skipOffer: undefined });
    this.seekFromEditor(startFrom);
    if (this.androidActive) {
      this.androidPaused = false;
      getAndroidHost()?.nativePlayerResume?.();
      patchPlayer({ status: 'playing' });
    } else if (this.video) {
      void this.video.play().catch(() => patchPlayer({ status: 'paused' }));
    }
  }

  private isSkipWindowDismissed(win: { kind: string; startSec: number; endSec: number }): boolean {
    const key = `${win.kind}:${Math.round(win.startSec)}:${Math.round(win.endSec)}`;
    if (this.dismissedSkipKeys.has(key)) return true;
    for (const r of this.dismissedSkipRanges) {
      if (win.startSec <= r.endSec + 5 && win.endSec >= r.startSec - 5) return true;
    }
    return false;
  }

  private isTimeBuffered(video: HTMLVideoElement, targetSec: number): boolean {
    try {
      const buf = video.buffered;
      for (let i = 0; i < buf.length; i++) {
        if (buf.start(i) <= targetSec && targetSec <= buf.end(i) - 0.5) return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  private stopOfferCountdown(): void {
    if (this.offerCountdownTimer) clearInterval(this.offerCountdownTimer);
    this.offerCountdownTimer = undefined;
    this.offerCountdownKind = null;
    this.offerCountdownKey = '';
    this.offerCountdownElapsedMs = 0;
    this.offerCountdownLastTick = 0;
  }

  private startOfferCountdown(
    kind: 'skip' | 'next',
    key: string,
    maxWindowSec: number,
    overrideTotalSec?: number,
  ): { remainingSec: number; progress: number } {
    const cfgSec = overrideTotalSec != null && overrideTotalSec > 0
      ? Math.min(60, Math.round(overrideTotalSec))
      : Math.min(60, Number(settings.value.skipCountdownSec) || 6);
    const totalSec = Math.max(3, Math.min(cfgSec, Math.floor(Math.max(3, maxWindowSec))));
    const totalMs = totalSec * 1000;
    if (this.offerCountdownKind !== kind || this.offerCountdownKey !== key) {
      this.stopOfferCountdown();
      this.offerCountdownKind = kind;
      this.offerCountdownKey = key;
      this.offerCountdownTotalMs = totalMs;
      this.offerCountdownElapsedMs = 0;
      this.offerCountdownLastTick = Date.now();
      this.offerCountdownTimer = setInterval(() => this.tickOfferCountdown(), 200);
    }
    return {
      remainingSec: Math.max(0, Math.ceil((this.offerCountdownTotalMs - this.offerCountdownElapsedMs) / 1000)),
      progress: Math.min(1, this.offerCountdownElapsedMs / this.offerCountdownTotalMs),
    };
  }

  private tickOfferCountdown(): void {
    if (!player.value.open || !this.offerCountdownKind) {
      this.stopOfferCountdown();
      return;
    }
    const now = Date.now();
    const dt = Math.min(500, Math.max(0, now - this.offerCountdownLastTick));
    this.offerCountdownLastTick = now;

    // Freeze countdown while paused, buffering, or when an overlay/dialog is open.
    const activePlayback =
      player.value.status === 'playing' &&
      !player.value.resumeOffer &&
      !player.value.channelList &&
      !player.value.chaptersOpen &&
      !player.value.info &&
      !player.value.uiOverlayOpen &&
      !hasDialog();
    if (!activePlayback) return;

    this.offerCountdownElapsedMs += dt;
    const progress = Math.min(1, this.offerCountdownElapsedMs / this.offerCountdownTotalMs);
    const remainingSec = Math.max(0, Math.ceil((this.offerCountdownTotalMs - this.offerCountdownElapsedMs) / 1000));

    if (this.offerCountdownKind === 'next') {
      const offer = player.value.nextEpisodeOffer;
      if (!offer) {
        this.stopOfferCountdown();
        return;
      }
      if (this.offerCountdownElapsedMs >= this.offerCountdownTotalMs) {
        this.playNextEpisode();
        return;
      }
      patchPlayer({ nextEpisodeOffer: { ...offer, remainingSec, progress } });
    } else if (this.offerCountdownKind === 'skip') {
      const offer = player.value.skipOffer;
      if (!offer) {
        this.stopOfferCountdown();
        return;
      }
      if (this.offerCountdownElapsedMs >= this.offerCountdownTotalMs) {
        this.skipActiveSegment();
        return;
      }
      patchPlayer({ skipOffer: { ...offer, remainingSec, progress } });
    }
  }

  private rebuildSkipSegments(): void {
    const manual = this.getCurrentManualSkipRanges();
    this.skipSegments = mergeSkipSegments(this.mkvSkipSegments, this.remoteSkipSegments, manual.intro, manual.preview);
    if (!this.video || !player.value.open || player.value.live) return;
    const currentT = this.pendingSeek ?? (this.lastSeekTarget != null ? this.lastSeekTarget : this.video.currentTime || 0);
    const duration = Number.isFinite(this.video.duration) ? this.video.duration : 0;
    const nextEpPatch = this.computeNextEpisodePatch(currentT, duration);
    const effectiveHasNext = Boolean(
      nextEpPatch && 'nextEpisodeOffer' in nextEpPatch
        ? nextEpPatch.nextEpisodeOffer
        : player.value.nextEpisodeOffer,
    );
    const skipPatch = this.computeSkipOfferPatch(currentT, duration, effectiveHasNext);
    if (nextEpPatch || skipPatch) {
      patchPlayer({ ...(nextEpPatch || {}), ...(skipPatch || {}) });
    }
  }

  private startRemoteSkipLookup(item: MediaItem, generation: number): void {
    if (item.kind === 'live' || item.noHistory) return;
    const se = parseSeasonEpisodeFromName(item.name, this.queue.length);
    this.currentSeason = se?.season ?? 0;
    this.currentEpisode = se?.episode ?? 0;
    this.seriesSkipKey = buildSeriesSkipKey({
      live: false,
      imdbId: this.seriesContext?.imdbId,
      seriesContext: this.seriesContext,
      sourceId: item.sourceId || this.sourceId,
      queueLength: this.queue.length,
      item,
    });
    this.rebuildSkipSegments();

    if (!settings.value.skipIntroEnabled && !settings.value.skipPreviewEnabled && this.queue.length <= 1) return;
    const imdbId = this.seriesContext?.imdbId;
    const origTitle = item.origTitle;
    const fallbackTitle = this.seriesContext?.seriesTitle || item.group || item.name;
    const isAnime = this.detectIsAnime(item);
    if (!imdbId && !fallbackTitle && !origTitle) return;
    this.skipFetchController?.abort();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    this.skipFetchController = controller;
    const dur = this.androidActive ? this.androidDuration : this.video?.duration ?? 0;
    void fetchRemoteSkipSegments({
      imdbId,
      title: fallbackTitle,
      origTitle,
      year: item.year,
      isSeries: Boolean(se || this.queue.length > 1),
      isAnime,
      season: se?.season,
      episode: se?.episode,
      durationSec: Number.isFinite(dur) && dur > 60 ? dur : undefined,
      signal: controller?.signal,
    }).then((segments) => {
      if (this.skipFetchController === controller) this.skipFetchController = null;
      if (generation !== this.generation || !player.value.open || controller?.signal.aborted) return;
      if (segments.length) {
        logger.info(
          'player',
          `skip-segments (remote): ${segments
            .map((s) => `${s.kind}=${Math.round(s.startSec)}-${s.endSec != null ? Math.round(s.endSec) : 'end'}(${s.source})`)
            .join(', ')}`,
        );
        this.remoteSkipSegments = segments;
        this.rebuildSkipSegments();
      }
    });
  }

  /** Jumps directly to the end of the active intro/recap segment. */
  skipActiveSegment(): boolean {
    const offer = player.value.skipOffer;
    if (!offer || player.value.live) return false;
    const dur = this.androidActive ? this.androidDuration : this.video?.duration ?? 0;
    if ((!this.androidActive && !this.video) || !Number.isFinite(dur) || dur <= 0) return false;
    this.stopOfferCountdown();
    this.cancelPendingSeek();
    const target = Math.max(0, Math.min(dur - 1, offer.endSec));
    this.lastSeekTarget = target;
    this.seekAppliedAt = Date.now();
    this.dismissedSkipKeys.add(`${offer.kind}:${Math.round(offer.startSec)}:${Math.round(offer.endSec)}`);
    this.dismissedSkipRanges.push({ startSec: 0, endSec: Math.max(offer.endSec, target) + 3 });
    if (offer.kind === 'preview' || offer.kind === 'recap' || offer.kind === 'recap_intro') {
      this.previewTestOverride = false;
    }
    if (this.androidActive) {
      this.androidCurrentTime = target;
      patchPlayer({ currentTime: target, skipOffer: undefined });
      getAndroidHost()?.nativePlayerSeek?.(target);
      return true;
    }
    const video = this.video;
    const bufferedAtTarget = video ? this.isTimeBuffered(video, target) : true;
    this.bufferingMediaPos = null;
    if (!bufferedAtTarget) {
      patchPlayer({ currentTime: target, skipOffer: undefined, status: 'buffering' });
      if (!this.streamInfoTimer && this.item) this.startStreamInfo(this.item.url, this.generation);
      if (this.stallTimer) clearTimeout(this.stallTimer);
      this.stallTimer = setTimeout(() => {
        if (!player.value.open || player.value.status !== 'buffering') return;
        logger.warn('player', 'Буферизация превысила таймаут');
        this.handleFailure(t('player.stalled'));
      }, this.deadlineMs());
    } else {
      patchPlayer({ currentTime: target, skipOffer: undefined });
    }
    if (video) {
      try {
        video.currentTime = target;
      } catch {
        /* ignore */
      }
    }
    this.scheduleHide();
    return true;
  }

  dismissSkipOffer(): void {
    if (this.offerCountdownKind === 'skip') this.stopOfferCountdown();
    const offer = player.value.skipOffer;
    if (offer) {
      this.dismissedSkipKeys.add(`${offer.kind}:${Math.round(offer.startSec)}:${Math.round(offer.endSec)}`);
      this.dismissedSkipRanges.push({ startSec: offer.startSec, endSec: offer.endSec });
      if (offer.kind === 'preview' || offer.kind === 'recap' || offer.kind === 'recap_intro') {
        this.previewTestOverride = false;
      }
      patchPlayer({ skipOffer: undefined });
      this.scheduleHide();
    }
  }

  setAspectMode(mode: VideoAspectMode): VideoAspectMode {
    patchPlayer({ aspectMode: mode });
    this.scheduleHide();
    return mode;
  }

  cycleAspectMode(): VideoAspectMode {
    const current = player.value.aspectMode || 'contain';
    const idx = VIDEO_ASPECT_MODES.indexOf(current);
    const next = VIDEO_ASPECT_MODES[(idx + 1) % VIDEO_ASPECT_MODES.length];
    return this.setAspectMode(next);
  }

  dismissNextEpisode(): void {
    this.nextEpisodeDismissed = true;
    if (this.offerCountdownKind === 'next') this.stopOfferCountdown();
    if (player.value.nextEpisodeOffer) {
      patchPlayer({ nextEpisodeOffer: undefined });
      this.scheduleHide();
    }
  }

  playNextEpisode(): void {
    this.stopOfferCountdown();
    const offer = player.value.nextEpisodeOffer;
    const nextIndex = offer?.nextIndex ?? (!player.value.live ? resolveNextAutoIndex(this.queue, this.index) : null);
    if (nextIndex == null || nextIndex === this.index || nextIndex < 0 || nextIndex >= this.queue.length) {
      patchPlayer({ nextEpisodeOffer: undefined });
      return;
    }
    this.savePosition(true);
    markEntryWatched(this.historyKey);
    this.clearHideTimer();
    patchPlayer({ nextEpisodeOffer: undefined });
    this.zap(nextIndex - this.index);
  }

  private cancelPendingSeek(): void {
    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = undefined;
    this.pendingSeek = null;
  }

  private commitSeek(): void {
    const target = this.pendingSeek;
    this.cancelPendingSeek();
    const dur = this.androidActive ? this.androidDuration : this.video?.duration ?? 0;
    if (target == null || (!this.androidActive && !this.video) || player.value.live || !Number.isFinite(dur) || dur <= 0) {
      return;
    }
    const bounded = Math.max(0, Math.min(dur - 0.5, target));
    this.lastSeekTarget = bounded;
    this.seekAppliedAt = Date.now();
    if (this.androidActive) {
      this.androidCurrentTime = bounded;
      patchPlayer({ currentTime: bounded });
      getAndroidHost()?.nativePlayerSeek?.(bounded);
      return;
    }
    const video = this.video;
    if (!video) return;
    try {
      this.syncSeekBuffering(video, bounded);
      video.currentTime = bounded;
      patchPlayer({ currentTime: bounded });
    } catch {
      /* ignore */
    }
  }

  zap(delta: number): void {
    if (!this.queue.length) return;
    const next = Math.max(0, Math.min(this.queue.length - 1, this.index + delta));
    if (next === this.index) return;
    if (this.pendingSeek != null) this.commitSeek();
    this.savePosition(true);
    this.lastSeekTarget = null;
    this.seekAppliedAt = 0;
    this.item = null;
    this.lastStreamInfo = null;
    this.resumeAt = 0;
    this.promptingResume = false;
    this.historyIntent = null;
    this.favIntent = null;
    this.index = next;
    this.attempts = 0;
    this.altIndex = 0;
    this.recoveries = 0;
    this.audioPrefApplied = false;
    this.audioPrefAppliedWithMkv = false;
    this.subPrefApplied = false;
    this.nextEpisodeDismissed = false;
    this.resetSkipSegments();
    patchPlayer({
      queueIndex: next,
      channelSelection: next,
      status: 'loading',
      error: undefined,
      resumeOffer: undefined,
      nextEpisodeOffer: undefined,
      skipOffer: undefined,
      chapters: [],
      chaptersOpen: false,
      chapterSelection: 0,
    });
    emitModuleEvent('playback:start', { url: this.queue[next].url, sourceId: this.sourceId || undefined });
    void this.loadCurrent();
  }

  moveChannelSelection(delta: number): void {
    const total = this.queue.length;
    if (!total) return;
    const next = Math.max(0, Math.min(total - 1, player.value.channelSelection + delta));
    patchPlayer({ channelSelection: next });
  }

  confirmChannelSelection(): void {
    const selected = player.value.channelSelection;
    if (selected < 0 || selected >= this.queue.length) return;
    const delta = selected - this.index;
    if (delta !== 0) this.zap(delta);
    patchPlayer({ channelList: false });
  }

  toggleChannelList(): void {
    if (player.value.queue.length <= 1) return;
    const open = !player.value.channelList;
    patchPlayer({ channelList: open, chaptersOpen: false, channelSelection: this.index, info: false, controls: true });
    this.clearHideTimer();
  }

  toggleChapters(): void {
    if (player.value.chapters.length < 2) return;
    const open = !player.value.chaptersOpen;
    if (open) {
      const curIdx = Math.max(0, activeChapterIndex(player.value.chapters, player.value.currentTime));
      patchPlayer({ chaptersOpen: true, chapterSelection: curIdx, channelList: false, info: false, controls: true });
      this.clearHideTimer();
    } else {
      patchPlayer({ chaptersOpen: false });
      this.scheduleHide();
    }
  }

  moveChapterSelection(delta: number): void {
    const total = player.value.chapters.length;
    if (!total) return;
    const next = Math.max(0, Math.min(total - 1, player.value.chapterSelection + delta));
    patchPlayer({ chapterSelection: next });
  }

  seekToChapter(index: number): boolean {
    const chapters = player.value.chapters;
    if (index < 0 || index >= chapters.length) return false;
    const target = chapters[index].startSec;
    const dur = this.androidActive ? this.androidDuration : this.video?.duration ?? 0;
    const cur = this.androidActive ? this.androidCurrentTime : this.video?.currentTime ?? 0;
    this.cancelPendingSeek();
    const bounded = Number.isFinite(dur) && dur > 0 ? Math.max(0, Math.min(dur - 0.5, target)) : Math.max(0, target);
    if (!this.introEditorOpen && bounded < cur - 1.5) {
      this.suppressOpeningSkipForRewind();
    }
    this.lastSeekTarget = bounded;
    this.seekAppliedAt = Date.now();
    if (this.androidActive) {
      this.androidCurrentTime = bounded;
      patchPlayer({ currentTime: bounded, chaptersOpen: false, chapterSelection: index, controls: true });
      getAndroidHost()?.nativePlayerSeek?.(bounded);
      this.scheduleHide();
      return true;
    }
    if (this.video) {
      try {
        this.video.currentTime = bounded;
      } catch {
        /* ignore */
      }
    }
    patchPlayer({ currentTime: bounded, chaptersOpen: false, chapterSelection: index, controls: true });
    this.scheduleHide();
    return true;
  }

  confirmChapterSelection(): void {
    this.seekToChapter(player.value.chapterSelection);
  }

  toggleInfo(): void {
    const info = !player.value.info;
    patchPlayer({ info, channelList: false, chaptersOpen: false, controls: true });
    if (info) {
      this.startSysInfo();
      // Live torrent diagnostics (peers / MSE) in the info panel during playback.
      if (this.item && providerForUrl(this.item.url)) this.startStreamInfo(this.item.url, this.generation);
    } else {
      this.stopSysInfo();
      if (player.value.status === 'playing') this.stopStreamInfo();
    }
    // Opening the panel holds the controls; closing it hands them back to the
    // auto-hide timer so the bar does not stay on screen forever.
    this.scheduleHide();
  }

  closeOverlays(): boolean {
    if (player.value.channelList || player.value.info || player.value.chaptersOpen) {
      if (player.value.info) {
        this.stopSysInfo();
        if (player.value.status === 'playing') this.stopStreamInfo();
      }
      patchPlayer({ channelList: false, info: false, chaptersOpen: false });
      this.scheduleHide();
      return true;
    }
    if (player.value.nextEpisodeOffer) {
      this.dismissNextEpisode();
      return true;
    }
    if (player.value.skipOffer) {
      this.dismissSkipOffer();
      return true;
    }
    return false;
  }

  private favoriteTargetFor(activeItem: MediaItem | null | undefined, index: number): {
    sourceId: string;
    item: MediaItem;
    list?: PlaybackListContext;
  } | null {
    if (!activeItem) return null;
    const effectiveSourceId = activeItem.sourceId || this.sourceId;
    if (this.favIntent && this.favIntent.index === index) {
      return {
        sourceId: effectiveSourceId,
        item: this.favIntent.item,
        list: this.favIntent.list,
      };
    }
    return { sourceId: effectiveSourceId, item: activeItem };
  }

  toggleFavorite(): void {
    const target = this.favoriteTargetFor(this.item || player.value.item, this.index);
    if (!target) return;
    const source = getSource(target.sourceId);
    const added = toggleFavorite(target.sourceId, target.item.id, {
      item: target.item,
      source,
      sourceName: source?.name || player.value.sourceName || '',
      list: target.list,
    });
    patchPlayer({ favorite: added });
    toast(added ? t('toast.favAdded') : t('toast.favRemoved'), added ? 'success' : 'info', 1800);
  }

  retry(): void {
    this.attempts = 0;
    this.altIndex = 0;
    this.recoveries = 0;
    patchPlayer({ status: 'loading', error: undefined });
    void this.loadCurrent();
  }

  retryWithOtherEngine(): void {
    const current = player.value.engine || 'hlsjs';
    this.engineOverride = current === 'native' ? 'hlsjs' : 'native';
    this.retry();
  }

  openInExternalPlayer(): void {
    const url = this.currentStreamUrl || this.item?.url;
    if (!url) return;
    const host = getAndroidHost();
    if (typeof host?.openExternalPlayer === 'function') {
      if (this.androidActive) {
        this.androidPaused = true;
        host.nativePlayerPause?.();
        patchPlayer({ status: 'paused', controls: true });
        this.clearHideTimer();
      } else if (this.video && !this.video.paused) {
        this.video.pause();
      }
      const launched = host.openExternalPlayer(url, this.item?.name || 'sergPlayer');
      if (!launched) {
        toast(t('player.error'), 'error', 2200);
      }
      return;
    }
    if (platformInfo().isWebOS && this.item) {
      if (this.video && !this.video.paused) {
        this.video.pause();
      }
      this.savePosition(true);
      const item = this.item;
      const posSec = this.video?.currentTime || 0;
      void openWebosPlayerPicker({
        title: t('player.externalChooseTitle'),
        selectedId: settings.value.externalPlayerId && settings.value.externalPlayerId !== 'ask'
          ? settings.value.externalPlayerId
          : undefined,
        onSelect: (choice) => {
          void this.dispatchWebosExternal(choice.id, choice.title, url, item, posSec);
        },
      });
    }
  }

  setLevel(index: number): void {
    if (this.androidActive) {
      getAndroidHost()?.nativePlayerSelectQuality?.(index);
      patchPlayer({ levelIndex: index, controls: true });
      this.scheduleHide();
      return;
    }
    if (!this.hls) return;
    this.hls.currentLevel = index;
    patchPlayer({ levelIndex: index, controls: true });
    this.scheduleHide();
  }

  private currentSeriesTrackKey(): string | null {
    return buildSeriesTrackKey({
      live: player.value.live,
      seriesContext: this.seriesContext,
      sourceId: this.sourceId,
      queueLength: this.queue.length,
      item: this.item || player.value.item,
    });
  }

  setAudio(index: number): void {
    this.applyAudioSelection(index, true);
  }

  private applyAudioSelection(index: number, remember: boolean): void {
    if (this.androidActive) {
      getAndroidHost()?.nativePlayerSelectAudio?.(index);
      patchPlayer({ audioIndex: index, ...(remember ? { controls: true } : {}) });
    } else {
      if (this.hls) {
        this.hls.audioTrack = index;
      } else {
        const video = this.video as (HTMLVideoElement & { audioTracks?: { enabled: boolean }[] }) | null;
        const tracks = video?.audioTracks;
        if (tracks) {
          for (let i = 0; i < tracks.length; i++) tracks[i].enabled = i === index;
        }
      }
      patchPlayer({ audioIndex: index, ...(remember ? { controls: true } : {}) });
    }
    if (remember) {
      this.audioPrefApplied = true;
      this.audioPrefAppliedWithMkv = true;
      const key = this.currentSeriesTrackKey();
      if (key) {
        const track = player.value.audioTracks[index];
        saveSeriesTrackPref(key, {
          audio: {
            index,
            name: stripTrackPrefix(track?.name),
            lang: track?.lang,
          },
        });
      }
      this.scheduleHide();
    }
  }

  private onNativeCueChange = (): void => {
    this.syncNativeTextTrackCue();
  };

  private detachNativeTextTrack(): void {
    const track = this.activeTextTrack;
    if (track) {
      try {
        track.removeEventListener('cuechange', this.onNativeCueChange);
      } catch {
        /* ignore */
      }
      this.activeTextTrack = null;
    }
  }

  private syncNativeTextTrackCue(): void {
    const track = this.activeTextTrack;
    if (!track) return;
    let text = '';
    try {
      if (track.cues && track.cues.length > 0 && track.mode === 'showing') {
        track.mode = 'hidden';
      }
      const active = track.activeCues;
      if (active && active.length > 0) {
        const parts: string[] = [];
        for (let i = 0; i < active.length; i++) {
          const raw = (active[i] as VTTCue & { text?: string }).text;
          if (typeof raw === 'string' && raw.trim()) {
            const cleaned = cleanCueText(raw);
            if (cleaned) parts.push(cleaned);
          }
        }
        text = parts.join('\n');
      }
    } catch {
      return;
    }
    if (text !== this.lastSubtitleText) {
      this.lastSubtitleText = text;
      patchPlayer({ subtitleText: text });
    }
  }

  private clearExternalSubtitles(): void {
    this.detachNativeTextTrack();
    if (this.mkvSubReader) {
      this.mkvSubReader.destroy();
      this.mkvSubReader = null;
    }
    if (this.subtitleAbort) {
      try { this.subtitleAbort.abort(); } catch { /* ignore */ }
      this.subtitleAbort = null;
    }
    this.externalCues = [];
    if (this.lastSubtitleText) {
      this.lastSubtitleText = '';
      patchPlayer({ subtitleText: '' });
    }
  }

  setSubtitle(index: number): void {
    this.applySubtitleSelection(index, true);
  }

  private applySubtitleSelection(index: number, remember: boolean): void {
    const rememberSubPref = (): void => {
      if (!remember) return;
      this.subPrefApplied = true;
      const key = this.currentSeriesTrackKey();
      if (!key) return;
      if (index < 0) {
        saveSeriesTrackPref(key, { subtitle: { off: true } });
        return;
      }
      const track = player.value.subtitleTracks[index];
      saveSeriesTrackPref(key, {
        subtitle: {
          off: false,
          index,
          name: stripTrackPrefix(track?.name),
          lang: track?.lang,
        },
      });
    };

    const targetEntry = index >= 0 && index < this.subtitleEntries.length ? this.subtitleEntries[index] : null;
    const reuseMkvReader = Boolean(
      targetEntry &&
      targetEntry.kind === 'mkv' &&
      targetEntry.mkvTrack &&
      this.mkvSubReader &&
      this.mkvInfo &&
      this.currentStreamUrl,
    );
    if (!reuseMkvReader) {
      this.clearExternalSubtitles();
    }
    if (!targetEntry) {
      if (this.androidActive) getAndroidHost()?.nativePlayerSelectSubtitle?.(-1);
      if (this.hls) this.hls.subtitleTrack = -1;
      if (this.video) {
        const tracks = this.video.textTracks;
        for (let i = 0; i < tracks.length; i++) tracks[i].mode = 'disabled';
      }
      patchPlayer({ subtitleIndex: -1, subtitleText: '', ...(remember ? { controls: true } : {}) });
      rememberSubPref();
      if (remember) this.scheduleHide();
      return;
    }

    const entry = targetEntry;
    if (entry.kind === 'android' && entry.nativeIdx != null) {
      getAndroidHost()?.nativePlayerSelectSubtitle?.(entry.nativeIdx);
      patchPlayer({ subtitleIndex: index, subtitleText: '', ...(remember ? { controls: true } : {}) });
    } else if (entry.kind === 'hls' && this.hls && entry.nativeIdx != null) {
      this.hls.subtitleTrack = entry.nativeIdx;
      patchPlayer({ subtitleIndex: index, subtitleText: '', ...(remember ? { controls: true } : {}) });
      if (this.video) {
        const tracks = this.video.textTracks;
        const activeTrack = tracks[entry.nativeIdx] ?? null;
        if (activeTrack) {
          this.activeTextTrack = activeTrack;
          try {
            activeTrack.addEventListener('cuechange', this.onNativeCueChange);
          } catch {
            /* ignore */
          }
          this.syncNativeTextTrackCue();
        }
      }
    } else if (entry.kind === 'native' && this.video && entry.nativeIdx != null) {
      const tracks = this.video.textTracks;
      let selected: TextTrack | null = null;
      for (let i = 0; i < tracks.length; i++) {
        tracks[i].mode = i === entry.nativeIdx ? 'showing' : 'disabled';
        if (i === entry.nativeIdx) selected = tracks[i];
      }
      if (selected) {
        this.activeTextTrack = selected;
        try {
          selected.addEventListener('cuechange', this.onNativeCueChange);
        } catch {
          /* ignore */
        }
      }
      this.lastSubtitleText = '';
      patchPlayer({ subtitleIndex: index, subtitleText: '', ...(remember ? { controls: true } : {}) });
      this.syncNativeTextTrackCue();
    } else if (entry.kind === 'external' && entry.external) {
      if (this.androidActive) getAndroidHost()?.nativePlayerSelectSubtitle?.(-1);
      if (this.hls) this.hls.subtitleTrack = -1;
      if (this.video) {
        const tracks = this.video.textTracks;
        for (let i = 0; i < tracks.length; i++) tracks[i].mode = 'disabled';
      }
      this.lastSubtitleText = '';
      patchPlayer({ subtitleIndex: index, subtitleText: '', ...(remember ? { controls: true } : {}) });
      const gen = this.generation;
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      this.subtitleAbort = ctrl;
      const ext = entry.external;
      void fetchSubtitleBuffer(ext.url, ctrl?.signal)
        .then((buf) => {
          const activeIdx = player.value.subtitleIndex;
          const activeEntry = activeIdx >= 0 ? this.subtitleEntries[activeIdx] : undefined;
          if (
            gen !== this.generation ||
            ctrl?.signal.aborted ||
            activeEntry?.kind !== 'external' ||
            activeEntry.external?.url !== ext.url
          ) {
            return;
          }
          const decoded = decodeSubtitleBytes(buf);
          this.externalCues = parseSubtitles(decoded, ext.format);
          const nowT = (this.androidActive ? this.androidCurrentTime : this.video?.currentTime) || player.value.currentTime || 0;
          const text = findActiveSubtitleText(this.externalCues, nowT);
          this.lastSubtitleText = text;
          patchPlayer({ subtitleText: text });
        })
        .catch(() => {
          /* ignore aborted/unreachable subtitle */
        });
    } else if (entry.kind === 'mkv' && entry.mkvTrack && this.mkvInfo && this.currentStreamUrl) {
      if (this.hls) this.hls.subtitleTrack = -1;
      if (this.video) {
        const tracks = this.video.textTracks;
        for (let i = 0; i < tracks.length; i++) tracks[i].mode = 'disabled';
      }
      this.lastSubtitleText = '';
      patchPlayer({ subtitleIndex: index, subtitleText: '', ...(remember ? { controls: true } : {}) });
      const info: MkvContainerInfo = this.mkvInfo;
      if (!info.durationSec && this.video && Number.isFinite(this.video.duration) && this.video.duration > 0) {
        info.durationSec = this.video.duration;
      }
      const nowT = this.video?.currentTime || player.value.currentTime || 0;
      if (reuseMkvReader && this.mkvSubReader) {
        this.mkvSubReader.setActiveTrack(entry.mkvTrack.trackNumber, nowT);
      } else {
        const gen = this.generation;
        const reader = new MkvSubtitleReader(this.currentStreamUrl, info, entry.mkvTrack, {
          headers: this.item?.headers,
          onCues: (cues) => {
            if (gen !== this.generation || this.mkvSubReader !== reader) return;
            const activeIdx = player.value.subtitleIndex;
            if (activeIdx < 0 || this.subtitleEntries[activeIdx]?.kind !== 'mkv') return;
            this.externalCues = cues;
            const curT = Math.max(0, (this.video?.currentTime || player.value.currentTime || 0) - (settings.value.subtitleDelaySec || 0));
            const text = findActiveSubtitleText(this.externalCues, curT);
            if (text !== this.lastSubtitleText) {
              this.lastSubtitleText = text;
              patchPlayer({ subtitleText: text });
            }
          },
        });
        this.mkvSubReader = reader;
        reader.start(nowT);
      }
    }
    rememberSubPref();
    if (remember) this.scheduleHide();
  }

  private isRussianAudioTrack(track: PlayerTrack | undefined): boolean {
    if (!track) return false;
    const rawLang = String(track.lang || '').trim().toLowerCase();
    if (rawLang === 'ru' || rawLang === 'rus' || rawLang.startsWith('ru-') || rawLang.startsWith('ru_')) {
      return true;
    }
    const name = String(track.name || '').trim();
    return /[\u0400-\u04ff]/.test(name) || /\b(?:rus|russian)\b/i.test(name);
  }

  private maybeApplySeriesTrackPrefs(audioTracks: PlayerTrack[], subtitleTracks: PlayerTrack[]): void {
    if (player.value.live) return;
    const key = this.currentSeriesTrackKey();
    const pref = key ? loadSeriesTrackPref(key) : null;

    const hasMkvAudio = Boolean(this.mkvInfo?.audioTracks.length);
    if (
      pref?.audio &&
      audioTracks.length > 1 &&
      (!this.audioPrefApplied || (hasMkvAudio && !this.audioPrefAppliedWithMkv))
    ) {
      const matched = matchAudioTrackIndex(audioTracks, pref.audio);
      this.audioPrefApplied = true;
      if (hasMkvAudio) this.audioPrefAppliedWithMkv = true;
      if (matched != null && matched !== player.value.audioIndex) {
        this.applyAudioSelection(matched, false);
      }
    } else if (
      !pref?.audio &&
      lang.value === 'ru' &&
      audioTracks.length > 1 &&
      (!this.audioPrefApplied || (hasMkvAudio && !this.audioPrefAppliedWithMkv))
    ) {
      const current = audioTracks[player.value.audioIndex];
      if (!this.isRussianAudioTrack(current)) {
        const ruIdx = audioTracks.findIndex((tr) => this.isRussianAudioTrack(tr));
        if (ruIdx >= 0 && ruIdx !== player.value.audioIndex) {
          this.audioPrefApplied = true;
          if (hasMkvAudio) this.audioPrefAppliedWithMkv = true;
          this.applyAudioSelection(ruIdx, false);
        }
      } else if (hasMkvAudio) {
        this.audioPrefApplied = true;
        this.audioPrefAppliedWithMkv = true;
      }
    }

    if (!pref) return;

    if (pref.subtitle && !this.subPrefApplied) {
      if (pref.subtitle.off) {
        this.subPrefApplied = true;
        if (player.value.subtitleIndex !== -1) {
          this.applySubtitleSelection(-1, false);
        }
      } else if (subtitleTracks.length > 0) {
        const matched = matchSubtitleTrackIndex(subtitleTracks, pref.subtitle);
        if (matched != null) {
          this.subPrefApplied = true;
          if (matched !== player.value.subtitleIndex) {
            this.applySubtitleSelection(matched, false);
          }
        }
      }
    }
  }

  showControls(): void {
    if (!player.value.open) return;
    patchPlayer({ controls: true });
    this.scheduleHide();
  }

  /** Keep the control bar visible while the D-pad is navigating its buttons. */
  setControlsPinned(pinned: boolean): void {
    this.controlsPinned = pinned;
    if (pinned) {
      this.clearHideTimer();
      patchPlayer({ controls: true });
    } else {
      this.scheduleHide();
    }
  }

  hideControls(): void {
    if (this.controlsPinned) return;
    const s = player.value;
    const isPaused = this.androidActive ? this.androidPaused : Boolean(this.video?.paused);
    if (
      s.status === 'playing' &&
      !s.channelList &&
      !s.chaptersOpen &&
      !s.info &&
      !s.resumeOffer &&
      !s.skipOffer &&
      !s.nextEpisodeOffer &&
      !s.uiOverlayOpen &&
      !hasDialog() &&
      !isPaused
    ) {
      patchPlayer({ controls: false });
    }
  }

  // ─── internals ───────────────────────────────────────────────────────────

  private clearHideTimer(): void {
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = undefined;
  }

  private scheduleHide(): void {
    this.clearHideTimer();
    const s = player.value;
    if (
      s.channelList ||
      s.chaptersOpen ||
      s.info ||
      s.resumeOffer ||
      s.skipOffer ||
      s.nextEpisodeOffer ||
      s.uiOverlayOpen ||
      hasDialog()
    ) {
      return;
    }
    this.hideTimer = setTimeout(() => this.hideControls(), HIDE_DELAY);
  }

  private clearTimers(): void {
    this.clearHideTimer();
    this.cancelPendingSeek();
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = undefined;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    if (this.saveTimer) clearInterval(this.saveTimer);
    this.saveTimer = undefined;
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    if (this.waitingDebounceTimer) clearTimeout(this.waitingDebounceTimer);
    this.waitingDebounceTimer = undefined;
    if (this.playbackWatchTimer) clearInterval(this.playbackWatchTimer);
    this.playbackWatchTimer = undefined;
    this.hasAdvancedInPlay = false;
    this.lastPlayCheckPos = null;
    this.lastPlayCheckAt = 0;
    this.freezeDetectedAtPos = null;
    if (this.decodeTimer) clearInterval(this.decodeTimer);
    this.decodeTimer = undefined;
    if (this.vfcFallbackTimer) clearTimeout(this.vfcFallbackTimer);
    this.vfcFallbackTimer = undefined;
    this.vfcBusy = false;
    if (this.codecProbeDelayTimer) clearTimeout(this.codecProbeDelayTimer);
    this.codecProbeDelayTimer = undefined;
    if (this.sysInfoTimer) clearInterval(this.sysInfoTimer);
    this.sysInfoTimer = undefined;
    this.stopOfferCountdown();
    if (player.value.skipOffer || player.value.nextEpisodeOffer) {
      patchPlayer({ skipOffer: undefined, nextEpisodeOffer: undefined });
    }
  }

  private startSysInfo(): void {
    if (this.sysInfoTimer) return;
    this.sysInfoTimer = setInterval(() => this.pollSysInfo(), 5000);
    this.pollSysInfo();
  }

  private stopSysInfo(): void {
    if (this.sysInfoTimer) clearInterval(this.sysInfoTimer);
    this.sysInfoTimer = undefined;
  }

  /**
   * CPU load, temperature and RAM telemetry for the info overlay. The webview
   * cannot read /proc, so the app's own phone service exposes /api/sysinfo
   * (polled only while the info panel is open).
   */
  private pollSysInfo(): void {
    if (!player.value.open || !player.value.info || this.sysInfoTimer == null) return;
    const generation = this.generation;
    const ask = async (): Promise<void> => {
      try {
        if (!this.sysServer) {
          const server = await startPhoneServer();
          if (generation !== this.generation || !player.value.open || this.sysInfoTimer == null) return;
          this.sysServer = { port: server.port, token: server.token, ips: server.ips || [] };
        }
        const hosts = Array.from(new Set(['127.0.0.1', ...this.sysServer.ips])).slice(0, 5);
        let lastError: unknown = null;
        for (const host of hosts) {
          try {
            const text = await fetchText(
              `http://${host}:${this.sysServer.port}/api/sysinfo?room=${encodeURIComponent(this.sysServer.token)}`,
              { identity: false, timeoutMs: 4000, maxBytes: 4096 },
            );
            if (generation !== this.generation || !player.value.open || this.sysInfoTimer == null) return;
            const data = JSON.parse(text) as {
              ok?: boolean;
              load1?: number | null;
              cpuTempC?: number | null;
              memTotalMb?: number | null;
              memUsedMb?: number | null;
              memFreeMb?: number | null;
              appRssMb?: number | null;
              svcRssMb?: number | null;
            };
            if (!data.ok) return;
            patchPlayer({
              sysInfo: {
                load1: typeof data.load1 === 'number' ? data.load1 : null,
                cpuTempC: typeof data.cpuTempC === 'number' ? data.cpuTempC : null,
                memTotalMb: typeof data.memTotalMb === 'number' ? data.memTotalMb : null,
                memUsedMb: typeof data.memUsedMb === 'number' ? data.memUsedMb : null,
                memFreeMb: typeof data.memFreeMb === 'number' ? data.memFreeMb : null,
                appRssMb: typeof data.appRssMb === 'number' ? data.appRssMb : null,
                svcRssMb: typeof data.svcRssMb === 'number' ? data.svcRssMb : null,
              },
            });
            return;
          } catch (error) {
            lastError = error;
          }
        }
        throw lastError instanceof Error ? lastError : new Error('sysinfo недоступен');
      } catch {
        if (generation !== this.generation || !player.value.open || this.sysInfoTimer == null) return;
        // Service restarted or unavailable: refetch its address next tick.
        this.sysServer = null;
        patchPlayer({ sysInfo: undefined });
      }
    };
    void ask();
  }

  /**
   * HW/SW decode estimate for the info overlay. The web platform exposes no
   * decoder type, so two signals are combined: the platform's own
   * `powerEfficient` hint for HLS codecs, and the dropped-frame ratio (a
   * decoder that cannot keep up while the buffer is full drops frames).
   */
  private assessDecode(): void {
    const video = this.video;
    if (!video || !player.value.open) return;
    let dropped = 0;
    let total = 0;
    try {
      const quality = video.getVideoPlaybackQuality();
      dropped = quality.droppedVideoFrames || 0;
      total = quality.totalVideoFrames || 0;
    } catch {
      /* some firmwares lack the API */
    }
    if (!total) {
      const webkit = video as unknown as { webkitDroppedFrameCount?: number; webkitDecodedFrameCount?: number };
      dropped = webkit.webkitDroppedFrameCount || 0;
      total = (webkit.webkitDecodedFrameCount || 0) + dropped;
    }
    let mode: 'hw' | 'sw' | 'unknown' = 'unknown';
    if (this.decodeHint) mode = this.decodeHint;
    else if (total > 240) mode = dropped / total > 0.05 ? 'sw' : 'hw';
    else if (this.vfcMode) mode = this.vfcMode;
    const key = `${mode}|${dropped}|${total}`;
    if (key !== this.lastDecodeKey) {
      this.lastDecodeKey = key;
      patchPlayer({ decode: { mode, dropped: dropped || undefined, total: total || undefined } });
    }
    // No counters on this firmware: measure presented frames directly.
    if (!this.decodeHint && total <= 240 && player.value.status === 'playing') this.measureVfc();
  }

  /**
   * Count actually presented frames for one second. Few frames per second
   * while the buffer is healthy means the decoder cannot keep up (a software
   * decode on a weak SoC).
   */
  private measureVfc(): void {
    const video = this.video;
    if (!video || this.vfcBusy || this.vfcUnsupported) return;
    const rvfc = (video as unknown as { requestVideoFrameCallback?: (cb: () => void) => void })
      .requestVideoFrameCallback;
    if (typeof rvfc !== 'function') {
      this.vfcUnsupported = true;
      return;
    }
    this.vfcBusy = true;
    const gen = this.generation;
    let frames = 0;
    let done = false;
    const started = performance.now();
    // A TV renders native video through a separate plane: callbacks may never
    // fire. Stop the measurement instead of hanging busy forever.
    if (this.vfcFallbackTimer) clearTimeout(this.vfcFallbackTimer);
    this.vfcFallbackTimer = setTimeout(() => {
      if (done) return;
      done = true;
      this.vfcFallbackTimer = undefined;
      this.vfcBusy = false;
      if (gen === this.generation && frames < 2) this.vfcUnsupported = true;
    }, 2500);
    const loop = (): void => {
      if (done || gen !== this.generation || this.video !== video || !player.value.open) {
        done = true;
        if (this.vfcFallbackTimer) clearTimeout(this.vfcFallbackTimer);
        this.vfcFallbackTimer = undefined;
        this.vfcBusy = false;
        return;
      }
      frames++;
      const elapsed = performance.now() - started;
      if (elapsed >= 1000) {
        done = true;
        if (this.vfcFallbackTimer) clearTimeout(this.vfcFallbackTimer);
        this.vfcFallbackTimer = undefined;
        this.vfcBusy = false;
        if (player.value.status === 'playing') {
          const fps = (frames * 1000) / elapsed;
          const mode: 'hw' | 'sw' | null = fps >= 20 ? 'hw' : fps < 15 ? 'sw' : null;
          if (mode && mode !== this.vfcMode) {
            this.vfcMode = mode;
            this.lastDecodeKey = '';
            this.assessDecode();
          }
        }
        return;
      }
      rvfc.call(video, loop);
    };
    rvfc.call(video, loop);
  }

  /**
   * Generic buffering-overlay data: when a module info provider claims the
   * stream URL, poll its `getInfo` and publish the result to the player
   * state. The provider decides what to
   * show; the core knows nothing about the payload semantics.
   */
  private startStreamInfo(url: string, generation: number): void {
    const retained = this.lastStreamInfo;
    this.stopStreamInfo();
    const provider = providerForUrl(url);
    if (!provider) return;
    patchPlayer({ streamInfo: { info: retained } });
    const poll = async (): Promise<void> => {
      this.streamInfoController?.abort();
      const controller = new AbortController();
      this.streamInfoController = controller;
      try {
        const info = await provider.getInfo(url, controller.signal);
        if (generation !== this.generation || this.streamInfoController !== controller || (player.value.status === 'playing' && !player.value.info)) return;
        if (info) {
          this.lastStreamInfo = info;
          patchPlayer({ streamInfo: { info, error: undefined } });
        } else {
          patchPlayer({ streamInfo: { info: this.lastStreamInfo, error: 'no-data' } });
        }
      } catch (error) {
        if (generation !== this.generation || this.streamInfoController !== controller || (player.value.status === 'playing' && !player.value.info)) return;
        patchPlayer({ streamInfo: { info: this.lastStreamInfo, error: describeFetchError(error) } });
      }
    };
    void poll();
    // Clamp the module-provided interval: anything below 500 ms would hammer
    // the provider (and the UI) for no visible gain.
    this.streamInfoTimer = setInterval(() => void poll(), Math.max(500, provider.intervalMs ?? 1500));
  }

  private stopStreamInfo(): void {
    if (this.streamInfoTimer) {
      clearInterval(this.streamInfoTimer);
      this.streamInfoTimer = undefined;
    }
    this.streamInfoController?.abort();
    this.streamInfoController = null;
    if (player.value.streamInfo) patchPlayer({ streamInfo: undefined });
  }

  private scheduleVideoReset(video: HTMLVideoElement, gen: number): void {
    const run = (): void => {
      if (this.generation !== gen || video.hasAttribute('src')) return;
      try {
        video.load();
      } catch {
        /* ignore */
      }
    };
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => window.setTimeout(run, 50));
    } else {
      window.setTimeout(run, 50);
    }
  }

  private teardownEngine(deferLoad = false): void {
    this.ignoreNativeError = true;
    this.bufferingMediaPos = null;
    this.clearExternalSubtitles();
    this.subtitleEntries = [];
    this.mkvInfo = null;
    if (this.androidActive) {
      this.androidActive = false;
      this.androidPaused = false;
      this.androidCurrentTime = 0;
      this.androidDuration = 0;
      this.androidBuffered = 0;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('android-native-player');
      }
      if (typeof window !== 'undefined') {
        (window as unknown as { __onAndroidPlayerEvent?: unknown }).__onAndroidPlayerEvent = undefined;
      }
      try {
        getAndroidHost()?.nativePlayerStop?.();
      } catch {
        /* ignore */
      }
    }
    if (this.codecProbeDelayTimer) {
      clearTimeout(this.codecProbeDelayTimer);
      this.codecProbeDelayTimer = undefined;
    }
    if (this.codecProbeController) {
      this.codecProbeController.abort();
      this.codecProbeController = null;
    }
    this.detachNativeTextTrack();
    if (this.mseFeeder) {
      try {
        this.mseFeeder.destroy();
      } catch {
        /* ignore */
      }
      this.mseFeeder = null;
    }
    if (this.hls) {
      try {
        this.hls.destroy();
      } catch {
        /* ignore */
      }
      this.hls = null;
    }
    if (this.video) {
      const video = this.video;
      const hadSrc = video.hasAttribute('src') || Boolean(video.src);
      try {
        video.pause();
        video.removeAttribute('src');
        if (hadSrc) {
          if (deferLoad) {
            this.scheduleVideoReset(video, this.generation);
          } else {
            video.load();
          }
        }
      } catch {
        /* ignore */
      }
    }
  }

  private chooseEngine(url: string): 'native' | 'hlsjs' {
    if (!isHlsUrl(url)) return 'native';
    if (this.engineOverride) return this.engineOverride;
    const video = this.video;
    const nativeHls = !!video?.canPlayType('application/vnd.apple.mpegurl');
    const hlsSupported = Hls.isSupported();
    if (this.queue[this.index]?.forceNative && nativeHls) return 'native';
    const preference = settings.value.playerEngine;
    if (preference === 'native') return nativeHls ? 'native' : hlsSupported ? 'hlsjs' : 'native';
    // Some catalogs expose separate HLS audio tracks and quality levels. Native
    // TV HLS hides both, so their parser marks items for HLS.js when available.
    if (this.queue[this.index]?.forceHlsjs && hlsSupported) return 'hlsjs';
    if (preference === 'hlsjs' || preference === 'mse') return hlsSupported ? 'hlsjs' : 'native';
    // Auto: prefer native on webOS/Tizen (hardware pipeline), hls.js elsewhere.
    const isTv = /web0s|webos|tizen/i.test(navigator.userAgent);
    if (isTv && nativeHls) return 'native';
    return hlsSupported ? 'hlsjs' : 'native';
  }

  private async loadCurrent(): Promise<void> {
    const item = this.queue[this.index];
    if (!item) return;
    const previous = this.item;
    const changed = !previous || previous.id !== item.id || previous.url !== item.url;
    if (changed && previous) this.savePosition(true);
    this.item = item;
    if (changed) {
      if (item.noHistory) {
        this.historyKey = '';
        this.historyIntent = null;
      } else {
        // A handler-rewritten stream (local TorrServe link) is filed under the
        // catalog id of the file the user actually picked, with its list context.
        const identity = this.historyIntent && this.historyIntent.index === this.index ? this.historyIntent : null;
        const listCtx = identity?.list || (this.seriesContext ? { ...this.seriesContext, index: this.index } : undefined);
        const fallbackPoster = listCtx?.poster || this.seriesContext?.poster;
        const recordedBase = identity && identity.itemId !== item.id ? { ...item, id: identity.itemId } : item;
        const recorded = !recordedBase.logo && fallbackPoster ? { ...recordedBase, logo: fallbackPoster } : recordedBase;
        this.historyKey = recordPlay(item.sourceId || this.sourceId, recorded, { list: listCtx }).key;
        if (identity) this.historyIntent = null;
      }
    }
    if (Object.keys(item.headers || {}).some((key) => /user-agent|referer/i.test(key))) {
      logger.warn('player', 'UA/Referer из плейлиста нельзя передать браузерным плеером; нужен прокси');
    }
    const generation = ++this.generation;
    this.pendingOpen = false;
    this.bufferingMediaPos = null;
    this.teardownEngine();
    this.clearTimers();
    this.decodeHint = null;
    this.vfcMode = null;
    this.vfcUnsupported = false;
    this.lastDecodeKey = '';
    this.decodeTimer = setInterval(() => this.assessDecode(), 5000);
    this.playbackWatchTimer = setInterval(() => this.checkPlaybackFreeze(), 1000);
    // Buffering overlay: a module info provider claiming this URL publishes
    // live data while the stream starts. Restart it for the same item too
    // (fail() stops the polling, retry() must bring it back).
    if (changed) this.lastStreamInfo = null;
    if (changed || !player.value.streamInfo) this.startStreamInfo(item.url, generation);
    const favTarget = this.favoriteTargetFor(item, this.index);
    const effectiveSourceId = item.sourceId || this.sourceId;
    const effectiveSource = item.sourceId ? getSource(item.sourceId) : undefined;
    patchPlayer({
      status: 'loading',
      item,
      sourceId: effectiveSourceId,
      ...(effectiveSource?.name ? { sourceName: effectiveSource.name } : {}),
      queueIndex: this.index,
      channelSelection: this.index,
      error: undefined,
      currentTime: 0,
      duration: 0,
      width: 0,
      height: 0,
      videoCodec: undefined,
      audioCodec: undefined,
      decode: undefined,
      sysInfo: undefined,
      live: item.kind === 'live',
      favorite: favTarget ? isFavorite(favTarget.sourceId, favTarget.item.id) : false,
      info: false,
    });

    const rawUrl = this.altIndex > 0 && item.altUrls?.[this.altIndex - 1] ? item.altUrls[this.altIndex - 1] : item.url;
    const url = this.resolveStreamUrl(rawUrl);
    this.currentStreamUrl = url;
    this.codecProbed = false;
    this.codecProbeAttempts = 0;
    this.mkvInfo = null;
    if (changed) {
      this.resetSkipSegments();
      patchPlayer({ skipOffer: undefined, chapters: [], chaptersOpen: false, chapterSelection: 0 });
    }
    this.startRemoteSkipLookup(item, generation);

    const androidHost = getAndroidHost();
    if (typeof androidHost?.nativePlayerPlay === 'function') {
      const startSec = this.promptingResume ? 0 : Math.max(0, this.resumeAt || 0);
      const startPaused = this.promptingResume;
      if (!startPaused) this.resumeAt = 0;
      this.androidActive = true;
      this.androidPaused = startPaused;
      this.androidCurrentTime = startSec;
      this.androidDuration = 0;
      this.androidBuffered = 0;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.add('android-native-player');
      }
      (window as unknown as { __onAndroidPlayerEvent?: (ev: AndroidPlayerEvent) => void }).__onAndroidPlayerEvent = (
        ev: AndroidPlayerEvent,
      ) => {
        this.handleAndroidEvent(ev, generation);
      };
      patchPlayer({ engine: 'native' });
      this.startWatchdog(generation, 'native');
      if (!this.saveTimer) {
        this.saveTimer = setInterval(() => this.savePosition(), 5_000);
      }
      androidHost.nativePlayerPlay(
        url,
        startSec,
        JSON.stringify(item.headers || {}),
        JSON.stringify(item.subtitles || []),
        startPaused,
      );
      return;
    }

    const engine = this.chooseEngine(url);
    patchPlayer({ engine });

    this.startWatchdog(generation, engine);

    // Local torrent streams play through the NATIVE engine by default: it
    // demuxes/decodes the original container bytes itself (MKV/HEVC/HE-AAC/AC3,
    // seek via Range) and the torrent engine caches on disk, so there is no
    // remux and no webview back-buffer OOM. The MSE remux path (with explicit
    // back-buffer eviction) is opt-in via the 'mse' engine setting.
    if (
      item.kind !== 'live' &&
      !isHlsUrl(url) &&
      isMseStreamableUrl(url) &&
      MseTorrentFeeder.isSupported() &&
      this.engineOverride !== 'native' &&
      settings.value.playerEngine === 'mse'
    ) {
      const video = this.video;
      if (!video) {
        this.pendingOpen = true;
        return;
      }
      patchPlayer({ engine: 'mse-torrent' });
      const feeder = new MseTorrentFeeder(video, url, {
        bufferSec: settings.value.bufferSec,
        backBufferSec: 25,
        headers: item.headers,
        onReady: (info) => {
          if (generation !== this.generation) return;
          const labels = describeCodecs(info.videoCodec, info.audioCodec);
          patchPlayer({ videoCodec: labels.video, audioCodec: labels.audio });
        },
        onCanStart: () => {
          if (generation === this.generation) {
            this.autoplay();
          }
        },
        onError: (reason) => {
          if (generation !== this.generation) return;
          this.handleMseFailure(reason);
        },
      });
      this.mseFeeder = feeder;
      feeder.start();
      this.ignoreNativeError = false;
      return;
    }

    if (engine === 'hlsjs') {
      if (!Hls.isSupported()) {
        this.fail(t('player.errorText'));
        return;
      }
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: settings.value.bufferSec,
        maxMaxBufferLength: Math.max(settings.value.bufferSec * 2, 60),
        capLevelToPlayerSize: true,
        xhrSetup: (xhr) => {
          const headers = item.headers || {};
          for (const [key, value] of Object.entries(headers)) {
            if (/user-agent|referer/i.test(key)) continue;
            try {
              xhr.setRequestHeader(key, value);
            } catch {
              /* forbidden header – ignore */
            }
          }
        },
      });
      this.hls = hls;
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        hls.loadSource(url);
      });
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (generation !== this.generation) return;
        const levels: PlayerLevel[] = hls.levels.map((level, index) => ({
          index,
          label: level.height ? `${level.height}p` : `${Math.round((level.bitrate || 0) / 1000)} kbps`,
          bitrate: level.bitrate,
        }));
        let levelIndex = -1;
        const target = settings.value.quality;
        if (target !== 'auto') {
          const height = Number(target);
          const candidate = levels
            .filter((level) => Number(level.label.replace('p', '')) <= height)
            .sort((a, b) => Number(b.label.replace('p', '')) - Number(a.label.replace('p', '')))[0];
          if (candidate) {
            levelIndex = candidate.index;
            hls.currentLevel = candidate.index;
          }
        }
        patchPlayer({ levels, levelIndex });
        this.syncHlsCodecs();
        this.syncHlsTracks();
        this.autoplay();
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, () => {
        if (generation !== this.generation) return;
        patchPlayer({ levelIndex: hls.autoLevelEnabled ? -1 : hls.currentLevel });
        this.syncHlsCodecs();
      });
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => this.syncHlsTracks());
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => this.syncHlsTracks());
      hls.on(Hls.Events.ERROR, (_event, data: ErrorData) => {
        if (generation !== this.generation) return;
        logger.warn('player', `hls error ${data.type}/${data.details}`, { fatal: data.fatal, url: data.url });
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && this.recoveries < 2) {
          this.recoveries++;
          try {
            if (this.recoveries === 1) {
              hls.recoverMediaError();
            } else {
              hls.swapAudioCodec();
              hls.recoverMediaError();
            }
            return;
          } catch {
            /* fall through */
          }
        }
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && this.attempts < 1) {
          this.attempts++;
          if (this.retryTimer) clearTimeout(this.retryTimer);
          this.retryTimer = setTimeout(() => {
            this.retryTimer = undefined;
            if (generation === this.generation) {
              hls.startLoad();
              this.startWatchdog(generation, 'hlsjs');
            }
          }, 1500);
          return;
        }
        this.handleFailure(t('player.errorText'));
      });
      if (this.video) this.video.autoplay = settings.value.autoplay;
      if (!this.video) {
        // The video element was detached mid-open (gate lock): remember to
        // retry once attach() brings the element back.
        this.pendingOpen = true;
        return;
      }
      hls.attachMedia(this.video);
      this.ignoreNativeError = false;
      return;
    }

    // Native engine (HLS on webOS/Tizen or progressive MP4/WebM).
    const video = this.video;
    if (!video) {
      this.pendingOpen = true;
      return;
    }
    video.autoplay = settings.value.autoplay;
    video.src = url;
    try {
      video.load();
    } catch {
      /* ignore */
    }
    this.ignoreNativeError = false;
    this.autoplay();
  }

  private autoplay(): void {
    const video = this.video;
    if (!video) return;
    if (!settings.value.autoplay) {
      if (this.watchdog) clearTimeout(this.watchdog);
      this.watchdog = undefined;
      try {
        video.pause();
      } catch {
        /* ignore */
      }
      patchPlayer({ status: 'paused', controls: true });
      return;
    }
    void video.play().catch((error) => {
      if (player.value.status === 'error') return;
      logger.warn('player', 'autoplay blocked', error);
      patchPlayer({ status: 'paused', controls: true });
    });
  }

  private syncHlsCodecs(): void {
    const hls = this.hls;
    if (!hls || !hls.levels.length) return;
    const index = hls.currentLevel >= 0 ? hls.currentLevel : hls.loadLevel >= 0 ? hls.loadLevel : 0;
    const level = hls.levels[index];
    if (!level) return;
    const labels = describeCodecs(level.videoCodec, level.audioCodec);
    patchPlayer({ videoCodec: labels.video, audioCodec: labels.audio });
    // The platform's own HW/SW hint for this codec and resolution, trusted
    // only when the baseline probe proves the API is not a stub.
    const width = player.value.width || this.video?.videoWidth || 0;
    const height = player.value.height || this.video?.videoHeight || 0;
    if (width && height && level.videoCodec) {
      const generation = this.generation;
      void mediaCapabilitiesHonest()
        .then((ok) => {
          if (!ok || generation !== this.generation || !player.value.open) return;
          return navigator.mediaCapabilities
            .decodingInfo({
              type: 'file',
              video: {
                contentType: `video/mp4; codecs="${level.videoCodec}"`,
                width,
                height,
                bitrate: level.bitrate || 5_000_000,
                framerate: 24,
              },
            })
            .then((info) => {
              if (generation !== this.generation || !player.value.open) return;
              this.decodeHint = info.powerEfficient ? 'hw' : 'sw';
              this.assessDecode();
            });
        })
        .catch(() => undefined);
    }
  }

  private buildCombinedSubtitleTracks(): PlayerTrack[] {
    const entries: SubtitleEntry[] = [];
    const tracks: PlayerTrack[] = [];
    let nativeTextCount = 0;
    if (this.hls) {
      (this.hls.subtitleTracks || []).forEach((track, idx) => {
        entries.push({ kind: 'hls', nativeIdx: idx });
        tracks.push({
          id: tracks.length,
          name: humanizeTrackName(track.name, track.lang, t('player.unknownTrack', { n: tracks.length + 1 })),
          lang: track.lang,
        });
      });
    } else if (this.video) {
      if (this.mkvInfo?.subtitleTracks.length) {
        // Prefer our EBML Range reader over webOS video.textTracks for MKV:
        // webOS often exposes dummy textTracks entries that never render cues.
        for (const sub of this.mkvInfo.subtitleTracks) {
          entries.push({ kind: 'mkv', mkvTrack: sub });
          const fmtLabel = sub.format === 'ass' ? 'ASS' : sub.format === 'vtt' ? 'WebVTT' : 'SRT';
          const detailParts = [fmtLabel];
          if (sub.forced) detailParts.push(t('player.trackForced'));
          if (sub.isDefault) detailParts.push(t('player.trackDefault'));
          tracks.push({
            id: tracks.length,
            name: sub.label || humanizeTrackName(undefined, sub.lang, t('player.unknownTrack', { n: tracks.length + 1 })),
            ...(sub.lang ? { lang: sub.lang } : {}),
            detail: detailParts.join(' · '),
          });
        }
      } else {
        const list = this.video.textTracks;
        nativeTextCount = list.length;
        for (let i = 0; i < list.length; i++) {
          const track = list[i];
          entries.push({ kind: 'native', nativeIdx: i });
          tracks.push({
            id: tracks.length,
            name: humanizeTrackName(track.label, track.language, t('player.unknownTrack', { n: tracks.length + 1 })),
            lang: track.language,
          });
        }
      }
      void nativeTextCount;
    }
    const extList = this.item?.subtitles || [];
    for (const ext of extList) {
      if (!ext?.url) continue;
      entries.push({ kind: 'external', external: ext });
      tracks.push({
        id: tracks.length,
        name: humanizeTrackName(ext.label, ext.lang, t('player.unknownTrack', { n: tracks.length + 1 })),
        lang: ext.lang,
      });
    }
    this.subtitleEntries = entries;
    return tracks;
  }

  private findRemappedSubtitleIndex(prevEntry: SubtitleEntry | undefined): number {
    if (!prevEntry) return -1;
    for (let i = 0; i < this.subtitleEntries.length; i++) {
      const e = this.subtitleEntries[i];
      if (e.kind !== prevEntry.kind) continue;
      if (e.kind === 'external' && e.external?.url === prevEntry.external?.url) return i;
      if (e.kind === 'mkv' && e.mkvTrack?.trackNumber === prevEntry.mkvTrack?.trackNumber) return i;
      if ((e.kind === 'native' || e.kind === 'hls') && e.nativeIdx === prevEntry.nativeIdx) return i;
    }
    return -1;
  }

  private syncAllTracks(): void {
    if (!player.value.open) return;
    if (this.hls) {
      this.syncHlsTracks();
      return;
    }
    const prevIdx = player.value.subtitleIndex;
    const prevEntry = prevIdx >= 0 ? this.subtitleEntries[prevIdx] : undefined;
    const subtitleTracks = this.buildCombinedSubtitleTracks();
    const audioTracks = this.nativeAudioTracks();
    const remapped = this.findRemappedSubtitleIndex(prevEntry);
    const nextSubIdx = prevIdx >= 0 ? (prevEntry ? remapped : -1) : prevIdx;
    patchPlayer({
      subtitleTracks,
      audioTracks,
      ...(nextSubIdx !== prevIdx ? { subtitleIndex: nextSubIdx } : {}),
    });
    this.maybeApplySeriesTrackPrefs(audioTracks, subtitleTracks);
  }

  private syncHlsTracks(): void {
    const hls = this.hls;
    if (!hls) return;
    const audioTracks: PlayerTrack[] = (hls.audioTracks || []).map((track, index) => ({
      id: index,
      name:
        this.item?.audioNames?.[index] ||
        humanizeTrackName(track.name, track.lang, t('player.unknownTrack', { n: index + 1 })),
      lang: track.lang,
    }));
    const prevIdx = player.value.subtitleIndex;
    const prevEntry = prevIdx >= 0 ? this.subtitleEntries[prevIdx] : undefined;
    const subtitleTracks = this.buildCombinedSubtitleTracks();
    const isExternalActive = prevEntry?.kind === 'external';
    const remapped = isExternalActive ? this.findRemappedSubtitleIndex(prevEntry) : -1;
    patchPlayer({
      audioTracks,
      audioIndex: hls.audioTrack >= 0 ? hls.audioTrack : 0,
      subtitleTracks,
      ...(isExternalActive
        ? remapped >= 0 && remapped !== prevIdx
          ? { subtitleIndex: remapped }
          : {}
        : { subtitleIndex: hls.subtitleTrack }),
    });
    this.maybeApplySeriesTrackPrefs(audioTracks, subtitleTracks);
  }

  private startWatchdog(generation: number, engine: 'native' | 'hlsjs'): void {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdogEngine = engine;
    this.watchdog = setTimeout(() => {
      if (generation !== this.generation) return;
      const status = player.value.status;
      if (status === 'playing' || status === 'paused' || this.promptingResume || !!player.value.resumeOffer) return;
      logger.warn('player', `Таймаут запуска (${engine})`);
      this.handleFailure(t('player.timeoutError'));
    }, this.deadlineMs());
  }

  /** Local torrent streams buffer from a P2P swarm and need a longer leash. */
  private isLocalTorrent(): boolean {
    const url = this.item?.url || '';
    return /\/torrent\/stream\//.test(url) || isSeedpipeStreamUrl(url) || /^https?:\/\/127\.0\.0\.1/.test(url);
  }

  private deadlineMs(): number {
    const base = settings.value.timeoutSec * 1000;
    return this.isLocalTorrent() ? Math.max(base, 60_000) : base;
  }

  /** Media data is arriving: the stream is alive, so restart the dead-man
   * timers instead of letting them fire while a torrent is still downloading. */
  private onProgress = (): void => {
    if (!player.value.open || player.value.status === 'error') return;
    if (this.watchdog) this.startWatchdog(this.generation, this.watchdogEngine);
    if (this.stallTimer) {
      clearTimeout(this.stallTimer);
      this.stallTimer = setTimeout(() => {
        if (!player.value.open || player.value.status !== 'buffering') return;
        logger.warn('player', 'Буферизация превысила таймаут');
        this.handleFailure(t('player.stalled'));
      }, this.deadlineMs());
    }
  };

  /** MSE could not play the torrent stream (unsupported codec/container or a
   * fatal feed error): retry once through the native engine, keeping position. */
  private handleMseFailure(reason: string): void {
    if (this.engineOverride === 'native') {
      this.handleFailure(t('player.errorText'));
      return;
    }
    const position = this.video?.currentTime || 0;
    this.engineOverride = 'native';
    if (position > 5) this.resumeAt = position;
    logger.info('player', `MSE torrent → native (${reason})`);
    void this.loadCurrent();
  }

  private handleFailure(message: string): void {
    const item = this.item;
    const hasAlt = !!item?.altUrls?.length && this.altIndex < (item.altUrls?.length ?? 0);
    if (hasAlt && this.attempts < 2) {
      this.altIndex++;
      this.attempts++;
      logger.info('player', `Пробуем резервный адрес ${this.altIndex}`);
      void this.loadCurrent();
      return;
    }
    this.fail(message);
  }

  private fail(message: string): void {
    this.clearTimers();
    this.lastStreamInfo = null;
    this.stopStreamInfo();
    this.savePosition(true);
    patchPlayer({ status: 'error', error: message, resumeOffer: undefined, controls: true, live: player.value.live });
    logger.error('player', `Ошибка воспроизведения: ${message}`, { url: this.item?.url });
  }

  private handleAndroidEvent(ev: AndroidPlayerEvent, generation: number): void {
    if (generation !== this.generation || !player.value.open || !this.androidActive) return;

    if (ev.type === 'state') {
      if (typeof ev.currentTime === 'number' && Number.isFinite(ev.currentTime)) {
        this.androidCurrentTime = Math.max(0, ev.currentTime);
      }
      if (typeof ev.duration === 'number' && Number.isFinite(ev.duration)) {
        this.androidDuration = Math.max(0, ev.duration);
      }
      if (typeof ev.buffered === 'number' && Number.isFinite(ev.buffered)) {
        this.androidBuffered = Math.max(0, ev.buffered);
      }

      const st = ev.state;
      if (st === 'buffering') {
        if (this.promptingResume || player.value.status === 'error') return;
        if (this.offerCountdownKind === 'skip') this.stopOfferCountdown();
        patchPlayer({
          status: 'buffering',
          ...(player.value.skipOffer ? { skipOffer: undefined } : {}),
        });
        if (!this.streamInfoTimer && this.item) this.startStreamInfo(this.item.url, generation);
        if (this.stallTimer) clearTimeout(this.stallTimer);
        this.stallTimer = setTimeout(() => {
          if (!player.value.open || player.value.status !== 'buffering') return;
          logger.warn('player', 'Буферизация превысила таймаут');
          this.handleFailure(t('player.stalled'));
        }, this.deadlineMs());
      } else if (st === 'playing') {
        if (this.promptingResume) {
          if (this.watchdog) clearTimeout(this.watchdog);
          this.watchdog = undefined;
          this.androidPaused = true;
          getAndroidHost()?.nativePlayerPause?.();
          patchPlayer({ status: 'paused', controls: true });
          return;
        }
        if (this.stallTimer) clearTimeout(this.stallTimer);
        this.stallTimer = undefined;
        if (this.watchdog) clearTimeout(this.watchdog);
        this.watchdog = undefined;
        this.attempts = 0;
        this.androidPaused = false;
        const live = Boolean(ev.live) || (player.value.item?.kind === 'live' && !(this.androidDuration > 0));
        patchPlayer({
          status: 'playing',
          error: undefined,
          live,
        });
        if (!player.value.info) this.stopStreamInfo();
        this.scheduleHide();
      } else if (st === 'paused') {
        if (this.stallTimer) clearTimeout(this.stallTimer);
        this.stallTimer = undefined;
        this.androidPaused = true;
        this.savePosition(true);
        patchPlayer({ status: 'paused', controls: true });
        this.clearHideTimer();
      } else if (st === 'ended') {
        if (this.stallTimer) clearTimeout(this.stallTimer);
        this.stallTimer = undefined;
        const nextIndex = !player.value.live && !this.nextEpisodeDismissed ? resolveNextAutoIndex(this.queue, this.index) : null;
        if (nextIndex != null) {
          this.savePosition(true);
          markEntryWatched(this.historyKey);
          this.clearHideTimer();
          logger.info('player', 'Автопереход к следующему ролику');
          this.zap(nextIndex - this.index);
          return;
        }
        this.savePosition(true);
        markEntryWatched(this.historyKey);
        this.androidPaused = true;
        patchPlayer({ status: 'paused', controls: true, currentTime: this.androidDuration || 0 });
        this.clearHideTimer();
      }
      return;
    }

    if (ev.type === 'time') {
      const rawCurrent = typeof ev.currentTime === 'number' && Number.isFinite(ev.currentTime) ? Math.max(0, ev.currentTime) : this.androidCurrentTime;
      const rawDuration = typeof ev.duration === 'number' && Number.isFinite(ev.duration) ? Math.max(0, ev.duration) : this.androidDuration;
      const prevBuffered = this.androidBuffered;
      const rawBuffered = typeof ev.buffered === 'number' && Number.isFinite(ev.buffered) ? Math.max(0, ev.buffered) : 0;
      this.androidCurrentTime = rawCurrent;
      this.androidDuration = rawDuration;
      this.androidBuffered = rawBuffered;

      if (rawBuffered > prevBuffered + 0.25) {
        if (this.watchdog) this.startWatchdog(this.generation, this.watchdogEngine);
        if (this.stallTimer && player.value.status === 'buffering') {
          clearTimeout(this.stallTimer);
          this.stallTimer = setTimeout(() => {
            if (!player.value.open || player.value.status !== 'buffering') return;
            logger.warn('player', 'Буферизация превысила таймаут');
            this.handleFailure(t('player.stalled'));
          }, this.deadlineMs());
        }
      }
      if (player.value.status === 'playing' && this.stallTimer) {
        clearTimeout(this.stallTimer);
        this.stallTimer = undefined;
      }

      if (
        this.lastSeekTarget != null &&
        (Math.abs(rawCurrent - this.lastSeekTarget) < 1.5 ||
          (this.seekAppliedAt > 0 && Date.now() - this.seekAppliedAt > 2500))
      ) {
        this.lastSeekTarget = null;
        this.seekAppliedAt = 0;
      }
      const seekInFlight = this.lastSeekTarget != null;
      const currentT = this.pendingSeek ?? (seekInFlight ? this.lastSeekTarget ?? 0 : rawCurrent);

      let subPatch: { subtitleText?: string } | undefined;
      if (this.externalCues.length) {
        const nextSub = findActiveSubtitleText(this.externalCues, currentT);
        if (nextSub !== this.lastSubtitleText) {
          this.lastSubtitleText = nextSub;
          subPatch = { subtitleText: nextSub };
        }
      }
      const live = Boolean(ev.live) || (player.value.item?.kind === 'live' && !(rawDuration > 0));
      patchPlayer({
        currentTime: currentT,
        duration: rawDuration,
        buffered: rawBuffered,
        live,
        ...(subPatch || {}),
      });
      this.savePosition();
      return;
    }

    if (ev.type === 'tracks') {
      const audioTracks: PlayerTrack[] = (ev.audioTracks || []).map((tr, i) => ({
        id: tr.id ?? i,
        name: `${i + 1}. ${humanizeTrackName(tr.name, tr.lang, t('player.unknownTrack', { n: i + 1 }))}`,
        ...(tr.lang ? { lang: tr.lang } : {}),
        ...(tr.detail ? { detail: tr.detail } : {}),
      }));

      const entries: SubtitleEntry[] = [];
      const subtitleTracks: PlayerTrack[] = [];
      for (const [i, tr] of (ev.subtitleTracks || []).entries()) {
        entries.push({ kind: 'android', nativeIdx: i });
        subtitleTracks.push({
          id: subtitleTracks.length,
          name: humanizeTrackName(tr.name, tr.lang, t('player.unknownTrack', { n: subtitleTracks.length + 1 })),
          ...(tr.lang ? { lang: tr.lang } : {}),
          ...(tr.detail ? { detail: tr.detail } : {}),
        });
      }
      for (const ext of this.item?.subtitles || []) {
        if (!ext?.url) continue;
        entries.push({ kind: 'external', external: ext });
        subtitleTracks.push({
          id: subtitleTracks.length,
          name: humanizeTrackName(ext.label, ext.lang, t('player.unknownTrack', { n: subtitleTracks.length + 1 })),
          ...(ext.lang ? { lang: ext.lang } : {}),
        });
      }
      const prevSubIdx = player.value.subtitleIndex;
      const prevSubEntry = prevSubIdx >= 0 ? this.subtitleEntries[prevSubIdx] : undefined;
      this.subtitleEntries = entries;

      const remappedExt = prevSubEntry?.kind === 'external'
        ? this.findRemappedSubtitleIndex(prevSubEntry)
        : -1;
      const nextSubIdx =
        remappedExt >= 0
          ? remappedExt
          : typeof ev.subtitleIndex === 'number'
            ? ev.subtitleIndex
            : -1;
      const levels: PlayerLevel[] = (ev.levels || []).map((lvl) => ({
        index: lvl.index,
        label: lvl.label,
        ...(lvl.bitrate ? { bitrate: lvl.bitrate } : {}),
      }));

      patchPlayer({
        audioTracks,
        audioIndex: typeof ev.audioIndex === 'number' ? ev.audioIndex : 0,
        subtitleTracks,
        subtitleIndex: nextSubIdx,
        levels,
        levelIndex: typeof ev.levelIndex === 'number' ? ev.levelIndex : -1,
        width: ev.videoWidth || player.value.width,
        height: ev.videoHeight || player.value.height,
        ...(ev.videoCodec ? { videoCodec: ev.videoCodec } : {}),
        ...(ev.audioCodec ? { audioCodec: ev.audioCodec } : {}),
        ...(ev.decoderMode ? { decode: { mode: ev.decoderMode } } : {}),
      });
      this.maybeApplySeriesTrackPrefs(audioTracks, subtitleTracks);
      return;
    }

    if (ev.type === 'error') {
      this.handleFailure(ev.message || t('player.nativeError'));
    }
  }

  private savePosition(force = false, positionOverride?: number): void {
    if (this.item?.noHistory) return;
    const cur = this.androidActive ? this.androidCurrentTime : this.video?.currentTime ?? 0;
    const dur = this.androidActive ? this.androidDuration : this.video?.duration ?? 0;
    if ((!this.androidActive && !this.video) || !this.historyKey) return;
    if (this.promptingResume || player.value.resumeOffer) return;
    if (player.value.live || !Number.isFinite(dur) || dur <= 0) return;
    if (!force && Date.now() - this.lastSaved < 5_000) return;
    this.lastSaved = Date.now();
    updatePosition(this.historyKey, positionOverride ?? cur, dur, force);
  }

  private onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.savePosition(true);
      flushHistoryPersist();
    }
  };

  private onPageHide = (): void => {
    this.savePosition(true);
    flushHistoryPersist();
  };

  private onLoadedMetadata = (): void => {
    const video = this.video;
    if (!video || !player.value.open || this.ignoreNativeError) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (this.resumeAt && duration > this.resumeAt + 5) {
      try {
        video.currentTime = this.resumeAt;
        patchPlayer({ currentTime: this.resumeAt });
        logger.info('player', `Продолжаем с ${Math.round(this.resumeAt)} с`);
      } catch {
        /* ignore */
      }
    }
    this.resumeAt = 0;
    // HLS is not always live: VOD playlists report a finite duration.
    const live = player.value.item?.kind === 'live' && !(Number.isFinite(video.duration) && video.duration > 0);
    if (!live) {
      this.syncAllTracks();
    }
    patchPlayer({
      duration,
      live,
      width: video.videoWidth || 0,
      height: video.videoHeight || 0,
      ...(player.value.engine === 'hlsjs'
        ? {}
        : {
            subtitleTracks: this.buildCombinedSubtitleTracks(),
            audioTracks: this.nativeAudioTracks(),
          }),
    });
    if (!this.saveTimer) {
      this.saveTimer = setInterval(() => this.savePosition(), 5_000);
    }
  };

  private async probeNativeTorrentCodecs(
    url: string,
    generation: number,
    headers?: Record<string, string>,
  ): Promise<void> {
    this.codecProbeAttempts++;
    this.codecProbeController?.abort();
    const controller = new AbortController();
    this.codecProbeController = controller;
    try {
      const probed = await probeTorrentStream(url, { signal: controller.signal, headers });
      if (this.codecProbeController === controller) this.codecProbeController = null;
      if (generation !== this.generation || !player.value.open || controller.signal.aborted) return;
      if (probed.codecs && (probed.codecs.video || probed.codecs.audio)) {
        patchPlayer({
          videoCodec: player.value.videoCodec || probed.codecs.video,
          audioCodec: player.value.audioCodec || probed.codecs.audio,
        });
      }
      if (probed.mkv) {
        this.mkvInfo = probed.mkv;
        if (probed.mkv.chapters?.length) {
          patchPlayer({ chapters: probed.mkv.chapters });
          this.mkvSkipSegments = extractSkipSegmentsFromChapters(
            probed.mkv.chapters,
            probed.mkv.durationSec || this.video?.duration || 0,
          );
          logger.info(
            'player',
            `skip-segments (mkv): ${probed.mkv.chapters.length} chapters, ${this.mkvSkipSegments.length} matched`,
          );
          this.rebuildSkipSegments();
        }
        this.syncAllTracks();
      } else if (!probed.codecs && this.codecProbeAttempts < 2) {
        // Retry once on `onPlaying` if the initial Range probe timed out or
        // returned empty while the torrent engine was still warming up.
        this.codecProbed = false;
      }
    } catch {
      if (this.codecProbeController === controller) this.codecProbeController = null;
      if (this.codecProbeAttempts < 2) this.codecProbed = false;
    }
  }

  private formatMkvAudioDetails(m: MkvAudioTrackInfo): string {
    const parts: string[] = [];
    if (m.codecShort) parts.push(m.codecShort);
    if (m.channels > 0) {
      const layout = m.channels === 8 ? '7.1' : m.channels === 6 ? '5.1' : m.channels === 2 ? '2.0' : m.channels === 1 ? '1.0' : '';
      const chText = t('player.trackChannels', { n: m.channels });
      parts.push(layout ? `${layout} (${chText})` : chText);
    }
    if (m.sampleRateHz > 0) {
      const khz = Number((m.sampleRateHz / 1000).toFixed(1));
      parts.push(t('player.trackKhz', { n: khz }));
    }
    if (m.bitDepth > 0) parts.push(`${m.bitDepth} bit`);
    if (m.isDefault) parts.push(t('player.trackDefault'));
    return parts.join(' · ');
  }

  private nativeAudioTracks(): PlayerTrack[] {
    const video = this.video as (HTMLVideoElement & { audioTracks?: { label?: string; language?: string; kind?: string }[] }) | null;
    const tracks = video?.audioTracks;
    if (!tracks) return [];
    const mkvTracks = this.mkvInfo?.audioTracks || [];
    const exactMatch = mkvTracks.length === tracks.length;
    const usedMkv = new Set<number>();
    const result: PlayerTrack[] = [];

    for (let i = 0; i < tracks.length; i++) {
      const nativeLabel = String(tracks[i].label || '').trim();
      const nativeLang = String(tracks[i].language || '').trim();
      const isGenericNative =
        !nativeLabel ||
        /^(?:track\s*\d+|audio[_\s-]?\d+|дорожка\s*\d+|und|unk|unknown|[a-z]{2,3}(?:[-_][a-z]{2,4})?)$/i.test(nativeLabel);

      let match: MkvAudioTrackInfo | undefined;
      if (exactMatch) {
        match = mkvTracks[i];
      } else if (mkvTracks.length > 0) {
        const targetLang = langDisplayName(nativeLang || (isGenericNative ? '' : nativeLabel));
        if (targetLang) {
          const j = mkvTracks.findIndex((mt, idx) => !usedMkv.has(idx) && langDisplayName(mt.lang || '') === targetLang);
          if (j >= 0) {
            usedMkv.add(j);
            match = mkvTracks[j];
          }
        }
        if (!match && i < mkvTracks.length && !usedMkv.has(i)) {
          usedMkv.add(i);
          match = mkvTracks[i];
        }
      }

      let titlePart = '';
      let detail = '';
      if (match) {
        titlePart =
          humanizeTrackName(match.name, match.lang, '') ||
          (!isGenericNative ? nativeLabel : '') ||
          humanizeTrackName(nativeLabel, nativeLang, t('player.unknownTrack', { n: i + 1 }));
        if (!isGenericNative && nativeLabel && !titlePart.toLowerCase().includes(nativeLabel.toLowerCase())) {
          titlePart = `${titlePart} · ${nativeLabel}`;
        }
        detail = this.formatMkvAudioDetails(match);
      } else {
        titlePart = humanizeTrackName(nativeLabel, nativeLang, t('player.unknownTrack', { n: i + 1 }));
        const extra =
          !isGenericNative && nativeLabel && !titlePart.toLowerCase().includes(nativeLabel.toLowerCase())
            ? nativeLabel
            : tracks[i].kind && tracks[i].kind !== 'main'
              ? String(tracks[i].kind)
              : '';
        detail = extra;
      }

      const audioLang = match?.lang || nativeLang || undefined;
      result.push({
        id: i,
        name: `${i + 1}. ${titlePart}`,
        ...(audioLang ? { lang: audioLang } : {}),
        ...(detail ? { detail } : {}),
        ...(match?.channels ? { channels: match.channels } : {}),
        ...(match?.codecShort ? { codec: match.codecShort } : {}),
      });
    }
    return result;
  }

  private onTimeUpdate = (): void => {
    const video = this.video;
    if (!video) return;
    const rawTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    if (
      player.value.open &&
      player.value.status === 'buffering' &&
      !this.promptingResume &&
      !video.paused &&
      !video.seeking
    ) {
      const nearTarget = this.lastSeekTarget == null || Math.abs(rawTime - this.lastSeekTarget) < 5;
      const pastFreeze = this.freezeDetectedAtPos == null || Math.abs(rawTime - this.freezeDetectedAtPos) > 0.15;
      if (nearTarget && pastFreeze && video.readyState >= 3) {
        this.onPlaying();
      } else if (nearTarget) {
        if (this.bufferingMediaPos == null) {
          this.bufferingMediaPos = rawTime;
        } else if (rawTime > this.bufferingMediaPos + 0.15) {
          this.onPlaying();
        }
      }
    } else {
      this.bufferingMediaPos = null;
      if (player.value.open && player.value.status === 'playing' && !video.paused && !video.seeking) {
        if (this.lastPlayCheckPos == null) {
          this.lastPlayCheckPos = rawTime;
          this.lastPlayCheckAt = Date.now();
        } else {
          const delta = rawTime - this.lastPlayCheckPos;
          if (Math.abs(delta) > 0.05) {
            if (delta > 0.05 && delta < 2.5) this.hasAdvancedInPlay = true;
            this.lastPlayCheckPos = rawTime;
            this.lastPlayCheckAt = Date.now();
            if (this.waitingDebounceTimer) {
              clearTimeout(this.waitingDebounceTimer);
              this.waitingDebounceTimer = undefined;
            }
          }
        }
      }
    }
    if (player.value.status === 'playing' && this.stallTimer) {
      clearTimeout(this.stallTimer);
      this.stallTimer = undefined;
    }
    let buffered = 0;
    try {
      if (video.buffered.length) buffered = Math.max(0, video.buffered.end(video.buffered.length - 1) - video.currentTime);
    } catch {
      buffered = 0;
    }
    if (
      this.lastSeekTarget != null &&
      (Math.abs((video.currentTime || 0) - this.lastSeekTarget) < 1.5 ||
        (this.seekAppliedAt > 0 &&
          ((!video.seeking && Date.now() - this.seekAppliedAt > 2500) ||
            Date.now() - this.seekAppliedAt > 8000)))
    ) {
      this.lastSeekTarget = null;
      this.seekAppliedAt = 0;
    }
    // While a seek is in flight the native element may momentarily report 0 or
    // the old position; keep the slider pinned to the seek target so it does
    // not flicker to the start and back.
    const seekInFlight = this.lastSeekTarget != null;
    const currentT = this.pendingSeek ?? (seekInFlight ? this.lastSeekTarget ?? 0 : video.currentTime || 0);
    const subT = Math.max(0, currentT - (settings.value.subtitleDelaySec || 0));
    if (this.mkvSubReader) this.mkvSubReader.update(subT);
    if (this.activeTextTrack) this.syncNativeTextTrackCue();
    let subPatch: { subtitleText?: string } | undefined;
    if (this.externalCues.length) {
      const nextSub = findActiveSubtitleText(this.externalCues, subT);
      if (nextSub !== this.lastSubtitleText) {
        this.lastSubtitleText = nextSub;
        subPatch = { subtitleText: nextSub };
      }
    }
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const nextEpPatch = this.computeNextEpisodePatch(currentT, duration);
    const effectiveHasNext = Boolean(
      nextEpPatch && 'nextEpisodeOffer' in nextEpPatch
        ? nextEpPatch.nextEpisodeOffer
        : player.value.nextEpisodeOffer,
    );
    const skipPatch = this.computeSkipOfferPatch(currentT, duration, effectiveHasNext);
    patchPlayer({
      currentTime: currentT,
      duration,
      buffered,
      ...(subPatch || {}),
      ...(nextEpPatch || {}),
      ...(skipPatch || {}),
    });
    this.savePosition();
  };

  private computeSkipOfferPatch(
    currentT: number,
    dur: number,
    hasNextEpisode: boolean,
  ): { skipOffer?: SkipOffer | undefined } | null {
    if (
      (!settings.value.skipIntroEnabled && !settings.value.skipPreviewEnabled && !this.previewTestOverride) ||
      player.value.live ||
      player.value.status === 'loading' ||
      player.value.status === 'buffering' ||
      this.introEditorOpen ||
      this.openingAutoSkipSuppressedByRewind ||
      this.promptingResume ||
      player.value.resumeOffer ||
      player.value.error ||
      hasNextEpisode ||
      this.pendingSeek != null
    ) {
      if (this.offerCountdownKind === 'skip') this.stopOfferCountdown();
      return player.value.skipOffer ? { skipOffer: undefined } : null;
    }
    const baseMinIntroSec = Number(settings.value.skipMinIntroSec) || 10;
    const manual = this.getCurrentManualSkipRanges();
    const manualLens: number[] = [];
    if (isValidManualSkipRange(manual.intro)) manualLens.push(manual.intro.endSec - manual.intro.startSec);
    if (isValidManualSkipRange(manual.preview)) manualLens.push(manual.preview.endSec - manual.preview.startSec);
    const minIntroSec = manualLens.length ? Math.max(5, Math.min(baseMinIntroSec, ...manualLens)) : baseMinIntroSec;
    const effectivePreviewEnabled = this.previewTestOverride
      ? true
      : resolveEffectivePreviewEnabled(settings.value.skipPreviewEnabled, this.currentSeason, this.currentEpisode);
    const windows = resolveSkipWindows(this.skipSegments, {
      skipIntroEnabled: settings.value.skipIntroEnabled,
      skipPreviewEnabled: effectivePreviewEnabled,
      minDurationSec: minIntroSec,
      durationSec: dur,
    });
    const win = windows.find((w) => currentT >= w.startSec && currentT < w.endSec - 3);
    if (win) {
      const key = `${win.kind}:${Math.round(win.startSec)}:${Math.round(win.endSec)}`;
      if (!this.isSkipWindowDismissed(win)) {
        const cur = player.value.skipOffer;
        if (!cur || cur.kind !== win.kind || cur.startSec !== win.startSec || cur.endSec !== win.endSec) {
          const countdownSec = resolveOpeningCountdownSec(
            settings.value.skipCountdownSec,
            this.currentSeason,
            this.currentEpisode,
            settings.value.skipSeasonPremiere3x,
          );
          const timerState = this.startOfferCountdown('skip', key, win.endSec - currentT - 1, countdownSec);
          return {
            skipOffer: {
              kind: win.kind,
              startSec: win.startSec,
              endSec: win.endSec,
              remainingSec: timerState.remainingSec,
              progress: timerState.progress,
            },
          };
        }
        return null;
      }
    }
    if (this.offerCountdownKind === 'skip') this.stopOfferCountdown();
    return player.value.skipOffer ? { skipOffer: undefined } : null;
  }

  private computeNextEpisodePatch(
    currentT: number,
    dur: number,
  ): { nextEpisodeOffer?: NextEpisodeOffer | undefined } | null {
    if (
      player.value.live ||
      player.value.status === 'loading' ||
      player.value.status === 'buffering' ||
      dur < NEXT_EPISODE_MIN_DURATION_SEC ||
      this.promptingResume ||
      player.value.resumeOffer ||
      player.value.error ||
      this.pendingSeek != null
    ) {
      if (this.offerCountdownKind === 'next') this.stopOfferCountdown();
      return player.value.nextEpisodeOffer ? { nextEpisodeOffer: undefined } : null;
    }
    const triggerAt = resolveCreditsTriggerSec(
      this.skipSegments,
      dur,
      settings.value.skipPreviewEnabled,
      NEXT_EPISODE_LEAD_SEC,
    );
    const remaining = dur - currentT;
    if (currentT >= triggerAt && remaining > 1 && !this.nextEpisodeDismissed) {
      const nextIndex = resolveNextAutoIndex(this.queue, this.index);
      if (nextIndex != null && this.queue[nextIndex]) {
        const cur = player.value.nextEpisodeOffer;
        if (!cur || cur.nextIndex !== nextIndex) {
          const timerState = this.startOfferCountdown('next', `next:${this.index}:${nextIndex}`, remaining - 1);
          return {
            nextEpisodeOffer: {
              nextIndex,
              title: this.queue[nextIndex].name,
              remainingSec: timerState.remainingSec,
              progress: timerState.progress,
            },
          };
        }
      }
      return null;
    }
    if (currentT < triggerAt - 5) {
      if (currentT < triggerAt - 15) {
        this.nextEpisodeDismissed = false;
      }
      if (this.offerCountdownKind === 'next') this.stopOfferCountdown();
      if (player.value.nextEpisodeOffer) {
        return { nextEpisodeOffer: undefined };
      }
    }
    return null;
  }

  private onPlaying = (): void => {
    if (this.promptingResume) {
      if (this.watchdog) clearTimeout(this.watchdog);
      this.watchdog = undefined;
      this.video?.pause();
      patchPlayer({ status: 'paused', controls: true });
      return;
    }
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    if (this.waitingDebounceTimer) clearTimeout(this.waitingDebounceTimer);
    this.waitingDebounceTimer = undefined;
    this.freezeDetectedAtPos = null;
    this.lastPlayCheckPos = this.video ? (Number.isFinite(this.video.currentTime) ? this.video.currentTime : 0) : null;
    this.lastPlayCheckAt = Date.now();
    this.bufferingMediaPos = null;
    this.attempts = 0;
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = undefined;
    if (!player.value.live) {
      this.syncAllTracks();
    }
    patchPlayer({
      status: 'playing',
      error: undefined,
      width: this.video?.videoWidth || player.value.width,
      height: this.video?.videoHeight || player.value.height,
    });
    // The element is gone or playing: buffering stats are no longer needed
    // unless the user currently has the Info panel open.
    if (!player.value.info) this.stopStreamInfo();
    this.scheduleHide();
    if (
      player.value.engine === 'native' &&
      !this.codecProbed &&
      isProbeableStreamUrl(this.currentStreamUrl)
    ) {
      this.codecProbed = true;
      const probeUrl = this.currentStreamUrl;
      const probeGen = this.generation;
      const probeHeaders = this.item?.headers;
      if (this.codecProbeDelayTimer) clearTimeout(this.codecProbeDelayTimer);
      this.codecProbeDelayTimer = setTimeout(() => {
        this.codecProbeDelayTimer = undefined;
        if (probeGen === this.generation && player.value.open && player.value.engine === 'native') {
          void this.probeNativeTorrentCodecs(probeUrl, probeGen, probeHeaders);
        }
      }, 1200);
    }
  };

  /** Re-evaluates the active subtitle cue after changing subtitleDelaySec. */
  refreshSubtitleSync(): void {
    const currentT = this.video ? this.video.currentTime || 0 : player.value.currentTime || 0;
    const subT = Math.max(0, currentT - (settings.value.subtitleDelaySec || 0));
    if (this.mkvSubReader) this.mkvSubReader.update(subT);
    if (this.activeTextTrack) this.syncNativeTextTrackCue();
    if (this.externalCues.length) {
      const nextSub = findActiveSubtitleText(this.externalCues, subT);
      if (nextSub !== this.lastSubtitleText) {
        this.lastSubtitleText = nextSub;
        patchPlayer({ subtitleText: nextSub });
      }
    }
  }

  private onPause = (): void => {
    if (!player.value.open || player.value.status === 'error') return;
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    if (this.waitingDebounceTimer) clearTimeout(this.waitingDebounceTimer);
    this.waitingDebounceTimer = undefined;
    this.freezeDetectedAtPos = null;
    this.lastPlayCheckPos = null;
    this.lastPlayCheckAt = 0;
    this.savePosition(true);
    patchPlayer({ status: 'paused', controls: true });
    this.clearHideTimer();
  };

  private checkPlaybackFreeze(): void {
    const video = this.video;
    if (
      !video ||
      this.androidActive ||
      !player.value.open ||
      player.value.status !== 'playing' ||
      video.paused ||
      video.ended ||
      video.seeking ||
      video.readyState < 1 ||
      this.promptingResume ||
      this.pendingSeek != null ||
      !this.hasAdvancedInPlay
    ) {
      this.lastPlayCheckPos = null;
      this.lastPlayCheckAt = 0;
      return;
    }
    const cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const now = Date.now();
    if (this.lastPlayCheckPos == null || Math.abs(cur - this.lastPlayCheckPos) > 0.04) {
      this.lastPlayCheckPos = cur;
      this.lastPlayCheckAt = now;
      return;
    }
    if (now - this.lastPlayCheckAt < 1800) return;
    let ahead = 0;
    try {
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= cur + 0.5 && video.buffered.end(i) > cur) {
          ahead = Math.max(ahead, video.buffered.end(i) - cur);
        }
      }
    } catch {
      ahead = 0;
    }
    if (ahead < 0.5) {
      this.enterBuffering(cur);
    }
  }

  private syncSeekBuffering(video: HTMLVideoElement, targetSec: number): void {
    if (!this.isTimeBuffered(video, targetSec)) {
      if (this.isLocalTorrent() || Boolean(this.item && providerForUrl(this.item.url))) {
        this.enterBuffering(null);
      }
    } else if (player.value.status === 'buffering') {
      if (this.stallTimer) clearTimeout(this.stallTimer);
      this.stallTimer = undefined;
      if (this.waitingDebounceTimer) clearTimeout(this.waitingDebounceTimer);
      this.waitingDebounceTimer = undefined;
      this.freezeDetectedAtPos = null;
      this.bufferingMediaPos = null;
      if (!player.value.info) this.stopStreamInfo();
      patchPlayer({ status: video.paused ? 'paused' : 'playing' });
    }
  }

  private enterBuffering(freezePos: number | null = null): void {
    if (!player.value.open || player.value.status === 'error' || this.promptingResume) return;
    if (this.waitingDebounceTimer) {
      clearTimeout(this.waitingDebounceTimer);
      this.waitingDebounceTimer = undefined;
    }
    this.freezeDetectedAtPos = freezePos;
    this.bufferingMediaPos = freezePos;
    if (this.offerCountdownKind === 'skip') this.stopOfferCountdown();
    patchPlayer({
      status: 'buffering',
      ...(player.value.skipOffer ? { skipOffer: undefined } : {}),
    });
    // Seek-triggered buffering must show the same stats window as startup
    // (progress, speed, peers), not the bare spinner: stream-info polling is
    // stopped when playback starts (onPlaying), so restart it here.
    // providerForUrl() is a no-op for streams without a stats provider, so
    // non-torrent playback keeps the plain buffering overlay.
    if (!this.streamInfoTimer && this.item) this.startStreamInfo(this.item.url, this.generation);
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = setTimeout(() => {
      if (!player.value.open || player.value.status !== 'buffering') return;
      logger.warn('player', 'Буферизация превысила таймаут');
      this.handleFailure(t('player.stalled'));
    }, this.deadlineMs());
  }

  private onWaiting = (): void => {
    if (!player.value.open || player.value.status === 'error' || this.promptingResume) return;
    if (player.value.status !== 'playing' || this.lastSeekTarget != null) {
      this.enterBuffering(null);
      return;
    }
    if (this.waitingDebounceTimer) return;
    this.waitingDebounceTimer = setTimeout(() => {
      this.waitingDebounceTimer = undefined;
      const v = this.video;
      if (!player.value.open || player.value.status !== 'playing' || this.promptingResume) return;
      if (v && (v.paused || v.ended)) return;
      this.enterBuffering(null);
    }, 450);
  };

  private onEnded = (): void => {
    if (!player.value.open || player.value.status === 'error') return;
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    if (this.waitingDebounceTimer) clearTimeout(this.waitingDebounceTimer);
    this.waitingDebounceTimer = undefined;
    this.freezeDetectedAtPos = null;
    this.lastPlayCheckPos = null;
    this.lastPlayCheckAt = 0;
    // VOD queues (movies/episodes) continue automatically. Live channels keep
    // their old behaviour: the stream can end without switching the channel.
    const nextIndex = !player.value.live && !this.nextEpisodeDismissed ? resolveNextAutoIndex(this.queue, this.index) : null;
    if (nextIndex != null) {
      this.savePosition(true);
      markEntryWatched(this.historyKey);
      this.clearHideTimer();
      logger.info('player', 'Автопереход к следующему ролику');
      this.zap(nextIndex - this.index);
      return;
    }
    this.savePosition(true);
    markEntryWatched(this.historyKey);
    patchPlayer({ status: 'paused', controls: true, currentTime: this.video?.duration || 0 });
    this.clearHideTimer();
  };

  private onNativeError = (): void => {
    if (!player.value.open || !this.item || this.ignoreNativeError) return;
    const err = this.video?.error;
    const code = err?.code;
    const codeName =
      code === 1
        ? 'MEDIA_ERR_ABORTED'
        : code === 2
          ? 'MEDIA_ERR_NETWORK'
          : code === 3
            ? 'MEDIA_ERR_DECODE'
            : code === 4
              ? 'MEDIA_ERR_SRC_NOT_SUPPORTED'
              : '';
    const msg = err?.message?.trim() || '';
    const head = codeName ? `${codeName} (${code})` : code != null ? `code ${code}` : '';
    const detail = head && msg ? `${head}: ${msg}` : head || msg;
    logger.warn('player', `native video error ${detail || 'unknown'}`);
    // Cold start on local torrent engines (webOS 22 / low-RAM TVs): piece 0 or
    // the initial HTTP response can fail transiently before peers warm up.
    // Automatically retry once while staying in the buffering state.
    if (
      this.isLocalTorrent() &&
      (code === 4 || code === 2) &&
      this.recoveries < 1 &&
      (this.video?.currentTime || 0) < 2
    ) {
      this.recoveries++;
      const gen = this.generation;
      logger.info('player', 'Локальный торрент: повторный запуск после холодного старта');
      patchPlayer({ status: 'loading', error: undefined });
      setTimeout(() => {
        if (gen !== this.generation || !player.value.open || !this.item) return;
        void this.loadCurrent();
      }, 1500);
      return;
    }
    const base = t('player.nativeError');
    this.handleFailure(detail ? `${base} [${detail}]` : base);
  };
}

export const playerController = new PlayerController();
