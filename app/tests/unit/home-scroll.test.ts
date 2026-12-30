import { describe, expect, it } from 'vitest';
import { computeSnappedTopRow } from '../../src/ui/screens/Home';
import { computeSnappedGridScrollTop, focusElement } from '../../src/core/focus';

describe('computeSnappedTopRow (Home row-snapped top-sticking navigation)', () => {
  // Viewport 930px; 5 rows of height 420px with 16px gap (step = 436px):
  // 2 full rows = 856px <= 930px, 3 rows = 1292px > 930px.
  const viewHeight = 930;
  const tops = [0, 436, 872, 1308, 1744];
  const bottoms = [420, 856, 1292, 1728, 2164];

  it('keeps topRow at 0 with zero shift when moving from row 0 to row 1', () => {
    expect(computeSnappedTopRow(0, 1, tops, bottoms, viewHeight)).toBe(0);
  });

  it('snaps topRow flush to row 1 (not a partial sliver of row 0) when moving from row 1 to row 2', () => {
    expect(computeSnappedTopRow(0, 2, tops, bottoms, viewHeight)).toBe(1);
  });

  it('keeps topRow pinned at row 1 with zero shift when moving back up from row 2 to row 1', () => {
    expect(computeSnappedTopRow(1, 1, tops, bottoms, viewHeight)).toBe(1);
  });

  it('snaps topRow back to row 0 when moving up from row 1 to row 0', () => {
    expect(computeSnappedTopRow(1, 0, tops, bottoms, viewHeight)).toBe(0);
  });

  it('snaps topRow to row N-2 on the last row so the top visible row remains flush to the top', () => {
    expect(computeSnappedTopRow(2, 4, tops, bottoms, viewHeight)).toBe(3);
    expect(computeSnappedTopRow(3, 3, tops, bottoms, viewHeight)).toBe(3);
  });

  it('supports 3 visible rows at smaller tile scale without shifting inside the visible window', () => {
    const smallTops = [0, 290, 580, 870, 1160];
    const smallBottoms = [280, 570, 860, 1150, 1440];
    expect(computeSnappedTopRow(0, 1, smallTops, smallBottoms, viewHeight)).toBe(0);
    expect(computeSnappedTopRow(0, 2, smallTops, smallBottoms, viewHeight)).toBe(0);
    expect(computeSnappedTopRow(0, 3, smallTops, smallBottoms, viewHeight)).toBe(1);
    expect(computeSnappedTopRow(1, 2, smallTops, smallBottoms, viewHeight)).toBe(1);
    expect(computeSnappedTopRow(1, 1, smallTops, smallBottoms, viewHeight)).toBe(1);
    expect(computeSnappedTopRow(1, 0, smallTops, smallBottoms, viewHeight)).toBe(0);
  });

  it('snaps directly to the focused row when a single row is taller than the viewport', () => {
    const tallTops = [0, 1000, 2000];
    const tallBottoms = [980, 1980, 2980];
    expect(computeSnappedTopRow(0, 1, tallTops, tallBottoms, viewHeight)).toBe(1);
    expect(computeSnappedTopRow(1, 2, tallTops, tallBottoms, viewHeight)).toBe(2);
    expect(computeSnappedTopRow(2, 1, tallTops, tallBottoms, viewHeight)).toBe(1);
  });

  it('handles empty sections and non-positive viewHeight safely', () => {
    expect(computeSnappedTopRow(2, 3, [], [], viewHeight)).toBe(0);
    expect(computeSnappedTopRow(0, 2, tops, bottoms, 0)).toBe(2);
  });
});

describe('computeSnappedGridScrollTop & .grid DOM focus scrolling', () => {
  const viewHeight = 800;
  // 4 rows of height 320px with 20px gap, starting at y=14 (container padding-top)
  const rows = [
    { top: 14, bottom: 334 },
    { top: 354, bottom: 674 },
    { top: 694, bottom: 1014 },
    { top: 1034, bottom: 1354 },
  ];

  it('does not shift scrollTop when moving between row 0 and row 1 inside the viewport', () => {
    expect(computeSnappedGridScrollTop(0, 0, rows, viewHeight, 40, 14)).toBe(0);
    expect(computeSnappedGridScrollTop(0, 1, rows, viewHeight, 40, 14)).toBe(0);
  });

  it('snaps row 1 flush to the top (zero sliver of row 0) when moving down to row 2', () => {
    // gap = 20 -> snapPad = min(40, 18) = 18 -> snapTop(1) = 354 - 18 = 336 (> rows[0].bottom 334!)
    const next = computeSnappedGridScrollTop(0, 2, rows, viewHeight, 40, 14);
    expect(next).toBe(336);
    expect(next).toBeGreaterThan(rows[0].bottom);
  });

  it('does not shift when moving back up from row 2 to row 1, and snaps to 0 on row 0', () => {
    expect(computeSnappedGridScrollTop(336, 1, rows, viewHeight, 40, 14)).toBe(336);
    expect(computeSnappedGridScrollTop(336, 2, rows, viewHeight, 40, 14)).toBe(336);
    expect(computeSnappedGridScrollTop(336, 0, rows, viewHeight, 40, 14)).toBe(0);
  });

  it('applies row-snapped scrolling inside a scrollable .grid container on focusElement', () => {
    const scroller = document.createElement('div');
    scroller.className = 'portal-results-scroll for-grid';
    scroller.style.overflowY = 'auto';
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: viewHeight });
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 1600 });
    let scrollTopVal = 0;
    Object.defineProperty(scroller, 'scrollTop', {
      configurable: true,
      get: () => scrollTopVal,
      set: (v: number) => {
        scrollTopVal = Math.max(0, Math.min(1600 - viewHeight, v));
      },
    });
    Object.defineProperty(scroller, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ top: 100, bottom: 100 + viewHeight, left: 0, right: 1200, width: 1200, height: viewHeight }),
    });

    const grid = document.createElement('div');
    grid.className = 'grid cols-4';
    scroller.appendChild(grid);
    document.body.appendChild(scroller);

    const tileRows: HTMLButtonElement[] = rows.map((r, i) => {
      const btn = document.createElement('button');
      btn.className = 'tile';
      btn.setAttribute('data-focusable', '');
      btn.style.scrollMarginTop = '40px';
      btn.style.scrollMarginBottom = '14px';
      btn.textContent = `Row ${i}`;
      Object.defineProperty(btn, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({
          top: 100 + r.top - scrollTopVal,
          bottom: 100 + r.bottom - scrollTopVal,
          left: 20,
          right: 220,
          width: 200,
          height: r.bottom - r.top,
        }),
      });
      grid.appendChild(btn);
      return btn;
    });

    try {
      focusElement(tileRows[0]);
      expect(scroller.scrollTop).toBe(0);

      focusElement(tileRows[1]);
      expect(scroller.scrollTop).toBe(0);

      focusElement(tileRows[2]);
      expect(scroller.scrollTop).toBe(336);

      focusElement(tileRows[1]);
      expect(scroller.scrollTop).toBe(336);

      focusElement(tileRows[0]);
      expect(scroller.scrollTop).toBe(0);
    } finally {
      scroller.remove();
    }
  });
});
