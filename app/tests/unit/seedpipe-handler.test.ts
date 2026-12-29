import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isProbeableTorrentUrl } from '../../src/media/codec-probe';
import { isMseStreamableUrl, isSeedpipeStreamUrl } from '../../src/media/mse-torrent';

interface HandlerReg {
  id: string;
  test(url: string): boolean;
  open(url: string, ctx: { sourceId?: string; sourceName?: string; hasFallback?: boolean }): Promise<boolean>;
}

interface InfoProviderReg {
  id: string;
  test(url: string): boolean;
  getInfo(url: string, signal?: AbortSignal): Promise<{ title?: string; progress?: number; detail?: string; status?: string } | null>;
}

interface MenuReg {
  id: string;
  title: string;
  onActivate(): void;
}

interface SettingDefReg {
  key: string;
  label: string;
  type: string;
  onAction?: () => void;
}

interface SettingsReg {
  id: string;
  title: string;
  settings: SettingDefReg[];
}

const MAIN_JS_PATH = join(__dirname, '..', '..', '..', 'modules', 'seedpipe', 'main.js');
const MANIFEST_PATH = join(__dirname, '..', '..', '..', 'modules', 'seedpipe', 'manifest.json');
const HASH = '0123456789abcdef0123456789abcdef01234567';

function makeJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function loadSeedpipeModule(
  initialSettings: Record<string, unknown> = {},
  options: {
    launchApp?: (appId: string, params?: Record<string, unknown>) => Promise<boolean>;
    wakeCompanionApp?: (opts: {
      appId: string;
      returnAppId?: string;
      port: number;
      path?: string;
      timeoutMs?: number;
    }) => Promise<{ ready: boolean; launched?: boolean; alreadyRunning?: boolean } | null>;
    serviceStart?: () => Promise<{ port: number; token: string; ips?: string[] } | null>;
  } = {},
) {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as {
    strings: Record<string, Record<string, string>>;
  };
  const code = readFileSync(MAIN_JS_PATH, 'utf8');
  const settingsMap = new Map<string, unknown>(Object.entries(initialSettings));
  let urlHandler: HandlerReg | null = null;
  let infoProvider: InfoProviderReg | null = null;
  let settingsSection: SettingsReg | null = null;
  const menus: MenuReg[] = [];
  const openItems = vi.fn();
  const openPlayback = vi.fn();
  const preparing = vi.fn();
  const confirm = vi.fn(async () => true);
  const toast = vi.fn();
  const select = vi.fn(async () => null);
  const openQrDialog = vi.fn(() => {
    let closed = false;
    const closeCbs: (() => void)[] = [];
    return {
      close: () => {
        if (closed) return;
        closed = true;
        for (const cb of closeCbs) cb();
      },
      isClosed: () => closed,
      onClose: (cb: () => void) => {
        if (closed) cb();
        else closeCbs.push(cb);
      },
    };
  });
  const setSetting = vi.fn(async (key: string, value: unknown) => {
    settingsMap.set(key, value);
  });

  const sp = {
    moduleId: 'sp.seedpipe',
    apiVersion: 1,
    locale: () => 'ru' as const,
    t: vi.fn((key: string, params?: Record<string, string | number>) => {
      const coreFallback: Record<string, string> = {
        'player.torrentLoaded': 'Загружено {loaded} из {total}',
        'player.torrentSpeed': 'Скорость: {speed}/с',
        'player.torrentPeers': 'Пиры: {peers} (сиды: {seeders})',
        'player.torrentPeersTotal': 'Пиры: {peers}/{total} (сиды: {seeders})',
      };
      let text = manifest.strings.ru[key] ?? coreFallback[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(`{${k}}`, String(v));
        }
      }
      return text;
    }),
    settings: {
      get: <T,>(key: string, fallback: T) => (settingsMap.has(key) ? (settingsMap.get(key) as T) : fallback),
      set: setSetting,
      changed: vi.fn(() => () => undefined),
    },
    storage: {
      get: vi.fn(async () => null),
      set: vi.fn(async () => undefined),
      remove: vi.fn(async () => undefined),
    },
    service: {
      start: options.serviceStart ?? vi.fn(async () => null),
      keepAlive: vi.fn(),
      launchApp: options.launchApp ?? vi.fn(async () => false),
      wakeCompanionApp: options.wakeCompanionApp,
    },
    files: { read: vi.fn(async () => null) },
    http: { fetchText: vi.fn(), fetchProxied: vi.fn() },
    parsers: { forEngine: () => [] },
    utils: {
      hashString: (s: string) => `h:${s}`,
      cleanLabel: (s: string) => s.trim(),
      resolveUrl: (u: string) => u,
      mediaKind: () => 'movie' as const,
      isMediaUrl: () => true,
    },
    config: { proxyTemplate: () => '', timeoutSec: () => 25 },
    ui: { toast, confirm, select, openItems, openQrDialog, input: vi.fn(async () => null) },
    playback: { open: openPlayback, preparing },
    events: { on: () => () => undefined, emit: vi.fn(), emitLocal: vi.fn(), onLocal: () => () => undefined },
    log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    sources: { list: () => [] },
    registerEngine: vi.fn(),
    registerParser: vi.fn(),
    registerInfoProvider(def: InfoProviderReg) {
      infoProvider = def;
    },
    registerSettings(def: SettingsReg) {
      settingsSection = def;
    },
    registerMenu(def: MenuReg) {
      menus.push(def);
    },
    registerUrlHandler(def: HandlerReg) {
      urlHandler = def;
    },
  };

  let captured: ((api: typeof sp) => void) | null = null;
  (window as unknown as { __spModuleRegister?: (fn: (api: typeof sp) => void) => void }).__spModuleRegister = (fn) => {
    captured = fn;
  };
  new Function(code)();
  if (!captured) throw new Error('sp.seedpipe did not call __spModuleRegister');
  (captured as (api: typeof sp) => void)(sp);

  return {
    manifest,
    sp,
    urlHandler: urlHandler!,
    infoProvider: infoProvider!,
    settingsSection: settingsSection!,
    menus,
    settingsMap,
    setSetting,
    openItems,
    openPlayback,
    preparing,
    confirm,
    toast,
    openQrDialog,
  };
}

