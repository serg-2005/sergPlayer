import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Pause, Play } from 'lucide-preact';
import { focusElement, focusedElement, setActiveScope } from '../../core/focus';
import { pushKeyHandler, pushKeyUpHandler } from '../../core/input';
import { t } from '../../core/i18n';
import { updateSettings } from '../../core/settings';
import { playerController } from '../../media/player';
import { player } from '../../media/player-state';
import {
  clearManualSkipRange,
  formatSecMmSs,
  isValidManualSkipRange,
  MANUAL_SKIP_MAX_SEC,
  MANUAL_SKIP_MIN_SEC,
  parseTimeInputToSec,
  saveManualSkipRanges,
  type ManualSkipRange,
} from '../../media/series-skip-prefs';
import { dialogStack, hasDialog, openDialog, toast } from '../../store/ui';

type EditorTab = 'intro' | 'preview';

interface TabDraft {
  startSec: number;
  endSec: number;
}

function toValidRange(draft: TabDraft): ManualSkipRange | null {
  const candidate: ManualSkipRange = {
    startSec: Math.max(0, Math.round(draft.startSec)),
    endSec: Math.max(0, Math.round(draft.endSec)),
  };
  return isValidManualSkipRange(candidate) ? candidate : null;
}

export function IntroEditorOverlay({
  onClose,
}: {
  onClose: () => void;
}): JSX.Element {
  const snapshot = player.value;
  const panelRef = useRef<HTMLDivElement | null>(null);
  const initialCtx = useRef(playerController.getIntroEditorContext());
  const seriesKey = initialCtx.current.seriesKey;

  const [tab, setTab] = useState<EditorTab>('intro');
  const [introDraft, setIntroDraft] = useState<TabDraft>(() => ({
    startSec: initialCtx.current.manualRanges.intro?.startSec ?? 0,
    endSec: initialCtx.current.manualRanges.intro?.endSec ?? 0,
  }));
  const [previewDraft, setPreviewDraft] = useState<TabDraft>(() => ({
    startSec: initialCtx.current.manualRanges.preview?.startSec ?? 0,
    endSec: initialCtx.current.manualRanges.preview?.endSec ?? 0,
  }));

  const tabRef = useRef<EditorTab>(tab);
  tabRef.current = tab;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const suppressClickRef = useRef(false);

  const holdTimeoutRef = useRef<number>(0);
  const holdIntervalRef = useRef<number>(0);
  const holdStartedAtRef = useRef<number>(0);
  const holdFieldRef = useRef<{ field: 'start' | 'end'; dir: -1 | 1 } | null>(null);

  const stopHold = (): void => {
    if (holdTimeoutRef.current) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = 0;
    }
    if (holdIntervalRef.current) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = 0;
    }
    holdFieldRef.current = null;
  };

  useEffect(() => {
    const onGlobalUp = (): void => stopHold();
    window.addEventListener('mouseup', onGlobalUp);
    window.addEventListener('touchend', onGlobalUp);
    window.addEventListener('keyup', onGlobalUp);
    window.addEventListener('blur', onGlobalUp);
    return () => {
      stopHold();
      window.removeEventListener('mouseup', onGlobalUp);
      window.removeEventListener('touchend', onGlobalUp);
      window.removeEventListener('keyup', onGlobalUp);
      window.removeEventListener('blur', onGlobalUp);
    };
  }, []);

  const currentPos = Math.max(0, Math.floor(snapshot.currentTime || 0));
  const duration = Math.max(0, Math.floor(snapshot.duration || 0));

  const getDraft = (which: EditorTab): TabDraft => (which === 'intro' ? introDraft : previewDraft);
  const setDraftFor = (which: EditorTab, updater: (prev: TabDraft) => TabDraft): void => {
    if (which === 'intro') setIntroDraft(updater);
    else setPreviewDraft(updater);
  };

  const adjustField = (which: EditorTab, field: 'start' | 'end', delta: number): void => {
    setDraftFor(which, (prev) => {
      const base = field === 'start' ? prev.startSec : prev.endSec;
      const maxDur = player.value.duration > 0 ? Math.floor(player.value.duration) : 36000;
      const nextVal = Math.max(0, Math.min(maxDur, base + delta));
      return field === 'start'
        ? { ...prev, startSec: nextVal }
        : { ...prev, endSec: nextVal };
    });
  };

  const startHold = (field: 'start' | 'end', dir: -1 | 1, suppressNextClick = false): void => {
    stopHold();
    if (suppressNextClick) suppressClickRef.current = true;
    const activeTab = tabRef.current;
    holdFieldRef.current = { field, dir };
    holdStartedAtRef.current = Date.now();
    adjustField(activeTab, field, dir);
    holdTimeoutRef.current = window.setTimeout(() => {
      holdTimeoutRef.current = 0;
      holdIntervalRef.current = window.setInterval(() => {
        if (!holdFieldRef.current) {
          stopHold();
          return;
        }
        const elapsed = Date.now() - holdStartedAtRef.current;
        const step = elapsed > 2200 ? 10 : elapsed > 1000 ? 5 : 1;
        adjustField(tabRef.current, holdFieldRef.current.field, holdFieldRef.current.dir * step);
      }, 85);
    }, 350);
  };

  const openTimeInput = (field: 'start' | 'end'): void => {
    returnFocusRef.current = focusedElement();
    const activeDraft = getDraft(tab);
    const curVal = field === 'start' ? activeDraft.startSec : activeDraft.endSec;
    openDialog({
      kind: 'input',
      title: t('player.introEditTimePrompt'),
      label: t('player.introEditTimeHint'),
      value: formatSecMmSs(curVal),
      language: 'en',
      placeholder: '01:25',
      onApply: (raw) => {
        const parsed = parseTimeInputToSec(raw);
        if (parsed == null) {
          toast(t('player.introInvalidTime'), 'error');
          return;
        }
        const maxDur = player.value.duration > 0 ? Math.floor(player.value.duration) : 36000;
        const clamped = Math.max(0, Math.min(maxDur, parsed));
        setDraftFor(tab, (prev) =>
          field === 'start' ? { ...prev, startSec: clamped } : { ...prev, endSec: clamped },
        );
      },
    });
  };

  const activeDraft = getDraft(tab);
  const introValid = toValidRange(introDraft);
  const previewValid = toValidRange(previewDraft);
  const activeValid = tab === 'intro' ? introValid : previewValid;
  const activePartial = activeDraft.startSec > 0 || activeDraft.endSec > 0;
  const activeInvalid = activePartial && !activeValid;

  const activeTabLabel = tab === 'intro' ? t('player.introTabIntro') : t('player.introTabPreview');

  const statusText = activeValid
    ? t('player.introRangeStatus', {
        tab: activeTabLabel,
        start: formatSecMmSs(activeValid.startSec),
        end: formatSecMmSs(activeValid.endSec),
        sec: activeValid.endSec - activeValid.startSec,
      })
    : activeInvalid
      ? t('player.introInvalidRange')
      : `${activeTabLabel}: ${t('player.introNotSet')}`;

  const persistValidDrafts = (): { intro: ManualSkipRange | null; preview: ManualSkipRange | null } => {
    const patch: { intro?: ManualSkipRange; preview?: ManualSkipRange } = {};
    if (introValid) patch.intro = introValid;
    if (previewValid) patch.preview = previewValid;
    if (Object.keys(patch).length && seriesKey) {
      saveManualSkipRanges(seriesKey, patch);
      playerController.reloadManualSkipRanges();
    }
    return { intro: introValid, preview: previewValid };
  };

  const handleSave = (): void => {
    if (activePartial && !activeValid) {
      toast(t('player.introInvalidRange'), 'error');
      return;
    }
    if (!introValid && !previewValid) {
      toast(t('player.introInvalidRange'), 'error');
      return;
    }
    persistValidDrafts();
    toast(t('player.introSavedToast'), 'success');
    onClose();
  };

  const handleRunTest = (): void => {
    if (!activeValid) {
      toast(t('player.introInvalidRange'), 'error');
      return;
    }
    persistValidDrafts();
    if (tab === 'intro') updateSettings({ skipIntroEnabled: true });
    else updateSettings({ skipPreviewEnabled: true });
    const startFrom = Math.max(0, activeValid.startSec - 25);
    toast(
      t('player.introTestToast', {
        tab: activeTabLabel,
        from: formatSecMmSs(startFrom),
        start: formatSecMmSs(activeValid.startSec),
        end: formatSecMmSs(activeValid.endSec),
      }),
      'info',
      4500,
    );
    playerController.runSkipTest(tab, activeValid);
    onClose();
  };

  const handleResetTab = (): void => {
    if (seriesKey) {
      clearManualSkipRange(seriesKey, tab);
      playerController.reloadManualSkipRanges();
    }
    setDraftFor(tab, () => ({ startSec: 0, endSec: 0 }));
    toast(t('player.introClearedToast', { tab: activeTabLabel }), 'info');
  };

  const seekByDelta = (delta: number): void => {
    const cur = player.value.currentTime || 0;
    playerController.seekFromEditor(cur + delta);
  };

  const getEditorRows = (): HTMLElement[][] => {
    const root = panelRef.current;
    if (!root) return [];
    const rowNodes = Array.from(root.querySelectorAll<HTMLElement>('[data-editor-row]'));
    return rowNodes
      .map((node) => Array.from(node.querySelectorAll<HTMLElement>('[data-focusable]:not([disabled])')))
      .filter((r) => r.length > 0);
  };

  const dialogsOpen = dialogStack.value.length > 0;
  const prevDialogsOpenRef = useRef(dialogsOpen);
  useEffect(() => {
    const wasOpen = prevDialogsOpenRef.current;
    prevDialogsOpenRef.current = dialogsOpen;
    if (!wasOpen || dialogsOpen) return;
    const raf = requestAnimationFrame(() => {
      if (hasDialog()) return;
      const root = panelRef.current;
      const back = returnFocusRef.current;
      returnFocusRef.current = null;
      if (back && root && document.contains(back) && root.contains(back) && !back.hasAttribute('disabled')) {
        focusElement(back);
        return;
      }
      const rows = getEditorRows();
      const first = rows[0]?.[0];
      if (first) focusElement(first);
    });
    return () => cancelAnimationFrame(raf);
  }, [dialogsOpen]);

  // Focus-trap with proportional row-to-row column mapping (2 → 2 → 6 → 7 → 4).
  useEffect(() => {
    setActiveScope('overlay', { focus: false });

    const raf = requestAnimationFrame(() => {
      if (hasDialog()) return;
      const rows = getEditorRows();
      const first = rows[0]?.[0];
      if (first) focusElement(first);
    });

    const removeKey = pushKeyHandler((action, event) => {
      if (hasDialog()) return false;
      if (action === 'back') {
        stopHold();
        onCloseRef.current();
        return true;
      }
      if (action === 'play' || action === 'pause' || action === 'playpause') {
        playerController.togglePlay();
        return true;
      }
      const rows = getEditorRows();
      if (!rows.length) return true;
      const cur = focusedElement();
      let rIdx = -1;
      let cIdx = -1;
      for (let r = 0; r < rows.length; r++) {
        const c = cur ? rows[r].indexOf(cur) : -1;
        if (c >= 0) {
          rIdx = r;
          cIdx = c;
          break;
        }
      }
      if (rIdx < 0) {
        stopHold();
        focusElement(rows[0][0]);
        return true;
      }

      if (action === 'left' || action === 'right') {
        stopHold();
        const row = rows[rIdx];
        const delta = action === 'left' ? -1 : 1;
        const nextC = Math.max(0, Math.min(row.length - 1, cIdx + delta));
        const target = row[nextC];
        if (target) {
          focusElement(target);
          // Instant segmented-switch toggle on row 0
          if (rIdx === 0 && nextC !== cIdx) {
            setTab(nextC === 0 ? 'intro' : 'preview');
          }
        }
        return true;
      }
      if (action === 'up' || action === 'down') {
        stopHold();
        const delta = action === 'up' ? -1 : 1;
        const nextR = Math.max(0, Math.min(rows.length - 1, rIdx + delta));
        if (nextR !== rIdx) {
          const curRow = rows[rIdx];
          const nextRow = rows[nextR];
          const ratio = curRow.length <= 1 ? 0 : cIdx / (curRow.length - 1);
          const nextC = Math.round(ratio * (nextRow.length - 1));
          focusElement(nextRow[nextC] || nextRow[0]);
        }
        return true;
      }
      if (action === 'ok') {
        if (cur && panelRef.current?.contains(cur)) {
          const stepField = cur.getAttribute('data-step-field') as 'start' | 'end' | null;
          const stepDir = Number(cur.getAttribute('data-step-dir'));
          if ((stepField === 'start' || stepField === 'end') && (stepDir === -1 || stepDir === 1)) {
            if (!event.repeat) startHold(stepField, stepDir);
            return true;
          }
          if (!event.repeat) cur.click();
        }
        return true;
      }
      return true;
    });

    const removeKeyUp = pushKeyUpHandler((action) => {
      if (action === 'ok' && holdFieldRef.current) {
        stopHold();
        return true;
      }
      return false;
    });

    return () => {
      cancelAnimationFrame(raf);
      stopHold();
      removeKey();
      removeKeyUp();
    };
  }, []);

  const holdProps = (field: 'start' | 'end', dir: -1 | 1) => ({
    'data-step-field': field,
    'data-step-dir': String(dir),
    onMouseDown: (e: MouseEvent) => {
      e.preventDefault();
      startHold(field, dir, true);
    },
    onMouseUp: stopHold,
    onMouseLeave: stopHold,
    onTouchStart: (e: TouchEvent) => {
      e.preventDefault();
      startHold(field, dir, true);
    },
    onTouchEnd: stopHold,
    onKeyDown: (e: KeyboardEvent) => {
      if ((e.key === 'Enter' || e.keyCode === 13) && !e.repeat) {
        startHold(field, dir, true);
      }
    },
    onKeyUp: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.keyCode === 13) {
        stopHold();
      }
    },
    onClick: () => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
      if (!holdFieldRef.current) adjustField(tab, field, dir);
    },
  });

  const isPlaying = snapshot.status === 'playing';
  const startLabel = tab === 'intro' ? t('player.introStartLabel') : t('player.previewStartLabel');
  const endLabel = tab === 'intro' ? t('player.introEndLabel') : t('player.previewEndLabel');
  const explainText = tab === 'intro' ? t('player.introExplainIntro') : t('player.introExplainPreview');

  return (
    <div
      class="intro-editor-backdrop"
      role="dialog"
      aria-label={t('player.btnIntro')}
      onClick={() => onCloseRef.current()}
    >
      <div
        class="intro-editor-panel"
        ref={panelRef}
        data-nav-scope="overlay"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="intro-editor-switch" data-editor-row>
          <button
            type="button"
            class={`intro-editor-seg ${tab === 'intro' ? 'is-active' : ''}`}
            data-focusable
            onClick={() => setTab('intro')}
          >
            {introValid ? <span class="intro-editor-dot" aria-hidden="true">●</span> : null}
            {t('player.introTabIntro')}
          </button>
          <button
            type="button"
            class={`intro-editor-seg ${tab === 'preview' ? 'is-active' : ''}`}
            data-focusable
            onClick={() => setTab('preview')}
          >
            {previewValid ? <span class="intro-editor-dot" aria-hidden="true">●</span> : null}
            {t('player.introTabPreview')}
          </button>
        </div>

        <div class="intro-editor-explain">{explainText}</div>
        <div class={`intro-editor-status ${activeInvalid ? 'is-invalid' : activeValid ? 'is-valid' : ''}`}>
          {statusText}
        </div>

        <div class="intro-editor-cols">
          <div class="intro-editor-col">
            <div class="intro-editor-col-title">{startLabel}</div>
          </div>
          <div class="intro-editor-divider" aria-hidden="true" />
          <div class="intro-editor-col">
            <div class="intro-editor-col-title">{endLabel}</div>
          </div>
        </div>

        <div class="intro-editor-cols" data-editor-row>
          <div class="intro-editor-col">
            <button
              type="button"
              class="btn intro-editor-set-btn"
              data-focusable
              onClick={() => setDraftFor(tab, (prev) => ({ ...prev, startSec: currentPos }))}
            >
              {t('player.introSetCurrent')}
            </button>
          </div>
          <div class="intro-editor-divider" aria-hidden="true" />
          <div class="intro-editor-col">
            <button
              type="button"
              class="btn intro-editor-set-btn"
              data-focusable
              onClick={() => setDraftFor(tab, (prev) => ({ ...prev, endSec: currentPos }))}
            >
              {t('player.introSetCurrent')}
            </button>
          </div>
        </div>

        <div class="intro-editor-cols" data-editor-row>
          <div class="intro-editor-col">
            <div class="intro-editor-steppers">
              <button type="button" class="btn intro-editor-step" data-focusable {...holdProps('start', -1)}>−</button>
              <button
                type="button"
                class="btn intro-editor-time"
                data-focusable
                onClick={() => openTimeInput('start')}
              >
                {formatSecMmSs(activeDraft.startSec)}
              </button>
              <button type="button" class="btn intro-editor-step" data-focusable {...holdProps('start', 1)}>+</button>
            </div>
          </div>
          <div class="intro-editor-divider" aria-hidden="true" />
          <div class="intro-editor-col">
            <div class="intro-editor-steppers">
              <button type="button" class="btn intro-editor-step" data-focusable {...holdProps('end', -1)}>−</button>
              <button
                type="button"
                class="btn intro-editor-time"
                data-focusable
                onClick={() => openTimeInput('end')}
              >
                {formatSecMmSs(activeDraft.endSec)}
              </button>
              <button type="button" class="btn intro-editor-step" data-focusable {...holdProps('end', 1)}>+</button>
            </div>
          </div>
        </div>

        <div class="intro-editor-pos-pill">
          {t('player.introCurrentPos', {
            cur: formatSecMmSs(currentPos),
            dur: formatSecMmSs(duration),
          })}
        </div>

        <div class="intro-editor-seek-row" data-editor-row>
          <button type="button" class="btn intro-editor-seek" data-focusable onClick={() => seekByDelta(-30)}>
            {t('player.introSeekMinus30')}
          </button>
          <button type="button" class="btn intro-editor-seek" data-focusable onClick={() => seekByDelta(-10)}>
            {t('player.introSeekMinus10')}
          </button>
          <button type="button" class="btn intro-editor-seek" data-focusable onClick={() => seekByDelta(-5)}>
            {t('player.introSeekMinus5')}
          </button>
          <button
            type="button"
            class="btn intro-editor-seek is-play"
            data-focusable
            onClick={() => playerController.togglePlay()}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
            <span>{isPlaying ? t('player.btnPause') : t('player.btnPlay')}</span>
          </button>
          <button type="button" class="btn intro-editor-seek" data-focusable onClick={() => seekByDelta(5)}>
            {t('player.introSeekPlus5')}
          </button>
          <button type="button" class="btn intro-editor-seek" data-focusable onClick={() => seekByDelta(10)}>
            {t('player.introSeekPlus10')}
          </button>
          <button type="button" class="btn intro-editor-seek" data-focusable onClick={() => seekByDelta(30)}>
            {t('player.introSeekPlus30')}
          </button>
        </div>

        <div class="intro-editor-actions" data-editor-row>
          <button type="button" class="btn primary" data-focusable onClick={handleRunTest}>
            ▶ {t('player.introRunTest')}
          </button>
          <button type="button" class="btn" data-focusable onClick={handleSave}>
            {t('player.introSave')}
          </button>
          <button type="button" class="btn" data-focusable onClick={handleResetTab}>
            {t('player.introReset')}
          </button>
          <button type="button" class="btn" data-focusable onClick={onClose}>
            {t('common.close')}
          </button>
        </div>

        <span class="sr-only">{`${MANUAL_SKIP_MIN_SEC}-${MANUAL_SKIP_MAX_SEC}`}</span>
      </div>
    </div>
  );
}
