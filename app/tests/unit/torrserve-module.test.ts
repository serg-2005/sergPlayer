/**
 * TorrServe lives in an external module (modules/torrserve) — these tests
 * drive it through the module system exactly like the app does: the directory
 * is zipped with fflate, installed via installModuleZip, and the module code
 * runs through the loader's test hook (`window.__spTestExec`, installed in
 * tests/setup.ts because jsdom cannot execute blob: scripts).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { loadSourceContent } from '../../src/data/source-loader';
import { stripUrlCredentials } from '../../src/core/utils';
import { createHostDeps } from '../../src/modules/deps';
import { createHostApi, hydrateModuleSettings, type HostApiDeps } from '../../src/modules/host-api';
import { installModuleZip, setModuleEnabled, uninstallModule } from '../../src/modules/installer';
import {
  engines,
  handlerForUrl,
  infoProviders,
  providerForUrl,
  urlHandlers,
} from '../../src/modules/registry';
import type { MediaItem } from '../../src/data/models';

const MODULE_ID = 'sp.torrserve';
const MODULE_DIR = join(process.cwd(), '..', 'modules', 'torrserve');

function buildTorrserveZip(): Uint8Array {
  // fflate's zipSync checks `instanceof Uint8Array`; in the jsdom environment
  // `strToU8` and Node Buffers come from foreign realms and fail that check,
  // so the files are copied into the environment's own Uint8Array.
  const files: Record<string, Uint8Array> = {
    'manifest.json': new Uint8Array(readFileSync(join(MODULE_DIR, 'manifest.json'))),
    'main.js': new Uint8Array(readFileSync(join(MODULE_DIR, 'main.js'))),
  };
  return zipSync(files, { level: 6 });
}

const M3U_FIXTURE = '#EXTM3U\n#EXTINF:-1 group-title="TorrServe",File A\nhttp://127.0.0.1:8090/file/1.mp4';
const JSON_FIXTURE = JSON.stringify({
  Name: 'Mock torrent',
  FileStats: [
    { Id: 1, Path: 'Movie One.mkv', Length: 734003200 },
    { Id: 2, Path: 'Movie Two.mp4', Length: 104857600 },
  ],
});
const PLAY_URL = 'http://192.168.1.82:8090/stream/Film.mkv?link=magnet%3Aabc&index=2&play';
const STAT_FIXTURE = JSON.stringify({
  title: 'Film.mkv',
  hash: 'dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c',
  stat: 3,
  stat_string: 'Torrent working',
  torrent_size: 1_000_000,
  total_peers: 506,
  active_peers: 3,
  connected_seeders: 2,
  bytes_read: 100_000,
  file_stats: [
    { id: 1, path: 'Film.en.srt', length: 140 },
    { id: 2, path: 'Film.mkv', length: 1_000_000 },
  ],
});

function textResponse(body: string, status = 200, contentType = 'text/plain'): Response {
  return new Response(body, { status, headers: { 'content-type': contentType } });
}

/** Default fetch stub: /echo answers, playlists.m3u returns the M3U fixture. */
function stubFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (/\/echo$/i.test(url)) return textResponse('MatriX.135');
      if (/\/stream\/playlists\.m3u/i.test(url)) return textResponse(M3U_FIXTURE, 200, 'audio/x-mpegurl');
      return textResponse('', 404);
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TorrServe module installation', () => {
  it('installs from a zip, registers the engine and resolves a magnet source', async () => {
    await uninstallModule(MODULE_ID);
    stubFetch();
    const res = await installModuleZip(buildTorrserveZip(), createHostDeps());
    expect(res.ok).toBe(true);

    const engine = engines.value.find((entry) => entry.id === 'torrserve');
    expect(engine).toBeDefined();
    expect(engine?.meta?.sourceType).toBe('torrserve');
    expect(engine?.meta?.validateUrl?.('')).toBeTruthy();
    expect(engine?.meta?.validateUrl?.('magnet:?xt=urn:btih:abc')).toBeNull();

    const playlist = await loadSourceContent('src', 'magnet:?xt=urn:btih:abc', 'auto', { text: M3U_FIXTURE });
    expect(playlist.type).toBe('torrserve');
    expect(playlist.items).toHaveLength(1);
    expect(playlist.items[0].name).toBe('File A');
  });

  it('parses a TorrServe JSON file list through the engine', async () => {
    stubFetch();
    const playlist = await loadSourceContent('src', 'http://127.0.0.1:8090/stream/play?link=abc', 'torrserve', {
      text: JSON_FIXTURE,
    });
    expect(playlist.items).toHaveLength(2);
    expect(playlist.items[0]).toMatchObject({
      name: 'Movie One.mkv',
      kind: 'movie',
      url: 'http://127.0.0.1:8090/stream/Movie%20One.mkv?link=abc&index=1&play',
    });
    expect(playlist.items[0].altUrls?.[0]).toBe('http://127.0.0.1:8090/stream/play?link=abc&file=1');
    expect(playlist.items[0].description).toContain('МБ');
  });

  it('honours the module enabled setting', async () => {
    stubFetch();
    const api = createHostApi(MODULE_ID, createHostDeps());
    await hydrateModuleSettings(MODULE_ID);
    api.settings.set('enabled', false);
    await hydrateModuleSettings(MODULE_ID);
    expect(handlerForUrl('magnet:?xt=urn:btih:abc')).toBeUndefined();
    await expect(
      loadSourceContent('src', 'magnet:?xt=urn:btih:abc', 'torrserve', { text: M3U_FIXTURE }),
    ).rejects.toThrow(/TorrServe/);
    api.settings.set('enabled', true);
    await hydrateModuleSettings(MODULE_ID);
    expect(handlerForUrl('magnet:?xt=urn:btih:abc')).toBeDefined();
  });
});

