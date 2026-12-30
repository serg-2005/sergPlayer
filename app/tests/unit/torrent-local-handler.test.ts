import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FetchError } from '../../src/data/fetch';

interface HandlerReg {
  id: string;
  test(url: string): boolean;
  open(url: string, ctx: { sourceId?: string; sourceName?: string }): Promise<boolean>;
}

interface InfoProviderReg {
  id: string;
  test(url: string): boolean;
  getInfo(url: string, signal?: AbortSignal): Promise<{ progress?: number; detail?: string; status?: string } | null>;
}

const MAIN_JS_PATH = join(__dirname, '..', '..', '..', 'modules', 'torrent-local', 'main.js');
const MANIFEST_PATH = join(__dirname, '..', '..', '..', 'modules', 'torrent-local', 'manifest.json');

function loadTorrentLocalModule(options: {
  fetchText: (url: string, opts?: { signal?: AbortSignal; timeoutMs?: number }) => Promise<string>;
  openItems?: ReturnType<typeof vi.fn>;
  openPlayback?: ReturnType<typeof vi.fn>;
  confirm?: ReturnType<typeof vi.fn>;
  preparing?: ReturnType<typeof vi.fn>;
}) {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as {
    strings: Record<string, Record<string, string>>;
  };
  const code = readFileSync(MAIN_JS_PATH, 'utf8');
  let urlHandler: HandlerReg | null = null;
  let infoProvider: InfoProviderReg | null = null;
  const sp = {
    moduleId: 'sp.torrent.local',
    apiVersion: 1,
    locale: () => 'ru' as const,
    t: vi.fn((key: string, params?: Record<string, string | number>) => {
      let text = manifest.strings.ru[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(`{${k}}`, String(v));
        }
      }
      return text;
    }),
    settings: {
      get: <T,>(key: string, fallback: T) => {
        if (key === 'enabled') return true as unknown as T;
        if (key === 'preferLocal') return true as unknown as T;
        return fallback;
      },
      set: vi.fn(async () => undefined),
      changed: vi.fn(() => () => undefined),
    },
    storage: {
      get: vi.fn(async () => null),
      set: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
    },
    service: {
      start: vi.fn(async () => ({ port: 18090, token: 'tok', ips: ['127.0.0.1'] })),
      keepAlive: vi.fn(),
    },
    files: {
      read: vi.fn(async () => '/* engine */'),
    },
    http: {
      fetchText: vi.fn(async (url: string, opts?: { signal?: AbortSignal; timeoutMs?: number }) => {
        if (url.includes('/torrent/echo')) return 'sergPlayer-local/1.70';
        if (url.includes('/torrent/mse')) return '{"ok":true,"mse":true}';
        return options.fetchText(url, opts);
      }),
      fetchProxied: vi.fn(),
    },
    parsers: { forEngine: () => [] },
    utils: {
      hashString: (s: string) => s,
      cleanLabel: (s: string) => s.trim(),
      resolveUrl: (u: string) => u,
      mediaKind: () => 'movie' as const,
      isMediaUrl: () => true,
    },
    config: { proxyTemplate: () => '', timeoutSec: () => 25 },
    ui: {
      toast: vi.fn(),
      confirm: options.confirm ?? vi.fn(async () => true),
      select: vi.fn(async () => null),
      openItems: options.openItems ?? vi.fn(),
      input: vi.fn(async () => null),
    },
    playback: {
      open: options.openPlayback ?? vi.fn(),
      preparing: options.preparing ?? vi.fn(),
    },
    events: {
      on: () => () => undefined,
      emit: vi.fn(),
      emitLocal: vi.fn(),
      onLocal: () => () => undefined,
    },
    log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    sources: { list: () => [] },
    registerEngine: vi.fn(),
    registerParser: vi.fn(),
    registerInfoProvider(def: InfoProviderReg) {
      infoProvider = def;
    },
    registerSettings: vi.fn(),
    registerMenu: vi.fn(),
    registerUrlHandler(def: HandlerReg) {
      urlHandler = def;
    },
  };

  let captured: ((api: typeof sp) => void) | null = null;
  (window as unknown as { __spModuleRegister?: (fn: (api: typeof sp) => void) => void }).__spModuleRegister = (
    fn,
  ) => {
    captured = fn;
  };
  const factory = new Function(code);
  factory();
  if (!captured) throw new Error('__spModuleRegister was not called');
  (captured as (api: typeof sp) => void)(sp);
  if (!urlHandler) throw new Error('urlHandler not registered');
  return { urlHandler: urlHandler as HandlerReg, infoProvider: infoProvider as InfoProviderReg | null, sp };
}

const SAMPLE_M3U = [
  '#EXTM3U',
  '#EXTINF:-1,S01E01.mkv',
  'http://127.0.0.1:18090/torrent/stream/S01E01.mkv?link=magnet%3A%3Fxt%3Durn%3Abtih%3Aabc&index=0&play&room=tok',
  '#EXTINF:-1,S01E02.mkv',
  'http://127.0.0.1:18090/torrent/stream/S01E02.mkv?link=magnet%3A%3Fxt%3Durn%3Abtih%3Aabc&index=1&play&room=tok',
  '#EXTINF:-1,S01E03.mkv',
  'http://127.0.0.1:18090/torrent/stream/S01E03.mkv?link=magnet%3A%3Fxt%3Durn%3Abtih%3Aabc&index=2&play&room=tok',
].join('\n');

