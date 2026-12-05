import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * End-to-end container routing through the real feeder: the fetch mock serves
 * raw MKV/TS bytes with HTTP Range, MediaSource is stubbed, and we assert the
 * feeder sniffs the container, builds a SourceBuffer with the right codecs and
 * appends an init segment + media segments (no native fallback).
 */

class MockSourceBuffer {
  updating = false;
  appended: ArrayBuffer[] = [];
  abort = vi.fn();
  remove = vi.fn();
  private listeners: Record<string, Array<() => void>> = {};
  appendBuffer = vi.fn((buf: ArrayBuffer) => {
    this.appended.push(buf);
    this.updating = true;
    // Complete the update asynchronously so the queue drains.
    queueMicrotask(() => {
      this.updating = false;
      for (const fn of this.listeners['updateend'] || []) fn();
    });
  });
  addEventListener(event: string, fn: () => void): void {
    (this.listeners[event] ||= []).push(fn);
  }
  removeEventListener(): void {}
}

class MockMediaSource {
  static isTypeSupported = vi.fn(() => true);
  readyState = 'closed';
  duration = Number.NaN;
  sb: MockSourceBuffer | null = null;
  endOfStream = vi.fn();
  removeSourceBuffer = vi.fn();
  private listeners: Record<string, Array<() => void>> = {};
  addSourceBuffer = vi.fn(() => {
    this.sb = new MockSourceBuffer();
    return this.sb;
  });
  addEventListener(event: string, fn: () => void): void {
    (this.listeners[event] ||= []).push(fn);
  }
  removeEventListener(): void {}
  open(): void {
    this.readyState = 'open';
    for (const fn of this.listeners['sourceopen'] || []) fn();
  }
}

// Minimal Matroska fixture (EBML + Segment/Info/Tracks + one Cluster).
function sizeVint(value: number): number[] {
  for (let len = 1; len <= 8; len++) {
    const max = Math.pow(2, 7 * len) - 1;
    if (value < max) {
      const marker = 1 << (8 - len);
      const full = value + marker * Math.pow(2, 8 * (len - 1));
      const out = new Array(len).fill(0);
      let v = full;
      for (let i = len - 1; i >= 0; i--) { out[i] = v & 255; v = Math.floor(v / 256); }
      return out;
    }
  }
  throw new Error('size');
}
function elem(id: number[], data: number[]): number[] { return [...id, ...sizeVint(data.length), ...data]; }
function uintBytes(value: number): number[] {
  if (value === 0) return [0];
  const out: number[] = []; let v = value;
  while (v > 0) { out.unshift(v & 255); v = Math.floor(v / 256); }
  return out;
}
function strBytes(s: string): number[] { return Array.from(s).map((c) => c.charCodeAt(0)); }
function buildMkv(): Uint8Array {
  const SPS = [0x67, 0x42, 0xc0, 0x1e, 0xd9, 0x00, 0xf0, 0x11, 0x7e, 0xf0];
  const PPS = [0x68, 0xce, 0x3c, 0x80];
  const avcC = [1, SPS[1], SPS[2], SPS[3], 0xff, 0xe1, 0, SPS.length, ...SPS, 1, 0, PPS.length, ...PPS];
  const ebml = elem([0x1a, 0x45, 0xdf, 0xa3], [...elem([0x42, 0x86], uintBytes(1))]);
  const info = elem([0x15, 0x49, 0xa9, 0x66], [...elem([0x2a, 0xd7, 0xb1], uintBytes(1_000_000))]);
  const video = elem([0xe0], [...elem([0xb0], uintBytes(320)), ...elem([0xba], uintBytes(240))]);
  const entry = elem([0xae], [...elem([0xd7], uintBytes(1)), ...elem([0x83], uintBytes(1)), ...elem([0x86], strBytes('V_MPEG4/ISO/AVC')), ...elem([0x63, 0xa2], avcC), ...video]);
  const tracks = elem([0x16, 0x54, 0xae, 0x6b], entry);
  const nalu = [0x00, 0x00, 0x00, 0x02, 0x65, 0x88];
  const block = (rel: number, key: boolean) => elem([0xa3], [...sizeVint(1), (rel >> 8) & 255, rel & 255, key ? 0x80 : 0, ...nalu]);
  const cluster = elem([0x1f, 0x43, 0xb6, 0x75], [...elem([0xe7], uintBytes(0)), ...block(0, true), ...block(40, false), ...block(80, true)]);
  const segment = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...info, ...tracks, ...cluster];
  return new Uint8Array([...ebml, ...segment]);
}