describe('TorrServe URL handler', () => {
  async function installWithMockPlayer() {
    await uninstallModule(MODULE_ID);
    const opened: { items: MediaItem[]; index: number; sourceId: string; sourceName: string }[] = [];
    const base = createHostDeps();
    const deps: HostApiDeps = {
      ...base,
      openPlayer: (items, index, sourceId, sourceName) => {
        opened.push({ items, index, sourceId, sourceName });
      },
    };
    const res = await installModuleZip(buildTorrserveZip(), deps);
    expect(res.ok).toBe(true);
    return { deps, opened };
  }

  it('intercepts a magnet and opens the only file', async () => {
    stubFetch();
    const { opened } = await installWithMockPlayer();
    const handler = handlerForUrl('magnet:?xt=urn:btih:abc');
    expect(handler).toBeDefined();
    const handled = await handler!.open('magnet:?xt=urn:btih:abc', { sourceId: 'src1', sourceName: 'Src' });
    expect(handled).toBe(true);
    expect(opened).toHaveLength(1);
    expect(opened[0].items[0].name).toBe('File A');
    expect(opened[0].sourceId).toBe('src1');
    expect(opened[0].sourceName).toBe('TorrServe');
  });

  it('shows a picker for multi-file torrents and plays the chosen file', async () => {
    stubFetch();
    await uninstallModule(MODULE_ID);
    const opened: { items: MediaItem[]; index: number }[] = [];
    const selectCalls: { title: string; options: { value: string; label: string }[] }[] = [];
    const base = createHostDeps();
    const deps: HostApiDeps = {
      ...base,
      openPlayer: (items, index) => {
        opened.push({ items, index });
      },
      ui: {
        ...base.ui,
        select: async <T extends string>(
          title: string,
          options: { value: T; label: string }[],
        ): Promise<T | null> => {
          selectCalls.push({ title, options: options as { value: string; label: string }[] });
          return options[1]?.value ?? null;
        },
      },
    };
    // The JSON list comes from the network in the handler flow; serve it for the first variant.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (/\/echo$/i.test(url)) return textResponse('MatriX.135');
        return textResponse(JSON_FIXTURE, 200, 'application/json');
      }),
    );
    const res = await installModuleZip(buildTorrserveZip(), deps);
    expect(res.ok).toBe(true);

    const handler = handlerForUrl('magnet:?xt=urn:btih:abc');
    const handled = await handler!.open('magnet:?xt=urn:btih:abc', { sourceId: 'src1', sourceName: 'Src' });
    expect(handled).toBe(true);
    expect(selectCalls[0].title).toBe('Mock torrent');
    expect(selectCalls[0].options.map((option) => option.label)).toEqual(['Movie One.mkv', 'Movie Two.mp4']);
    expect(opened).toHaveLength(1);
    expect(opened[0].index).toBe(1);
    expect(opened[0].items[1].name).toBe('Movie Two.mp4');
  });

  it('leaves non-torrent URLs alone', async () => {
    await installWithMockPlayer();
    expect(handlerForUrl('https://host/movie.mp4')).toBeUndefined();
  });
});