describe('sp.torrent.local urlHandler', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/node-')) {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        if (init?.method === 'HEAD') {
          return new Response(null, { status: 200 });
        }
        return new Response('', { status: 404 });
      }),
    );
  });

  it('plays the exact episode directly for TORRSERVE_IP episode URLs without opening a second list', async () => {
    const openItems = vi.fn();
    const openPlayback = vi.fn();
    const { urlHandler } = loadTorrentLocalModule({
      fetchText: async () => SAMPLE_M3U,
      openItems,
      openPlayback,
    });

    const episodeUrl =
      'http://TORRSERVE_IP:8090/stream/S01E03.mkv?link=magnet%3A%3Fxt%3Durn%3Abtih%3Aabc&index=3&play';
    expect(urlHandler.test(episodeUrl)).toBe(true);
    const handled = await urlHandler.open(episodeUrl, { sourceId: 'rutor-1' });
    expect(handled).toBe(true);
    expect(openItems).not.toHaveBeenCalled();
    expect(openPlayback).toHaveBeenCalledTimes(1);
    const [items, index] = openPlayback.mock.calls[0];
    expect(items).toHaveLength(3);
    expect(index).toBe(2);
    expect(items[index].name).toBe('S01E03.mkv');
  });

  it('opens episode list once for a bare multi-file magnet URL', async () => {
    const openItems = vi.fn();
    const openPlayback = vi.fn();
    const { urlHandler } = loadTorrentLocalModule({
      fetchText: async () => SAMPLE_M3U,
      openItems,
      openPlayback,
    });

    const magnet = 'magnet:?xt=urn:btih:abc';
    const handled = await urlHandler.open(magnet, { sourceId: 'rutor-1' });
    expect(handled).toBe(true);
    expect(openPlayback).not.toHaveBeenCalled();
    expect(openItems).toHaveBeenCalledTimes(1);
    expect(openItems.mock.calls[0][1]).toHaveLength(3);
  });

  it('aborts cleanly on onCancel without showing an error dialog', async () => {
    const confirm = vi.fn(async () => true);
    let cancelHook: (() => void) | undefined;
    const preparing = vi.fn((_info, opts?: { onCancel?: () => void }) => {
      if (opts?.onCancel) cancelHook = opts.onCancel;
    });
    const { urlHandler } = loadTorrentLocalModule({
      fetchText: (_url, opts) =>
        new Promise((_resolve, reject) => {
          opts?.signal?.addEventListener('abort', () => {
            reject(new FetchError('aborted', 'Запрос отменён'));
          });
        }),
      confirm,
      preparing,
    });

    const pending = urlHandler.open('magnet:?xt=urn:btih:abc', { sourceId: 'rutor-1' });
    // Let ensureReady finish so loadPlaylist enters fetchText
    await new Promise((r) => setTimeout(r, 20));
    expect(cancelHook).toBeTypeOf('function');
    cancelHook?.();
    const handled = await pending;
    expect(handled).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('shows metadata timeout hint instead of service startup error when engine timed out on peers', async () => {
    const confirm = vi.fn(async () => true);
    const fetchText = vi.fn(async () => {
      throw new FetchError('timeout', 'Превышено время ожидания');
    });
    const { urlHandler, sp } = loadTorrentLocalModule({ fetchText, confirm });

    await urlHandler.open('magnet:?xt=urn:btih:abc', { sourceId: 'rutor-1' });
    const streamCalls = (sp.http.fetchText as ReturnType<typeof vi.fn>).mock.calls.filter((c) =>
      String(c[0]).includes('/stream?m3u'),
    );
    expect(streamCalls).toHaveLength(1);
    expect(confirm).toHaveBeenCalledTimes(1);
    const body = String((confirm.mock.calls[0] as unknown[])?.[1] ?? '');
    expect(body).toContain('метаданные');
    expect(body).not.toContain('Служба торрентов не запустилась');
  });

  it('reports preload window progress and connected seeders in infoProvider.getInfo', async () => {
    const statPayload = JSON.stringify({
      hash: 'abc',
      active_peers: 5,
      total_peers: 12,
      connected_seeders: 4,
      download_speed: 2 * 1024 * 1024,
      bytes_read: 2 * 1024 * 1024,
      preload_ready: 2 * 1024 * 1024,
      preload_target: 4 * 1024 * 1024,
      file_stats: [
        {
          Id: 0,
          Path: 'Movie.mkv',
          Length: 2 * 1024 * 1024 * 1024,
          PreloadBytes: 2 * 1024 * 1024,
          PreloadSize: 2 * 1024 * 1024 * 1024,
          Peers: 5,
          Seeders: 4,
          DownloadSpeed: 2 * 1024 * 1024,
        },
      ],
    });
    const { infoProvider, sp } = loadTorrentLocalModule({
      fetchText: async (url) => (url.includes('stat') ? statPayload : SAMPLE_M3U),
    });
    expect(infoProvider).not.toBeNull();
    // Wait for async init() to populate state.conn
    await new Promise((r) => setTimeout(r, 20));
    const info = await infoProvider!.getInfo('http://127.0.0.1:18090/torrent/stream/Movie.mkv?link=magnet:?xt=urn:btih:abc&index=0&play&room=tok');
    expect(info).not.toBeNull();
    expect(info!.progress).toBeCloseTo(0.5, 2);
    expect(info!.detail).toContain('50%');
    expect(sp.t).toHaveBeenCalledWith('player.torrentPeersTotal', { peers: 5, total: 12, seeders: 4 });
    expect(sp.t).toHaveBeenCalledWith('player.torrentLoaded', { loaded: '2.0 МБ', total: '4.0 МБ' });
  });
});
