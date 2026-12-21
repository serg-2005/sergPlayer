import { eventToCommand, type NavCommand } from './keys';
import {
  activeScopeId,
  activateFocused,
  dispatchCustom,
  focusElement,
  focusFirst,
  focusedElement,
  hoverFocus,
  moveFocus,
  scopeFocusables,
} from './focus';
import { settings } from './settings';
import { platformInfo } from './platform';

const LONG_PRESS_MS = 550;
const REPEAT_NAV_THROTTLE_MS = 75;

export type KeyHandler = (command: NavCommand, event: KeyboardEvent) => boolean;
export type ActionHandler = (command: NavCommand) => boolean;

const handlers: KeyHandler[] = [];
const upHandlers: KeyHandler[] = [];
let actionHandler: ActionHandler | null = null;
let activityHandler: ((event?: Event) => boolean) | null = null;
let cursorTimer: ReturnType<typeof setTimeout> | undefined;
let okHold: { el: HTMLElement; timer: ReturnType<typeof setTimeout>; fired: boolean } | null = null;
let pointerHold: {
  el: HTMLElement;
  timer: ReturnType<typeof setTimeout>;
  fired: boolean;
  x: number;
  y: number;
} | null = null;
let suppressNextClickAt = 0;
let lastMouseX = -1;
let lastMouseY = -1;
let lastRepeatNavAt = 0;

function cancelOkHold(): void {
  if (!okHold) return;
  clearTimeout(okHold.timer);
  okHold = null;
}

function cancelPointerHold(): void {
  if (!pointerHold) return;
  clearTimeout(pointerHold.timer);
  pointerHold = null;
}

function dispatchLongOk(target: HTMLElement, sourceEvent?: KeyboardEvent): void {
  if (!document.contains(target)) return;
  hoverFocus(target);
  const event = sourceEvent || new KeyboardEvent('keydown', { key: 'Enter' });
  for (let i = handlers.length - 1; i >= 0; i--) {
    if (handlers[i]('long-ok', event)) return;
  }
  dispatchCustom('long-ok');
}

export function pushKeyHandler(handler: KeyHandler): () => void {
  handlers.push(handler);
  return () => {
    const index = handlers.lastIndexOf(handler);
    if (index >= 0) handlers.splice(index, 1);
  };
}

/** Key-release handlers (e.g. commit a held seek only when the button is up). */
export function pushKeyUpHandler(handler: KeyHandler): () => void {
  upHandlers.push(handler);
  return () => {
    const index = upHandlers.lastIndexOf(handler);
    if (index >= 0) upHandlers.splice(index, 1);
  };
}

export function setActionHandler(handler: ActionHandler | null): void {
  actionHandler = handler;
}

/** Screensaver hook: return true to consume the input that dismisses it. */
export function setActivityHandler(handler: ((event?: Event) => boolean) | null): void {
  activityHandler = handler;
}

