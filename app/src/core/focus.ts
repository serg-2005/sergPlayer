import type { NavCommand } from './keys';
import { isPointerActive } from './pointer-activity';
import { pinRail, releaseRail } from './rail-state';

export type ScopeId = 'rail' | 'content' | 'overlay';

export type CustomHandler = (command: NavCommand) => boolean;

const customHandlers = new WeakMap<HTMLElement, CustomHandler>();
const scopeMemory = new Map<ScopeId, HTMLElement>();
const overlayMemory = new WeakMap<HTMLElement, HTMLElement>();

let activeScope: ScopeId = 'content';
let current: HTMLElement | null = null;

function isHiddenBranch(el: HTMLElement): boolean {
  return Boolean(el.closest('[aria-hidden="true"], .is-hidden'));
}

function isElementVisible(el: HTMLElement): boolean {
  if (!document.contains(el) || el.hidden || isHiddenBranch(el)) return false;
  if (el.offsetWidth <= 0 && el.offsetHeight <= 0) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
  }
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
}

function isElementFocusable(el: HTMLElement): boolean {
  if (el.hasAttribute('data-disabled') || (el as HTMLButtonElement).disabled) return false;
  return isElementVisible(el);
}

function scopeRoot(scope: ScopeId): HTMLElement | null {
  if (scope === 'overlay') {
    const nodes = document.querySelectorAll<HTMLElement>('[data-nav-scope="overlay"]');
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = nodes[i];
      if (!node.hidden && !isHiddenBranch(node) && window.getComputedStyle(node).display !== 'none') {
        return node;
      }
    }
    return null;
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
    if (el.hasAttribute('data-disabled') || (el as HTMLButtonElement).disabled || el.hidden || isHiddenBranch(el)) {
      continue;
    }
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

export function scopeFocusables(scope: ScopeId = activeScope): HTMLElement[] {
  const root = scopeRoot(scope);
  return root ? focusableEntries(root).map((entry) => entry.el) : [];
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

export interface GridVisualRow {
  top: number;
  bottom: number;
}

/**
 * Computes a row-snapped vertical `scrollTop` for a tile grid: the top visible
 * row stays pinned flush to the top of the viewport, moving focus between rows
 * that are already fully visible causes zero shift, and scrolling to a new row
 * snaps cleanly to a whole row without leaving a sliver of the prior row peeking.
 */
export function computeSnappedGridScrollTop(
  curTop: number,
  rowIdx: number,
  rows: readonly GridVisualRow[],
  viewHeight: number,
  marginTop: number,
  marginBottom: number,
): number {
  if (!rows.length || rowIdx < 0 || rowIdx >= rows.length || viewHeight <= 0) return Math.max(0, curTop);
  const snapTop = (i: number): number => {
    if (i <= 0) return 0;
    const gap = Math.max(0, rows[i].top - rows[i - 1].bottom);
    const pad = Math.min(marginTop > 0 ? marginTop : 14, gap > 0 ? Math.max(0, gap - 2) : 14);
    return Math.max(0, Math.round(rows[i].top - pad));
  };
  const row = rows[rowIdx];
  const topOk = rowIdx === 0 ? curTop <= 1 : row.top >= curTop - 2;
  const bottomOk = row.bottom + marginBottom <= curTop + viewHeight + 2;
  if (topOk && bottomOk) return curTop;
  if (!topOk) return snapTop(rowIdx);
  for (let k = 0; k <= rowIdx; k++) {
    const candidate = snapTop(k);
    if (row.bottom + marginBottom - candidate <= viewHeight + 2) {
      return candidate;
    }
  }
  return snapTop(rowIdx);
}

function snapGridTileIntoView(el: HTMLElement): boolean {
  if (!el.classList.contains('tile')) return false;
  const grid = el.closest<HTMLElement>('.grid');
  if (!grid) return false;
  let scroller: HTMLElement | null = null;
  for (let p = grid.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight <= p.clientHeight) continue;
    const cs = getComputedStyle(p);
    if (/(auto|scroll)/.test(cs.overflowY)) {
      scroller = p;
      break;
    }
  }
  if (!scroller) return false;
  const pr = scroller.getBoundingClientRect();
  const curTop = scroller.scrollTop;
  const viewH = scroller.clientHeight;
  if (viewH <= 0) return false;

  const tiles = grid.querySelectorAll<HTMLElement>('.tile');
  const positioned: Array<{ el: HTMLElement; top: number; bottom: number }> = [];
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const r = tile.getBoundingClientRect();
    if (r.width <= 0 && r.height <= 0) continue;
    positioned.push({
      el: tile,
      top: r.top - pr.top + curTop,
      bottom: r.bottom - pr.top + curTop,
    });
  }
  if (!positioned.length) return false;
  positioned.sort((a, b) => a.top - b.top);

  const rows: GridVisualRow[] = [];
  let targetRowIdx = -1;
  for (const item of positioned) {
    let rowIdx = rows.length - 1;
    if (rowIdx < 0 || Math.abs(item.top - rows[rowIdx].top) > 8) {
      rows.push({ top: item.top, bottom: item.bottom });
      rowIdx = rows.length - 1;
    } else {
      rows[rowIdx].top = Math.min(rows[rowIdx].top, item.top);
      rows[rowIdx].bottom = Math.max(rows[rowIdx].bottom, item.bottom);
    }
    if (item.el === el) targetRowIdx = rowIdx;
  }
  if (targetRowIdx < 0) return false;

  const style = getComputedStyle(el);
  const marginTop = parseFloat(style.scrollMarginTop) || 0;
  const marginBottom = parseFloat(style.scrollMarginBottom) || 0;
  const nextTop = computeSnappedGridScrollTop(curTop, targetRowIdx, rows, viewH, marginTop, marginBottom);
  if (nextTop !== curTop) scroller.scrollTop = nextTop;
  return true;
}

