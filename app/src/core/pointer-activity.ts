/**
 * Tracks whether the pointer (Magic Remote cursor / mouse) is genuinely active.
 *
 * On LG webOS, after a D-pad scroll Chromium fires synthetic `mousemove` /
 * `mouseenter` events at the parked cursor's old coordinates. Treating those as
 * hover steals focus or pops open the side menu. We require an actual
 * screenX/screenY change (or wheel gesture) to re-enable pointer mode, and
 * reset it on `keydown` or webOS `cursorStateChange` (visibility: false).
 */

let pointerActive = false;
let lastX: number | null = null;
let lastY: number | null = null;
let installed = false;

export function watchPointerActivity(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  document.addEventListener(
    'mousemove',
    (event) => {
      const moved = lastX !== null && (event.screenX !== lastX || event.screenY !== lastY);
      lastX = event.screenX;
      lastY = event.screenY;
      if (moved) pointerActive = true;
    },
    true,
  );

  document.addEventListener(
    'wheel',
    () => {
      pointerActive = true;
    },
    true,
  );

  document.addEventListener(
    'keydown',
    () => {
      pointerActive = false;
    },
    true,
  );

  // LG webOS Magic Remote cursor show/hide event.
  document.addEventListener(
    'cursorStateChange',
    (event) => {
      const detail = (event as CustomEvent<{ visibility?: boolean }>).detail;
      if (detail?.visibility === false) {
        pointerActive = false;
      } else if (detail?.visibility === true) {
        pointerActive = true;
      }
    },
    true,
  );
}

export function isPointerActive(): boolean {
  watchPointerActivity();
  return pointerActive;
}
