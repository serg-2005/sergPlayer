import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activeScopeId,
  focusElement,
  focusFirst,
  focusedElement,
  hoverFocus,
  moveFocus,
  recoverFocusInScope,
  setActiveScope,
} from '../../src/core/focus';
import { installInput } from '../../src/core/input';

function mockRect(el: HTMLElement, left: number, top: number, width: number, height: number): void {
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () =>
      ({
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect,
  });
}

function makeButton(label: string, left: number, top: number, width = 180, height = 120): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.textContent = label;
  btn.setAttribute('data-focusable', '');
  mockRect(btn, left, top, width, height);
  return btn;
}

describe('grid horizontal navigation edges', () => {
  let root: HTMLDivElement;
  let toolbarBtn: HTMLButtonElement;
  let bottomBtn: HTMLButtonElement;
  let railBtn: HTMLButtonElement;
  let row1: HTMLButtonElement[];
  let row2: HTMLButtonElement[];

  beforeEach(() => {
    root = document.createElement('div');
    const rail = document.createElement('nav');
    rail.setAttribute('data-nav-scope', 'rail');
    railBtn = makeButton('Menu', 0, 10, 120, 44);
    rail.append(railBtn);

    const content = document.createElement('main');
    content.setAttribute('data-nav-scope', 'content');

    // Toolbar above the grid extends further left and right than tile spacing tests.
    toolbarBtn = makeButton('View Toggle', 60, 70, 140, 44);
    const grid = document.createElement('div');
    grid.className = 'grid cols-3';

    row1 = [
      makeButton('Tile 1', 120, 140),
      makeButton('Tile 2', 320, 140),
      makeButton('Tile 3', 520, 140),
    ];
    row2 = [
      makeButton('Tile 4', 120, 290),
      makeButton('Tile 5', 320, 290),
    ];
    grid.append(...row1, ...row2);

    bottomBtn = makeButton('Load More', 520, 450, 180, 48);
    content.append(toolbarBtn, grid, bottomBtn);
    root.append(rail, content);
    document.body.append(root);
  });

  afterEach(() => {
    root.remove();
  });

  it('stops at left and right edges inside a tile grid instead of jumping vertically or to the rail', () => {
    focusElement(row1[0]);
    expect(moveFocus('left')).toBe(false);
    expect(focusedElement()).toBe(row1[0]);
    expect(activeScopeId()).toBe('content');

    focusElement(row2[0]);
    expect(moveFocus('left')).toBe(false);
    expect(focusedElement()).toBe(row2[0]);
    expect(activeScopeId()).toBe('content');

    // Rightmost tile of row 1 must not jump down to bottomBtn or elsewhere.
    focusElement(row1[2]);
    expect(moveFocus('right')).toBe(false);
    expect(focusedElement()).toBe(row1[2]);

    // Rightmost tile of a partial row 2 must not jump up to row 1[2] or down to bottomBtn.
    focusElement(row2[1]);
    expect(moveFocus('right')).toBe(false);
    expect(focusedElement()).toBe(row2[1]);
  });

  it('moves normally horizontally within a row and vertically with Up/Down', () => {
    focusElement(row1[0]);
    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(row1[1]);
    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(row1[0]);

    expect(moveFocus('down')).toBe(true);
    expect(focusedElement()).toBe(row2[0]);

    expect(moveFocus('up')).toBe(true);
    expect(focusedElement()).toBe(row1[0]);

    expect(moveFocus('up')).toBe(true);
    expect(focusedElement()).toBe(toolbarBtn);

    // Outside the .grid, Left can still enter the rail.
    expect(moveFocus('left')).toBe(true);
    expect(activeScopeId()).toBe('rail');
    expect(focusedElement()).toBe(railBtn);

    // Move to bottom button with Down from row1[2] -> bottomBtn.
    focusElement(row1[2]);
    expect(moveFocus('down')).toBe(true);
    expect(focusedElement()).toBe(bottomBtn);
  });

  it('uses O(cols) measurement without calling getBoundingClientRect on later-row tiles', () => {
    const spyRow2Col2 = vi.spyOn(row2[1], 'getBoundingClientRect');
    focusElement(row1[0]);
    spyRow2Col2.mockClear();

    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(row1[1]);
    expect(moveFocus('down')).toBe(true);
    expect(focusedElement()).toBe(row2[1]);
    expect(spyRow2Col2).not.toHaveBeenCalled();
  });
});

