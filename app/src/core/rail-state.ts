import { signal } from '@preact/signals';

/** Left navigation drawer: open state and the reasons keeping it open.
 *  Starts collapsed: the app opens straight into the content, without the
 *  startup open-then-auto-hide animation. */
export const railOpen = signal(false);

const pins = new Set<string>();
let hideTimer: ReturnType<typeof setTimeout> | undefined;

function clearHide(): void {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = undefined;
}

export function pinRail(reason = 'hover'): void {
  pins.add(reason);
  clearHide();
  railOpen.value = true;
}

export function releaseRail(reason = 'hover', delay = 650): void {
  pins.delete(reason);
  if (pins.size) return;
  clearHide();
  hideTimer = setTimeout(() => {
    if (!pins.size) railOpen.value = false;
  }, delay);
}

export function scheduleRailHide(delay = 6000): void {
  clearHide();
  if (pins.size) return;
  hideTimer = setTimeout(() => {
    if (!pins.size) railOpen.value = false;
  }, delay);
}

export function cancelRailHide(): void {
  clearHide();
}

export function closeRail(): void {
  pins.clear();
  clearHide();
  railOpen.value = false;
}

export function isRailPinned(): boolean {
  return pins.size > 0;
}
