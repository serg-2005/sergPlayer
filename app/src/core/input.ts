import { eventToCommand, type NavCommand } from './keys';
import { activateFocused, dispatchCustom, focusFirst, hoverFocus, moveFocus } from './focus';
import { settings } from './settings';

export type KeyHandler = (command: NavCommand, event: KeyboardEvent) => boolean;
export type ActionHandler = (command: NavCommand) => boolean;

const handlers: KeyHandler[] = [];
const upHandlers: KeyHandler[] = [];
let actionHandler: ActionHandler | null = null;
let activityHandler: ((event?: Event) => boolean) | null = null;
let cursorTimer: ReturnType<typeof setTimeout> | undefined;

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
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const command = eventToCommand(event);
  if (!command) return;
  if (isTextInput(event.target) && (
    command === 'left' || command === 'right' || command === 'ok' ||
    (command === 'back' && (event.key === 'Backspace' || event.keyCode === 8))
  )) {
    // Keep text editing and the platform keyboard's Done/Enter in the field;
    // only the remote's Back button belongs to the app.
    return;
  }
  document.body.classList.remove('cursor-hidden');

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
      handled = moveFocus(command);
      break;
    case 'ok':
      handled = activateFocused();
      break;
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
  for (let i = upHandlers.length - 1; i >= 0; i--) {
    if (upHandlers[i](command, event)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
  }
}

function onMouseMove(event: MouseEvent): void {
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

function onPointerDown(): void {
  activityHandler?.();
}

export function installInput(): () => void {
  window.addEventListener('keydown', onKeyDown, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });
  window.addEventListener('mousemove', onMouseMove, { passive: true });
  window.addEventListener('click', onClick, { capture: true });
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { capture: true });
  document.addEventListener('mouseleave', () => {
    if (settings.value.hideCursor) document.body.classList.add('cursor-hidden');
  });
  document.body.classList.add('cursor-hidden');
  return () => {
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    window.removeEventListener('keyup', onKeyUp, { capture: true });
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('click', onClick, { capture: true });
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('pointerdown', onPointerDown, { capture: true });
  };
}

/** Used by tests and the on-screen keyboard focus wrapper. */
export function focusContent(): boolean {
  return focusFirst('content');
}
