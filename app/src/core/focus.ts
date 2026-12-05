import type { NavCommand } from './keys';
import { pinRail, releaseRail } from './rail-state';

export type ScopeId = 'rail' | 'content' | 'overlay';

export type CustomHandler = (command: NavCommand) => boolean;

const customHandlers = new WeakMap<HTMLElement, CustomHandler>();
const scopeMemory = new Map<ScopeId, HTMLElement>();

let activeScope: ScopeId = 'content';
let current: HTMLElement | null = null;

function scopeRoot(scope: ScopeId): HTMLElement | null {
  if (scope === 'overlay') {
    const nodes = document.querySelectorAll<HTMLElement>('[data-nav-scope="overlay"]');
    return nodes.length ? nodes[nodes.length - 1] : null;
  }
  return document.querySelector<HTMLElement>(`[data-nav-scope="${scope}"]`);
}

interface Focusable {
  el: HTMLElement;
  rect: DOMRect;
}

/**
 * Reads the rectangle once per candidate. The old implementation walked every
 * ancestor with getComputedStyle for each element, so a 500-row catalog spent
 * tens of milliseconds per D-pad press just deciding what was visible.
 */
function focusableEntries(root: HTMLElement): Focusable[] {
  const entries: Focusable[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('[data-focusable]')) {
    if (el.hasAttribute('data-disabled') || el.hidden) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    // visibility is inherited, display is not; a hidden ancestor makes the
    // rectangle collapse for display:none, while visibility needs this check.
    const style = window.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
    entries.push({ el, rect });
  }
  return entries;
}

function focusables(root: HTMLElement): HTMLElement[] {
  return focusableEntries(root).map((entry) => entry.el);
}

function score(currentRect: DOMRect, candidate: DOMRect, direction: NavCommand): number | null {
  const cx = currentRect.left + currentRect.width / 2;
  const cy = currentRect.top + currentRect.height / 2;
  const nx = candidate.left + candidate.width / 2;
  const ny = candidate.top + candidate.height / 2;
  const dx = nx - cx;
  const dy = ny - cy;
  const tolerance = 4;

  let primary = 0;
  let secondary = 0;
  if (direction === 'right') {
    if (candidate.left < currentRect.right - tolerance) return null;
    primary = Math.max(0, candidate.left - currentRect.right);
    secondary = Math.abs(dy);
  } else if (direction === 'left') {
    if (candidate.right > currentRect.left + tolerance) return null;
    primary = Math.max(0, currentRect.left - candidate.right);
    secondary = Math.abs(dy);
  } else if (direction === 'down') {
    if (candidate.top < currentRect.bottom - tolerance) return null;
    primary = Math.max(0, candidate.top - currentRect.bottom);
    secondary = Math.abs(dx);
  } else if (direction === 'up') {
    if (candidate.bottom > currentRect.top + tolerance) return null;
    primary = Math.max(0, currentRect.top - candidate.bottom);
    secondary = Math.abs(dx);
  } else {
    return null;
  }
  // Overlap on the cross axis is much more important than being close.
  const overlap =
    direction === 'left' || direction === 'right'
      ? Math.max(0, Math.min(currentRect.bottom, candidate.bottom) - Math.max(currentRect.top, candidate.top))
      : Math.max(0, Math.min(currentRect.right, candidate.right) - Math.max(currentRect.left, candidate.left));
  const overlapBonus = overlap > 0 ? 0 : 220;
  return primary * 1.6 + secondary * 2.8 + overlapBonus;
}

function scrollIntoView(el: HTMLElement): void {
  if (el.hasAttribute('data-no-scroll')) return;
  try {
    // Instant, not smooth: each remote press must move the list immediately.
    // Smooth scrolling gets cancelled by the next press and lags behind the
    // highlight until it leaves the screen.
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  } catch {
    el.scrollIntoView();
  }
}

export function registerCustomNav(el: HTMLElement, handler: CustomHandler): () => void {
  customHandlers.set(el, handler);
  return () => customHandlers.delete(el);
}

export function focusedElement(): HTMLElement | null {
  return current && document.contains(current) ? current : null;
}

export function activeScopeId(): ScopeId {
  return activeScope;
}

export function focusElement(el: HTMLElement | null, remember = true): void {
  if (!el) return;
  if (!document.contains(el)) return;
  const scopeEl = el.closest<HTMLElement>('[data-nav-scope]');
  const elementScope = scopeEl?.getAttribute('data-nav-scope') as ScopeId | null;
  if (elementScope && elementScope !== activeScope) enterScope(elementScope);
  if (activeScope === 'rail') pinRail('focus');
  if (current && current !== el) {
    current.classList.remove('focused');
    current.removeAttribute('data-has-focus');
  }
  current = el;
  el.classList.add('focused');
  el.setAttribute('data-has-focus', '');
  try {
    el.focus({ preventScroll: true });
  } catch {
    /* old browsers */
  }
  if (remember) scopeMemory.set(activeScope, el);
  scrollIntoView(el);
}

