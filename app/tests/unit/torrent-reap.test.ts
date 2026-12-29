import { afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// Loads the REAL engine source (not a copy of the logic) with stubbed npm deps
// so reapStaleWires can be exercised in isolation. Builtins resolve for real.
const SRC = join(__dirname, '..', '..', '..', 'modules', 'torrent-local', 'src', 'engine.js');
const nodeRequire = createRequire(import.meta.url);
const npmStubs: Record<string, unknown> = {
  webtorrent: class {},
  'fs-chunk-store': class {},
  'torrent-piece': class {},
  'parse-torrent': () => ({}),
};
const shimRequire = (id: string) => (id in npmStubs ? npmStubs[id] : nodeRequire(id));
const mod = { exports: {} as Record<string, unknown> };
// eslint-disable-next-line no-new-func
new Function('require', 'module', 'exports', readFileSync(SRC, 'utf8'))(shimRequire, mod, mod.exports);
const engine = mod.exports as {
  reapStaleWires: (t: unknown, now: number) => void;
  cancelUnselectedWireRequests: (t: unknown) => number;
  rewindSelectionsFor: (t: unknown, piece: number) => boolean;
  stop: () => void;
};

afterAll(() => {
  try { engine.stop(); } catch { /* ignore */ }
});

interface Wire {
  downloaded: number;
  peerChoking: boolean;
  isSeeder: boolean;
  destroyed: boolean;
  _sergBornAt: number;
  _sergLastActiveAt: number;
  remoteAddress: string;
  remotePort: number;
  destroy: () => void;
}

function wire(now: number, opts: { got: number; choking: boolean; idleMs: number; bornMs: number; seeder?: boolean }): Wire {
  return {
    downloaded: opts.got,
    peerChoking: opts.choking,
    isSeeder: !!opts.seeder,
    destroyed: false,
    _sergBornAt: now - opts.bornMs,
    _sergLastActiveAt: now - opts.idleMs,
    remoteAddress: '10.0.0.1',
    remotePort: 6881,
    destroy() { this.destroyed = true; },
  };
}

function torrent(wires: Wire[]) {
  return { wires, _queue: [{}], _peers: {} as Record<string, unknown> };
}

describe('reapStaleWires seedless guard', () => {
  const now = 1_000_000;

  it('keeps choking leechers that deliver bytes when no seeder is connected', () => {
    // 8 leechers choking + idle 20 s but already delivering → must survive.
    const wires = Array.from({ length: 8 }, () => wire(now, { got: 5_000_000, choking: true, idleMs: 20_000, bornMs: 30_000 }));
    // 1 truly dead wire (never a byte, 70 s old) → the only one reaped.
    const dead = wire(now, { got: 0, choking: true, idleMs: 70_000, bornMs: 70_000 });
    wires.push(dead);
    engine.reapStaleWires(torrent(wires), now);
    expect(wires.filter((w) => w.destroyed)).toHaveLength(1);
    expect(dead.destroyed).toBe(true);
    expect(wires.slice(0, 8).every((w) => !w.destroyed)).toBe(true);
  });

  it('still reaps choking idle leechers when a seeder is connected', () => {
    const wires = Array.from({ length: 8 }, () => wire(now, { got: 5_000_000, choking: true, idleMs: 20_000, bornMs: 30_000 }));
    wires.push(wire(now, { got: 0, choking: false, idleMs: 0, bornMs: 5_000, seeder: true }));
    engine.reapStaleWires(torrent(wires), now);
    // Normal path: up to 3 choking-idle wires killed per pass.
    const killed = wires.filter((w) => w.destroyed);
    expect(killed.length).toBe(3);
    expect(killed.every((w) => w.peerChoking && !w.isSeeder)).toBe(true);
  });
});

describe('seek/skip recovery helpers', () => {
  it('cancelUnselectedWireRequests cancels requests outside _selections and preserves selected pieces', () => {
    const pieceCancelled: Array<{ piece: number; block: number }> = [];
    const wireCancelled: Array<{ piece: number; offset: number; length: number }> = [];
    const makePiece = (idx: number) => ({
      cancel: (block: number) => pieceCancelled.push({ piece: idx, block }),
    });
    const w = {
      destroyed: false,
      requests: [
        { piece: 5, offset: 32768, length: 16384 },   // outside -> must cancel
        { piece: 25, offset: 16384, length: 16384 },  // inside window [20..34] -> keep
        { piece: 500, offset: 0, length: 16384 },     // inside MKV cues [500..500] -> keep
      ],
      cancel: (piece: number, offset: number, length: number) => {
        wireCancelled.push({ piece, offset, length });
      },
    };
    const otherWire = { destroyed: false };
    const t = {
      _selections: [
        { from: 20, to: 34, offset: 0 },
        { from: 500, to: 500, offset: 0 },
      ],
      wires: [w],
      pieces: { 5: makePiece(5), 25: makePiece(25), 500: makePiece(500) },
      _reservations: {
        5: [otherWire, w, null],
        25: [w],
        500: [w],
      },
    };

    const count = engine.cancelUnselectedWireRequests(t);
    expect(count).toBe(1);
    expect(pieceCancelled).toEqual([{ piece: 5, block: 2 }]);
    expect(wireCancelled).toEqual([{ piece: 5, offset: 32768, length: 16384 }]);
    expect(t._reservations[5]).toEqual([otherWire, null, null]);
    expect(t._reservations[25]).toEqual([w]);
    expect(t._reservations[500]).toEqual([w]);
  });

  it('rewindSelectionsFor rewinds offset when evicted piece is behind s.from + s.offset', () => {
    const t = {
      _selections: [
        { from: 10, to: 25, offset: 8 }, // currently at 18
        { from: 40, to: 50, offset: 2 }, // currently at 42
      ],
    };

    expect(engine.rewindSelectionsFor(t, 12)).toBe(true);
    expect(t._selections[0].offset).toBe(2);
    expect(t._selections[1].offset).toBe(2);

    // Ahead of current offset -> no-op
    expect(engine.rewindSelectionsFor(t, 15)).toBe(false);
    expect(t._selections[0].offset).toBe(2);

    // Outside every selection -> no-op
    expect(engine.rewindSelectionsFor(t, 5)).toBe(false);
    expect(engine.rewindSelectionsFor(t, 30)).toBe(false);
  });

  it('enforces sequential strategy in bundled modules/torrent-local/engine.js', () => {
    const bundled = readFileSync(join(__dirname, '..', '..', '..', 'modules', 'torrent-local', 'engine.js'), 'utf8');
    expect(bundled).toMatch(/strategy\s*[:=]\s*["']sequential["']/);
  });
});