describe('input repeat throttling in tile grids', () => {
  let root: HTMLDivElement;
  let tiles: HTMLButtonElement[];
  let stopInput: () => void;

  beforeEach(() => {
    stopInput = installInput();
    root = document.createElement('div');
    const content = document.createElement('main');
    content.setAttribute('data-nav-scope', 'content');
    const grid = document.createElement('div');
    grid.className = 'grid cols-4';
    tiles = [
      makeButton('T0', 100, 100),
      makeButton('T1', 300, 100),
      makeButton('T2', 500, 100),
      makeButton('T3', 700, 100),
    ];
    grid.append(...tiles);
    content.append(grid);
    root.append(content);
    document.body.append(root);
  });

  afterEach(() => {
    stopInput();
    root.remove();
    vi.restoreAllMocks();
  });

  it('throttles rapid repeat:true bursts while keeping discrete presses responsive', () => {
    let fakeNow = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);

    focusElement(tiles[0]);
    const dispatchRight = (repeat: boolean): void => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39, repeat }));
    };

    // Rapid held-key burst within 75ms advances only once.
    dispatchRight(true);
    expect(focusedElement()).toBe(tiles[1]);
    fakeNow = 1020;
    dispatchRight(true);
    fakeNow = 1040;
    dispatchRight(true);
    expect(focusedElement()).toBe(tiles[1]);

    // After the throttle window elapses, repeat moves one more step.
    fakeNow = 1080;
    dispatchRight(true);
    expect(focusedElement()).toBe(tiles[2]);

    // Discrete presses (repeat: false) are never throttled.
    focusElement(tiles[0]);
    fakeNow = 2000;
    dispatchRight(false);
    fakeNow = 2010;
    dispatchRight(false);
    expect(focusedElement()).toBe(tiles[2]);
  });
});

describe('row-scroll horizontal locking', () => {
  let root: HTMLDivElement;
  let r1: HTMLButtonElement[];
  let r2: HTMLButtonElement[];

  beforeEach(() => {
    root = document.createElement('div');
    const rail = document.createElement('nav');
    rail.setAttribute('data-nav-scope', 'rail');
    rail.append(makeButton('Rail Menu', 0, 10, 120, 44));

    const content = document.createElement('main');
    content.setAttribute('data-nav-scope', 'content');

    const row1 = document.createElement('div');
    row1.className = 'row-scroll';
    r1 = [
      makeButton('R1-1', 120, 100),
      makeButton('R1-2', 320, 100),
      makeButton('R1-3', 520, 100),
    ];
    row1.append(...r1);

    const row2 = document.createElement('div');
    row2.className = 'row-scroll';
    // Include an offscreen/wide-x tile that would otherwise lose to R1-3 in spatial scoring.
    r2 = [
      makeButton('R2-1', 120, 260),
      makeButton('R2-2', 2000, 260),
    ];
    row2.append(...r2);

    content.append(row1, row2);
    root.append(rail, content);
    document.body.append(root);
  });

  afterEach(() => {
    root.remove();
  });

  it('keeps Left/Right strictly inside the active row-scroll and stops at its right edge', () => {
    focusElement(r2[0]);
    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(r2[1]);

    // Right edge of row 2 must stop rather than jumping up into row 1.
    expect(moveFocus('right')).toBe(false);
    expect(focusedElement()).toBe(r2[1]);

    // Left returns to r2[0].
    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(r2[0]);

    // At first item of row 2 without rail, Left stops strictly inside row 2.
    expect(moveFocus('left')).toBe(false);
    expect(focusedElement()).toBe(r2[0]);
  });

  it('never jumps from row 1 back down into row 2 when going Up then Left', () => {
    // Scroll row 2 to r2[1] at x=320, go Up to row 1[1] (also x=320), then Left.
    mockRect(r2[1], 320, 260, 180, 120);
    focusElement(r2[1]);
    expect(moveFocus('up')).toBe(true);
    expect(focusedElement()).toBe(r1[1]);

    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(r1[0]);

    // Left at index 0 in row 1 must NOT jump down-left to row 2.
    expect(moveFocus('left')).toBe(false);
    expect(focusedElement()).toBe(r1[0]);
  });
});

