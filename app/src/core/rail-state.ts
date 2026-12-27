import { signal } from '@preact/signals';

/** Top-bar navigation is always visible; these helpers remain as harmless
 *  no-ops so legacy callers and tests stay compatible. */
export const railOpen = signal(true);

export function pinRail(_reason = 'hover'): void {
  /* permanent top bar */
}

export function releaseRail(_reason = 'hover', _delay = 650): void {
  /* permanent top bar */
}

export function scheduleRailHide(_delay = 6000): void {
  /* permanent top bar */
}

export function cancelRailHide(): void {
  /* permanent top bar */
}

export function closeRail(): void {
  /* permanent top bar */
}

export function isRailPinned(): boolean {
  return true;
}
