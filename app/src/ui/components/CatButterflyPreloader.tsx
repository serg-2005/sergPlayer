import type { JSX } from 'preact';
import { t } from '../../core/i18n';
import { playerOpen } from '../../media/player-state';
import { busyVisible } from '../../store/busy';
import { hasDialog } from '../../store/ui';

/**
 * Shown only when navigation/data loading pauses longer than ~280 ms:
 * an animated playful cat chasing fluttering butterflies across the screen.
 */
export function CatButterflyPreloader(): JSX.Element | null {
  if (!busyVisible.value || playerOpen.value || hasDialog()) return null;
  return (
    <div class="cat-busy-overlay" role="status" aria-live="polite" aria-label={t('common.loading')}>
      <div class="cat-busy-stage">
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
        <div class="cat-busy-label">{t('common.loading')}</div>
      </div>
    </div>
  );
}