describe('toolbar horizontal locking (.home-top-bar / .catalog-toolbar)', () => {
  let root: HTMLDivElement;
  let railBtn: HTMLButtonElement;
  let btnList: HTMLButtonElement;
  let btnSearch: HTMLButtonElement;
  let btnSources: HTMLButtonElement;
  let btnTextMinus: HTMLButtonElement;
  let btnTextPlus: HTMLButtonElement;
  let rowTiles: HTMLButtonElement[];

  beforeEach(() => {
    root = document.createElement('div');
    const rail = document.createElement('nav');
    rail.setAttribute('data-nav-scope', 'rail');
    railBtn = makeButton('Rail', 0, 10, 120, 44);
    rail.append(railBtn);

    const content = document.createElement('main');
    content.setAttribute('data-nav-scope', 'content');

    const topBar = document.createElement('div');
    topBar.className = 'home-top-bar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'home-toolbar-group';
    btnList = makeButton('Список', 40, 70, 140, 44);
    btnSearch = makeButton('Поиск', 200, 70, 140, 44);
    btnSources = makeButton('Источники', 360, 70, 160, 44);
    leftGroup.append(btnList, btnSearch, btnSources);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'home-scale-controls';
    btnTextMinus = makeButton('A-', 1560, 70, 60, 44);
    btnTextPlus = makeButton('A+', 1660, 70, 60, 44);
    rightGroup.append(btnTextMinus, btnTextPlus);

    topBar.append(leftGroup, rightGroup);

    const row = document.createElement('div');
    row.className = 'row-scroll';
    rowTiles = [
      makeButton('Poster 1', 120, 220, 180, 260),
      makeButton('Poster 2', 360, 220, 180, 260),
      makeButton('Poster 3', 1520, 220, 180, 260),
      makeButton('Poster 4', 1760, 220, 180, 260),
    ];
    row.append(...rowTiles);

    content.append(topBar, row);
    root.append(rail, content);
    document.body.append(root);
  });

  afterEach(() => {
    root.remove();
  });

  it('crosses wide space-between gaps horizontally instead of dropping into row below', () => {
    focusElement(btnSearch);
    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(btnSources);

    // Wide gap between Источники (right=520) and A- (left=1560) with tiles underneath.
    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(btnTextMinus);

    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(btnTextPlus);

    // At the rightmost toolbar control, Right stops instead of jumping to Poster 4 below.
    expect(moveFocus('right')).toBe(false);
    expect(focusedElement()).toBe(btnTextPlus);

    // Left returns to A- and crosses back to Источники (never jumping down to Poster 2/3).
    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(btnTextMinus);
    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(btnSources);
  });

  it('stays locked horizontally even when a scale button becomes disabled at min/max bounds', () => {
    focusElement(btnTextPlus);
    btnTextPlus.setAttribute('data-disabled', 'true');
    btnTextPlus.setAttribute('disabled', '');

    expect(moveFocus('right')).toBe(false);
    expect(focusedElement()).toBe(btnTextPlus);

    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(btnTextMinus);

    btnTextMinus.setAttribute('data-disabled', 'true');
    btnTextMinus.setAttribute('disabled', '');
    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(btnSources);
  });

  it('stops on Left at the first Home toolbar button and enters the rail on Up (Down enters row below)', () => {
    focusElement(btnList);
    expect(moveFocus('left')).toBe(false);
    expect(activeScopeId()).toBe('content');
    expect(focusedElement()).toBe(btnList);

    expect(moveFocus('up')).toBe(true);
    expect(activeScopeId()).toBe('rail');
    expect(focusedElement()).toBe(railBtn);

    focusElement(btnSearch);
    expect(moveFocus('up')).toBe(true);
    expect(activeScopeId()).toBe('rail');
    expect(focusedElement()).toBe(railBtn);

    focusElement(btnSearch);
    expect(moveFocus('down')).toBe(true);
    expect(rowTiles).toContain(focusedElement());
  });
});

