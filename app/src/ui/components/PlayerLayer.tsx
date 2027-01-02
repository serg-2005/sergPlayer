import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  ExternalLink,
  FastForward,
  Gauge,
  Info,
  ListOrdered,
  ListVideo,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Send,
  SkipBack,
  SkipForward,
  Star,
  Subtitles,
  Volume2,
  WifiOff,
  X,
} from 'lucide-preact';
import type { EpgProgramme, MediaItem } from '../../data/models';
import { nowNext } from '../../data/parsers/xmltv';
import { activeChapterIndex, playerController } from '../../media/player';
import { langDisplayName } from '../../media/mkv-subtitles';
import { patchPlayer, player, type SkipOffer, type VideoAspectMode } from '../../media/player-state';
import { formatClock, formatTime, isHlsUrl, maskUrl } from '../../core/utils';
import { platformInfo } from '../../core/platform';
import { t } from '../../core/i18n';
import { focusElement, focusFirst, focusedElement, setActiveScope } from '../../core/focus';
import { pushKeyHandler, pushKeyUpHandler } from '../../core/input';
import { settings, updateSettings, DEFAULT_SETTINGS, type SubtitleColor } from '../../core/settings';
import { channelEpgId, ensureEpg, epgProgrammeIndex, epgRuntimes, runtimes } from '../../store/data';
import { getSource } from '../../store/sources';
import { dialogStack, hasDialog, openDialog } from '../../store/ui';
import { STORE_SHELL } from '../../core/build';
import { maybeAutoReportPlayerError, promptAndSendDiagnosticReport } from '../../core/diagnostics-report';
import { IntroEditorOverlay } from './IntroEditorOverlay';

const DRAWER_WINDOW = 60;
/** How long after opening a channel a late guide may bring the info panel up. */
const EPG_REVEAL_WINDOW = 180_000;

const SUBTITLE_COLOR_HEX: Record<SubtitleColor, string> = {
  white: '#ffffff',
  yellow: '#fde047',
  cyan: '#67e8f9',
  green: '#86efac',
};

function aspectLabel(mode: VideoAspectMode): string {
  switch (mode) {
    case 'zoom':
      return t('player.aspectZoom');
    case 'cover':
      return t('player.aspectCover');
    case 'fill':
      return t('player.aspectFill');
    case '4:3':
      return t('player.aspect43');
    default:
      return t('player.aspectContain');
  }
}

function aspectClassName(mode: VideoAspectMode): string {
  return mode === '4:3' ? 'aspect-4-3' : `aspect-${mode}`;
}

function skipOfferTitle(kind: SkipOffer['kind']): string {
  switch (kind) {
    case 'recap_intro':
      return t('player.skipRecapIntro');
    case 'preview':
      return t('player.skipPreview');
    case 'recap':
      return t('player.skipRecap');
    default:
      return t('player.skipIntro');
  }
}

/**
 * Computes oversized container box dimensions so LG webOS hardware video plane
 * (which ignores `object-fit: cover` and letterboxes inside the `<video>` box)
 * actually crops black bars for both true 21:9 encodes and 16:9 letterboxed encodes.
 */
function computeVideoAspectStyle(
  mode: VideoAspectMode,
  videoWidth: number,
  videoHeight: number,
): JSX.CSSProperties {
  const naturalRatio = videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 0;
  const SCREEN_RATIO = 16 / 9;

  if (mode === 'zoom') {
    const scale = 1.16;
    const pct = `${(scale * 100).toFixed(2)}%`;
    const off = `${(-((scale - 1) * 50)).toFixed(2)}%`;
    return {
      width: pct,
      height: pct,
      left: off,
      top: off,
      right: 'auto',
      bottom: 'auto',
      objectFit: 'contain',
    };
  }
  if (mode === 'cover') {
    const scale = naturalRatio > 1.83 ? Math.min(1.55, naturalRatio / SCREEN_RATIO) : 1.34;
    const pct = `${(scale * 100).toFixed(2)}%`;
    const off = `${(-((scale - 1) * 50)).toFixed(2)}%`;
    return {
      width: pct,
      height: pct,
      left: off,
      top: off,
      right: 'auto',
      bottom: 'auto',
      objectFit: 'contain',
    };
  }
  if (mode === 'fill') {
    if (naturalRatio > 1.70 && naturalRatio <= 1.83) {
      return {
        width: '100%',
        height: '134%',
        left: '0',
        top: '-17%',
        right: 'auto',
        bottom: 'auto',
        objectFit: 'fill',
      };
    }
    return {
      width: '100%',
      height: '100%',
      left: '0',
      top: '0',
      right: 'auto',
      bottom: 'auto',
      objectFit: 'fill',
    };
  }
  if (mode === '4:3') {
    return {
      width: '75%',
      height: '100%',
      left: '12.5%',
      top: '0',
      right: 'auto',
      bottom: 'auto',
      objectFit: 'fill',
    };
  }
  return {};
}

