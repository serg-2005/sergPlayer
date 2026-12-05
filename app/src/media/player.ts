import Hls from 'hls.js';
import type { ErrorData } from 'hls.js';
import type { MediaItem } from '../data/models';
import { logger } from '../core/logger';
import { settings } from '../core/settings';
import { isHlsUrl } from '../core/utils';
import { describeFetchError, fetchText } from '../data/fetch';
import { emitModuleEvent } from '../modules/events';
import { providerForUrl } from '../modules/registry';
import { startPhoneServer } from '../core/phone-service';
import { isFavorite, toggleFavorite } from '../store/favorites';
import { history, recordPlay, updatePosition } from '../store/history';
import { toast } from '../store/ui';
import { t } from '../core/i18n';
import { describeCodecs } from './codecs';
import { MseTorrentFeeder, isTorrentStreamUrl } from './mse-torrent';
import { initialPlayerState, patchPlayer, player, type PlayerLevel, type PlayerTrack } from './player-state';

const HIDE_DELAY = 3500;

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
  private stallTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setInterval> | undefined;
  private streamInfoTimer: ReturnType<typeof setInterval> | undefined;
  private streamInfoController: AbortController | null = null;
  private lastSaved = 0;
  private resumeAt = 0;
  private promptingResume = false;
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
  private lastDecodeKey = '';
  /** CPU load/temperature poller (local phone service). */
  private sysInfoTimer: ReturnType<typeof setInterval> | undefined;
  private sysServer: { port: number; token: string; ips: string[] } | null = null;

  attach(video: HTMLVideoElement): void {
    this.video = video;
    video.addEventListener('loadedmetadata', this.onLoadedMetadata);
    video.addEventListener('timeupdate', this.onTimeUpdate);
    video.addEventListener('playing', this.onPlaying);
    video.addEventListener('pause', this.onPause);
    video.addEventListener('waiting', this.onWaiting);
    video.addEventListener('progress', this.onProgress);
    video.addEventListener('ended', this.onEnded);
    video.addEventListener('error', this.onNativeError);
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
      video.removeEventListener('timeupdate', this.onTimeUpdate);
      video.removeEventListener('playing', this.onPlaying);
      video.removeEventListener('pause', this.onPause);
      video.removeEventListener('waiting', this.onWaiting);
      video.removeEventListener('progress', this.onProgress);
      video.removeEventListener('ended', this.onEnded);
      video.removeEventListener('error', this.onNativeError);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        /* ignore */
      }
    }
    this.video = null;
    this.teardownEngine();
    // The element is gone: polling streamInfo and the save interval have
    // nothing to update, so stop them or the timers keep the controller
    // (and the UI state it patches) alive as a zombie.
    this.clearTimers();
    this.stopStreamInfo();
  }

  open(queue: MediaItem[], index: number, sourceId: string, sourceName: string, startAt = 0): void {
    patchPlayer({ preparing: undefined });
    const initial = queue[index];
    if (!initial) {
      logger.warn('player', 'Пустая очередь воспроизведения');
      return;
    }
    let list = queue;
    let chosen = index;
    if (initial.kind === 'live') {
      const live = queue.filter((item) => item.kind === 'live');
      const liveIndex = live.findIndex((item) => item.id === initial.id && item.url === initial.url);
      if (live.length && liveIndex >= 0) {
        list = live;
        chosen = liveIndex;
      }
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
    const saved = history.value.find((entry) => entry.sourceId === sourceId && entry.itemId === initial.id);
    const offered = Math.max(startAt, saved?.position ?? 0);
    const canResume =
      (initial.kind !== 'live' || (saved?.duration ?? 0) > 10) &&
      offered > 10 &&
      (!saved?.duration || offered < saved.duration - 5);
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
      favorite: isFavorite(sourceId, initial.id),
      audioTracks: [],
      audioIndex: 0,
      subtitleTracks: [],
      subtitleIndex: -1,
      levels: [],
      levelIndex: -1,
      streamInfo: undefined,
      resumeOffer: canResume
        ? { position: offered, duration: saved?.duration || 0 }
        : undefined,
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
    this.historyKey = '';
    this.generation++;
    this.pendingOpen = false;
    this.promptingResume = false;
    this.teardownEngine();
    this.clearTimers();
    this.stopStreamInfo();
    this.controlsPinned = false;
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
    });
    logger.info('player', 'Плеер закрыт');
  }

  togglePlay(): void {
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
    this.promptingResume = false;
    this.resumeAt = 0;
    patchPlayer({ resumeOffer: undefined, controls: true, currentTime: target });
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
    const video = this.video;
    if (!video || player.value.live || !Number.isFinite(video.duration)) return;
    const base = this.pendingSeek ?? video.currentTime;
    const target = Math.max(0, Math.min(video.duration - 0.5, base + seconds));
    this.pendingSeek = target;
    this.lastSeekTarget = target;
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
    this.seekTimer = setTimeout(() => this.commitSeek(), 6000);
  }

  /** Commit a held seek immediately (called on key-up of the seek button). */
  flushSeek(): void {
    if (this.pendingSeek != null) this.commitSeek();
  }

  seekToRatio(ratio: number): void {
    const video = this.video;
    if (!video || player.value.live || !Number.isFinite(video.duration)) return;
    this.cancelPendingSeek();
    const target = Math.max(0, Math.min(video.duration - 0.5, video.duration * ratio));
    this.lastSeekTarget = target;
    this.seekAppliedAt = Date.now();
    video.currentTime = target;
    this.showControls();
  }

  private cancelPendingSeek(): void {
    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = undefined;
    this.pendingSeek = null;
  }

  private commitSeek(): void {
    const target = this.pendingSeek;
    this.cancelPendingSeek();
    const video = this.video;
    if (target == null || !video || player.value.live || !Number.isFinite(video.duration)) return;
    const bounded = Math.max(0, Math.min(video.duration - 0.5, target));
    this.lastSeekTarget = bounded;
    this.seekAppliedAt = Date.now();
    try {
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
    this.resumeAt = 0;
    this.promptingResume = false;
    this.index = next;
    this.attempts = 0;
    this.altIndex = 0;
    this.recoveries = 0;
    patchPlayer({
      queueIndex: next,
      channelSelection: next,
      status: 'loading',
      error: undefined,
      resumeOffer: undefined,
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
    patchPlayer({ channelList: open, channelSelection: this.index, info: false, controls: true });
    this.clearHideTimer();
  }

  toggleInfo(): void {
    const info = !player.value.info;
    patchPlayer({ info, channelList: false, controls: true });
    // Opening the panel holds the controls; closing it hands them back to the
    // auto-hide timer so the bar does not stay on screen forever.
    this.scheduleHide();
  }

  closeOverlays(): boolean {
    if (player.value.channelList || player.value.info) {
      patchPlayer({ channelList: false, info: false });
      this.scheduleHide();
      return true;
    }
    return false;
  }

  toggleFavorite(): void {
    if (!this.item) return;
    const added = toggleFavorite(this.sourceId, this.item.id);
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

  setLevel(index: number): void {
    if (!this.hls) return;
    this.hls.currentLevel = index;
    patchPlayer({ levelIndex: index, controls: true });
    this.scheduleHide();
  }

  setAudio(index: number): void {
    if (this.hls) {
      this.hls.audioTrack = index;
    } else {
      const video = this.video as (HTMLVideoElement & { audioTracks?: { enabled: boolean }[] }) | null;
      const tracks = video?.audioTracks;
      if (tracks) {
        for (let i = 0; i < tracks.length; i++) tracks[i].enabled = i === index;
      }
    }
    patchPlayer({ audioIndex: index, controls: true });
    this.scheduleHide();
  }

  setSubtitle(index: number): void {
    if (this.hls) {
      this.hls.subtitleTrack = index;
    } else if (this.video) {
      const tracks = this.video.textTracks;
      for (let i = 0; i < tracks.length; i++) {
        tracks[i].mode = i === index ? 'showing' : 'disabled';
      }
    }
    patchPlayer({ subtitleIndex: index, controls: true });
    this.scheduleHide();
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
    if (player.value.status === 'playing' && !player.value.channelList && !player.value.info && !this.video?.paused) {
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
    if (player.value.channelList || player.value.info) return;
    this.hideTimer = setTimeout(() => this.hideControls(), HIDE_DELAY);
  }

  private clearTimers(): void {
    this.clearHideTimer();
    this.cancelPendingSeek();
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = undefined;
    if (this.saveTimer) clearInterval(this.saveTimer);
    this.saveTimer = undefined;
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    if (this.decodeTimer) clearInterval(this.decodeTimer);
    this.decodeTimer = undefined;
    if (this.sysInfoTimer) clearInterval(this.sysInfoTimer);
    this.sysInfoTimer = undefined;
  }

  /**
   * CPU load and temperature for the info overlay. The webview cannot read
   * /proc, so the app's own phone service exposes /api/sysinfo (local only).
   */
  private pollSysInfo(): void {
    if (!player.value.open || this.sysInfoTimer == null) return;
    const ask = async (): Promise<void> => {
      try {
        if (!this.sysServer) {
          const server = await startPhoneServer();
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
            const data = JSON.parse(text) as { ok?: boolean; load1?: number | null; cpuTempC?: number | null };
            if (!data.ok) return;
            patchPlayer({
              sysInfo: {
                load1: typeof data.load1 === 'number' ? data.load1 : 0,
                cpuTempC: typeof data.cpuTempC === 'number' ? data.cpuTempC : null,
              },
            });
            return;
          } catch (error) {
            lastError = error;
          }
        }
        throw lastError instanceof Error ? lastError : new Error('sysinfo недоступен');
      } catch {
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
    let frames = 0;
    let done = false;
    const started = performance.now();
    // A TV renders native video through a separate plane: callbacks may never
    // fire. Stop the measurement instead of hanging busy forever.
    const fallback = window.setTimeout(() => {
      if (done) return;
      done = true;
      this.vfcBusy = false;
      if (frames < 2) this.vfcUnsupported = true;
    }, 2500);
    const loop = (): void => {
      if (done) return;
      frames++;
      const elapsed = performance.now() - started;
      if (elapsed >= 1000) {
        done = true;
        window.clearTimeout(fallback);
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
    this.stopStreamInfo();
    const provider = providerForUrl(url);
    if (!provider) return;
    patchPlayer({ streamInfo: { info: null } });
    const poll = async (): Promise<void> => {
      this.streamInfoController?.abort();
      const controller = new AbortController();
      this.streamInfoController = controller;
      try {
        const info = await provider.getInfo(url, controller.signal);
        if (generation !== this.generation) return;
        patchPlayer({ streamInfo: { info, error: info ? undefined : 'no-data' } });
      } catch (error) {
        if (generation !== this.generation) return;
        patchPlayer({ streamInfo: { info: null, error: describeFetchError(error) } });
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

  private teardownEngine(): void {
    this.ignoreNativeError = true;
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
      try {
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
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
    const preference = settings.value.playerEngine;
    if (preference === 'native') return nativeHls ? 'native' : hlsSupported ? 'hlsjs' : 'native';
    // Some catalogs expose separate HLS audio tracks and quality levels. Native
    // TV HLS hides both, so their parser marks items for HLS.js when available.
    if (this.queue[this.index]?.forceHlsjs && hlsSupported) return 'hlsjs';
    if (preference === 'hlsjs') return hlsSupported ? 'hlsjs' : 'native';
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
      this.historyKey = recordPlay(this.sourceId, item).key;
    }
    if (Object.keys(item.headers || {}).some((key) => /user-agent|referer/i.test(key))) {
      logger.warn('player', 'UA/Referer из плейлиста нельзя передать браузерным плеером; нужен прокси');
    }
    const generation = ++this.generation;
    this.pendingOpen = false;
    this.teardownEngine();
    this.clearTimers();
    this.decodeHint = null;
    this.vfcMode = null;
    this.vfcUnsupported = false;
    this.lastDecodeKey = '';
    this.decodeTimer = setInterval(() => this.assessDecode(), 5000);
    this.sysInfoTimer = setInterval(() => this.pollSysInfo(), 5000);
    this.pollSysInfo();
    // Buffering overlay: a module info provider claiming this URL publishes
    // live data while the stream starts. Restart it for the same item too
    // (fail() stops the polling, retry() must bring it back).
    if (changed || !player.value.streamInfo) this.startStreamInfo(item.url, generation);
    patchPlayer({
      status: 'loading',
      item,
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
      favorite: isFavorite(this.sourceId, item.id),
      info: false,
    });

    const url = this.altIndex > 0 && item.altUrls?.[this.altIndex - 1] ? item.altUrls[this.altIndex - 1] : item.url;
    const engine = this.chooseEngine(url);
    patchPlayer({ engine });

    this.startWatchdog(generation, engine);

    // Local torrent streams play through the NATIVE engine by default: it
    // demuxes/decodes the original container bytes itself (MKV/HEVC/HE-AAC/AC3,
    // seek via Range) and the torrent engine caches on disk, so there is no
    // remux and no webview back-buffer OOM. The MSE remux path (with explicit
    // back-buffer eviction) is opt-in via the 'mse' engine setting.
    if (
      isTorrentStreamUrl(url) &&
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
          if (generation === this.generation) this.autoplay();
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
          setTimeout(() => {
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
      void mediaCapabilitiesHonest()
        .then((ok) => {
          if (!ok) return;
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
              this.decodeHint = info.powerEfficient ? 'hw' : 'sw';
              this.assessDecode();
            });
        })
        .catch(() => undefined);
    }
  }

  private syncHlsTracks(): void {
    const hls = this.hls;
    if (!hls) return;
    const audioTracks: PlayerTrack[] = (hls.audioTracks || []).map((track, index) => ({
      id: index,
      name: this.item?.audioNames?.[index] || track.name || track.lang || t('player.unknownTrack', { n: index + 1 }),
      lang: track.lang,
    }));
    const subtitleTracks: PlayerTrack[] = (hls.subtitleTracks || []).map((track, index) => ({
      id: index,
      name: track.name || track.lang || t('player.unknownTrack', { n: index + 1 }),
      lang: track.lang,
    }));
    patchPlayer({
      audioTracks,
      audioIndex: hls.audioTrack >= 0 ? hls.audioTrack : 0,
      subtitleTracks,
      subtitleIndex: hls.subtitleTrack,
    });
  }

  private startWatchdog(generation: number, engine: 'native' | 'hlsjs'): void {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdogEngine = engine;
    this.watchdog = setTimeout(() => {
      if (generation !== this.generation) return;
      if (player.value.status === 'playing') return;
      logger.warn('player', `Таймаут запуска (${engine})`);
      this.handleFailure(t('player.timeoutError'));
    }, this.deadlineMs());
  }

  /** Local torrent streams buffer from a P2P swarm and need a longer leash. */
  private isLocalTorrent(): boolean {
    const url = this.item?.url || '';
    return /\/torrent\/stream\//.test(url) || /^https?:\/\/127\.0\.0\.1/.test(url);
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
    this.stopStreamInfo();
    this.savePosition(true);
    patchPlayer({ status: 'error', error: message, controls: true, live: player.value.live });
    logger.error('player', `Ошибка воспроизведения: ${message}`, { url: this.item?.url });
  }

  private savePosition(force = false, positionOverride?: number): void {
    const video = this.video;
    if (!video || !this.historyKey) return;
    if (this.promptingResume || player.value.resumeOffer) return;
    if (player.value.live || !Number.isFinite(video.duration) || video.duration <= 0) return;
    if (!force && Date.now() - this.lastSaved < 8000) return;
    this.lastSaved = Date.now();
    updatePosition(this.historyKey, positionOverride ?? video.currentTime, video.duration);
  }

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
    patchPlayer({
      duration,
      live,
      width: video.videoWidth || 0,
      height: video.videoHeight || 0,
      ...(player.value.engine === 'hlsjs'
        ? {}
        : {
            subtitleTracks: this.nativeSubtitleTracks(),
            audioTracks: this.nativeAudioTracks(),
          }),
    });
    if (!this.saveTimer) {
      this.saveTimer = setInterval(() => this.savePosition(), 10_000);
    }
  };

  private nativeSubtitleTracks(): PlayerTrack[] {
    const video = this.video;
    if (!video) return [];
    const tracks: PlayerTrack[] = [];
    for (let i = 0; i < video.textTracks.length; i++) {
      const track = video.textTracks[i];
      tracks.push({ id: i, name: track.label || track.language || t('player.unknownTrack', { n: i + 1 }), lang: track.language });
    }
    return tracks;
  }

  private nativeAudioTracks(): PlayerTrack[] {
    const video = this.video as (HTMLVideoElement & { audioTracks?: { label?: string; language?: string }[] }) | null;
    const tracks = video?.audioTracks;
    if (!tracks) return [];
    const result: PlayerTrack[] = [];
    for (let i = 0; i < tracks.length; i++) {
      result.push({ id: i, name: tracks[i].label || tracks[i].language || t('player.unknownTrack', { n: i + 1 }) });
    }
    return result;
  }

  private onTimeUpdate = (): void => {
    const video = this.video;
    if (!video) return;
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
    if (this.lastSeekTarget != null && Math.abs((video.currentTime || 0) - this.lastSeekTarget) < 1.5) {
      this.lastSeekTarget = null;
      this.seekAppliedAt = 0;
    }
    // While a seek is in flight the native element may momentarily report 0 or
    // the old position; keep the slider pinned to the seek target so it does
    // not flicker to the start and back.
    const seekInFlight = this.lastSeekTarget != null;
    patchPlayer({
      currentTime: this.pendingSeek ?? (seekInFlight ? this.lastSeekTarget ?? 0 : video.currentTime || 0),
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      buffered,
    });
    this.savePosition();
  };

  private onPlaying = (): void => {
    if (this.promptingResume) {
      this.video?.pause();
      patchPlayer({ status: 'paused', controls: true });
      return;
    }
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    this.attempts = 0;
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = undefined;
    patchPlayer({
      status: 'playing',
      error: undefined,
      width: this.video?.videoWidth || player.value.width,
      height: this.video?.videoHeight || player.value.height,
    });
    // The stream has started: buffering stats are no longer needed.
    this.stopStreamInfo();
    this.scheduleHide();
  };

  private onPause = (): void => {
    if (!player.value.open || player.value.status === 'error') return;
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    patchPlayer({ status: 'paused', controls: true });
    this.clearHideTimer();
  };

  private onWaiting = (): void => {
    if (!player.value.open || player.value.status === 'error') return;
    patchPlayer({ status: 'buffering' });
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
  };

  private onEnded = (): void => {
    if (!player.value.open || player.value.status === 'error') return;
    if (this.stallTimer) clearTimeout(this.stallTimer);
    this.stallTimer = undefined;
    // VOD queues (movies/episodes) continue automatically. Live channels keep
    // their old behaviour: the stream can end without switching the channel.
    if (!player.value.live && this.index < this.queue.length - 1) {
      this.savePosition(true);
      this.clearHideTimer();
      logger.info('player', 'Автопереход к следующему ролику');
      this.zap(1);
      return;
    }
    this.savePosition(true);
    patchPlayer({ status: 'paused', controls: true, currentTime: this.video?.duration || 0 });
    this.clearHideTimer();
  };

  private onNativeError = (): void => {
    if (!player.value.open || !this.item || this.ignoreNativeError) return;
    const code = this.video?.error?.code;
    logger.warn('player', `native video error ${code ?? 'unknown'}`);
    this.handleFailure(t('player.nativeError'));
  };
}

export const playerController = new PlayerController();