describe('custom vertical scroll container ([data-custom-vscroll])', () => {
  let root: HTMLDivElement;

  afterEach(() => {
    root?.remove();
    vi.restoreAllMocks();
  });

  it('skips scrollIntoView and vertical scrollTop nudge inside [data-custom-vscroll] while keeping horizontal scrollLeft adjustment', () => {
    root = document.createElement('div');
    const content = document.createElement('main');
    content.setAttribute('data-nav-scope', 'content');

    const viewport = document.createElement('div');
    viewport.setAttribute('data-custom-vscroll', '');
    viewport.style.overflow = 'hidden';
    Object.defineProperty(viewport, 'clientHeight', { value: 600, configurable: true });
    Object.defineProperty(viewport, 'scrollHeight', { value: 2400, configurable: true });
    Object.defineProperty(viewport, 'clientWidth', { value: 1200, configurable: true });
    Object.defineProperty(viewport, 'scrollWidth', { value: 1200, configurable: true });
    viewport.scrollTop = 0;
    mockRect(viewport, 0, 100, 1200, 600);

    const rowScroll = document.createElement('div');
    rowScroll.className = 'row-scroll';
    rowScroll.style.overflowX = 'auto';
    Object.defineProperty(rowScroll, 'clientWidth', { value: 1200, configurable: true });
    Object.defineProperty(rowScroll, 'scrollWidth', { value: 2400, configurable: true });
    Object.defineProperty(rowScroll, 'clientHeight', { value: 260, configurable: true });
    Object.defineProperty(rowScroll, 'scrollHeight', { value: 260, configurable: true });
    rowScroll.scrollLeft = 0;
    mockRect(rowScroll, 0, 800, 1200, 260);

    const offscreenTile = makeButton('Offscreen', 1400, 810, 200, 240);
    offscreenTile.style.scrollMarginLeft = '16px';
    offscreenTile.style.scrollMarginRight = '16px';
    const scrollIntoViewSpy = vi.fn();
    offscreenTile.scrollIntoView = scrollIntoViewSpy;

    rowScroll.append(offscreenTile);
    viewport.append(rowScroll);
    content.append(viewport);
    root.append(content);
    document.body.append(root);

    focusElement(offscreenTile);

    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
    expect(viewport.scrollTop).toBe(0);
    // Tile right is 1600 > rowScroll right (1200) - rightMargin (16) => scrolled right by 416px
    expect(rowScroll.scrollLeft).toBe(416);
  });
});