describe('TorrServe module lifecycle', () => {
  it('disabling removes the engine and handlers, enabling restores them', async () => {
    await installModuleZip(buildTorrserveZip(), createHostDeps());
    expect(engines.value.some((entry) => entry.id === 'torrserve')).toBe(true);
    expect(urlHandlers.value.some((entry) => entry.id === 'torrent')).toBe(true);
    expect(infoProviders.value.some((entry) => entry.id === 'torrserve')).toBe(true);

    await setModuleEnabled(MODULE_ID, false, createHostDeps());
    expect(engines.value.some((entry) => entry.id === 'torrserve')).toBe(false);
    expect(handlerForUrl('magnet:?xt=urn:btih:abc')).toBeUndefined();
    expect(providerForUrl(PLAY_URL)).toBeUndefined();

    await setModuleEnabled(MODULE_ID, true, createHostDeps());
    expect(engines.value.some((entry) => entry.id === 'torrserve')).toBe(true);
    expect(handlerForUrl('magnet:?xt=urn:btih:abc')).toBeDefined();
    expect(providerForUrl(PLAY_URL)).toBeDefined();
  });
});

describe('TorrServe info provider', () => {
  it('builds the buffering overlay data from a MatriX stat and /cache', async () => {
    stubFetch();
    await installModuleZip(buildTorrserveZip(), createHostDeps());
    const provider = providerForUrl(PLAY_URL);
    expect(provider).toBeDefined();
    expect(provider?.intervalMs).toBe(1200);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === 'POST' && /\/cache$/i.test(url)) {
          return textResponse(JSON.stringify({ Capacity: 67_108_864, Filled: 36_909_875 }), 200, 'application/json');
        }
        if (/&stat/i.test(url) || /\?stat/i.test(url)) return textResponse(STAT_FIXTURE, 200, 'application/json');
        return textResponse('', 404);
      }),
    );

    const info = await provider!.getInfo(PLAY_URL, new AbortController().signal);
    expect(info).not.toBeNull();
    // 36_909_875 / 67_108_864 ≈ 0.55
    expect(info!.progress).toBeGreaterThan(0.5);
    expect(info!.title).toBe('Film.mkv');
    expect(info!.detail).toContain('Буфер: 35.2 МБ из 64.0 МБ');
    expect(info!.detail).toContain('55%');
    expect(info!.status).toContain('Пиры: 3 из 506 · Сидеры: 2');
  });

  it('returns null when the stat payload is broken (MatriX edge cases)', async () => {
    stubFetch();
    await installModuleZip(buildTorrserveZip(), createHostDeps());
    const provider = providerForUrl(PLAY_URL);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (/&stat/i.test(url) || /\?stat/i.test(url)) return textResponse('{broken', 200, 'application/json');
        return textResponse('', 404);
      }),
    );
    expect(await provider!.getInfo(PLAY_URL, new AbortController().signal)).toBeNull();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (/&stat/i.test(url) || /\?stat/i.test(url)) {
          // MatriX payload without any file_stats — nothing to report.
          return textResponse(JSON.stringify({ stat: 1, total_peers: 3 }), 200, 'application/json');
        }
        return textResponse('', 404);
      }),
    );
    expect(await provider!.getInfo(PLAY_URL, new AbortController().signal)).toBeNull();
  });
});