describe('sp.seedpipe plugin', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    delete (window as unknown as { __spModuleRegister?: unknown }).__spModuleRegister;
  });

  it('keeps RU/EN manifest strings in full parity', () => {
    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as {
      strings: { ru: Record<string, string>; en: Record<string, string> };
    };
    const ruKeys = Object.keys(manifest.strings.ru).sort();
    const enKeys = Object.keys(manifest.strings.en).sort();
    expect(ruKeys).toEqual(enKeys);
    expect(ruKeys.length).toBeGreaterThan(20);
  });

  it('only claims torrent/seedpipe URLs when enabled', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok', { status: 200 })));
    const off = loadSeedpipeModule({ enabled: false });
    expect(off.urlHandler.test(`magnet:?xt=urn:btih:${HASH}`)).toBe(false);
    expect(off.urlHandler.test('https://example.com/movie.torrent')).toBe(false);
    expect(off.urlHandler.test('http://TORRSERVE_IP/stream/fname?link=abc&play')).toBe(false);
    expect(off.urlHandler.test(`http://127.0.0.1:7373/stream/${HASH}/0/Movie.mkv`)).toBe(false);

    const on = loadSeedpipeModule({ enabled: true });
    expect(on.urlHandler.test(`magnet:?xt=urn:btih:${HASH}`)).toBe(true);
    expect(on.urlHandler.test('https://example.com/movie.torrent')).toBe(true);
    expect(on.urlHandler.test('http://TORRSERVE_IP/stream/fname?link=abc&play')).toBe(true);
    expect(on.urlHandler.test(`http://127.0.0.1:7373/stream/${HASH}/0/Movie.mkv?expires=1&sig=abc`)).toBe(true);
    expect(on.urlHandler.test('https://example.com/movie.mp4')).toBe(false);
  });

  it('adds a single-file magnet, attaches VTT subtitles with signed query, prebuffers and opens playback', async () => {
    let prebufferPolls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/healthz')) return new Response('ok', { status: 200 });
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      if (url.endsWith('/api/v1/torrents') && init?.method === 'POST') {
        expect(init.headers && (init.headers as Record<string, string>).Authorization).toBe('Bearer TOK-1');
        return makeJsonResponse({ info_hash: HASH, name: 'Test Movie' }, 201);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/files`)) {
        return makeJsonResponse([
          {
            index: 0,
            path: ['Test Movie', 'Movie.mkv'],
            bytes: 1_500_000_000,
            stream: `/stream/${HASH}/0`,
            watched: false,
            subtitles: [
              { file: 1, lang: 'ru', label: 'Russian', format: 'srt', url: `/stream/${HASH}/1.vtt` },
            ],
          },
        ]);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/playback`)) {
        return makeJsonResponse({ path: `/playlist/${HASH}.m3u?expires=999&sig=SIG`, expires_in_seconds: 43200 });
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/files/0/prebuffer`) && init?.method === 'POST') {
        return makeJsonResponse({
          session_id: 7,
          percent: 40,
          ready: false,
          ready_bytes: 4 * 1024 * 1024,
          target_bytes: 10 * 1024 * 1024,
          download_bytes_per_sec: 2 * 1024 * 1024,
        });
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/files/0/prebuffer/7`)) {
        prebufferPolls += 1;
        return makeJsonResponse({
          session_id: 7,
          percent: 100,
          ready: true,
          ready_bytes: 10 * 1024 * 1024,
          target_bytes: 10 * 1024 * 1024,
          download_bytes_per_sec: 5 * 1024 * 1024,
        });
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}`)) {
        return makeJsonResponse({ peers: 12, known_peers: 40, connected_seeders: 5 });
      }
      return makeJsonResponse({ detail: 'unexpected ' + url }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const mod = loadSeedpipeModule({ enabled: true, token: 'TOK-1', prebuffer: 'auto' });
    const handled = await mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, { sourceId: 'src1' });

    expect(handled).toBe(true);
    expect(prebufferPolls).toBe(1);
    expect(mod.openPlayback).toHaveBeenCalledTimes(1);
    const [items, index, sourceId, sourceName] = mod.openPlayback.mock.calls[0];
    expect(index).toBe(0);
    expect(sourceId).toBe('src1');
    expect(sourceName).toBe('Seedpipe');
    expect(items[0].url).toBe(`http://127.0.0.1:7373/stream/${HASH}/0/Movie.mkv?expires=999&sig=SIG`);
    expect(items[0].subtitles).toEqual([
      {
        label: 'Russian',
        lang: 'ru',
        url: `http://127.0.0.1:7373/stream/${HASH}/1.vtt?expires=999&sig=SIG`,
        format: 'vtt',
      },
    ]);
    expect(mod.preparing.mock.calls[mod.preparing.mock.calls.length - 1]?.[0]).toBeNull();
  });

  it('opens multi-file torrent via openItems and replays episode with fresh signed URL', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/healthz')) return new Response('ok', { status: 200 });
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      if (url.endsWith('/api/v1/torrents') && init?.method === 'POST') {
        return makeJsonResponse({ info_hash: HASH, name: 'Show S01' }, 200);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/files`)) {
        return makeJsonResponse([
          { index: 1, path: ['Show', 'Show.S01E02.mkv'], bytes: 500_000_000, stream: `/stream/${HASH}/1`, watched: false },
          { index: 0, path: ['Show', 'Show.S01E01.mkv'], bytes: 500_000_000, stream: `/stream/${HASH}/0`, watched: false },
        ]);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/playback`)) {
        return makeJsonResponse({ path: `/playlist/${HASH}.m3u?expires=1&sig=FRESH`, expires_in_seconds: 43200 });
      }
      return makeJsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const mod = loadSeedpipeModule({ enabled: true, prebuffer: 'off' });
    await mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, { sourceId: 'cat' });

    expect(mod.openItems).toHaveBeenCalledTimes(1);
    const [listTitle, listItems] = mod.openItems.mock.calls[0];
    expect(listTitle).toBe('Show S01');
    expect(listItems.map((i: { name: string }) => i.name)).toEqual(['Show.S01E01.mkv', 'Show.S01E02.mkv']);

    // Replay E02 from History/openItems with an expired query.
    await mod.urlHandler.open(
      `http://127.0.0.1:7373/stream/${HASH}/1/Show.S01E02.mkv?expires=0&sig=OLD`,
      { sourceId: 'cat' },
    );
    expect(mod.openPlayback).toHaveBeenCalledTimes(1);
    const [queue, idx] = mod.openPlayback.mock.calls[0];
    expect(idx).toBe(1);
    expect(queue[1].url).toContain('sig=FRESH');
  });

  it('retries 503 during metadata fetch and deletes add job when aborted', async () => {
    vi.useFakeTimers();
    let deleteCalled = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/healthz')) return new Response('ok', { status: 200 });
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      if (url.endsWith(`/api/v1/adds/${HASH}`) && init?.method === 'DELETE') {
        deleteCalled = true;
        return new Response(null, { status: 204 });
      }
      if (url.endsWith('/api/v1/torrents') && init?.method === 'POST') {
        return makeJsonResponse(
          { type: 'torrent-unavailable', detail: 'resolving' },
          503,
          { 'Retry-After': '5', Location: `/api/v1/adds/${HASH}` },
        );
      }
      return makeJsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const mod = loadSeedpipeModule({ enabled: true, prebuffer: 'off' });
    let cancelFn: (() => void) | null = null;
    mod.preparing.mockImplementation((_info, opts?: { onCancel?: () => void }) => {
      if (opts?.onCancel) cancelFn = opts.onCancel;
    });

    const pending = mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, { sourceId: 's' });
    await vi.advanceTimersByTimeAsync(100);
    expect(cancelFn).toBeTypeOf('function');
    cancelFn!();
    await vi.advanceTimersByTimeAsync(100);
    const handled = await pending;

    expect(handled).toBe(true);
    expect(deleteCalled).toBe(true);
    expect(mod.confirm).not.toHaveBeenCalled();
  });

  it('completes TV access request flow and stores granted token', async () => {
    vi.useFakeTimers();
    let claimCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/healthz')) return new Response('ok', { status: 200 });
      if (url.endsWith('/api/v1/status')) {
        const auth = init?.headers && (init.headers as Record<string, string>).Authorization;
        if (auth === 'Bearer GRANTED-TOKEN') return makeJsonResponse({ version: '1.8.0' });
        return makeJsonResponse({ type: 'unauthorized' }, 401);
      }
      if (url.endsWith('/api/v1/access/ask')) {
        return makeJsonResponse({ secret: 'SEC-1', code: '42', expires_in_secs: 60 }, 201);
      }
      if (url.endsWith('/api/v1/access/claim')) {
        claimCount += 1;
        if (claimCount === 1) return makeJsonResponse({ status: 'pending' });
        return makeJsonResponse({ status: 'allowed', token: 'GRANTED-TOKEN' });
      }
      return makeJsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const mod = loadSeedpipeModule(
      { enabled: false },
      { serviceStart: vi.fn(async () => ({ port: 18080, token: 't', ips: ['192.168.1.98'] })) },
    );
    expect(mod.menus.some((m) => m.id === 'seedpipe-connect')).toBe(false);
    const keys = mod.settingsSection.settings.map((s) => s.key);
    const urlIdx = keys.indexOf('url');
    const connectIdx = keys.indexOf('connect');
    expect(urlIdx).toBeGreaterThanOrEqual(0);
    expect(connectIdx).toBe(urlIdx + 1);
    const connectSetting = mod.settingsSection.settings[connectIdx];
    expect(connectSetting.type).toBe('action');
    connectSetting.onAction?.();
    await vi.advanceTimersByTimeAsync(5000);

    expect(mod.openQrDialog).toHaveBeenCalledTimes(1);
    const qrOpts = (mod.openQrDialog.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(qrOpts.code).toBe('42');
    expect(qrOpts.qrUrl).toBe('http://192.168.1.98:7373/ui');
    expect(String(qrOpts.text)).toContain('192.168.1.98:7373/ui');
    expect(String(qrOpts.text)).toContain('sergPlayer');
    expect(mod.settingsMap.get('token')).toBe('GRANTED-TOKEN');
    expect(mod.settingsMap.get('enabled')).toBe(true);
    expect(mod.settingsMap.get('status')).toBe('Готов (v1.8.0)');
    expect(mod.toast).toHaveBeenCalledWith('Seedpipe успешно подключён', 'success', 3200);
  });

  it('auto-enables Seedpipe when connect finds server already accessible', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/healthz')) return new Response('ok', { status: 200 });
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      return makeJsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const mod = loadSeedpipeModule({ enabled: false });
    const connectSetting = mod.settingsSection.settings.find((s) => s.key === 'connect')!;
    await connectSetting.onAction?.();

    expect(mod.settingsMap.get('enabled')).toBe(true);
    expect(mod.settingsMap.get('status')).toBe('Готов (v1.8.0)');
    expect(mod.toast).toHaveBeenCalledWith('Seedpipe уже подключён (v1.8.0)', 'success', 2600);
  });

  it('parses TorrentStatus in infoProvider', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(`/api/v1/torrents/${HASH}/status`)) {
        return makeJsonResponse({
          name: 'Movie 4K',
          peers: { connected: 8, known: 35, seeders: 4 },
          transfer: { download_bytes_per_sec: 3 * 1024 * 1024 },
          cache: { reserved_bytes: 12 * 1024 * 1024, cap_bytes: 32 * 1024 * 1024 },
          streams: [{ file_index: 0, buffer_ready_bytes: 6 * 1024 * 1024, target_window_bytes: 12 * 1024 * 1024 }],
        });
      }
      return new Response('ok', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const mod = loadSeedpipeModule({ enabled: true });
    const streamUrl = `http://192.168.1.98:7373/stream/${HASH}/0/Movie.mkv`;
    expect(mod.infoProvider.test(streamUrl)).toBe(true);
    const info = await mod.infoProvider.getInfo(streamUrl);
    expect(info).not.toBeNull();
    expect(info?.title).toBe('Movie 4K');
    expect(info?.progress).toBeCloseTo(0.5, 4);
    expect(info?.detail).toContain('50%');
    expect(info?.detail).toContain('12/32');
    expect(info?.status).toContain('8');
    expect(info?.status).toContain('35');
    expect(info?.status).toContain('4');
  });

  it('recognizes Seedpipe stream URLs in core probe and MSE helpers', () => {
    const plain = `http://192.168.1.98:7373/stream/${HASH}/0/Film.mkv`;
    const signed = `http://127.0.0.1:7373/stream/${HASH}/2?expires=123&sig=abc`;
    expect(isSeedpipeStreamUrl(plain)).toBe(true);
    expect(isSeedpipeStreamUrl(signed)).toBe(true);
    expect(isSeedpipeStreamUrl('http://127.0.0.1:18090/torrent/stream/Movie.mkv')).toBe(false);
    expect(isProbeableTorrentUrl(plain)).toBe(true);
    expect(isMseStreamableUrl(plain)).toBe(true);
    expect(isMseStreamableUrl(signed)).toBe(true);
  });

  it('auto-wakes io.seedpipe.webos when local server is down, returns to self, and opens playback', async () => {
    vi.useFakeTimers();
    let healthChecks = 0;
    const launchApp = vi.fn(async () => true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/healthz')) {
        healthChecks += 1;
        // Down on initial checks, healthy once launched and polled once.
        if (healthChecks <= 2) throw new TypeError('Failed to fetch');
        return new Response('ok', { status: 200 });
      }
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      if (url.endsWith('/api/v1/torrents') && init?.method === 'POST') {
        return makeJsonResponse({ info_hash: HASH, name: 'Woken Film' }, 201);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/files`)) {
        return makeJsonResponse([
          { index: 0, path: ['Woken Film.mkv'], bytes: 900_000_000, stream: `/stream/${HASH}/0`, watched: false },
        ]);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/playback`)) {
        return makeJsonResponse({ path: `/playlist/${HASH}.m3u?expires=1&sig=OK`, expires_in_seconds: 43200 });
      }
      return makeJsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const mod = loadSeedpipeModule({ enabled: true, autoStart: true, prebuffer: 'off' }, { launchApp });
    const pending = mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, { sourceId: 's', hasFallback: true });
    await vi.advanceTimersByTimeAsync(2000);
    const handled = await pending;

    expect(handled).toBe(true);
    expect(launchApp).toHaveBeenCalledWith('io.seedpipe.webos');
    expect(launchApp).toHaveBeenCalledWith('com.serg4.player');
    expect(mod.openPlayback).toHaveBeenCalledTimes(1);
  });

  it('handles manual Start menu action for both already-running and cold-start cases', async () => {
    vi.useFakeTimers();
    let healthy = true;
    const launchApp = vi.fn(async (appId: string) => {
      if (appId === 'io.seedpipe.webos') healthy = true;
      return true;
    });
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/healthz')) {
        if (!healthy) throw new TypeError('down');
        return new Response('ok', { status: 200 });
      }
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      return makeJsonResponse({}, 404);
    }));

    const mod = loadSeedpipeModule({ enabled: true }, { launchApp });
    const startMenu = mod.menus.find((m) => m.id === 'seedpipe-start')!;
    expect(startMenu).toBeDefined();

    // Case 1: already running.
    startMenu.onActivate();
    await vi.advanceTimersByTimeAsync(200);
    expect(mod.toast).toHaveBeenCalledWith('Seedpipe уже запущен', 'info', 2500);
    expect(launchApp).not.toHaveBeenCalled();

    // Case 2: stopped → launch and return.
    healthy = false;
    startMenu.onActivate();
    await vi.advanceTimersByTimeAsync(1500);
    expect(launchApp).toHaveBeenCalledWith('io.seedpipe.webos');
    expect(launchApp).toHaveBeenCalledWith('com.serg4.player');
    expect(mod.toast).toHaveBeenCalledWith('Seedpipe запущен', 'success', 2600);
  });

  it('returns false for fallback when unreachable and hasFallback=true, or shows error when no fallback', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }));
    const launchApp = vi.fn(async () => false);
    const mod = loadSeedpipeModule({ enabled: true, autoStart: true }, { launchApp });

    const withFallback = await mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, {
      sourceId: 's',
      hasFallback: true,
    });
    expect(withFallback).toBe(false);
    expect(mod.toast).toHaveBeenCalledWith('Seedpipe недоступен — переключение на следующий движок', 'info', 2500);
    expect(mod.confirm).not.toHaveBeenCalled();

    const withoutFallback = await mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, {
      sourceId: 's',
      hasFallback: false,
    });
    expect(withoutFallback).toBe(true);
    expect(mod.confirm).toHaveBeenCalledTimes(1);
  });

  it('auto-wakes io.seedpipe.webos when configured url matches the TV own LAN IP', async () => {
    vi.useFakeTimers();
    let healthChecks = 0;
    const launchApp = vi.fn(async () => true);
    const serviceStart = vi.fn(async () => ({ port: 18090, token: 't', ips: ['192.168.1.98'] }));
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/healthz')) {
        healthChecks += 1;
        if (healthChecks <= 2) throw new TypeError('Failed to fetch');
        return new Response('ok', { status: 200 });
      }
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      if (url.endsWith('/api/v1/torrents') && init?.method === 'POST') {
        return makeJsonResponse({ info_hash: HASH, name: 'LAN Local Film' }, 201);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/files`)) {
        return makeJsonResponse([
          { index: 0, path: ['LAN.mkv'], bytes: 900_000_000, stream: `/stream/${HASH}/0`, watched: false },
        ]);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/playback`)) {
        return makeJsonResponse({ path: `/playlist/${HASH}.m3u?expires=1&sig=OK`, expires_in_seconds: 43200 });
      }
      return makeJsonResponse({}, 404);
    }));

    const mod = loadSeedpipeModule(
      { enabled: true, autoStart: true, prebuffer: 'off', url: 'http://192.168.1.98:7373' },
      { launchApp, serviceStart },
    );
    const pending = mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, { sourceId: 's', hasFallback: true });
    await vi.advanceTimersByTimeAsync(2000);
    const handled = await pending;

    expect(handled).toBe(true);
    expect(serviceStart).toHaveBeenCalledTimes(1);
    expect(launchApp).toHaveBeenCalledWith('io.seedpipe.webos');
    expect(launchApp).toHaveBeenCalledWith('com.serg4.player');
    expect(mod.openPlayback).toHaveBeenCalledTimes(1);
  });

  it('prefers background service wakeCompanionApp and opens playback immediately when ready', async () => {
    let serverUp = false;
    const wakeCompanionApp = vi.fn(async () => {
      serverUp = true;
      return { ready: true, launched: true };
    });
    const launchApp = vi.fn(async () => false);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/healthz')) {
        if (!serverUp) throw new TypeError('Failed to fetch');
        return new Response('ok', { status: 200 });
      }
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      if (url.endsWith('/api/v1/torrents') && init?.method === 'POST') {
        return makeJsonResponse({ info_hash: HASH, name: 'Background Woken' }, 201);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/files`)) {
        return makeJsonResponse([
          { index: 0, path: ['Woken.mkv'], bytes: 900_000_000, stream: `/stream/${HASH}/0`, watched: false },
        ]);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/playback`)) {
        return makeJsonResponse({ path: `/playlist/${HASH}.m3u?expires=1&sig=OK`, expires_in_seconds: 43200 });
      }
      return makeJsonResponse({}, 404);
    }));

    const mod = loadSeedpipeModule({ enabled: true, autoStart: true, prebuffer: 'off' }, { wakeCompanionApp, launchApp });
    const handled = await mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, { sourceId: 's', hasFallback: true });

    expect(handled).toBe(true);
    expect(wakeCompanionApp).toHaveBeenCalledWith({
      appId: 'io.seedpipe.webos',
      returnAppId: 'com.serg4.player',
      port: 7373,
      path: '/healthz',
      timeoutMs: 15000,
    });
    expect(launchApp).not.toHaveBeenCalled();
    expect(mod.openPlayback).toHaveBeenCalledTimes(1);
    expect(mod.confirm).not.toHaveBeenCalled();
  });

  it('recovers via final post-resume probe when fallback polling hits deadline while suspended', async () => {
    vi.useFakeTimers();
    let healthChecks = 0;
    const launchApp = vi.fn(async () => true);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/healthz')) {
        healthChecks += 1;
        // Fail throughout the entire polling window; succeed only on the final probe after exit.
        if (healthChecks <= 31) throw new TypeError('suspended');
        return new Response('ok', { status: 200 });
      }
      if (url.endsWith('/api/v1/status')) return makeJsonResponse({ version: '1.8.0' });
      if (url.endsWith('/api/v1/torrents') && init?.method === 'POST') {
        return makeJsonResponse({ info_hash: HASH, name: 'Resumed Film' }, 201);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/files`)) {
        return makeJsonResponse([
          { index: 0, path: ['Resumed.mkv'], bytes: 900_000_000, stream: `/stream/${HASH}/0`, watched: false },
        ]);
      }
      if (url.endsWith(`/api/v1/torrents/${HASH}/playback`)) {
        return makeJsonResponse({ path: `/playlist/${HASH}.m3u?expires=1&sig=OK`, expires_in_seconds: 43200 });
      }
      return makeJsonResponse({}, 404);
    }));

    const mod = loadSeedpipeModule({ enabled: true, autoStart: true, prebuffer: 'off' }, { launchApp });
    const pending = mod.urlHandler.open(`magnet:?xt=urn:btih:${HASH}`, { sourceId: 's', hasFallback: false });
    await vi.advanceTimersByTimeAsync(16500);
    const handled = await pending;

    expect(handled).toBe(true);
    expect(mod.openPlayback).toHaveBeenCalledTimes(1);
    expect(mod.confirm).not.toHaveBeenCalled();
  });
});