describe('overlay focus trapping, Tab wrap, hover isolation, and recovery', () => {
  let root: HTMLDivElement;
  let stopInput: () => void;

  beforeEach(() => {
    root = document.createElement('div');
  });

  afterEach(() => {
    stopInput?.();
    root?.remove();
    setActiveScope('content', { focus: false });
  });

  it('traps Tab, ignores external hoverFocus, skips hidden overlays, and recovers when focused button disables', () => {
    stopInput = installInput();

    const content = document.createElement('main');
    content.setAttribute('data-nav-scope', 'content');
    const bgBtn = makeButton('Background', 40, 40, 120, 44);
    content.append(bgBtn);

    // Hidden keepalive overlay must be ignored by scopeRoot('overlay').
    const keepalive = document.createElement('div');
    keepalive.className = 'screen-keepalive is-hidden';
    keepalive.setAttribute('aria-hidden', 'true');
    const staleOverlay = document.createElement('div');
    staleOverlay.setAttribute('data-nav-scope', 'overlay');
    const staleBtn = makeButton('Stale', 100, 100, 120, 44);
    staleOverlay.append(staleBtn);
    keepalive.append(staleOverlay);
    content.append(keepalive);

    const dialog1 = document.createElement('div');
    dialog1.setAttribute('data-nav-scope', 'overlay');
    const d1Btn1 = makeButton('D1-1', 200, 200, 120, 44);
    const d1Btn2 = makeButton('D1-2', 340, 200, 120, 44);
    dialog1.append(d1Btn1, d1Btn2);

    const dialog2 = document.createElement('div');
    dialog2.setAttribute('data-nav-scope', 'overlay');
    const d2Btn1 = makeButton('D2-1', 220, 220, 120, 44);
    const d2Btn2 = makeButton('D2-2', 360, 220, 120, 44);
    dialog2.append(d2Btn1, d2Btn2);

    root.append(content, dialog1, dialog2);
    document.body.append(root);

    // Separate per-overlay memory for nested overlays.
    focusElement(d1Btn2);
    expect(focusFirst('overlay')).toBe(true);
    expect(focusedElement()).toBe(d2Btn1);

    // Tab cycles strictly inside dialog2.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(focusedElement()).toBe(d2Btn2);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(focusedElement()).toBe(d2Btn1);

    // Hovering background button cannot steal focus from active overlay.
    hoverFocus(bgBtn);
    expect(activeScopeId()).toBe('overlay');
    expect(focusedElement()).toBe(d2Btn1);

    // Removing dialog2 restores dialog1's remembered button d1Btn2.
    dialog2.remove();
    setActiveScope('overlay');
    expect(focusedElement()).toBe(d1Btn2);

    // Disabling the currently focused button recovers to the sibling in dialog1.
    d1Btn2.setAttribute('data-disabled', 'true');
    d1Btn2.disabled = true;
    expect(recoverFocusInScope('overlay')).toBe(true);
    expect(focusedElement()).toBe(d1Btn1);

    // Removing dialog1 with only hidden keepalive overlay remaining returns false cleanly.
    dialog1.remove();
    expect(focusFirst('overlay')).toBe(false);
  });

  it('permanent top-bar rail focuses active tab, clamps Left/Right, and returns to content on Down', () => {
    const content = document.createElement('main');
    content.setAttribute('data-nav-scope', 'content');
    const contentBtn = makeButton('Content', 40, 120, 160, 48);
    content.append(contentBtn);

    const rail = document.createElement('nav');
    rail.setAttribute('data-nav-scope', 'rail');
    const tabHome = makeButton('Home', 200, 10, 120, 40);
    const tabSearch = makeButton('Search', 330, 10, 120, 40);
    const tabSettings = makeButton('Settings', 460, 10, 120, 40);
    tabSearch.setAttribute('data-nav-active', 'true');
    rail.append(tabHome, tabSearch, tabSettings);

    root.append(rail, content);
    document.body.append(root);

    focusElement(contentBtn);
    setActiveScope('rail');
    expect(activeScopeId()).toBe('rail');
    expect(focusedElement()).toBe(tabSearch);

    // Up stays inside the top bar.
    expect(moveFocus('up')).toBe(false);
    expect(focusedElement()).toBe(tabSearch);

    // Left/Right move between tabs and clamp at both ends.
    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(tabHome);
    expect(moveFocus('left')).toBe(false);
    expect(focusedElement()).toBe(tabHome);

    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(tabSearch);
    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(tabSettings);
    expect(moveFocus('right')).toBe(false);
    expect(activeScopeId()).toBe('rail');
    expect(focusedElement()).toBe(tabSettings);

    // Down returns to content.
    expect(moveFocus('down')).toBe(true);
    expect(activeScopeId()).toBe('content');
    expect(focusedElement()).toBe(contentBtn);
  });

  it('navigates across all Search toolbar buttons including view toggle and traps source dropdown overlay', () => {
    const content = document.createElement('main');
    content.setAttribute('data-nav-scope', 'content');

    const toolbar = document.createElement('div');
    toolbar.className = 'catalog-toolbar search-results-toolbar';
    const leftGroup = document.createElement('div');
    leftGroup.className = 'catalog-toolbar-left';
    const viewBtn = makeButton('Плитка', 20, 120, 110, 38);
    const sourcesBtn = makeButton('Источники: Все', 140, 120, 160, 38);
    const fontMinus = makeButton('A-', 310, 120, 44, 38);
    const fontPlus = makeButton('A+', 364, 120, 44, 38);
    leftGroup.append(viewBtn, sourcesBtn, fontMinus, fontPlus);
    toolbar.append(leftGroup);
    content.append(toolbar);
    root.append(content);
    document.body.append(root);

    setActiveScope('content', { focus: false });
    focusElement(sourcesBtn);

    // Left from sources dropdown must land on view toggle ("Плитка").
    expect(moveFocus('left')).toBe(true);
    expect(focusedElement()).toBe(viewBtn);

    // Right walks through every button in order without skipping.
    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(sourcesBtn);
    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(fontMinus);
    expect(moveFocus('right')).toBe(true);
    expect(focusedElement()).toBe(fontPlus);

    // Opening the source dropdown overlay traps Up/Down/Left/Right strictly inside it.
    const backdrop = document.createElement('div');
    backdrop.className = 'source-dropdown-backdrop';
    backdrop.setAttribute('data-nav-scope', 'overlay');
    const optAll = makeButton('Все', 140, 170, 220, 40);
    optAll.classList.add('active');
    const optFilmix = makeButton('Filmix', 140, 216, 220, 40);
    backdrop.append(optAll, optFilmix);
    root.append(backdrop);

    setActiveScope('overlay', { focus: false });
    focusElement(optAll);
    expect(moveFocus('up')).toBe(false);
    expect(focusedElement()).toBe(optAll);
    expect(moveFocus('down')).toBe(true);
    expect(focusedElement()).toBe(optFilmix);
    expect(moveFocus('down')).toBe(false);
    expect(focusedElement()).toBe(optFilmix);
    expect(moveFocus('left')).toBe(false);
    expect(moveFocus('right')).toBe(false);
    expect(activeScopeId()).toBe('overlay');
    expect(focusedElement()).toBe(optFilmix);
  });
});
