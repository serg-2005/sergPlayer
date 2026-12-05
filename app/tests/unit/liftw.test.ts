/**
 * The Lift parser lives in an external module (modules/liftw) running on the
 * external page engine (modules/page-engine). These tests drive both through
 * the module system exactly like the app does (see torrserve-module.test.ts
 * for the shared pattern: zip → installModuleZip → loader test hook).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { loadSourceContent } from '../../src/data/source-loader';
import { createHostDeps } from '../../src/modules/deps';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { engines, parserForUrl } from '../../src/modules/registry';
import type { EnginePageContext } from '../../src/modules/types';

const ENGINE_ID = 'sp.engine.page';
const MODULE_ID = 'sp.parser.liftw';
const MODULES_ROOT = join(process.cwd(), '..', 'modules');

function buildModuleZip(id: string): Uint8Array {
  const dir = join(MODULES_ROOT, id);
  return zipSync(
    {
      'manifest.json': new Uint8Array(readFileSync(join(dir, 'manifest.json'))),
      'main.js': new Uint8Array(readFileSync(join(dir, 'main.js'))),
    },
    { level: 6 },
  );
}

const CATALOG = [
  {
    id: 94190,
    type: 3,
    name: 'Айда!',
    origin_name: '',
    poster: 'https://img.test/aida.jpg',
    year: 2026,
    serial_status: '1 сезон 4 серия',
    quality: 'FHD',
    kp_rating: 7.1,
    imdb_rating: null,
  },
  {
    id: 91271,
    type: 1,
    name: 'Сердце зверя',
    poster: 'https://img.test/heart.jpg',
    year: 2026,
    quality: '4K',
    kp_rating: null,
    imdb_rating: 6.8,
  },
];

const SERIAL_INFO = {
  id: 94190,
  name: 'Айда!',
  poster: 'https://img.test/aida.jpg',
  type: 3,
  serial_status: '1 сезон 4 серия',
  iframe_uri: 'https://embed.test/movie/94190',
  info: {
    name: 'Айда!',
    description: 'Криминальная драма.',
    year: '2026',
    time: '52 мин',
    genre: ['криминал', 'драма'],
    country: ['Россия'],
  },
};

const SERIAL_HTML = `<html><script>
makePlayer({
  playlist: {
    open: false,
    seasons: [{"season":1,"blocked":false,"episodes":[
      {"episode":"1","hls":"https://cdn.test/1/master.m3u8?ha=1&hc=2","duration":3338,"audio":{"names":["Рус. Оригинальный","Eng. Original"],"order":[0,1]}},
      {"episode":"2","hls":"https://cdn.test/2/master.m3u8?ha=1&hc=2","blocked":true}
    ]},{"season":2,"blocked":false,"episodes":[
      {"episode":"1","hls":"https://cdn.test/3/master.m3u8?ha=1&hc=2","duration":3000}
    ]}]
  }
});
</script></html>`;

const FILM_INFO = {
  id: 91271,
  name: 'Сердце зверя',
  poster: 'https://img.test/heart.jpg',
  iframe_uri: 'https://embed.test/movie/91271',
  info: { name: 'Сердце зверя', description: 'Фильм о выживании.', year: '2026', genre: ['боевик'] },
};

const FILM_HTML = `<html><script>
makePlayer({ source: { hls: "https://cdn.test/film/master.m3u8?ha=1&hc=2", audio: {"names":["Дубляж","Оригинал"],"order":[0,1]} }, playlist: { open: false } });
</script></html>`;

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function htmlResponse(value: string): Response {
  return new Response(value, { status: 200, headers: { 'content-type': 'text/html' } });
}

function installFetch(serial = true): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/list/categories')) return jsonResponse(CATALOG);
    if (url.includes('/info/94190')) return jsonResponse(SERIAL_INFO);
    if (url.includes('/info/91271')) return jsonResponse(FILM_INFO);
    if (url.includes('embed.test/movie/94190')) return htmlResponse(SERIAL_HTML);
    if (url.includes('embed.test/movie/91271')) return htmlResponse(serial ? FILM_HTML : '<html></html>');
    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function loadPage(url: string, titleHint?: string) {
  const engine = engines.value.find((entry) => entry.id === 'page');
  expect(engine, 'page engine must be installed').toBeDefined();
  const ctx: EnginePageContext = { sourceId: '', url, titleHint };
  return engine!.loadPage!(ctx);
}

beforeAll(async () => {
  await uninstallModule(MODULE_ID);
  await uninstallModule(ENGINE_ID);
  expect((await installModuleZip(buildModuleZip('page-engine'), createHostDeps())).ok).toBe(true);
  expect((await installModuleZip(buildModuleZip('liftw'), createHostDeps())).ok).toBe(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Lift parser module', () => {
  it('recognises site and internal URLs through the module registry', () => {
    expect(parserForUrl('https://liftw.ws/reco.html')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://www.liftw.ws/')?.id).toBe(MODULE_ID);
    expect(parserForUrl('liftw://title/94190')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://liftw.ws.example.com/')).toBeUndefined();
    expect(parserForUrl('https://example.com/')).toBeUndefined();
  });

  it('opens the site as a list of catalog sections', async () => {
    installFetch();
    const page = await loadPage('https://liftw.ws/reco.html');
    expect(page.title).toBe('Lift: каталог');
    expect(page.items.map((item) => item.name)).toEqual([
      'Фильмы',
      'Сериалы',
      'Мультфильмы',
      'Мультсериалы',
      'ТВ-шоу',
      'Аниме-фильмы',
      'Аниме-сериалы',
    ]);
    expect(page.items[0]).toMatchObject({
      id: 'liftw:category:films',
      kind: 'page',
      url: 'liftw://catalog?category=films&page=1',
    });
  });

  it('maps a category with posters, descriptions and pagination', async () => {
    installFetch();
    const page = await loadPage('liftw://catalog?category=films&page=1');
    expect(page.title).toBe('Lift: Фильмы');
    expect(page.items).toHaveLength(2);
    expect(page.groups).toEqual(['Фильмы']);
    expect(page.items[0]).toMatchObject({
      id: 'liftw:94190',
      name: 'Айда!',
      kind: 'page',
      group: 'Фильмы',
      logo: 'https://img.test/aida.jpg',
    });
    expect(page.items[0].url).toBe('liftw://title/94190');
    expect(page.items[0].description).toContain('КП 7.1');
    expect(page.nextPageUrl).toBeUndefined();
  });

  it('offers the next page when a full page arrives', async () => {
    const cards = Array.from({ length: 40 }, (_, index) => ({
      ...CATALOG[0],
      id: 1000 + index,
      name: `Сериал ${index + 1}`,
    }));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(cards)),
    );
    const page = await loadPage('liftw://catalog?category=films&page=2');
    expect(page.items).toHaveLength(40);
    expect(page.nextPageUrl).toBe('liftw://catalog?category=films&page=3&sort=popular');
    const [input] = (vi.mocked(fetch).mock.calls[0] || []) as [RequestInfo | URL];
    expect(String(input)).toContain('page=2');
    expect(String(input)).toContain('limit=40');
  });

  it('exposes the site sort options and passes the selected order to the API', async () => {
    const fetchMock = installFetch();
    const page = await loadPage('liftw://catalog?category=films&page=1&sort=kp');
    expect(page.sort).toBe('kp');
    expect(page.sortParam).toBe('sort');
    expect(page.sorts?.map((entry) => entry.value)).toEqual(['popular', 'release', 'kp', 'imdb']);
    const request = String((fetchMock.mock.calls[0] || [])[0]);
    expect(request).toContain('sort=kp');

    const fallback = await loadPage('liftw://catalog?category=films&page=1&sort=bad');
    expect(fallback.sort).toBe('popular');
  });

  it('opens a serial and exposes available episodes', async () => {
    installFetch();
    const page = await loadPage('liftw://title/94190');
    expect(page.title).toContain('Айда!');
    expect(page.groups).toEqual(['Сезон 1', 'Сезон 2']);
    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({
      name: 'Айда! · S01E01',
      kind: 'movie',
      group: 'Сезон 1',
      duration: 3338,
      forceHlsjs: true,
    });
    expect(page.items[0].url).toBe('https://cdn.test/1/master.m3u8?ha=1&hc=2');
    expect(page.items[0].description).toContain('Криминальная драма.');
    expect(page.items[0].audioNames).toEqual(['Рус. Оригинальный', 'Eng. Original']);
    expect(page.items[1].url).toBe('https://cdn.test/3/master.m3u8?ha=1&hc=2');
  });

  it('opens a film as a single playable item', async () => {
    installFetch();
    const page = await loadPage('liftw://title/91271');
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ name: 'Сердце зверя', kind: 'movie', forceHlsjs: true });
    expect(page.items[0].audioNames).toEqual(['Дубляж', 'Оригинал']);
    expect(page.items[0].url).toBe('https://cdn.test/film/master.m3u8?ha=1&hc=2');
    expect(page.items[0].description).toContain('Фильм о выживании.');
  });

  it('reports a missing stream clearly', async () => {
    installFetch(false);
    await expect(loadPage('liftw://title/91271')).rejects.toThrow(/HLS/);
  });

  it('loads a Lift source without trying to parse the HTML shell', async () => {
    const fetchMock = installFetch();
    const playlist = await loadSourceContent('src', 'https://liftw.ws/reco.html', 'auto');
    expect(playlist.type).toBe('json');
    expect(playlist.items).toHaveLength(7);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is used by the universal source loader', async () => {
    installFetch();
    const playlist = await loadSourceContent('src', 'https://liftw.ws/reco.html', 'auto');
    expect(playlist.items[0].name).toBe('Фильмы');
    expect(playlist.type).toBe('json');
  });
});