function makeVideo(): HTMLVideoElement {
  const video = document.createElement('video');
  Object.defineProperties(video, {
    currentTime: { configurable: true, get: () => 0, set: () => {} },
    buffered: { configurable: true, get: () => ({ length: 0, start: () => 0, end: () => 0 }) },
    pause: { configurable: true, value: vi.fn() },
    load: { configurable: true, value: vi.fn() },
  });
  return video;
}

let createdSources: MockMediaSource[];
let fetchMock: ReturnType<typeof vi.fn>;
const OriginalMediaSource = (globalThis as { MediaSource?: unknown }).MediaSource;
const OriginalCreateObjectURL = URL.createObjectURL;
const OriginalRevokeObjectURL = URL.revokeObjectURL;

function serveFile(bytes: Uint8Array): void {
  fetchMock = vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
    const range = init.headers.Range || 'bytes=0-';
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    const start = m ? Number(m[1]) : 0;
    const end = m && m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1;
    if (start >= bytes.length) {
      return { ok: false, status: 416, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) };
    }
    const slice = bytes.slice(start, end + 1);
    return {
      ok: true,
      status: 206,
      headers: { get: (h: string) => (h === 'Content-Range' ? `bytes ${start}-${end}/${bytes.length}` : h === 'Content-Length' ? String(slice.length) : null) },
      arrayBuffer: async () => slice.buffer,
    };
  });
  (globalThis as { fetch: unknown }).fetch = fetchMock;
}

import { MseTorrentFeeder } from '../../src/media/mse-torrent';

async function play(): Promise<{ ms: MockMediaSource; feeder: MseTorrentFeeder; onError: ReturnType<typeof vi.fn> }> {
  const video = makeVideo();
  const onError = vi.fn();
  const feeder = new MseTorrentFeeder(video, 'http://192.168.1.50:8977/torrent/stream/file?link=x&play', { bufferSec: 30, backBufferSec: 25, onError });
  feeder.start();
  const ms = createdSources[createdSources.length - 1];
  ms.open();
  // Let the download/append microtask loop run.
  await vi.waitFor(() => expect(ms.sb).toBeTruthy(), { timeout: 3000 });
  await vi.waitFor(() => expect(ms.sb!.appended.length).toBeGreaterThanOrEqual(2), { timeout: 3000 });
  return { ms, feeder, onError };
}

describe('mse-torrent container routing', () => {
  beforeEach(() => {
    createdSources = [];
    (globalThis as { MediaSource: unknown }).MediaSource = class extends MockMediaSource {
      constructor() { super(); createdSources.push(this); }
    };
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    (globalThis as { MediaSource?: unknown }).MediaSource = OriginalMediaSource;
    URL.createObjectURL = OriginalCreateObjectURL;
    URL.revokeObjectURL = OriginalRevokeObjectURL;
  });

  it('routes MKV to the EBML demuxer and appends fMP4 (no fallback)', async () => {
    serveFile(buildMkv());
    const { ms, feeder, onError } = await play();
    expect(onError).not.toHaveBeenCalled();
    expect(ms.addSourceBuffer).toHaveBeenCalledWith(expect.stringContaining('avc1'));
    expect(ms.sb!.appended.length).toBeGreaterThanOrEqual(2);
    feeder.destroy();
  });

  it('routes MPEG-TS to the mux.js demuxer and appends fMP4 (no fallback)', async () => {
    const ts = new Uint8Array(readFileSync(join(__dirname, '../../public/demo/hls/seg_526.ts')));
    serveFile(ts);
    const { ms, feeder, onError } = await play();
    expect(onError).not.toHaveBeenCalled();
    expect(ms.addSourceBuffer).toHaveBeenCalledWith(expect.stringContaining('avc1'));
    expect(ms.sb!.appended.length).toBeGreaterThanOrEqual(2);
    feeder.destroy();
  });
});