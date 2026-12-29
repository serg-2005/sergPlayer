import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../core/i18n';
import { settings } from '../../core/settings';
import { player, playerOpen } from '../../media/player-state';
import { busyVisible } from '../../store/busy';
import { hasDialog } from '../../store/ui';

export interface BusyProgressStageProps {
  label: string;
  title?: string;
  detail?: string;
  /** Optional explicit progress ratio in the 0..1 range. */
  progress?: number;
  cancelHint?: string;
  onCancel?: () => void;
}

/**
 * Unified busy overlay stage: shows the playful cat chasing butterflies when
 * animations are enabled, or a simple Android-style filling progress bar when
 * animations are disabled.
 */
export function BusyProgressStage({
  label,
  title,
  detail,
  progress,
  cancelHint,
  onCancel,
}: BusyProgressStageProps): JSX.Element {
  const animated = settings.value.animations;
  const hasExplicitProgress = typeof progress === 'number' && Number.isFinite(progress) && progress > 0;
  const [autoProgress, setAutoProgress] = useState(10);

  useEffect(() => {
    if (animated || hasExplicitProgress) return;
    setAutoProgress(10);
    const timer = window.setInterval(() => {
      setAutoProgress((prev) => Math.min(92, prev + Math.max(0.8, (94 - prev) * 0.08)));
    }, 120);
    return () => window.clearInterval(timer);
  }, [animated, hasExplicitProgress]);

  const fillPct = hasExplicitProgress
    ? Math.min(100, Math.round(Math.max(0, progress) * 100))
    : Math.round(autoProgress);

  return (
    <div class="cat-busy-overlay" role="status" aria-live="polite" aria-label={label}>
      <div class="cat-busy-stage">
        {animated ? (
          <div class="cat-chase-track">
            <div class="butterfly bf-1" aria-hidden="true">
              <span class="bf-wing left" />
              <span class="bf-body" />
              <span class="bf-wing right" />
            </div>
            <div class="butterfly bf-2" aria-hidden="true">
              <span class="bf-wing left" />
              <span class="bf-body" />
              <span class="bf-wing right" />
            </div>
            <div class="chase-cat" aria-hidden="true">
              <div class="chase-cat-tail" />
              <div class="chase-cat-body">
                <span class="chase-cat-ear left" />
                <span class="chase-cat-ear right" />
                <span class="chase-cat-face">
                  <span class="chase-cat-eye left" />
                  <span class="chase-cat-eye right" />
                  <span class="chase-cat-nose" />
                </span>
                <span class="chase-cat-paw front" />
                <span class="chase-cat-paw back" />
              </div>
            </div>
          </div>
        ) : (
          <div class="simple-progress-track" aria-hidden="true">
            <span class="simple-progress-fill" style={{ width: `${fillPct}%` }} />
          </div>
        )}
        {title ? <div class="cat-busy-title">{title}</div> : null}
        <div class="cat-busy-label">{label}</div>
        {detail ? <div class="cat-busy-detail">{detail}</div> : null}
        {cancelHint ? <div class="cat-busy-hint">{cancelHint}</div> : null}
        {onCancel ? (
          <div style={{ marginTop: '0.9rem' }}>
            <button class="btn" data-focusable data-autofocus onClick={onCancel}>
              {t('common.cancel')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Shown only when navigation/data loading pauses longer than ~280 ms.
 */
export function CatButterflyPreloader(): JSX.Element | null {
  if (!busyVisible.value || playerOpen.value || Boolean(player.value.preparing) || hasDialog()) return null;
  return <BusyProgressStage label={t('common.loading')} />;
}
