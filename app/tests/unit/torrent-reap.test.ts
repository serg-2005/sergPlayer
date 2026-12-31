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
  rescueBlockingPiece: (t: unknown, firstMissing: number, selLo: number, now: number) => number;
  createChunkedFileStream: (
    torrent: unknown,
    file: { offset?: number; length: number },
    start: number,
    end: number,
    opts?: {
      isMedia?: boolean;
      ownSelection?: boolean;
      onData?: (chunk: Buffer) => void;
      onEnd?: () => void;
      onError?: (err: Error) => void;
      needDrain?: () => boolean;
    },
  ) => {
    _piece: number;
    _missing: number;
    _reading: boolean;
    destroyed: boolean;
    _notify: () => void;
    resume: () => void;
    destroy: () => void;
  };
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

  it('rescueBlockingPiece cancels slow peer and completes piece via endgame duplicate request', () => {
    const crypto = nodeRequire('crypto') as typeof import('crypto');
    const RealPiece = nodeRequire('torrent-piece') as new (len: number) => {
      length: number;
      missing: number;
      init: () => boolean;
      set: (i: number, buf: Buffer, src: unknown) => boolean;
      flush: () => Buffer | null;
      chunkOffset: (i: number) => number;
      chunkLength: (i: number) => number;
    };
    const b0 = Buffer.alloc(16384, 0xaa);
    const b1 = Buffer.alloc(16384, 0xbb);
    const expectedHash = crypto.createHash('sha1').update(Buffer.concat([b0, b1])).digest('hex');

    const pc = new RealPiece(32768);
    pc.set(0, b0, 'seedA'); // block 0 received, block 1 stuck on slow peer

    const cancelled: Array<{ piece: number; offset: number }> = [];
    const endgameCallbacks: Array<() => void> = [];
    const stored: number[] = [];
    const verified: number[] = [];
    const haveSent: number[] = [];

    const slowWire = {
      destroyed: false,
      peerChoking: false,
      peerPieces: { get: () => true },
      downloadSpeed: () => 8 * 1024,
      requests: [{ piece: 0, offset: 16384, length: 16384 }],
      cancel: (piece: number, offset: number) => { cancelled.push({ piece, offset }); },
      request: () => {},
      have: (idx: number) => { haveSent.push(idx); },
    };
    const fastWire = {
      destroyed: false,
      peerChoking: false,
      peerPieces: { get: () => true },
      downloadSpeed: () => 4 * 1024 * 1024,
      requests: [{ piece: 10, offset: 0, length: 16384 }], // busy on later piece
      cancel: () => {},
      request: (piece: number, offset: number, length: number, cb: (err: Error | null, chunk: Buffer) => void) => {
        if (piece === 0 && offset === 16384 && length === 16384) {
          endgameCallbacks.push(() => cb(null, b1));
        }
      },
      have: (idx: number) => { haveSent.push(idx); },
    };
    const t = {
      destroyed: false,
      wires: [slowWire, fastWire],
      pieces: [pc],
      bitfield: { get: (i: number) => verified.includes(i) },
      _hashes: [expectedHash],
      _reservations: [[slowWire]],
      store: {
        put: (idx: number, _buf: Buffer, cb: (err: Error | null) => void) => {
          stored.push(idx);
          cb(null);
        },
      },
      _markVerified: (idx: number) => { verified.push(idx); },
      _update: () => {},
      emit: () => {},
    };

    // First sample initializes stallTrack
    expect(engine.rescueBlockingPiece(t, 0, 0, 1000)).toBe(0);
    // After 1.6s stall, rescue cancels slowWire and sends endgame duplicate to fastWire
    const actions = engine.rescueBlockingPiece(t, 0, 0, 2600);
    expect(actions).toBeGreaterThan(0);
    expect(cancelled).toEqual([{ piece: 0, offset: 16384 }]);
    expect(endgameCallbacks.length).toBe(1);

    // Fast wire delivers missing block -> verifies SHA-1 and stores piece 0
    endgameCallbacks[0]();
    expect(stored).toEqual([0]);
    expect(verified).toEqual([0]);
    expect(haveSent).toEqual([0, 0]);
  });

  it('enforces sequential strategy in bundled modules/torrent-local/engine.js', () => {
    const bundled = readFileSync(join(__dirname, '..', '..', '..', 'modules', 'torrent-local', 'engine.js'), 'utf8');
    expect(bundled).toMatch(/strategy\s*[:=]\s*["']sequential["']/);
  });
});