function enterScope(scope: ScopeId, pin = true): void {
  if (scope === 'rail') {
    if (pin) pinRail('focus');
  } else if (activeScope === 'rail') releaseRail('focus');
  activeScope = scope;
}

export function setActiveScope(
  scope: ScopeId,
  options: { focus?: boolean; pin?: boolean } = {},
): void {
  enterScope(scope, options.pin);
  if (options.focus === false) {
    if (current) {
      current.classList.remove('focused');
      current.removeAttribute('data-has-focus');
      try {
        current.blur();
      } catch {
        /* ignore */
      }
      current = null;
    }
    return;
  }
  const remembered = scopeMemory.get(scope);
  if (remembered && document.contains(remembered)) {
    focusElement(remembered);
    return;
  }
  focusFirst(scope);
}

export function focusFirst(scope: ScopeId = activeScope): boolean {
  const root = scopeRoot(scope);
  if (!root) return false;
  const preferred = root.querySelector<HTMLElement>('[data-autofocus]');
  const rect = preferred?.getBoundingClientRect();
  const target = preferred && rect && rect.width > 0 && rect.height > 0 ? preferred : focusables(root)[0];
  if (target) {
    enterScope(scope);
    focusElement(target);
    return true;
  }
  return false;
}

export function moveFocus(direction: NavCommand): boolean {
  const active = focusedElement();
  if (!active) {
    if (focusFirst()) return true;
    if (direction === 'up' && activeScope === 'content') {
      const rail = scopeRoot('rail');
      if (rail && focusables(rail).length) {
        setActiveScope('rail');
        return true;
      }
    }
    return false;
  }

  const handler = customHandlers.get(active);
  if (handler && handler(direction)) return true;

  const root = scopeRoot(activeScope);
  if (!root) return false;
  const list = focusableEntries(root).filter((entry) => entry.el !== active);
  const currentRect = active.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const candidate of list) {
    // A card's action row is sideways-only: letting it capture Up/Down makes
    // scrolling stop on a button instead of the next card.
    if ((direction === 'up' || direction === 'down') && candidate.el.hasAttribute('data-nav-horizontal-only')) continue;
    const candidateScore = score(currentRect, candidate.rect, direction);
    if (candidateScore != null && candidateScore < bestScore) {
      bestScore = candidateScore;
      best = candidate.el;
    }
  }
  if (best) {
    focusElement(best);
    return true;
  }

  // Spatial edge transitions: the menu slides down from the top bar, so it is
  // entered with Up and left with Down.
  // Left at the content's left edge also opens the menu, as the README describes.
  if ((direction === 'up' || direction === 'left') && activeScope === 'content') {
    const rail = scopeRoot('rail');
    if (rail && focusables(rail).length) {
      setActiveScope('rail');
      return true;
    }
  }
  if ((direction === 'down' || direction === 'right') && activeScope === 'rail') {
    const content = scopeRoot('content');
    if (!content || !focusables(content).length) return false;
    setActiveScope('content');
    return true;
  }
  return false;
}

/** Used by the air mouse: hovering an element gives it TV focus. */
export function hoverFocus(el: HTMLElement): void {
  const scopeEl = el.closest<HTMLElement>('[data-nav-scope]');
  const scope = (scopeEl?.getAttribute('data-nav-scope') as ScopeId) || 'content';
  if (scope !== activeScope) enterScope(scope);
  if (current === el) return;
  focusElement(el);
}

export function activateFocused(): boolean {
  const active = focusedElement();
  if (!active) return false;
  const handler = customHandlers.get(active);
  if (handler && handler('ok')) return true;
  active.click();
  return true;
}

export function dispatchCustom(command: NavCommand): boolean {
  const active = focusedElement();
  if (!active) return false;
  const handler = customHandlers.get(active);
  return handler ? handler(command) : false;
}

/** Test/debug helper: returns the label of the focused element. */
export function focusDebug(): { scope: ScopeId; text: string; id: string } | null {
  const active = focusedElement();
  if (!active) return null;
  return {
    scope: activeScope,
    text: (active.getAttribute('aria-label') || active.textContent || '').trim().slice(0, 80),
    id: active.id || active.getAttribute('data-focus-id') || '',
  };
}