describe('TorrServe HTTP Basic Auth', () => {
  it('strips embedded credentials into an Authorization header for fetch()', () => {
    const res = stripUrlCredentials('http://torrserver:a1b2c3d4@127.0.0.1:8090/stream/Film.mkv?link=abc&index=1&play');
    expect(res.cleanUrl).toBe('http://127.0.0.1:8090/stream/Film.mkv?link=abc&index=1&play');
    expect(res.authHeader).toBe(`Basic ${btoa('torrserver:a1b2c3d4')}`);

    const plain = stripUrlCredentials('http://127.0.0.1:8090/echo');
    expect(plain.cleanUrl).toBe('http://127.0.0.1:8090/echo');
    expect(plain.authHeader).toBeUndefined();
  });

  it('sends Authorization header for API/stat/cache and embeds credentials in playback URLs', async () => {
    await uninstallModule(MODULE_ID);
    const seenHeaders: { url: string; auth: string | null }[] = [];
    const expectedAuth = `Basic ${btoa('torrserver:deadbeef')}`;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const h = new Headers(init?.headers);
        seenHeaders.push({ url, auth: h.get('authorization') });
        if (/\/echo$/i.test(url)) return textResponse('MatriX.153');
        if (init?.method === 'POST' && /\/cache$/i.test(url)) {
          return textResponse(JSON.stringify({ Capacity: 1000, Filled: 500 }), 200, 'application/json');
        }
        if (/&stat/i.test(url) || /\?stat/i.test(url)) {
          return textResponse(STAT_FIXTURE, 200, 'application/json');
        }
        if (/\/stream\/playlists\.m3u/i.test(url)) {
          return textResponse(
            '#EXTM3U\n#EXTINF:-1,Film.mkv\nhttp://127.0.0.1:8090/stream/Film.mkv?link=magnet%3Aabc&index=2&play',
            200,
            'audio/x-mpegurl',
          );
        }
        return textResponse('', 404);
      }),
    );

    const opened: MediaItem[] = [];
    const base = createHostDeps();
    await installModuleZip(buildTorrserveZip(), {
      ...base,
      openPlayer: (items) => {
        opened.push(...items);
      },
    });
    const api = createHostApi(MODULE_ID, base);
    await hydrateModuleSettings(MODULE_ID);
    api.settings.set('enabled', true);
    api.settings.set('username', 'torrserver');
    api.settings.set('password', 'deadbeef');
    await hydrateModuleSettings(MODULE_ID);

    const handler = handlerForUrl('magnet:?xt=urn:btih:abc');
    const handled = await handler!.open('magnet:?xt=urn:btih:abc', { sourceId: 'src1', sourceName: 'Src' });
    expect(handled).toBe(true);
    expect(opened[0].url).toBe('http://torrserver:deadbeef@127.0.0.1:8090/stream/Film.mkv?link=magnet%3Aabc&index=2&play');

    const provider = providerForUrl(opened[0].url);
    expect(provider).toBeDefined();
    const info = await provider!.getInfo(opened[0].url, new AbortController().signal);
    expect(info).not.toBeNull();

    const echoCall = seenHeaders.find((c) => /\/echo$/i.test(c.url));
    const listCall = seenHeaders.find((c) => /playlists\.m3u/i.test(c.url));
    const statCall = seenHeaders.find((c) => /[?&]stat/i.test(c.url));
    const cacheCall = seenHeaders.find((c) => /\/cache$/i.test(c.url));
    expect(echoCall?.auth).toBe(expectedAuth);
    expect(listCall?.auth).toBe(expectedAuth);
    expect(statCall?.auth).toBe(expectedAuth);
    expect(statCall?.url).not.toContain('deadbeef');
    expect(cacheCall?.auth).toBe(expectedAuth);
    expect(cacheCall?.url).not.toContain('deadbeef');

    // Clean up auth settings so subsequent tests see defaults
    api.settings.set('username', '');
    api.settings.set('password', '');
    await hydrateModuleSettings(MODULE_ID);
  });
});