function scrollIntoView(el: HTMLElement): void {
  if (el.hasAttribute('data-no-scroll')) return;
  const customVScroll = Boolean(el.closest('[data-custom-vscroll]'));
  if (customVScroll && el.offsetWidth > 0) {
    const rowScroller = el.closest<HTMLElement>('.row-scroll');
    if (rowScroller) {
      const margin = 18;
      const curLeft = rowScroller.scrollLeft;
      const elLeft =
        el.offsetParent === rowScroller
          ? el.offsetLeft
          : el.getBoundingClientRect().left - rowScroller.getBoundingClientRect().left + curLeft;
      const elRight = elLeft + el.offsetWidth;
      const viewRight = curLeft + rowScroller.clientWidth;
      if (elLeft - margin < curLeft) {
        rowScroller.scrollLeft = Math.max(0, elLeft - margin);
      } else if (elRight + margin > viewRight) {
        rowScroller.scrollLeft = elRight + margin - rowScroller.clientWidth;
      }
      return;
    }
  }
  if (!customVScroll) {
    try {
      if (snapGridTileIntoView(el)) return;
    } catch {
      /* fall through to native scrollIntoView */
    }
    try {
      // Instant, not smooth: each remote press must move the list immediately.
      // Smooth scrolling gets cancelled by the next press and lags behind the
      // highlight until it leaves the screen.
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    } catch {
      el.scrollIntoView();
    }
  }
  // scrollIntoView('nearest') skips a fully visible element even when it sits
  // closer to an edge than its scroll-margin: the focused-tile lift animation
  // would clip there. Nudge every scrollable ancestor to honour the margin.
  // When inside a [data-custom-vscroll] viewport, never mutate vertical
  // scrollTop (the caller animates translate3d instead), only scrollLeft.
  try {
    const style = getComputedStyle(el);
    const margins = {
      top: parseFloat(style.scrollMarginTop) || 0,
      bottom: parseFloat(style.scrollMarginBottom) || 0,
      left: parseFloat(style.scrollMarginLeft) || 0,
      right: parseFloat(style.scrollMarginRight) || 0,
    };
    if (!customVScroll && !margins.top && !margins.bottom && !margins.left && !margins.right) {
      // Even without scroll-margin, returning to the topmost focusable item of a
      // `.screen` must reveal its non-focusable `<ScreenHeader>` above it.
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (!p.classList.contains('screen') || p.scrollTop <= 0) continue;
        const cs = getComputedStyle(p);
        if (!/(auto|scroll)/.test(cs.overflowY)) continue;
        const er = el.getBoundingClientRect();
        let hasAbove = false;
        const all = p.querySelectorAll<HTMLElement>('[data-focusable]');
        for (let i = 0; i < all.length; i++) {
          const f = all[i];
          if (f === el || f.offsetParent === null) continue;
          if (f.getBoundingClientRect().top < er.top - 4) {
            hasAbove = true;
            break;
          }
        }
        if (!hasAbove) p.scrollTop = 0;
      }
      return;
    }
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (p.scrollHeight <= p.clientHeight && p.scrollWidth <= p.clientWidth) continue;
      const cs = getComputedStyle(p);
      if (!/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) continue;
      const pr = p.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      if (!customVScroll && p.scrollHeight > p.clientHeight && /(auto|scroll)/.test(cs.overflowY)) {
        let scrolledToTop = false;
        if (p.classList.contains('screen') && p.scrollTop > 0) {
          let hasAbove = false;
          const all = p.querySelectorAll<HTMLElement>('[data-focusable]');
          for (let i = 0; i < all.length; i++) {
            const f = all[i];
            if (f === el || f.offsetParent === null) continue;
            if (f.getBoundingClientRect().top < er.top - 4) {
              hasAbove = true;
              break;
            }
          }
          if (!hasAbove) {
            p.scrollTop = 0;
            scrolledToTop = true;
          }
        }
        if (!scrolledToTop) {
          const topGap = er.top - pr.top;
          const bottomGap = pr.bottom - er.bottom;
          if (topGap < margins.top) p.scrollTop += topGap - margins.top;
          else if (bottomGap < margins.bottom) p.scrollTop += margins.bottom - bottomGap;
        }
      }
      if (p.scrollWidth > p.clientWidth && /(auto|scroll)/.test(cs.overflowX)) {
        const leftGap = er.left - pr.left;
        const rightGap = pr.right - er.right;
        if (leftGap < margins.left) p.scrollLeft += leftGap - margins.left;
        else if (rightGap < margins.right) p.scrollLeft += margins.right - rightGap;
      }
    }
  } catch {
    /* layout unavailable: the nearest-scroll above is enough */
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

let hoverFocusing = false;

export function isHoverFocusing(): boolean {
  return hoverFocusing;
}

export function focusElement(el: HTMLElement | null, remember = true, pin = true, scroll = true): void {
  if (!el) return;
  if (!document.contains(el)) return;
  if (activeScope === 'overlay') {
    const visibleOverlay = scopeRoot('overlay');
    if (visibleOverlay && !visibleOverlay.contains(el)) {
      // Allow remembering focus inside another overlay (nested stack) only when el is in an overlay.
      if (!el.closest('[data-nav-scope="overlay"]')) return;
    }
  }
  const scopeEl = el.closest<HTMLElement>('[data-nav-scope]');
  const elementScope = scopeEl?.getAttribute('data-nav-scope') as ScopeId | null;
  if (elementScope && elementScope !== activeScope) enterScope(elementScope, pin);
  if (pin && activeScope === 'rail') pinRail('focus');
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
  if (remember) {
    if (activeScope === 'overlay') {
      const overlayRoot = el.closest<HTMLElement>('[data-nav-scope="overlay"]');
      if (overlayRoot) overlayMemory.set(overlayRoot, el);
    } else {
      scopeMemory.set(activeScope, el);
    }
  }
  if (scroll) scrollIntoView(el);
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
  if (scope === 'overlay') {
    const root = scopeRoot('overlay');
    const remembered = root ? overlayMemory.get(root) : undefined;
    if (remembered && isElementFocusable(remembered)) {
      focusElement(remembered, true, options.pin ?? true);
      return;
    }
  } else if (scope === 'rail') {
    const root = scopeRoot('rail');
    const activeTab = root?.querySelector<HTMLElement>('[data-nav-active="true"]');
    if (activeTab && isElementFocusable(activeTab)) {
      focusElement(activeTab, true, options.pin ?? true);
      return;
    }
    const remembered = scopeMemory.get('rail');
    if (remembered) {
      if (isElementFocusable(remembered)) {
        focusElement(remembered, true, options.pin ?? true);
        return;
      }
      scopeMemory.delete('rail');
    }
  } else {
    const remembered = scopeMemory.get(scope);
    if (remembered) {
      if (isElementFocusable(remembered)) {
        focusElement(remembered, true, options.pin ?? true);
        return;
      }
      scopeMemory.delete(scope);
    }
  }
  focusFirst(scope, options.pin ?? true);
}

export function focusFirst(scope: ScopeId = activeScope, pin = true): boolean {
  const root = scopeRoot(scope);
  if (!root) return false;
  const preferred = Array.from(root.querySelectorAll<HTMLElement>('[data-autofocus]')).find((el) => {
    if (el.hasAttribute('data-disabled') || (el as HTMLButtonElement).disabled || el.hidden || isHiddenBranch(el)) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  const target = preferred || focusables(root)[0];
  if (target) {
    if (scope !== activeScope) enterScope(scope, pin);
    focusElement(target, true, pin);
    return true;
  }
  return false;
}

export function recoverFocusInScope(scope: ScopeId = activeScope): boolean {
  const root = scopeRoot(scope);
  if (!root) return false;
  if (current && root.contains(current) && isElementFocusable(current)) {
    return true;
  }
  const remembered = scope === 'overlay' ? overlayMemory.get(root) : scopeMemory.get(scope);
  if (remembered && root.contains(remembered) && isElementFocusable(remembered)) {
    focusElement(remembered);
    return true;
  }
  return focusFirst(scope);
}

function moveInGrid(grid: HTMLElement, active: HTMLElement, direction: NavCommand): 'moved' | 'stop' | 'escape' {
  const tiles = Array.from(grid.querySelectorAll<HTMLElement>('[data-focusable]')).filter(
    (el) => !el.hasAttribute('data-disabled') && !el.hidden,
  );
  const index = tiles.indexOf(active);
  if (index < 0) return 'escape';
  const firstRect = tiles[0].getBoundingClientRect();
  if (firstRect.width <= 0 || firstRect.height <= 0) return 'escape';

  // Count columns using only the first row so large grids stay O(cols),
  // comparing vertical centres so the focused tile's lift/scale transform
  // never splits row 0 into cols = 1.
  const firstCy = firstRect.top + firstRect.height / 2;
  let cols = 1;
  while (cols < tiles.length) {
    const r = tiles[cols].getBoundingClientRect();
    const cy = r.top + r.height / 2;
    if (Math.abs(cy - firstCy) >= firstRect.height * 0.5) break;
    cols++;
  }

  const col = index % cols;
  if (direction === 'left') {
    if (col === 0) return 'stop';
    focusElement(tiles[index - 1]);
    return 'moved';
  }
  if (direction === 'right') {
    if (col === cols - 1 || index + 1 >= tiles.length) return 'stop';
    focusElement(tiles[index + 1]);
    return 'moved';
  }
  if (direction === 'up') {
    if (index - cols >= 0) {
      focusElement(tiles[index - cols]);
      return 'moved';
    }
    return 'escape';
  }
  if (direction === 'down') {
    if (index + cols < tiles.length) {
      focusElement(tiles[index + cols]);
      return 'moved';
    }
    return 'escape';
  }
  return 'escape';
}

function rowFocusables(row: HTMLElement): HTMLElement[] {
  return Array.from(row.querySelectorAll<HTMLElement>('[data-focusable]')).filter(
    (el) => !el.hasAttribute('data-disabled') && !el.hasAttribute('disabled') && !el.hidden,
  );
}

function moveInRowScroll(row: HTMLElement, active: HTMLElement, direction: NavCommand): 'moved' | 'stop' | 'escape' {
  const tiles = rowFocusables(row);
  const index = tiles.indexOf(active);
  if (index < 0) return 'escape';

  if (direction === 'right') {
    if (index + 1 < tiles.length) {
      focusElement(tiles[index + 1]);
      return 'moved';
    }
    return 'stop';
  }

  if (direction === 'left') {
    if (index - 1 >= 0) {
      focusElement(tiles[index - 1]);
      return 'moved';
    }
    // Never jump up to the menu bar or into another row on Left at index 0.
    return 'stop';
  }

  if (direction === 'up' || direction === 'down') {
    const step = direction === 'down' ? 1 : -1;
    let nextRow: HTMLElement | undefined;
    const section = row.closest<HTMLElement>('.home-row-section');
    const track = section?.parentElement;
    const inHomeTrack = Boolean(section && track && track.classList.contains('home-rows-track'));
    if (inHomeTrack && section) {
      let sib = step > 0 ? section.nextElementSibling : section.previousElementSibling;
      while (sib) {
        const candidate = (sib as HTMLElement).querySelector<HTMLElement>('.row-scroll');
        if (candidate && !isHiddenBranch(candidate) && rowFocusables(candidate).length > 0) {
          nextRow = candidate;
          break;
        }
        sib = step > 0 ? sib.nextElementSibling : sib.previousElementSibling;
      }
    } else {
      const root = scopeRoot(activeScope);
      if (!root) return 'escape';
      const rows = Array.from(root.querySelectorAll<HTMLElement>('.row-scroll')).filter(
        (candidate) =>
          !isHiddenBranch(candidate) && candidate.getBoundingClientRect().height > 0 && rowFocusables(candidate).length > 0,
      );
      const rowIdx = rows.indexOf(row);
      nextRow = rowIdx >= 0 ? rows[rowIdx + step] : undefined;
    }
    if (!nextRow) return inHomeTrack && direction === 'down' ? 'stop' : 'escape';

    const targetTiles = rowFocusables(nextRow);
    const useOffset = nextRow.clientWidth > 0 && targetTiles.some((c) => c.offsetWidth > 0);
    let activeCx = 0;
    let rowLeft = 0;
    let rowRight = nextRow.clientWidth;
    const rowScrollLeft = nextRow.scrollLeft;

    if (inHomeTrack && useOffset) {
      activeCx = active.offsetLeft + active.offsetWidth / 2 - row.scrollLeft;
    } else {
      const activeRect = active.getBoundingClientRect();
      activeCx = activeRect.left + activeRect.width / 2;
      const rowRect = nextRow.getBoundingClientRect();
      rowLeft = rowRect.left;
      rowRight = rowLeft + (rowRect.width || nextRow.clientWidth);
    }

    let bestVisible: HTMLElement | null = null;
    let bestVisibleDist = Infinity;
    let bestAny = targetTiles[0];
    let bestAnyDist = Infinity;
    for (const candidate of targetTiles) {
      let left = 0;
      let width = 0;
      if (useOffset) {
        left = rowLeft + (candidate.offsetLeft - rowScrollLeft);
        width = candidate.offsetWidth;
      } else {
        const r = candidate.getBoundingClientRect();
        left = r.left;
        width = r.width;
      }
      if (width <= 0) continue;
      const right = left + width;
      const dist = Math.abs(left + width / 2 - activeCx);
      if (dist < bestAnyDist) {
        bestAnyDist = dist;
        bestAny = candidate;
      }
      if (rowRight > rowLeft && right > rowLeft + 8 && left < rowRight - 8 && dist < bestVisibleDist) {
        bestVisibleDist = dist;
        bestVisible = candidate;
      }
    }
    const best = bestVisible || bestAny;
    if (best) {
      focusElement(best);
      return 'moved';
    }
  }

  return 'escape';
}

function moveInToolbar(bar: HTMLElement, active: HTMLElement, direction: NavCommand): 'moved' | 'stop' | 'escape' {
  const isHomeTopBar = bar.classList.contains('home-top-bar');
  if (direction === 'up' && isHomeTopBar && activeScope === 'content') {
    const rail = scopeRoot('rail');
    if (rail && focusables(rail).length) {
      setActiveScope('rail');
      return 'moved';
    }
    return 'stop';
  }
  if (direction !== 'left' && direction !== 'right') return 'escape';
  const all = Array.from(bar.querySelectorAll<HTMLElement>('[data-focusable]')).filter((el) => {
    if (el.hidden) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
  });
  const index = all.indexOf(active);
  if (index < 0) return 'escape';

  const step = direction === 'right' ? 1 : -1;
  for (let i = index + step; i >= 0 && i < all.length; i += step) {
    const candidate = all[i];
    if (candidate.hasAttribute('data-disabled') || candidate.hasAttribute('disabled')) continue;
    focusElement(candidate);
    return 'moved';
  }

  if (direction === 'left' && !isHomeTopBar && activeScope === 'content') {
    const rail = scopeRoot('rail');
    if (rail && focusables(rail).length) {
      setActiveScope('rail');
      return 'moved';
    }
  }
  return 'stop';
}

export function moveFocus(direction: NavCommand): boolean {
  const active = focusedElement();
  const overlayRoot = scopeRoot('overlay');
  // Strict overlay containment: when overlay scope is active (or focus is inside the
  // topmost visible overlay), focus can never escape to content/rail; if focus was
  // lost outside the overlay, the first arrow press immediately recovers it inside.
  if (activeScope === 'overlay') {
    if (!overlayRoot) {
      setActiveScope(scopeRoot('content') ? 'content' : 'rail');
      return true;
    }
    if (!active || !overlayRoot.contains(active)) {
      const candidates = focusables(overlayRoot);
      const preferred = candidates.find((el) => el.hasAttribute('data-autofocus')) ?? candidates[0] ?? null;
      if (preferred) {
        focusElement(preferred);
        return true;
      }
      return false;
    }
  }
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

  // Permanent top-bar navigation: Left/Right move strictly between tabs and
  // clamp at edges; Up does nothing; Down returns focus to content.
  if (activeScope === 'rail') {
    const railRoot = scopeRoot('rail');
    if (direction === 'up') return false;
    if (direction === 'down') {
      const content = scopeRoot('content');
      if (!content || !focusables(content).length) return false;
      setActiveScope('content');
      return true;
    }
    if ((direction === 'left' || direction === 'right') && railRoot) {
      const tabs = focusables(railRoot);
      const idx = tabs.indexOf(active);
      if (idx < 0) return false;
      const nextIdx = direction === 'right' ? idx + 1 : idx - 1;
      if (nextIdx < 0 || nextIdx >= tabs.length) return false;
      focusElement(tabs[nextIdx]);
      return true;
    }
    return false;
  }

  const handler = customHandlers.get(active);
  if (handler && handler(direction)) return true;

  if (direction === 'left' || direction === 'right' || direction === 'up' || direction === 'down') {
    const activeGrid = active.closest<HTMLElement>('.grid');
    if (activeGrid) {
      const gridResult = moveInGrid(activeGrid, active, direction);
      if (gridResult === 'moved') return true;
      if (gridResult === 'stop') return false;
    }

    const activeRow = active.closest<HTMLElement>('.row-scroll');
    if (activeRow) {
      const rowResult = moveInRowScroll(activeRow, active, direction);
      if (rowResult === 'moved') return true;
      if (rowResult === 'stop') return false;
    }

    const activeToolbar = active.closest<HTMLElement>(
      '.home-top-bar, .catalog-toolbar, .screen-actions, .player-bottom .player-controls, .search-bar-outer',
    );
    if (activeToolbar) {
      const barResult = moveInToolbar(activeToolbar, active, direction);
      if (barResult === 'moved') return true;
      if (barResult === 'stop') return false;
    }
  }

  const root = scopeRoot(activeScope);
  if (!root) return false;
  const list = focusableEntries(root).filter((entry) => entry.el !== active);
  const currentRect = active.getBoundingClientRect();
  const grid = direction === 'left' || direction === 'right' ? active.closest<HTMLElement>('.grid') : null;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const candidate of list) {
    // A card's action row is sideways-only: letting it capture Up/Down makes
    // scrolling stop on a button instead of the next card.
    if ((direction === 'up' || direction === 'down') && candidate.el.hasAttribute('data-nav-horizontal-only')) continue;
    // Inside a tile grid, Left/Right stay on the current row and stop at row edges
    // instead of wrapping up/down or leaving into adjacent toolbars/menus.
    if (grid) {
      if (!grid.contains(candidate.el)) continue;
      const verticalOverlap =
        Math.min(currentRect.bottom, candidate.rect.bottom) - Math.max(currentRect.top, candidate.rect.top);
      if (verticalOverlap <= 4) continue;
    }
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
  if (grid) return false;

  // Spatial edge transitions: the permanent top bar is entered with Up (or
  // Left at the content's left edge) and left with Down.
  if ((direction === 'up' || direction === 'left') && activeScope === 'content') {
    const rail = scopeRoot('rail');
    if (rail && focusables(rail).length) {
      setActiveScope('rail');
      return true;
    }
  }
  return false;
}

/** Used by the air mouse: hovering an element gives it TV focus without scrolling/paging. */
export function hoverFocus(el: HTMLElement): void {
  if (!isPointerActive()) return;
  const scopeEl = el.closest<HTMLElement>('[data-nav-scope]');
  const scope = (scopeEl?.getAttribute('data-nav-scope') as ScopeId) || 'content';
  if (activeScope === 'overlay') {
    const activeOverlay = scopeRoot('overlay');
    if (scope !== 'overlay' || !activeOverlay || !activeOverlay.contains(el)) return;
  }
  if (scope !== activeScope) enterScope(scope);
  if (current === el) return;
  hoverFocusing = true;
  try {
    focusElement(el, true, true, false);
  } finally {
    hoverFocusing = false;
  }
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
