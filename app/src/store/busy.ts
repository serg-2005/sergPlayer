import { signal } from '@preact/signals';

const DELAY_MS = 280;
const MIN_VISIBLE_MS = 350;

const activeTokens = new Set<number>();
let nextToken = 1;
let showTimer: ReturnType<typeof setTimeout> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let shownAt = 0;

export const busyVisible = signal(false);

export function beginBusy(): number {
  const token = nextToken++;
  activeTokens.add(token);
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = undefined;
  }
  if (!busyVisible.value && !showTimer) {
    showTimer = setTimeout(() => {
      showTimer = undefined;
      if (activeTokens.size > 0) {
        shownAt = Date.now();
        busyVisible.value = true;
      }
    }, DELAY_MS);
  }
  return token;
}

export function endBusy(token: number): void {
  activeTokens.delete(token);
  if (activeTokens.size > 0) return;
  if (showTimer) {
    clearTimeout(showTimer);
    showTimer = undefined;
  }
  if (!busyVisible.value) return;
  const elapsed = Date.now() - shownAt;
  const remain = Math.max(0, MIN_VISIBLE_MS - elapsed);
  if (remain === 0) {
    busyVisible.value = false;
  } else if (!hideTimer) {
    hideTimer = setTimeout(() => {
      hideTimer = undefined;
      if (activeTokens.size === 0) busyVisible.value = false;
    }, remain);
  }
}

export function resetBusyForTest(): void {
  activeTokens.clear();
  if (showTimer) clearTimeout(showTimer);
  if (hideTimer) clearTimeout(hideTimer);
  showTimer = undefined;
  hideTimer = undefined;
  shownAt = 0;
  busyVisible.value = false;
}