describe('createChunkedFileStream', () => {
  it('reads exact multi-piece byte range in 512 KB slices including lastPieceLength', async () => {
    const pl = 1024 * 1024;
    const lastLen = 400 * 1024;
    const p0 = Buffer.alloc(pl);
    const p1 = Buffer.alloc(pl);
    const p2 = Buffer.alloc(lastLen);
    for (let i = 0; i < p0.length; i++) p0[i] = (i * 3) & 255;
    for (let i = 0; i < p1.length; i++) p1[i] = (i * 5 + 1) & 255;
    for (let i = 0; i < p2.length; i++) p2[i] = (i * 7 + 2) & 255;
    const full = Buffer.concat([p0, p1, p2]);
    const piecesData = [p0, p1, p2];
    const readLengths: number[] = [];
    const selected: Array<[number, number, boolean]> = [];
    const deselected: Array<[number, number, boolean]> = [];

    const torrentObj = {
      destroyed: false,
      pieceLength: pl,
      lastPieceLength: lastLen,
      pieces: [null, null, null],
      bitfield: { get: () => true },
      select: (a: number, b: number, p: boolean) => selected.push([a, b, p]),
      deselect: (a: number, b: number, p: boolean) => deselected.push([a, b, p]),
      critical: () => {},
      store: {
        get: (idx: number, opts: { offset: number; length: number }, cb: (err: Error | null, buf?: Buffer) => void) => {
          readLengths.push(opts.length);
          const src = piecesData[idx];
          cb(null, src.subarray(opts.offset, opts.offset + opts.length));
        },
      },
    };

    const start = 700 * 1024;
    const end = pl + pl + 300 * 1024 - 1;
    const chunks: Buffer[] = [];
    let errored: Error | null = null;

    await new Promise<void>((resolve) => {
      engine.createChunkedFileStream(torrentObj, { offset: 0, length: full.length }, start, end, {
        isMedia: false,
        onData: (chunk) => chunks.push(Buffer.from(chunk)),
        onEnd: () => resolve(),
        onError: (err) => { errored = err; resolve(); },
      });
    });

    expect(errored).toBeNull();
    expect(readLengths.every((l) => l <= 512 * 1024)).toBe(true);
    expect(selected).toEqual([[0, 2, true]]);
    expect(deselected).toEqual([[0, 2, true]]);
    const got = Buffer.concat(chunks);
    const expected = full.subarray(start, end + 1);
    expect(got.length).toBe(expected.length);
    expect(got.equals(expected)).toBe(true);
  });

  it('self-heals on transient notFound without firing onError', async () => {
    const pl = 1024 * 1024;
    const pieceBuf = Buffer.alloc(pl, 0x3c);
    let havePiece = true;
    let firstGet = true;
    const reselected: number[] = [];
    let errored: Error | null = null;
    const chunks: Buffer[] = [];

    const torrentObj = {
      destroyed: false,
      pieceLength: pl,
      lastPieceLength: pl,
      pieces: [null],
      bitfield: { get: () => havePiece },
      select: (a: number) => reselected.push(a),
      deselect: () => {},
      critical: () => {},
      store: {
        get: (_idx: number, opts: { offset: number; length: number }, cb: (err: Error | null, buf?: Buffer) => void) => {
          if (firstGet) {
            firstGet = false;
            havePiece = false;
            const err = new Error('Чанк не скачан') as Error & { notFound?: boolean };
            err.notFound = true;
            cb(err);
            return;
          }
          cb(null, pieceBuf.subarray(opts.offset, opts.offset + opts.length));
        },
      },
    };

    const done = new Promise<void>((resolve) => {
      const reader = engine.createChunkedFileStream(torrentObj, { offset: 0, length: pl }, 0, 256 * 1024 - 1, {
        isMedia: false,
        ownSelection: false,
        onData: (chunk) => chunks.push(Buffer.from(chunk)),
        onEnd: () => resolve(),
        onError: (err) => { errored = err; resolve(); },
      });
      setTimeout(() => {
        havePiece = true;
        reader._notify();
      }, 25);
    });

    await done;
    expect(errored).toBeNull();
    expect(reselected).toEqual([0]);
    const got = Buffer.concat(chunks);
    expect(got.length).toBe(256 * 1024);
    expect(got.equals(pieceBuf.subarray(0, 256 * 1024))).toBe(true);
  });
});