export function PlayerLayer(): JSX.Element {
  const snapshot = player.value;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const chaptersDrawerRef = useRef<HTMLDivElement | null>(null);
  const bottomControlsRef = useRef<HTMLDivElement | null>(null);
  const chaptersBtnRef = useRef<HTMLButtonElement | null>(null);
  const introBtnRef = useRef<HTMLButtonElement | null>(null);
  const subtitlesBtnRef = useRef<HTMLButtonElement | null>(null);
  const pendingBottomFocusRef = useRef<(() => HTMLElement | null) | null>(null);
  const subFocusTimerRef = useRef<number>(0);
  const subFocusRafRef = useRef<number>(0);
  const resumeBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextEpBtnRef = useRef<HTMLButtonElement | null>(null);
  const skipBtnRef = useRef<HTMLButtonElement | null>(null);
  const subSettingsRef = useRef<HTMLDivElement | null>(null);
  const subSettingsOpenRef = useRef(false);
  const introEditorOpenRef = useRef(false);
  const buttonsModeRef = useRef(false);
  const revealedForRef = useRef<string>('');
  const openedAtRef = useRef(Date.now());
  const [buttonsMode, setButtonsMode] = useState(false);
  const [subSettingsOpen, setSubSettingsOpen] = useState(false);
  const [introEditorOpen, setIntroEditorOpen] = useState(false);
  subSettingsOpenRef.current = subSettingsOpen;
  introEditorOpenRef.current = introEditorOpen;
  const [clock, setClock] = useState(Date.now());
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const onOnline = (): void => setOnline(true);
    const onOffline = (): void => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine !== online) {
      setOnline(navigator.onLine);
    }
  }, [snapshot.status, online]);
  const prevStatusRef = useRef(snapshot.status);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pulseSeqRef = useRef(0);
  const [actionPulse, setActionPulse] = useState<{
    kind: 'play' | 'pause' | 'rate' | 'aspect';
    label?: string;
    seq: number;
  } | null>(null);

  const triggerActionPulse = (
    kind: 'play' | 'pause' | 'rate' | 'aspect',
    label?: string,
    durationMs?: number,
  ): void => {
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    const seq = ++pulseSeqRef.current;
    const ttl = durationMs ?? (kind === 'aspect' ? 2300 : kind === 'play' || kind === 'pause' ? 2000 : 700);
    setActionPulse({ kind, label, seq });
    pulseTimerRef.current = setTimeout(() => {
      if (pulseSeqRef.current === seq) setActionPulse(null);
    }, ttl);
  };

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = snapshot.status;
    if (snapshot.resumeOffer || snapshot.error) return;
    if (snapshot.status === 'paused' && (prev === 'playing' || prev === 'buffering')) {
      triggerActionPulse('pause');
    } else if (snapshot.status === 'playing' && prev === 'paused') {
      triggerActionPulse('play');
    }
  }, [snapshot.status, snapshot.resumeOffer, snapshot.error]);

  const itemSourceId = snapshot.item?.sourceId || snapshot.sourceId;
  const source = itemSourceId ? getSource(itemSourceId) : undefined;
  const playlist = itemSourceId ? runtimes.value[itemSourceId]?.playlist : undefined;
  const epgRuntime = itemSourceId ? epgRuntimes.value[itemSourceId] : undefined;
  const epg = epgRuntime?.data;
  const isLiveChannel = snapshot.item?.kind === 'live';
  const tz = settings.value.timezoneOffset;

  const epgIndex = useMemo(() => (epg ? epgProgrammeIndex(epg) : undefined), [epg]);
  const epgChannels = useMemo(
    () => new Map((epg?.channels ?? []).map((channel) => [channel.id, channel])),
    [epg],
  );
  const epgId = epg && snapshot.item ? channelEpgId(epg, snapshot.item) : null;
  const programmes = epgId ? epgIndex?.get(epgId) : undefined;
  const { now, next } = isLiveChannel ? nowNext(programmes, clock) : {};
  const epgChannel = epgId ? epgChannels.get(epgId) : undefined;
  const logo = snapshot.item?.logo || epgChannel?.icon;
  const description = (now?.description || snapshot.item?.description || '').trim();
  const showDescription = !!description && description !== snapshot.item?.name;

  const channelNow = (item: MediaItem): EpgProgramme | undefined => {
    if (!epg) return undefined;
    const id = channelEpgId(epg, item);
    return id ? nowNext(epgIndex?.get(id), clock).now : undefined;
  };

  const logoFor = (item: MediaItem): string | undefined => {
    if (item.logo) return item.logo;
    if (!epg) return undefined;
    const id = channelEpgId(epg, item);
    return id ? epgChannels.get(id)?.icon : undefined;
  };

  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [snapshot.item?.id]);

  useEffect(() => {
    if (!isLiveChannel || !source || epg) return;
    // Let the stream start before a large guide is downloaded and parsed:
    // the channel picture must not compete with 50 MB of XMLTV.
    const timer = setTimeout(() => void ensureEpg(source, playlist), 2000);
    return () => clearTimeout(timer);
  }, [isLiveChannel, source?.id, source?.updatedAt, playlist?.fetchedAt, epg]);

  // A full guide can take minutes on its first run: once it names the current
  // programme, bring the info panel up so the viewer actually sees it.
  useEffect(() => {
    const key = snapshot.item?.id || '';
    if (!now || !key || revealedForRef.current === key) return;
    revealedForRef.current = key;
    if (Date.now() - openedAtRef.current < EPG_REVEAL_WINDOW && !hasDialog() && !subSettingsOpenRef.current && !introEditorOpenRef.current && !snapshot.error) {
      playerController.showControls();
    }
  }, [now?.title, now?.start, snapshot.item?.id]);

  const setButtonsModeState = (enabled: boolean): void => {
    buttonsModeRef.current = enabled;
    setButtonsMode(enabled);
    playerController.setControlsPinned(enabled);
  };

  const enterButtons = (): void => {
    setButtonsModeState(true);
    setActiveScope('overlay');
    const target = bottomControlsRef.current?.querySelector<HTMLElement>(
      '[data-focusable]:not([data-disabled])',
    );
    focusElement(target ?? null);
  };

  const leaveButtons = (): void => {
    clearPendingBottomFocus();
    setButtonsModeState(false);
    setActiveScope('overlay', { focus: false });
  };

  useEffect(() => {
    return () => {
      if (subFocusRafRef.current) cancelAnimationFrame(subFocusRafRef.current);
      if (subFocusTimerRef.current) window.clearTimeout(subFocusTimerRef.current);
      subFocusRafRef.current = 0;
      subFocusTimerRef.current = 0;
      pendingBottomFocusRef.current = null;
      playerController.setControlsPinned(false);
      buttonsModeRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (videoRef.current) playerController.attach(videoRef.current);
    return () => {
      playerController.detach();
      setActiveScope('content');
    };
  }, []);

  const dialogsOpen = dialogStack.value.length > 0;

  useEffect(() => {
    if (snapshot.error) {
      maybeAutoReportPlayerError(snapshot.error);
    }
  }, [snapshot.error]);

  useEffect(() => {
    const errorVisible =
      (snapshot.status === 'error' || Boolean(snapshot.error)) &&
      !snapshot.resumeOffer &&
      !dialogsOpen &&
      !subSettingsOpen &&
      !introEditorOpen;
    if (!errorVisible) return;
    setActiveScope('overlay', { focus: false });
    const focusErr = (): void => {
      const s = player.value;
      if (
        (s.status !== 'error' && !s.error) ||
        s.resumeOffer ||
        hasDialog() ||
        subSettingsOpenRef.current ||
        introEditorOpenRef.current
      ) {
        return;
      }
      const target =
        document.querySelector<HTMLElement>('.player-error [data-autofocus]:not([disabled])') ||
        document.querySelector<HTMLElement>('.player-error [data-focusable]:not([disabled])');
      if (target) focusElement(target);
      else focusFirst('overlay');
    };
    focusErr();
    const raf = requestAnimationFrame(() => {
      const el = focusedElement();
      if (!el || !el.closest('.player-error')) focusErr();
    });
    const tmr1 = window.setTimeout(() => {
      const el = focusedElement();
      if (!el || !el.closest('.player-error')) focusErr();
    }, 80);
    const tmr2 = window.setTimeout(() => {
      const el = focusedElement();
      if (!el || !el.closest('.player-error')) focusErr();
    }, 200);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(tmr1);
      window.clearTimeout(tmr2);
    };
  }, [snapshot.status, snapshot.error, snapshot.resumeOffer, dialogsOpen, subSettingsOpen, introEditorOpen]);

  useEffect(() => {
    if (!snapshot.resumeOffer || dialogsOpen) return;
    setActiveScope('overlay', { focus: false });
    const focusResume = (): void => {
      if (!player.value.resumeOffer || hasDialog()) return;
      const target =
        resumeBtnRef.current ||
        document.querySelector<HTMLElement>('.player-resume-actions [data-focusable]:not([disabled])');
      if (target) focusElement(target);
      else focusFirst('overlay');
    };
    focusResume();
    const raf = requestAnimationFrame(() => {
      if (hasDialog()) return;
      const el = focusedElement();
      if (!el || !el.closest('.player-resume')) focusResume();
    });
    const tmr = window.setTimeout(() => {
      if (hasDialog()) return;
      const el = focusedElement();
      if (!el || !el.closest('.player-resume')) focusResume();
    }, 80);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(tmr);
    };
  }, [snapshot.resumeOffer, dialogsOpen]);

  const nextEpisodeVisible = Boolean(
    snapshot.nextEpisodeOffer &&
    !snapshot.resumeOffer &&
    snapshot.status !== 'loading' &&
    snapshot.status !== 'buffering' &&
    snapshot.status !== 'error' &&
    !snapshot.channelList &&
    !snapshot.chaptersOpen &&
    !snapshot.info &&
    !subSettingsOpen &&
    !introEditorOpen &&
    !dialogsOpen,
  );

  const skipOfferVisible = Boolean(
    snapshot.skipOffer &&
    !nextEpisodeVisible &&
    !snapshot.resumeOffer &&
    snapshot.status !== 'loading' &&
    snapshot.status !== 'buffering' &&
    snapshot.status !== 'error' &&
    !snapshot.channelList &&
    !snapshot.chaptersOpen &&
    !snapshot.info &&
    !subSettingsOpen &&
    !introEditorOpen &&
    !dialogsOpen,
  );

  useEffect(() => {
    if (!skipOfferVisible || hasDialog()) return;
    const focusSkip = (): void => {
      if (!player.value.skipOffer || player.value.nextEpisodeOffer || hasDialog() || subSettingsOpenRef.current || introEditorOpenRef.current) return;
      const target =
        skipBtnRef.current ||
        document.querySelector<HTMLElement>('.player-skip-intro-actions [data-focusable]:not([disabled])');
      if (target) focusElement(target);
    };
    focusSkip();
    const raf = requestAnimationFrame(() => {
      const el = focusedElement();
      if (!el || !el.closest('.player-skip-intro-actions')) focusSkip();
    });
    const tmr = window.setTimeout(() => {
      const el = focusedElement();
      if (!el || !el.closest('.player-skip-intro-actions')) focusSkip();
    }, 80);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(tmr);
    };
  }, [skipOfferVisible]);

  useEffect(() => {
    if (!nextEpisodeVisible || hasDialog()) return;
    const focusNext = (): void => {
      if (!player.value.nextEpisodeOffer || hasDialog() || subSettingsOpenRef.current || introEditorOpenRef.current) return;
      const target =
        nextEpBtnRef.current ||
        document.querySelector<HTMLElement>('.player-next-up-actions [data-focusable]:not([disabled])');
      if (target) focusElement(target);
    };
    focusNext();
    const raf = requestAnimationFrame(() => {
      const el = focusedElement();
      if (!el || !el.closest('.player-next-up-actions')) focusNext();
    });
    const tmr = window.setTimeout(() => {
      const el = focusedElement();
      if (!el || !el.closest('.player-next-up-actions')) focusNext();
    }, 80);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(tmr);
    };
  }, [nextEpisodeVisible]);

  useEffect(() => {
    if (!snapshot.channelList || !drawerRef.current) return;
    const selected = drawerRef.current.querySelector<HTMLElement>('.channel-drawer-row.selected');
    selected?.scrollIntoView({ block: 'nearest' });
  }, [snapshot.channelSelection, snapshot.channelList]);

  useEffect(() => {
    if (!snapshot.chaptersOpen || !chaptersDrawerRef.current) return;
    const selected = chaptersDrawerRef.current.querySelector<HTMLElement>('.channel-drawer-row.selected');
    selected?.scrollIntoView({ block: 'nearest' });
    if (selected && !hasDialog() && !subSettingsOpenRef.current && !introEditorOpenRef.current) {
      focusElement(selected);
    }
    const raf = requestAnimationFrame(() => {
      if (!player.value.chaptersOpen || hasDialog() || subSettingsOpenRef.current || introEditorOpenRef.current || !chaptersDrawerRef.current) return;
      const cur = chaptersDrawerRef.current.querySelector<HTMLElement>('.channel-drawer-row.selected');
      if (cur && focusedElement() !== cur) focusElement(cur);
    });
    return () => cancelAnimationFrame(raf);
  }, [snapshot.chapterSelection, snapshot.chaptersOpen]);

  const focusBottomControl = (preferred?: HTMLElement | null): void => {
    if (preferred && document.contains(preferred) && !preferred.hasAttribute('disabled')) {
      focusElement(preferred);
      return;
    }
    const btn = bottomControlsRef.current?.querySelector<HTMLElement>('[data-focusable]:not([disabled])');
    if (btn) focusElement(btn);
  };

  const clearPendingBottomFocus = (): void => {
    if (subFocusRafRef.current) {
      cancelAnimationFrame(subFocusRafRef.current);
      subFocusRafRef.current = 0;
    }
    if (subFocusTimerRef.current) {
      window.clearTimeout(subFocusTimerRef.current);
      subFocusTimerRef.current = 0;
    }
    pendingBottomFocusRef.current = null;
  };

  const focusControlButton = (getTarget: () => HTMLElement | null): void => {
    clearPendingBottomFocus();
    pendingBottomFocusRef.current = getTarget;
    setButtonsModeState(true);
    playerController.setControlsPinned(true);
    const tryFocus = (attempt: number): void => {
      if (!player.value.open || hasDialog() || subSettingsOpenRef.current || introEditorOpenRef.current || !pendingBottomFocusRef.current) return;
      const target = getTarget();
      const bottomBar = target?.closest('.player-bottom');
      if (target && document.contains(target) && !target.hasAttribute('disabled') && (!bottomBar || bottomBar.classList.contains('visible'))) {
        focusElement(target);
        return;
      }
      if (attempt < 2) {
        subFocusRafRef.current = requestAnimationFrame(() => {
          subFocusRafRef.current = 0;
          tryFocus(attempt + 1);
        });
      }
    };
    const immediate = getTarget();
    const immediateBar = immediate?.closest('.player-bottom');
    if (immediate && document.contains(immediate) && !immediate.hasAttribute('disabled') && (!immediateBar || immediateBar.classList.contains('visible'))) {
      focusElement(immediate);
    }
    subFocusRafRef.current = requestAnimationFrame(() => {
      subFocusRafRef.current = 0;
      tryFocus(0);
    });
    subFocusTimerRef.current = window.setTimeout(() => {
      subFocusTimerRef.current = 0;
      if (
        pendingBottomFocusRef.current &&
        player.value.open &&
        !hasDialog() &&
        !subSettingsOpenRef.current &&
        !introEditorOpenRef.current &&
        buttonsModeRef.current
      ) {
        const target = getTarget();
        if (target && document.contains(target) && !target.hasAttribute('disabled') && focusedElement() !== target) {
          focusElement(target);
        }
      }
      pendingBottomFocusRef.current = null;
    }, 90);
  };

  const focusSubtitlesButton = (): void => focusControlButton(() => subtitlesBtnRef.current);

  const openIntroEditor = (): void => {
    playerController.setIntroEditorOpen(true);
    setIntroEditorOpen(true);
  };

  const closeIntroEditor = (): void => {
    playerController.setIntroEditorOpen(false);
    setIntroEditorOpen(false);
    if (player.value.open && !hasDialog()) {
      focusControlButton(() => introBtnRef.current);
    }
  };

  const prevChaptersOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = prevChaptersOpenRef.current;
    prevChaptersOpenRef.current = snapshot.chaptersOpen;
    if (wasOpen && !snapshot.chaptersOpen && snapshot.open && !hasDialog() && !subSettingsOpenRef.current && !introEditorOpenRef.current) {
      const raf = requestAnimationFrame(() => {
        if (!player.value.open || player.value.chaptersOpen || hasDialog() || subSettingsOpenRef.current || introEditorOpenRef.current) return;
        if (player.value.controls && buttonsModeRef.current) {
          focusBottomControl(chaptersBtnRef.current);
        } else {
          const cur = focusedElement();
          if (cur && (!document.contains(cur) || cur.closest('.player-top') || cur.closest('.player-bottom'))) {
            cur.blur();
          }
        }
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [snapshot.chaptersOpen, snapshot.open]);

  const offerVisible = skipOfferVisible || nextEpisodeVisible;
  const prevOfferVisibleRef = useRef(false);
  useEffect(() => {
    const wasOffer = prevOfferVisibleRef.current;
    prevOfferVisibleRef.current = offerVisible;
    if (
      wasOffer &&
      !offerVisible &&
      snapshot.open &&
      !hasDialog() &&
      !subSettingsOpenRef.current &&
      !introEditorOpenRef.current &&
      !snapshot.chaptersOpen &&
      !snapshot.channelList
    ) {
      const raf = requestAnimationFrame(() => {
        if (
          !player.value.open ||
          player.value.skipOffer ||
          player.value.nextEpisodeOffer ||
          player.value.chaptersOpen ||
          player.value.channelList ||
          hasDialog() ||
          subSettingsOpenRef.current ||
          introEditorOpenRef.current
        ) {
          return;
        }
        if (player.value.controls && buttonsModeRef.current) {
          focusBottomControl();
        } else {
          const cur = focusedElement();
          if (
            cur &&
            (!document.contains(cur) ||
              cur.closest('.player-top') ||
              cur.closest('.player-skip-intro-actions') ||
              cur.closest('.player-next-up-actions'))
          ) {
            cur.blur();
          }
        }
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [offerVisible, snapshot.open, snapshot.chaptersOpen, snapshot.channelList]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (hasDialog() || subSettingsOpenRef.current || introEditorOpenRef.current) return false;
      const state = player.value;

      if (state.resumeOffer) {
        if (command === 'back') {
          playerController.close();
          setActiveScope('content');
          return true;
        }
        const btns = Array.from(
          document.querySelectorAll<HTMLElement>('.player-resume-actions [data-focusable]:not([disabled])'),
        );
        if (command === 'left' || command === 'right' || command === 'up' || command === 'down') {
          if (btns.length) {
            const cur = focusedElement();
            const idx = cur ? btns.indexOf(cur) : -1;
            const delta = command === 'left' || command === 'up' ? -1 : 1;
            const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(btns.length - 1, idx + delta));
            focusElement(btns[nextIdx]);
          }
          return true;
        }
        if (command === 'ok') {
          const cur = focusedElement();
          if (cur && cur.closest('.player-resume-actions')) {
            cur.click();
          } else if (resumeBtnRef.current) {
            focusElement(resumeBtnRef.current);
            resumeBtnRef.current.click();
          } else if (btns[0]) {
            focusElement(btns[0]);
            btns[0].click();
          }
          return true;
        }
        return true;
      }

      if (state.nextEpisodeOffer && !state.channelList && !state.chaptersOpen && !state.info && state.status !== 'error') {
        if (command === 'back') {
          playerController.dismissNextEpisode();
          return true;
        }
        if (command === 'stop') {
          playerController.close();
          setActiveScope('content');
          return true;
        }
        if (command === 'play' || command === 'pause' || command === 'playpause') {
          playerController.togglePlay();
          return true;
        }
        const nextBtns = Array.from(
          document.querySelectorAll<HTMLElement>('.player-next-up-actions [data-focusable]:not([disabled])'),
        );
        if (command === 'left' || command === 'right' || command === 'up' || command === 'down') {
          if (nextBtns.length) {
            const cur = focusedElement();
            const idx = cur ? nextBtns.indexOf(cur) : -1;
            const delta = command === 'left' || command === 'up' ? -1 : 1;
            const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(nextBtns.length - 1, idx + delta));
            focusElement(nextBtns[nextIdx]);
          }
          return true;
        }
        if (command === 'ok') {
          const cur = focusedElement();
          if (cur && cur.closest('.player-next-up-actions')) {
            cur.click();
          } else if (nextEpBtnRef.current) {
            focusElement(nextEpBtnRef.current);
            nextEpBtnRef.current.click();
          } else if (nextBtns[0]) {
            focusElement(nextBtns[0]);
            nextBtns[0].click();
          }
          return true;
        }
        return true;
      }

      if (state.skipOffer && !state.nextEpisodeOffer && !state.channelList && !state.chaptersOpen && !state.info && state.status !== 'error') {
        if (command === 'back') {
          playerController.dismissSkipOffer();
          return true;
        }
        if (command === 'stop') {
          playerController.close();
          setActiveScope('content');
          return true;
        }
        if (command === 'play' || command === 'pause' || command === 'playpause') {
          playerController.togglePlay();
          return true;
        }
        const skipBtns = Array.from(
          document.querySelectorAll<HTMLElement>('.player-skip-intro-actions [data-focusable]:not([disabled])'),
        );
        if (command === 'left' || command === 'right' || command === 'up' || command === 'down') {
          if (skipBtns.length) {
            const cur = focusedElement();
            const idx = cur ? skipBtns.indexOf(cur) : -1;
            const delta = command === 'left' || command === 'up' ? -1 : 1;
            const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(skipBtns.length - 1, idx + delta));
            focusElement(skipBtns[nextIdx]);
          }
          return true;
        }
        if (command === 'ok') {
          const cur = focusedElement();
          if (cur && cur.closest('.player-skip-intro-actions')) {
            cur.click();
          } else if (skipBtnRef.current) {
            focusElement(skipBtnRef.current);
            skipBtnRef.current.click();
          } else if (skipBtns[0]) {
            focusElement(skipBtns[0]);
            skipBtns[0].click();
          }
          return true;
        }
        return true;
      }

      if (state.chaptersOpen && state.status !== 'error') {
        if (command === 'back') {
          playerController.toggleChapters();
          return true;
        }
        if (command === 'stop') {
          playerController.close();
          setActiveScope('content');
          return true;
        }
        if (command === 'play' || command === 'pause' || command === 'playpause') {
          playerController.togglePlay();
          return true;
        }
        if (command === 'up') {
          playerController.moveChapterSelection(-1);
          return true;
        }
        if (command === 'down') {
          playerController.moveChapterSelection(1);
          return true;
        }
        if (command === 'chup') {
          playerController.moveChapterSelection(-5);
          return true;
        }
        if (command === 'chdown') {
          playerController.moveChapterSelection(5);
          return true;
        }
        if (command === 'ok') {
          playerController.confirmChapterSelection();
          return true;
        }
        return true;
      }

      if (command === 'back') {
        if (playerController.closeOverlays()) return true;
        if (buttonsModeRef.current) {
          leaveButtons();
          return true;
        }
        playerController.close();
        setActiveScope('content');
        return true;
      }
      if (command === 'stop') {
        playerController.close();
        setActiveScope('content');
        return true;
      }
      if ((state.status === 'error' || Boolean(state.error)) && !state.resumeOffer) {
        const errBtns = Array.from(
          document.querySelectorAll<HTMLElement>('.player-error [data-focusable]:not([disabled])'),
        );
        if (command === 'left' || command === 'right' || command === 'up' || command === 'down') {
          if (errBtns.length) {
            const cur = focusedElement();
            const idx = cur ? errBtns.indexOf(cur) : -1;
            const delta = command === 'left' || command === 'up' ? -1 : 1;
            const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(errBtns.length - 1, idx + delta));
            focusElement(errBtns[nextIdx]);
          }
          return true;
        }
        if (command === 'ok') {
          const cur = focusedElement();
          if (cur && cur.closest('.player-error')) {
            cur.click();
          } else if (errBtns[0]) {
            focusElement(errBtns[0]);
            errBtns[0].click();
          }
          return true;
        }
        return true;
      }

      if (command === 'left' || command === 'right' || command === 'up' || command === 'down') {
        clearPendingBottomFocus();
      }
      playerController.showControls();
      if (/^digit[1-9]$/.test(command)) {
        if (!isLiveChannel && (player.value.duration || 0) > 0) {
          const digit = Number(command.slice(5));
          playerController.seekToRatio(digit * 0.1);
          triggerActionPulse('rate', `${digit * 10}%`);
        }
        return true;
      }
      switch (command) {
        case 'up':
          if (state.channelList) playerController.moveChannelSelection(-1);
          else if (buttonsModeRef.current) {
            // Up from the button row returns to the seek/progress mode.
            leaveButtons();
          } else if (state.queue.length > 1) playerController.toggleChannelList();
          else return false;
          return true;
        case 'down':
          if (state.channelList) playerController.moveChannelSelection(1);
          else if (!buttonsModeRef.current) enterButtons();
          else return false;
          return true;
        case 'left':
          if (state.channelList) return true;
          if (!buttonsModeRef.current) playerController.seekBy(-10);
          else return false;
          return true;
        case 'right':
          if (state.channelList) return true;
          if (!buttonsModeRef.current) playerController.seekBy(10);
          else return false;
          return true;
        case 'ok':
          if (state.channelList) playerController.confirmChannelSelection();
          else if (!buttonsModeRef.current) {
            // A visible focused control (the close X, overlay buttons) must
            // activate on OK instead of silently pausing the video.
            const focused = focusedElement();
            if (focused && focused.hasAttribute('data-focusable') && !focused.classList.contains('pseek')) return false;
            playerController.togglePlay();
          } else return false;
          return true;
        case 'rew':
          playerController.seekBy(-30);
          return true;
        case 'ff':
          playerController.seekBy(30);
          return true;
        case 'play':
        case 'pause':
        case 'playpause':
          playerController.togglePlay();
          return true;
        case 'chup':
          playerController.zap(-1);
          return true;
        case 'chdown':
          playerController.zap(1);
          return true;
        case 'info':
        case 'menu':
          playerController.toggleInfo();
          return true;
        case 'red':
          playerController.toggleFavorite();
          return true;
        case 'green':
          openAudio();
          return true;
        case 'yellow':
          openSubtitles();
          return true;
        case 'blue':
          openQuality();
          return true;
        default:
          return false;
      }
    });
    // Holding a seek button only moves the slider; the actual jump happens
    // once, when the button is released (prevents a storm of range requests).
    const removeUp = pushKeyUpHandler((command) => {
      if (hasDialog() || subSettingsOpenRef.current || introEditorOpenRef.current || player.value.resumeOffer) return false;
      if (command === 'left' || command === 'right' || command === 'rew' || command === 'ff') {
        playerController.flushSeek();
        return true;
      }
      return false;
    });
    return () => {
      remove();
      removeUp();
    };
  }, []);

  useEffect(() => {
    if (
      !snapshot.open ||
      !snapshot.controls ||
      !buttonsModeRef.current ||
      snapshot.channelList ||
      snapshot.chaptersOpen ||
      snapshot.info ||
      snapshot.resumeOffer ||
      snapshot.nextEpisodeOffer ||
      snapshot.skipOffer ||
      snapshot.status === 'error' ||
      hasDialog() || subSettingsOpenRef.current || introEditorOpenRef.current
    ) {
      return;
    }
    const raf = requestAnimationFrame(() => {
      if (
        player.value.resumeOffer ||
        player.value.nextEpisodeOffer ||
        player.value.skipOffer ||
        player.value.chaptersOpen ||
        player.value.status === 'error' ||
        hasDialog() ||
        subSettingsOpenRef.current ||
        introEditorOpenRef.current ||
        !buttonsModeRef.current
      ) return;
      const pending = pendingBottomFocusRef.current;
      if (pending) {
        const target = pending();
        const bottomBar = target?.closest('.player-bottom');
        if (target && document.contains(target) && !target.hasAttribute('disabled') && (!bottomBar || bottomBar.classList.contains('visible'))) {
          focusElement(target);
          return;
        }
      }
      const active = focusedElement() || (document.activeElement as HTMLElement | null);
      if (!active || !document.contains(active) || !active.closest('.player-controls')) {
        const playBtn = bottomControlsRef.current?.querySelector<HTMLElement>('.pbutton.big');
        if (playBtn) focusElement(playBtn);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [
    snapshot.open,
    snapshot.controls,
    buttonsMode,
    subSettingsOpen,
    introEditorOpen,
    dialogsOpen,
    snapshot.channelList,
    snapshot.chaptersOpen,
    snapshot.info,
    snapshot.resumeOffer,
    Boolean(snapshot.nextEpisodeOffer),
    Boolean(snapshot.skipOffer),
    snapshot.status,
    snapshot.queue.length,
    snapshot.queueIndex,
    snapshot.audioTracks.length,
    snapshot.subtitleTracks.length,
    snapshot.levels.length,
  ]);

  const formatTrackOptionLabel = (name: string, lang?: string): string => {
    const rawLang = String(lang || '').trim();
    if (!rawLang) return name;
    const human = langDisplayName(rawLang) || rawLang;
    const lowName = name.toLowerCase();
    if (lowName.includes(human.toLowerCase()) || lowName.includes(rawLang.toLowerCase())) {
      return name;
    }
    return `${name} (${human})`;
  };

  const ISO2_LANG: Record<string, string> = {
    rus: 'RU', ru: 'RU',
    eng: 'EN', en: 'EN',
    ukr: 'UK', uk: 'UK',
    bel: 'BE', be: 'BE',
    kaz: 'KK', kk: 'KK',
    deu: 'DE', ger: 'DE', de: 'DE',
    fra: 'FR', fre: 'FR', fr: 'FR',
    spa: 'ES', es: 'ES',
    ita: 'IT', it: 'IT',
    por: 'PT', pt: 'PT',
    jpn: 'JA', ja: 'JA',
    kor: 'KO', ko: 'KO',
    zho: 'ZH', chi: 'ZH', zh: 'ZH',
    pol: 'PL', pl: 'PL',
    tur: 'TR', tr: 'TR',
  };

  const CODEC_LABELS: Record<string, string> = {
    AC3: 'Dolby Digital',
    'E-AC3': 'Dolby Digital+',
    EAC3: 'Dolby Digital+',
    DTS: 'DTS',
    'DTS-HD': 'DTS-HD',
    TRUEHD: 'TrueHD',
    AAC: 'AAC',
    OPUS: 'Opus',
    FLAC: 'FLAC',
    MP3: 'MP3',
    PCM: 'PCM',
    VORBIS: 'Vorbis',
  };

  const formatAudioSelectOption = (track: { id: number | string; name: string; lang?: string; detail?: string; channels?: number; codec?: string }): {
    value: string;
    label: string;
    description?: string;
    badge?: string;
    chips?: string[];
  } => {
    const rawLang = String(track.lang || '').trim();
    const langBase = rawLang.toLowerCase().split(/[-_]/)[0];
    const badge = langBase ? ISO2_LANG[langBase] || langBase.slice(0, 2).toUpperCase() : undefined;

    let cleanTitle = String(track.name || '').replace(/^\d+\.\s*/, '').trim();
    if (!cleanTitle) {
      cleanTitle = (rawLang && langDisplayName(rawLang)) || track.name;
    }

    const chips: string[] = [];
    let ch = track.channels || 0;
    let codec = track.codec ? String(track.codec).trim() : '';
    const detailStr = String(track.detail || '').trim();

    if (!ch && detailStr) {
      if (/\b7\.1\b|\b8\s*(?:ch|\u043a\u0430\u043d)/i.test(detailStr)) ch = 8;
      else if (/\b5\.1\b|\b6\s*(?:ch|\u043a\u0430\u043d)/i.test(detailStr)) ch = 6;
      else if (/\b2\.0\b|\b2\s*(?:ch|\u043a\u0430\u043d)/i.test(detailStr)) ch = 2;
      else if (/\b1\.0\b|\b1\s*(?:ch|\u043a\u0430\u043d)/i.test(detailStr)) ch = 1;
    }
    if (!codec && detailStr) {
      const m = detailStr.match(/\b(E-?AC3|AC3|DTS-HD|DTS|TrueHD|AAC|Opus|FLAC|MP3|PCM|Vorbis)\b/i);
      if (m) codec = m[1].toUpperCase();
    }

    let channelText = '';
    let layoutChip = '';
    if (ch >= 8) {
      channelText = t('player.audioSurround');
      layoutChip = '7.1';
    } else if (ch >= 6) {
      channelText = t('player.audioSurround');
      layoutChip = '5.1';
    } else if (ch === 2) {
      channelText = t('player.audioStereo');
      layoutChip = '2.0';
    } else if (ch === 1) {
      channelText = t('player.audioMono');
      layoutChip = '1.0';
    } else if (ch > 0) {
      channelText = t('player.audioChannelsN', { n: ch });
    }

    if (layoutChip) chips.push(layoutChip);
    if (codec) {
      const humanCodec = CODEC_LABELS[codec.toUpperCase()] || codec;
      chips.push(humanCodec);
    }

    const description = channelText || (!chips.length && detailStr ? detailStr : undefined);
    return {
      value: String(track.id),
      label: badge ? cleanTitle : formatTrackOptionLabel(cleanTitle, track.lang),
      ...(badge ? { badge } : {}),
      ...(description ? { description } : {}),
      ...(chips.length ? { chips } : {}),
    };
  };

  const openAudio = (): void => {
    const tracks = player.value.audioTracks;
    if (!tracks.length) {
      openDialog({ kind: 'info', title: t('player.audio'), text: t('player.noTracks') });
      return;
    }
    openDialog({
      kind: 'select',
      title: t('player.audio'),
      options: tracks.map(formatAudioSelectOption),
      value: String(player.value.audioIndex),
      onSelect: (value) => playerController.setAudio(Number(value)),
    });
  };

  useEffect(() => {
    if (!subSettingsOpen) return;
    const prevControls = player.value.controls;
    patchPlayer({ controls: false, uiOverlayOpen: true });
    setActiveScope('overlay', { focus: false });
    const getItems = (): HTMLElement[] =>
      subSettingsRef.current
        ? Array.from(subSettingsRef.current.querySelectorAll<HTMLElement>('[data-focusable]:not([disabled])'))
        : [];
    const raf = requestAnimationFrame(() => {
      if (hasDialog()) return;
      const first = getItems()[0];
      if (first) focusElement(first);
    });
    const removeKey = pushKeyHandler((action) => {
      if (!subSettingsOpenRef.current || hasDialog()) return false;
      if (action === 'back') {
        setSubSettingsOpen(false);
        return true;
      }
      if (action === 'ok') {
        const cur = focusedElement();
        if (cur && subSettingsRef.current?.contains(cur)) {
          cur.click();
          return true;
        }
        return true;
      }
      if (action === 'left' || action === 'right' || action === 'up' || action === 'down') {
        const items = getItems();
        if (!items.length) return true;
        const cur = focusedElement();
        const idx = cur ? items.indexOf(cur) : -1;
        if (idx < 0) {
          focusElement(items[0]);
          return true;
        }
        const delta = action === 'left' || action === 'up' ? -1 : 1;
        const next = (idx + delta + items.length) % items.length;
        focusElement(items[next]);
        return true;
      }
      return true;
    });
    return () => {
      cancelAnimationFrame(raf);
      removeKey();
      patchPlayer({ uiOverlayOpen: false });
      if (player.value.open && !hasDialog()) {
        focusSubtitlesButton();
      } else if (prevControls) {
        playerController.showControls();
      }
    };
  }, [subSettingsOpen]);

  const openSubtitles = (): void => {
    const tracks = player.value.subtitleTracks;
    openDialog({
      kind: 'select',
      title: t('player.subtitles'),
      options: [
        { value: '-1', label: t('player.off') },
        ...tracks.map((track) => ({
          value: String(track.id),
          label: formatTrackOptionLabel(track.name, track.lang),
          ...(track.detail ? { description: track.detail } : {}),
        })),
        { value: '__sub_settings__', label: `⚙ ${t('player.subSettings')}` },
      ],
      value: String(player.value.subtitleIndex),
      onSelect: (value) => {
        if (value === '__sub_settings__') {
          setSubSettingsOpen(true);
          return;
        }
        const nextIdx = Number(value);
        playerController.setSubtitle(nextIdx);
        if (nextIdx >= 0 || buttonsModeRef.current) {
          focusSubtitlesButton();
        }
      },
    });
  };

  const openQuality = (): void => {
    const levels = player.value.levels;
    if (!levels.length) {
      openDialog({ kind: 'info', title: t('player.quality'), text: t('player.noTracks') });
      return;
    }
    openDialog({
      kind: 'select',
      title: t('player.quality'),
      options: [
        { value: '-1', label: t('player.auto') },
        ...levels.map((level) => ({
          value: String(level.index),
          label: level.bitrate ? `${level.label} · ${Math.round(level.bitrate / 1000)} kbps` : level.label,
        })),
      ],
      value: String(player.value.levelIndex),
      onSelect: (value) => playerController.setLevel(Number(value)),
    });
  };

  const closePlayer = (): void => {
    playerController.close();
    setActiveScope('content');
  };

  const isAndroid = platformInfo().isAndroid;

  const controlsVisible =
    !introEditorOpen &&
    (snapshot.controls ||
      snapshot.status === 'paused' ||
      snapshot.status === 'buffering' ||
      snapshot.status === 'error' ||
      snapshot.channelList ||
      snapshot.chaptersOpen ||
      snapshot.info);

  const seekFocused =
    controlsVisible &&
    !buttonsMode &&
    !snapshot.error &&
    !snapshot.resumeOffer &&
    !snapshot.nextEpisodeOffer &&
    !snapshot.skipOffer &&
    !snapshot.channelList &&
    !snapshot.chaptersOpen &&
    !snapshot.info;

  const activeChapIdx =
    !snapshot.live && snapshot.chapters.length > 1
      ? activeChapterIndex(snapshot.chapters, snapshot.currentTime)
      : -1;

  const progress = snapshot.duration > 0 ? Math.min(1, snapshot.currentTime / snapshot.duration) : 0;
  const buffer = snapshot.duration > 0 ? Math.min(1, (snapshot.currentTime + snapshot.buffered) / snapshot.duration) : 0;
  const streamInfo = snapshot.streamInfo;
  const streamPercent =
    streamInfo?.info && streamInfo.info.progress != null && Number.isFinite(streamInfo.info.progress)
      ? Math.min(100, Math.round(Math.max(0, streamInfo.info.progress) * 100))
      : 0;
  const currentAudio = snapshot.audioTracks[snapshot.audioIndex];
  const currentSubtitle = snapshot.subtitleTracks.find((track) => Number(track.id) === snapshot.subtitleIndex);

  const drawerStart = Math.max(
    0,
    Math.min(
      Math.max(0, snapshot.queue.length - DRAWER_WINDOW),
      snapshot.channelSelection - Math.floor(DRAWER_WINDOW / 2),
    ),
  );
  const drawerItems = snapshot.queue.slice(drawerStart, drawerStart + DRAWER_WINDOW);

  // Say what is happening with the guide instead of leaving the panel empty:
  // a full guide takes minutes on its first download.
  const epgDownload = epgRuntime?.progress;
  const epgPercent =
    epgDownload && epgDownload.total > 0
      ? Math.min(100, Math.round((epgDownload.loaded / epgDownload.total) * 100))
      : -1;
  let epgStatus: { text: string; tone: string } | null = null;
  if (isLiveChannel) {
    if (epgRuntime?.state === 'loading') {
      epgStatus = {
        text:
          epgPercent >= 0
            ? t('player.epgLoadingPercent', { percent: String(epgPercent) })
            : t('player.epgLoading'),
        tone: 'loading',
      };
    } else if (epgRuntime?.state === 'error') {
      epgStatus = {
        text: epgRuntime.error ? `${t('player.epgFailed')}: ${epgRuntime.error}` : t('player.epgFailed'),
        tone: 'error',
      };
    } else if (epgRuntime?.state === 'ready') {
      epgStatus = { text: t('player.epgNone'), tone: 'muted' };
    }
  }

  return (
    <div class={`player-layer ${buttonsMode ? 'buttons-mode' : ''}`} data-nav-scope="overlay">
      <video
        ref={videoRef}
        class={`player-video ${aspectClassName(snapshot.aspectMode)}`}
        style={computeVideoAspectStyle(snapshot.aspectMode, snapshot.width, snapshot.height)}
        playsInline
        preload="auto"
        autoPlay
        onClick={() => playerController.togglePlay()}
      />

      <div class={`player-shade ${controlsVisible ? 'visible' : ''}`} />

      <div class={`player-top ${controlsVisible ? 'visible' : ''} ${snapshot.channelList ? 'list-open' : ''}`}>
        <div class="player-heading">
          <div class="player-heading-row">
            {isLiveChannel || logo ? (
              <div class="player-logo" aria-hidden="true">
                {logo ? (
                  <img
                    src={logo}
                    alt=""
                    onError={(event) => {
                      (event.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <span class="logo-initial">
                    {(snapshot.item?.name || 'TV').slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
            ) : null}
            <div class="player-heading-text">
              <div class="player-title">{snapshot.item?.name || t('player.loading')}</div>
              <div class="player-subtitle">
                {snapshot.live ? <span class="player-badge">{t('player.live')}</span> : null}
                {snapshot.sourceName ? <span class="chip">{snapshot.sourceName}</span> : null}
                {snapshot.engine ? <span class="chip">{snapshot.engine === 'hlsjs' ? 'hls.js' : snapshot.engine === 'mse-torrent' ? 'MSE' : 'native'}</span> : null}
                {snapshot.width && snapshot.height ? (
                  <span class="chip">
                    {snapshot.width}×{snapshot.height}
                  </span>
                ) : null}
                {snapshot.videoCodec || snapshot.audioCodec ? (
                  <span class="chip">
                    {[snapshot.videoCodec, snapshot.audioCodec].filter(Boolean).join(' · ')}
                  </span>
                ) : null}
                {snapshot.status === 'buffering' ? <span class="chip warn">{t('player.buffering')}</span> : null}
              </div>
            </div>
          </div>
          {isLiveChannel && (now || next || showDescription) ? (
            <div class="player-epg">
              {now ? (
                <div class="player-epg-now">
                  <span class="player-epg-label">{t('common.now')}</span>
                  <span class="player-epg-title">{now.title}</span>
                  <span class="player-epg-time">
                    {formatClock(new Date(now.start), tz)}–{formatClock(new Date(now.stop), tz)}
                  </span>
                </div>
              ) : null}
              {showDescription ? <div class="player-epg-desc">{description}</div> : null}
              {next ? (
                <div class="player-epg-next">
                  <span class="player-epg-label">{t('common.next')}</span>
                  <span>
                    {formatClock(new Date(next.start), tz)} · {next.title}
                  </span>
                </div>
              ) : null}
            </div>
          ) : isLiveChannel && epgStatus ? (
            <div class="player-epg">
              {showDescription ? <div class="player-epg-desc">{description}</div> : null}
              <div class={`player-epg-status ${epgStatus.tone}`}>{epgStatus.text}</div>
            </div>
          ) : null}
        </div>
        <div class="player-controls">
          {snapshot.favorite ? (
            <span class="chip warn">
              <Star size={14} /> {t('common.favorites')}
            </span>
          ) : null}
          <button class="pbutton pbutton-close" data-focusable onClick={closePlayer} aria-label={t('player.close')}>
            <X size={24} />
          </button>
        </div>
      </div>

      {snapshot.error && !snapshot.resumeOffer ? (
        <div class="player-error" data-nav-scope="overlay">
          <div class="player-error-card">
            <div class="player-error-icon">
              <WifiOff size={30} />
            </div>
            <div class="player-error-title">{t('player.error')}</div>
            <div class="player-error-text">{snapshot.error}</div>
            <div class="player-error-actions">
              <button class="btn primary" data-focusable data-autofocus onClick={() => playerController.retry()}>
                <RotateCcw size={19} /> {t('player.retry')}
              </button>
              {isAndroid || platformInfo().isWebOS ? (
                <button class="btn" data-focusable onClick={() => playerController.openInExternalPlayer()}>
                  <ExternalLink size={19} /> {t('player.externalPlayer')}
                </button>
              ) : null}
              {snapshot.item && isHlsUrl(snapshot.item.url) ? (
                <button class="btn" data-focusable onClick={() => playerController.retryWithOtherEngine()}>
                  {t('player.nextEngine')}
                </button>
              ) : null}
              {!STORE_SHELL ? (
                <button class="btn" data-focusable onClick={() => promptAndSendDiagnosticReport(snapshot.error || undefined)}>
                  <Send size={18} /> {t('player.sendReport')}
                </button>
              ) : null}
              <button class="btn" data-focusable onClick={closePlayer}>
                {t('player.close')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {snapshot.channelList ? (
        <div class="channel-drawer">
          <div class="channel-drawer-head">
            <span>
              <ListVideo size={18} /> {t('player.channels')}
            </span>
            <span style={{ color: 'var(--text-3)', fontSize: '0.82rem' }}>{snapshot.queue.length}</span>
          </div>
          <div class="channel-drawer-list" ref={drawerRef}>
            {drawerItems.map((item, offset) => {
              const index = drawerStart + offset;
              const liveNow = item.kind === 'live' ? channelNow(item) : undefined;
              const itemLogo = logoFor(item);
              return (
                <div
                  class={`channel-drawer-row ${index === snapshot.channelSelection ? 'selected' : ''}`}
                  onClick={() => {
                    patchPlayer({ channelSelection: index });
                    playerController.confirmChannelSelection();
                  }}
                >
                  <span class="drawer-logo">
                    {itemLogo ? (
                      <img
                        src={itemLogo}
                        alt=""
                        loading="lazy"
                        onError={(event) => {
                          (event.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <span class="logo-initial">{item.name.slice(0, 2).toUpperCase()}</span>
                    )}
                  </span>
                  <span class="drawer-main">
                    <span class="drawer-name">{item.name}</span>
                    {liveNow ? <span class="drawer-now">{liveNow.title}</span> : null}
                  </span>
                  {index === snapshot.queueIndex ? <Play size={14} /> : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {snapshot.chaptersOpen && !snapshot.live && snapshot.chapters.length > 1 ? (
        <div class="channel-drawer chapters-drawer" role="dialog" aria-label={t('player.chapters')}>
          <div class="channel-drawer-head">
            <span>
              <ListOrdered size={18} /> {t('player.chapters')}
            </span>
            <span style={{ color: 'var(--text-3)', fontSize: '0.82rem' }}>{snapshot.chapters.length}</span>
          </div>
          <div class="channel-drawer-list" ref={chaptersDrawerRef}>
            {snapshot.chapters.map((chapter, idx) => (
              <div
                key={`${idx}:${chapter.startSec}`}
                data-focusable
                class={`channel-drawer-row ${idx === snapshot.chapterSelection ? 'selected' : ''} ${idx === activeChapIdx ? 'current' : ''}`}
                onClick={() => playerController.seekToChapter(idx)}
              >
                <span class="chapter-row-time">{formatTime(chapter.startSec * 1000)}</span>
                <span class="chapter-row-title">{chapter.title}</span>
                {idx === activeChapIdx ? <Play size={14} /> : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {snapshot.info ? (
        <div class="player-panel">
          <div class="player-panel-title">{t('player.infoTitle')}</div>

          <div class="player-info-cols">
            <div class="player-info-col">
              <div class="player-info-section is-first">{t('player.infoSectionMedia')}</div>
              <div class="player-info-row">
                <span>{t('player.engineLabel')}</span>
                <b>{snapshot.engine || '—'}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.resolutionLabel')}</span>
                <b>{snapshot.width && snapshot.height ? `${snapshot.width}×${snapshot.height}` : '—'}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.videoCodec')}</span>
                <b>{snapshot.videoCodec || '—'}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.audioCodec')}</span>
                <b>{snapshot.audioCodec || '—'}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.decoder')}</span>
                <b>
                  {snapshot.decode
                    ? snapshot.decode.mode === 'hw'
                      ? t('player.decoderHw')
                      : snapshot.decode.mode === 'sw'
                        ? t('player.decoderSw')
                        : t('player.decoderUnknown')
                    : '—'}
                </b>
              </div>
              {snapshot.decode && snapshot.decode.dropped != null && snapshot.decode.total ? (
                <div class="player-info-row">
                  <span>{t('player.droppedFrames')}</span>
                  <b>{`${snapshot.decode.dropped}/${snapshot.decode.total}`}</b>
                </div>
              ) : null}
              <div class="player-info-row">
                <span>{t('player.quality')}</span>
                <b>
                  {snapshot.levelIndex < 0
                    ? t('player.auto')
                    : snapshot.levels.find((level) => level.index === snapshot.levelIndex)?.label || '—'}
                </b>
              </div>
              <div class="player-info-row">
                <span>{t('player.audio')}</span>
                <b>{currentAudio ? currentAudio.name : '—'}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.subtitles')}</span>
                <b>{currentSubtitle ? currentSubtitle.name : t('player.off')}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.aspect')}</span>
                <b>{aspectLabel(snapshot.aspectMode)}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.bufferLabel')}</span>
                <b>{snapshot.buffered.toFixed(1)} s</b>
              </div>
            </div>

            <div class="player-info-col">
              {streamInfo?.info ? (
                <>
                  <div class="player-info-section is-first">{t('player.infoSectionTorrent')}</div>
                  {streamInfo.info.rows && streamInfo.info.rows.length > 0 ? (
                    streamInfo.info.rows.map((row, idx) => (
                      <div class="player-info-row" key={`${row.label}:${idx}`}>
                        <span>{row.label}</span>
                        <b>{row.value}</b>
                      </div>
                    ))
                  ) : (
                    <div class="player-info-row">
                      <span>{t('player.torrentStream')}</span>
                      <b style={{ maxWidth: '62%', textAlign: 'right', whiteSpace: 'normal' }}>
                        {streamInfo.info.status || '—'}
                      </b>
                    </div>
                  )}
                </>
              ) : null}

              <div class={`player-info-section ${streamInfo?.info ? '' : 'is-first'}`}>{t('player.infoSectionSystem')}</div>
              <div class="player-info-row">
                <span>{t('player.cpuLoad')}</span>
                <b>{snapshot.sysInfo?.load1 != null ? snapshot.sysInfo.load1.toFixed(2) : '—'}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.cpuTemp')}</span>
                <b>{snapshot.sysInfo?.cpuTempC != null ? `${snapshot.sysInfo.cpuTempC} °C` : '—'}</b>
              </div>
              <div class="player-info-row">
                <span>{t('player.memUsed')}</span>
                <b>
                  {snapshot.sysInfo?.memUsedMb != null
                    ? snapshot.sysInfo.memTotalMb != null
                      ? `${snapshot.sysInfo.memUsedMb} / ${snapshot.sysInfo.memTotalMb} ${t('player.mb')}`
                      : `${snapshot.sysInfo.memUsedMb} ${t('player.mb')}`
                    : '—'}
                </b>
              </div>
              <div class="player-info-row">
                <span>{t('player.memFree')}</span>
                <b>{snapshot.sysInfo?.memFreeMb != null ? `${snapshot.sysInfo.memFreeMb} ${t('player.mb')}` : '—'}</b>
              </div>
              {snapshot.sysInfo?.appRssMb != null || snapshot.sysInfo?.svcRssMb != null ? (
                <div class="player-info-row">
                  <span>{t('player.memProcess')}</span>
                  <b>
                    {snapshot.sysInfo.appRssMb != null && snapshot.sysInfo.svcRssMb != null
                      ? `${snapshot.sysInfo.appRssMb} / ${snapshot.sysInfo.svcRssMb} ${t('player.mb')}`
                      : `${snapshot.sysInfo.appRssMb ?? snapshot.sysInfo.svcRssMb} ${t('player.mb')}`}
                  </b>
                </div>
              ) : null}
            </div>
          </div>

          <div class="player-info-section">{t('player.infoSectionSource')}</div>
          <div class="player-info-row">
            <span>{t('player.urlLabel')}</span>
            <b style={{ maxWidth: '80%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {snapshot.item ? maskUrl(snapshot.item.url) : ''}
            </b>
          </div>
          <div class="player-hint" style={{ marginTop: '0.6rem' }}>{t('player.hints')}</div>
        </div>
      ) : null}

      <div class={`player-bottom ${controlsVisible ? 'visible' : ''}`}>
        {snapshot.live ? (
          <div class="player-timeline">
            <span>{t('player.live')}</span>
            <div class={`progress ${seekFocused ? 'seek-focused' : ''}`}>
              <div class="progress-fill" style={{ width: '100%', opacity: 0.25 }} />
              <div class="progress-buffer" style={{ width: `${Math.min(100, Math.max(0, buffer * 100))}%` }} />
            </div>
            <span>{snapshot.buffered.toFixed(0)} s</span>
          </div>
        ) : (
          <>
            {!snapshot.live && activeChapIdx >= 0 && snapshot.chapters[activeChapIdx] ? (
              <div class="player-chapter-label">
                <span class="player-chapter-num">{`${activeChapIdx + 1}/${snapshot.chapters.length}`}</span>
                <span class="player-chapter-name">{snapshot.chapters[activeChapIdx].title}</span>
              </div>
            ) : null}
            <div class="player-timeline">
              <span>{formatTime(snapshot.currentTime * 1000)}</span>
              <div
                class={`progress ${seekFocused ? 'seek-focused' : ''}`}
                onClick={(event) => {
                  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
                  playerController.seekToRatio(ratio);
                }}
              >
                <div class="progress-buffer" style={{ width: `${buffer * 100}%` }} />
                <div class="progress-fill" style={{ width: `${progress * 100}%` }} />
                {snapshot.duration > 0 && snapshot.chapters.length > 1
                  ? snapshot.chapters.map((ch, idx) =>
                      ch.startSec > 2 && ch.startSec < snapshot.duration - 2 ? (
                        <span
                          key={`chap-${idx}`}
                          class="progress-chapter-tick"
                          style={{ left: `${(ch.startSec / snapshot.duration) * 100}%` }}
                        />
                      ) : null,
                    )
                  : null}
                <div class="progress-knob" style={{ left: `${progress * 100}%` }} />
              </div>
              <span>{formatTime(snapshot.duration * 1000)}</span>
            </div>
          </>
        )}

        <div class="player-controls" ref={bottomControlsRef}>
          {snapshot.queue.length > 1 && snapshot.queueIndex > 0 ? (
            <button
              class="pbutton"
              data-focusable
              onClick={() => playerController.zap(-1)}
              aria-label={t('player.prevItem')}
            >
              <SkipBack size={26} />
              <span class="pbutton-label">{t('player.btnPrev')}</span>
            </button>
          ) : null}
          <button
            class="pbutton big"
            data-focusable
            onClick={() => playerController.togglePlay()}
            aria-label={t('common.ok')}
          >
            {snapshot.status === 'playing' ? <Pause size={26} /> : <Play size={26} />}
            <span class="pbutton-label">{snapshot.status === 'playing' ? t('player.btnPause') : t('player.btnPlay')}</span>
          </button>
          {snapshot.queue.length > 1 && snapshot.queueIndex < snapshot.queue.length - 1 ? (
            <button
              class="pbutton"
              data-focusable
              onClick={() => playerController.zap(1)}
              aria-label={t('player.nextItem')}
            >
              <SkipForward size={26} />
              <span class="pbutton-label">{t('player.btnNext')}</span>
            </button>
          ) : null}
          {snapshot.queue.length > 1 ? (
            <button
              class="pbutton"
              data-focusable
              onClick={() => playerController.toggleChannelList()}
              aria-label={t('player.channels')}
            >
              <ListVideo size={26} />
              <span class="pbutton-label">{t('player.btnChannels')}</span>
            </button>
          ) : null}
          {!snapshot.live && snapshot.chapters.length > 1 ? (
            <button
              ref={chaptersBtnRef}
              class={`pbutton ${snapshot.chaptersOpen ? 'is-active' : ''}`}
              data-focusable
              onClick={() => playerController.toggleChapters()}
              aria-label={t('player.chapters')}
              title={t('player.chapters')}
            >
              <ListOrdered size={26} />
              <span class="pbutton-label">{t('player.btnChapters')}</span>
            </button>
          ) : null}
          {!snapshot.live && !snapshot.item?.noHistory ? (
            <button
              ref={introBtnRef}
              class="pbutton"
              data-focusable
              onClick={openIntroEditor}
              aria-label={t('player.btnIntro')}
              title={t('player.btnIntro')}
            >
              <FastForward size={26} />
              <span class="pbutton-label">{t('player.btnIntro')}</span>
            </button>
          ) : null}
          <button class="pbutton" data-focusable onClick={() => playerController.toggleInfo()} aria-label={t('player.info')}>
            <Info size={26} />
            <span class="pbutton-label">{t('player.btnInfo')}</span>
          </button>
          {snapshot.audioTracks.length > 1 ? (
            <button class="pbutton" data-focusable onClick={openAudio} aria-label={t('player.audio')}>
              <Volume2 size={26} />
              <span class="pbutton-label">{t('player.btnAudio')}</span>
            </button>
          ) : null}
          {snapshot.subtitleTracks.length > 0 ? (
            <button ref={subtitlesBtnRef} class="pbutton" data-focusable onClick={openSubtitles} aria-label={t('player.subtitles')}>
              <Subtitles size={26} />
              <span class="pbutton-label">{t('player.btnSubs')}</span>
            </button>
          ) : null}
          {snapshot.levels.length > 1 ? (
            <button class="pbutton" data-focusable onClick={openQuality} aria-label={t('player.quality')}>
              <Gauge size={26} />
              <span class="pbutton-label">{t('player.btnQuality')}</span>
            </button>
          ) : null}
          <button
            class={`pbutton ${snapshot.aspectMode !== 'contain' ? 'is-active' : ''}`}
            data-focusable
            onClick={() => {
              const next = playerController.cycleAspectMode();
              triggerActionPulse('aspect', aspectLabel(next));
            }}
            aria-label={`${t('player.aspect')}: ${aspectLabel(snapshot.aspectMode)}`}
            title={`${t('player.aspect')}: ${aspectLabel(snapshot.aspectMode)}`}
          >
            <Maximize2 size={26} />
            <span class="pbutton-label">{t('player.btnAspect')}</span>
          </button>
          {!snapshot.item?.noHistory ? (
            <button
              class={`pbutton ${snapshot.favorite ? 'is-fav' : ''}`}
              data-focusable
              onClick={() => playerController.toggleFavorite()}
              aria-label={snapshot.favorite ? t('tv.favRemove') : t('tv.favAdd')}
            >
              <Star size={26} fill={snapshot.favorite ? 'currentColor' : 'none'} />
              <span class="pbutton-label">{t('player.btnFav')}</span>
            </button>
          ) : null}
          {isAndroid || platformInfo().isWebOS ? (
            <button
              class="pbutton"
              data-focusable
              onClick={() => playerController.openInExternalPlayer()}
              aria-label={t('player.externalPlayer')}
            >
              <ExternalLink size={26} />
              <span class="pbutton-label">{t('player.btnExternal')}</span>
            </button>
          ) : null}
          <span class="spacer" />
          <span class="player-hint">{t('player.keysHint')}</span>
        </div>
      </div>

      {(snapshot.subtitleText || subSettingsOpen) ? (
        <div
          class={`player-subtitles ${snapshot.controls && !subSettingsOpen ? 'with-controls' : ''}`}
          style={{
            bottom: snapshot.controls && !subSettingsOpen
              ? `calc(${settings.value.subtitleBottomPct}vh + 7.8rem)`
              : `${settings.value.subtitleBottomPct}vh`,
          }}
          aria-live="polite"
        >
          <span
            style={{
              fontSize: `${(1.65 * settings.value.subtitleFontScale) / 100}rem`,
              lineHeight: settings.value.subtitleLineHeight / 100,
              background: `rgba(0, 0, 0, ${settings.value.subtitleBgOpacity / 100})`,
              color: SUBTITLE_COLOR_HEX[settings.value.subtitleColor] || '#ffffff',
            }}
          >
            {snapshot.subtitleText || t('player.subPreview')}
          </span>
        </div>
      ) : null}

      {subSettingsOpen ? (
        <div class="sub-settings-backdrop" onClick={() => setSubSettingsOpen(false)}>
          <div
            class="sub-settings-panel"
            ref={subSettingsRef}
            data-nav-scope="overlay"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="sub-settings-title">{t('player.subSettings')}</div>
            <div class="sub-settings-row">
              <span class="sub-settings-label">{t('player.subFontSize')}</span>
              <div class="sub-settings-controls">
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => updateSettings({ subtitleFontScale: Math.max(60, settings.value.subtitleFontScale - 10) })}
                >
                  A-
                </button>
                <span class="sub-settings-value">{settings.value.subtitleFontScale}%</span>
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => updateSettings({ subtitleFontScale: Math.min(200, settings.value.subtitleFontScale + 10) })}
                >
                  A+
                </button>
              </div>
            </div>
            <div class="sub-settings-row">
              <span class="sub-settings-label">{t('player.subLineHeight')}</span>
              <div class="sub-settings-controls">
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => updateSettings({ subtitleLineHeight: Math.max(100, settings.value.subtitleLineHeight - 10) })}
                >
                  -
                </button>
                <span class="sub-settings-value">{settings.value.subtitleLineHeight}%</span>
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => updateSettings({ subtitleLineHeight: Math.min(220, settings.value.subtitleLineHeight + 10) })}
                >
                  +
                </button>
              </div>
            </div>
            <div class="sub-settings-row">
              <span class="sub-settings-label">{t('player.subPosition')}</span>
              <div class="sub-settings-controls">
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => updateSettings({ subtitleBottomPct: Math.max(2, settings.value.subtitleBottomPct - 2) })}
                >
                  -
                </button>
                <span class="sub-settings-value">{settings.value.subtitleBottomPct}%</span>
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => updateSettings({ subtitleBottomPct: Math.min(40, settings.value.subtitleBottomPct + 2) })}
                >
                  +
                </button>
              </div>
            </div>
            <div class="sub-settings-row">
              <span class="sub-settings-label">{t('player.subDelay')}</span>
              <div class="sub-settings-controls">
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => {
                    updateSettings({ subtitleDelaySec: Math.max(-30, Math.round((settings.value.subtitleDelaySec - 0.5) * 2) / 2) });
                    playerController.refreshSubtitleSync();
                  }}
                >
                  -
                </button>
                <span class="sub-settings-value">
                  {settings.value.subtitleDelaySec > 0 ? `+${settings.value.subtitleDelaySec}` : settings.value.subtitleDelaySec} {t('player.subSec')}
                </span>
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => {
                    updateSettings({ subtitleDelaySec: Math.min(30, Math.round((settings.value.subtitleDelaySec + 0.5) * 2) / 2) });
                    playerController.refreshSubtitleSync();
                  }}
                >
                  +
                </button>
              </div>
            </div>
            <div class="sub-settings-row">
              <span class="sub-settings-label">{t('player.subBgOpacity')}</span>
              <div class="sub-settings-controls">
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => updateSettings({ subtitleBgOpacity: Math.max(0, settings.value.subtitleBgOpacity - 10) })}
                >
                  -
                </button>
                <span class="sub-settings-value">{settings.value.subtitleBgOpacity}%</span>
                <button
                  type="button"
                  class="detail-font-btn"
                  data-focusable
                  onClick={() => updateSettings({ subtitleBgOpacity: Math.min(90, settings.value.subtitleBgOpacity + 10) })}
                >
                  +
                </button>
              </div>
            </div>
            <div class="sub-settings-row">
              <span class="sub-settings-label">{t('player.subColor')}</span>
              <div class="sub-settings-colors">
                {([
                  ['white', 'player.subColorWhite'],
                  ['yellow', 'player.subColorYellow'],
                  ['cyan', 'player.subColorCyan'],
                  ['green', 'player.subColorGreen'],
                ] as Array<[SubtitleColor, string]>).map(([color, labelKey]) => (
                  <button
                    key={color}
                    type="button"
                    class={`detail-font-btn toolbar-action-btn ${settings.value.subtitleColor === color ? 'active' : ''}`}
                    style={{ color: SUBTITLE_COLOR_HEX[color] }}
                    data-focusable
                    onClick={() => updateSettings({ subtitleColor: color })}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
            </div>
            <div class="sub-settings-footer">
              <button
                type="button"
                class="btn"
                data-focusable
                onClick={() => {
                  updateSettings({
                    subtitleFontScale: DEFAULT_SETTINGS.subtitleFontScale,
                    subtitleBottomPct: DEFAULT_SETTINGS.subtitleBottomPct,
                    subtitleDelaySec: DEFAULT_SETTINGS.subtitleDelaySec,
                    subtitleBgOpacity: DEFAULT_SETTINGS.subtitleBgOpacity,
                    subtitleColor: DEFAULT_SETTINGS.subtitleColor,
                    subtitleLineHeight: DEFAULT_SETTINGS.subtitleLineHeight,
                  });
                  playerController.refreshSubtitleSync();
                }}
              >
                <RotateCcw size={16} /> {t('player.subReset')}
              </button>
              <button type="button" class="btn primary" data-focusable onClick={() => setSubSettingsOpen(false)}>
                {t('common.close')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {actionPulse && snapshot.status !== 'loading' && snapshot.status !== 'buffering' ? (
        <div class="player-center">
          {actionPulse.kind === 'aspect' ? (
            <div key={actionPulse.seq} class="player-action-hud is-banner">
              <div class="player-action-kicker">{t('player.aspect')}</div>
              <div class="player-action-banner-text">{actionPulse.label}</div>
            </div>
          ) : (
            <div key={actionPulse.seq} class="player-action-hud is-pill">
              {actionPulse.kind === 'pause'
                ? t('player.btnPause')
                : actionPulse.kind === 'play'
                  ? t('player.btnPlay')
                  : actionPulse.label}
            </div>
          )}
        </div>
      ) : null}

      {snapshot.status === 'loading' || snapshot.status === 'buffering' ? (
        <div class="player-center">
          {streamInfo ? (
            <div class="stream-stat">
              {settings.value.animations ? <div class="spinner" style={{ margin: '0 auto 0.9rem' }} /> : null}
              <div class="stream-stat-title">{t('player.torrentBuffering')}</div>
              {!online ? (
                <div class="player-offline-note">
                  <WifiOff size={18} /> {t('common.offline')}
                </div>
              ) : null}
              {streamInfo.info ? (
                <>
                  {streamInfo.info.title ? <div class="stream-stat-name">{streamInfo.info.title}</div> : null}
                  {streamInfo.info.progress != null && Number.isFinite(streamInfo.info.progress) ? (
                    <div class="stream-stat-bar">
                      <span style={{ width: `${streamPercent}%` }} />
                    </div>
                  ) : null}
                  {streamInfo.info.rows && streamInfo.info.rows.length > 0 ? (
                    <div class="stream-stat-grid">
                      {streamInfo.info.rows.map((row, idx) => (
                        <div class="stream-stat-cell" key={`${row.label}-${idx}`}>
                          <span class="stream-stat-label">{row.label}</span>
                          <span class="stream-stat-val">{row.value}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      {streamInfo.info.detail ? <div class="stream-stat-line">{streamInfo.info.detail}</div> : null}
                      {streamInfo.info.status ? <div class="stream-stat-line">{streamInfo.info.status}</div> : null}
                    </>
                  )}
                </>
              ) : (
                <div class="stream-stat-line">
                  {snapshot.status === 'loading' ? t('player.torrentConnecting') : t('player.buffering')}
                </div>
              )}
            </div>
          ) : (
            <div style={{ textAlign: 'center' }}>
              {settings.value.animations ? <div class="spinner" style={{ margin: '0 auto 0.9rem' }} /> : null}
              <div style={{ color: 'rgba(255,255,255,.75)' }}>
                {snapshot.status === 'loading' ? t('player.loading') : t('player.buffering')}
              </div>
              {!online ? (
                <div class="player-offline-note">
                  <WifiOff size={18} /> {t('common.offline')}
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {skipOfferVisible && snapshot.skipOffer ? (
        <div
          class={`player-skip-intro ${controlsVisible ? 'with-controls' : ''}`}
          role="dialog"
          aria-label={skipOfferTitle(snapshot.skipOffer.kind)}
        >
          <div class="player-next-up-head">
            <span class="player-next-up-kicker">
              {skipOfferTitle(snapshot.skipOffer.kind)}
            </span>
          </div>
          <div class="player-skip-intro-actions">
            <button
              ref={skipBtnRef}
              type="button"
              class="btn btn-countdown"
              data-focusable
              data-autofocus
              onClick={() => playerController.dismissSkipOffer()}
            >
              <span
                class="btn-countdown-fill"
                style={{ width: `${Math.round(snapshot.skipOffer.progress * 100)}%` }}
                aria-hidden="true"
              />
              <span class="btn-countdown-label">{t('common.cancel')}</span>
            </button>
          </div>
        </div>
      ) : null}

      {nextEpisodeVisible && snapshot.nextEpisodeOffer ? (
        <div
          class={`player-next-up ${controlsVisible ? 'with-controls' : ''}`}
          role="dialog"
          aria-label={t('player.nextEpisodeLabel')}
        >
          <div class="player-next-up-head">
            <span class="player-next-up-kicker">{t('player.nextEpisodeLabel')}</span>
            <span class="player-next-up-timer">
              {t('player.nextEpisodeCountdown', { sec: String(snapshot.nextEpisodeOffer.remainingSec) })}
            </span>
          </div>
          <div class="player-next-up-title">{snapshot.nextEpisodeOffer.title}</div>
          <div class="player-next-up-actions">
            <button
              ref={nextEpBtnRef}
              type="button"
              class="btn btn-countdown"
              data-focusable
              data-autofocus
              onClick={() => playerController.dismissNextEpisode()}
            >
              <span
                class="btn-countdown-fill"
                style={{ width: `${Math.round(snapshot.nextEpisodeOffer.progress * 100)}%` }}
                aria-hidden="true"
              />
              <span class="btn-countdown-label">{t('common.cancel')}</span>
            </button>
          </div>
        </div>
      ) : null}

      {snapshot.resumeOffer ? (
        <div class="player-resume-backdrop" data-nav-scope="overlay">
          <div class="player-resume" role="dialog" aria-label={t('player.resumeTitle')}>
            <div class="player-resume-title">{t('player.resumeTitle')}</div>
            <div class="player-resume-text">
              {t('player.resumeText', { time: formatTime(snapshot.resumeOffer.position * 1000) })}
            </div>
            <div class="player-resume-actions">
              <button
                ref={resumeBtnRef}
                class="btn primary"
                data-focusable
                data-autofocus
                onClick={() => playerController.chooseResume(true)}
              >
                {t('player.resumeContinue', { time: formatTime(snapshot.resumeOffer.position * 1000) })}
              </button>
              <button class="btn" data-focusable onClick={() => playerController.chooseResume(false)}>
                {t('player.resumeStart')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {introEditorOpen ? (
        <IntroEditorOverlay onClose={closeIntroEditor} />
      ) : null}
    </div>
  );
}