function isTextInput(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

function showCursor(): void {
  document.body.classList.remove('cursor-hidden');
  if (cursorTimer) clearTimeout(cursorTimer);
  if (settings.value.hideCursor) {
    cursorTimer = setTimeout(() => document.body.classList.add('cursor-hidden'), 2400);
  }
}

function hideCursorSoon(): void {
  if (cursorTimer) clearTimeout(cursorTimer);
  if (settings.value.hideCursor) {
    cursorTimer = setTimeout(() => document.body.classList.add('cursor-hidden'), 1200);
  }
}

function onKeyDown(event: KeyboardEvent): void {
  if (activityHandler?.(event)) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (event.key === 'Tab' && activeScopeId() === 'overlay') {
    event.preventDefault();
    event.stopPropagation();
    const list = scopeFocusables('overlay');
    if (list.length) {
      const cur = focusedElement();
      const idx = cur ? list.indexOf(cur) : -1;
      const step = event.shiftKey ? -1 : 1;
      const nextIdx = idx < 0 ? 0 : (idx + step + list.length) % list.length;
      focusElement(list[nextIdx]);
    }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const command = eventToCommand(event);
  if (!command) return;
  if (isTextInput(event.target) && (
    command === 'left' || command === 'right' || command === 'ok' ||
    command.startsWith('digit') ||
    (command === 'back' && (event.key === 'Backspace' || event.keyCode === 8))
  )) {
    // Keep text editing and the platform keyboard's Done/Enter in the field;
    // only the remote's Back button belongs to the app.
    return;
  }
  document.body.classList.remove('cursor-hidden');
  if (command !== 'ok') cancelOkHold();

  for (let i = handlers.length - 1; i >= 0; i--) {
    if (handlers[i](command, event)) {
      event.preventDefault();
      event.stopPropagation();
      hideCursorSoon();
      return;
    }
  }

  let handled = false;
  switch (command) {
    case 'up':
    case 'down':
    case 'left':
    case 'right':
      if (event.repeat) {
        const now = performance.now();
        if (now - lastRepeatNavAt < REPEAT_NAV_THROTTLE_MS) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        lastRepeatNavAt = now;
      }
      handled = moveFocus(command);
      break;
    case 'ok': {
      const active = focusedElement();
      if (active && active.hasAttribute('data-longpress-ok') && !active.hasAttribute('data-disabled')) {
        handled = true;
        if (okHold && okHold.el === active) break;
        cancelOkHold();
        const hold = {
          el: active,
          fired: false,
          timer: setTimeout(() => {
            if (okHold !== hold) return;
            hold.fired = true;
            dispatchLongOk(active, event);
          }, LONG_PRESS_MS),
        };
        okHold = hold;
      } else {
        handled = activateFocused();
      }
      break;
    }
    case 'back':
      handled = actionHandler ? actionHandler('back') : false;
      break;
    case 'menu':
    case 'info':
    case 'red':
    case 'green':
    case 'yellow':
    case 'blue':
    case 'chup':
    case 'chdown':
    case 'play':
    case 'pause':
    case 'playpause':
    case 'stop':
    case 'rew':
    case 'ff':
    case 'exit':
      handled = dispatchCustom(command) || (actionHandler ? actionHandler(command) : false);
      break;
    default:
      handled = false;
  }
  if (handled) {
    event.preventDefault();
    event.stopPropagation();
  }
  hideCursorSoon();
}

let hoverRaf = 0;
function onKeyUp(event: KeyboardEvent): void {
  const command = eventToCommand(event);
  if (!command) return;
  if (command === 'ok' && okHold) {
    const held = okHold;
    cancelOkHold();
    event.preventDefault();
    event.stopPropagation();
    if (!held.fired && document.contains(held.el) && focusedElement() === held.el) {
      activateFocused();
    }
    return;
  }
  for (let i = upHandlers.length - 1; i >= 0; i--) {
    if (upHandlers[i](command, event)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
  }
}

function onMouseMove(event: MouseEvent): void {
  // Chromium/webOS dispatches synthetic mousemove events during scroll with the
  // same pointer coordinates; ignore them so they never hijack keyboard focus.
  if (event.clientX === lastMouseX && event.clientY === lastMouseY) return;
  lastMouseX = event.clientX;
  lastMouseY = event.clientY;
  if (activityHandler?.(event)) return;
  showCursor();
  if (!(event.target instanceof Element)) return;
  const focusable = event.target.closest<HTMLElement>('[data-focusable]');
  if (!focusable || focusable.hasAttribute('data-disabled')) return;
  if (focusable.classList.contains('focused')) return;
  if (hoverRaf) return;
  hoverRaf = requestAnimationFrame(() => {
    hoverRaf = 0;
    hoverFocusSafe(focusable);
  });
}

function hoverFocusSafe(el: HTMLElement): void {
  if (!document.contains(el) || !el.matches(':hover')) return;
  hoverFocus(el);
}

function onClick(event: MouseEvent): void {
  if (event.button !== 0) return;
  if (Date.now() - suppressNextClickAt < 400) {
    suppressNextClickAt = 0;
    lastMouseX = -1;
    lastMouseY = -1;
    lastRepeatNavAt = 0;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (activityHandler?.(event)) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (!(event.target instanceof Element)) return;
  const focusable = event.target.closest<HTMLElement>('[data-focusable]');
  if (focusable && !focusable.hasAttribute('data-disabled')) {
    hoverFocus(focusable);
  }
}

function onWheel(): void {
  if (activityHandler?.()) return;
  showCursor();
}

function onPointerDown(event: PointerEvent): void {
  activityHandler?.();
  if (event.button !== 0 || !(event.target instanceof Element)) return;
  const target = event.target.closest<HTMLElement>('[data-longpress-ok]');
  if (!target || target.hasAttribute('data-disabled')) return;
  cancelPointerHold();
  const hold = {
    el: target,
    x: event.clientX,
    y: event.clientY,
    fired: false,
    timer: setTimeout(() => {
      if (pointerHold !== hold) return;
      hold.fired = true;
      suppressNextClickAt = Date.now();
      dispatchLongOk(target);
    }, LONG_PRESS_MS),
  };
  pointerHold = hold;
}

function onPointerMove(event: PointerEvent): void {
  if (!pointerHold) return;
  if (Math.hypot(event.clientX - pointerHold.x, event.clientY - pointerHold.y) > 12) {
    cancelPointerHold();
  }
}

function onPointerUp(): void {
  if (!pointerHold) return;
  const fired = pointerHold.fired;
  cancelPointerHold();
  if (fired) suppressNextClickAt = Date.now();
}

function onWindowBlur(): void {
  cancelOkHold();
  cancelPointerHold();
}

function onContextMenu(event: MouseEvent): void {
  if (!platformInfo().isAndroid) return;
  event.preventDefault();
  event.stopPropagation();
}

export function installInput(): () => void {
  window.addEventListener('keydown', onKeyDown, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });
  window.addEventListener('mousemove', onMouseMove, { passive: true });
  window.addEventListener('click', onClick, { capture: true });
  window.addEventListener('contextmenu', onContextMenu, { capture: true });
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { capture: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { capture: true });
  window.addEventListener('pointercancel', onPointerUp, { capture: true });
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('mouseleave', () => {
    if (settings.value.hideCursor) document.body.classList.add('cursor-hidden');
  });
  document.body.classList.add('cursor-hidden');
  return () => {
    cancelOkHold();
    cancelPointerHold();
    suppressNextClickAt = 0;
    lastMouseX = -1;
    lastMouseY = -1;
    lastRepeatNavAt = 0;
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    window.removeEventListener('keyup', onKeyUp, { capture: true });
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('click', onClick, { capture: true });
    window.removeEventListener('contextmenu', onContextMenu, { capture: true });
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('pointerdown', onPointerDown, { capture: true });
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp, { capture: true });
    window.removeEventListener('pointercancel', onPointerUp, { capture: true });
    window.removeEventListener('blur', onWindowBlur);
  };
}

/** Used by tests and the on-screen keyboard focus wrapper. */
export function focusContent(): boolean {
  return focusFirst('content');
}
