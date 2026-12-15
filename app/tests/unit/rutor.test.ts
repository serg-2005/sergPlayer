/**
 * The rutor parser lives in an external module (modules/rutor) running on the
 * external page engine (modules/page-engine). These tests drive both through
 * the module system exactly like the app does: the directories are zipped with
 * fflate, installed via installModuleZip, and the module code runs through the
 * loader's test hook (`window.__spTestExec`, installed in tests/setup.ts
 * because jsdom cannot execute blob: scripts).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { loadSourceContent } from '../../src/data/source-loader';
import { withPageParam } from '../../src/data/portal-service';
import { createHostDeps } from '../../src/modules/deps';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { engines, parserForUrl } from '../../src/modules/registry';
import type { EnginePageContext } from '../../src/modules/types';

const ENGINE_ID = 'sp.engine.page';
const MODULE_ID = 'sp.parser.rutor';
const MODULES_ROOT = join(process.cwd(), '..', 'modules');

/** Zips modules/<id> (the same layout modules/build.mjs uses). */
function buildModuleZip(id: string): Uint8Array {
  // fflate's zipSync checks `instanceof Uint8Array`; in the jsdom environment
  // `strToU8` and Node Buffers come from foreign realms and fail that check,
  // so the files are copied into the environment's own Uint8Array.
  const dir = join(MODULES_ROOT, id);
  return zipSync(
    {
      'manifest.json': new Uint8Array(readFileSync(join(dir, 'manifest.json'))),
      'main.js': new Uint8Array(readFileSync(join(dir, 'main.js'))),
    },
    { level: 6 },
  );
}

const LIST_HTML = `<html><body><table>
  <tr class="gai">
    <td>25 Ноя 26</td>
    <td colspan="2">
      <a class="downgif" href="//d.rutor.info/download/1116188">D</a>
      <a href="magnet:?xt=urn:btih:aaaaaaaa&amp;dn=test">M</a>
      <a href="/torrent/1116188/luchshie-blinchiki">Лучшие блинчики / Best Pancakes (2026) WEB-DLRip</a>
    </td>
    <td align="right">1.36&nbsp;GB</td>
    <td align="center"><span class="green">12</span> <span class="red">3</span></td>
  </tr>
  <tr class="tum">
    <td>24 Ноя 26</td>
    <td colspan="2">
      <a href="/torrent/222222/second-film">Второй фильм (2025) BDRip 1080p</a>
    </td>
    <td align="right">2.10&nbsp;GB</td>
    <td align="center"><span class="green">5</span> <span class="red">1</span></td>
  </tr>
</table>
<p><a href="/browse/1/1/0/0">След. &gt;&gt;</a></p></body></html>`;

const SEARCH_HTML = `<html><body><table>
  <tr class="gai">
    <td>25 Ноя 26</td>
    <td colspan="2"><a href="/torrent/333333/matrica">Матрица / The Matrix (1999) BDRip</a></td>
    <td align="right">1.20&nbsp;GB</td>
    <td align="center"><span class="green">8</span> <span class="red">2</span></td>
  </tr>
</table>
<p><b>Страницы: 1 <a href="/search/1/1/000/0/matrix">2</a></b></p></body></html>`;

const TORRENT_HTML = `<html><head><title>rutor.info :: Тестовый фильм</title></head><body>
  <h1>Тестовый фильм / Test Film (2026) WEB-DL 1080p</h1>
  <div id="download">
    <a href="magnet:?xt=urn:btih:bbbbbbbb&amp;dn=test&amp;tr=udp://opentor.net:6969">magnet</a>
    <a href="//d.rutor.info/download/1116188">download</a>
  </div>
  <table id="details">
    <tr><td><img src="https://i129.fastpic.org/poster.jpg" style="float:right" />
      <b>Название</b>: Тестовый фильм<br /><b>Год выхода</b>: 2026<br />
      <b><u>О фильме</u></b>: Описание <b>фильма</b>.
    </td></tr>
  </table>
</body></html>`;

const MULTI_TORRENT_HTML = `<html><head><title>rutor.info :: Сезон</title></head><body>
  <h1>Сезон / Season (2025) WEB-DL</h1>
  <div id="download">
    <a href="magnet:?xt=urn:btih:cccccccc&amp;dn=season">magnet</a>
    <a href="//d.rutor.info/download/222222">download</a>
  </div>
  <table id="details"><tr><td><img src="https://i129.fastpic.org/poster.jpg" />О фильме: Сезон целиком.</td></tr></table>
</body></html>`;

/** Minimal valid .torrent bodies for the parser's bencode reader. */
const SINGLE_TORRENT = `d4:infod6:lengthi1000e4:name8:test.mkv12:piece lengthi16384e6:pieces20:${'a'.repeat(20)}ee`;
const MULTI_TORRENT =
  'd4:infod5:filesl' +
  'd6:lengthi1000e4:pathl8:ep01.mkvee' +
  'd6:lengthi2000e4:pathl8:ep02.mkvee' +
  'e4:name6:Season12:piece lengthi16384e6:pieces20:' +
  'a'.repeat(20) +
  'ee';

function htmlResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

function torrentResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'application/x-bittorrent' } });
}

function installFetch(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === 'https://rutor.info/browse/0/1/0/0') return htmlResponse(LIST_HTML);
    if (url.startsWith('https://rutor.info/search/0/1/000/0/')) return htmlResponse(SEARCH_HTML);
    if (url === 'https://rutor.info/torrent/1116188') return htmlResponse(TORRENT_HTML);
    if (url === 'https://rutor.info/torrent/222222') return htmlResponse(MULTI_TORRENT_HTML);
    if (url === 'https://d.rutor.info/download/1116188') return torrentResponse(SINGLE_TORRENT);
    if (url === 'https://d.rutor.info/download/222222') return torrentResponse(MULTI_TORRENT);
    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Loads a page through the installed `page` engine, like the portal does. */
async function loadPage(url: string, titleHint?: string) {
  const engine = engines.value.find((entry) => entry.id === 'page');
  expect(engine, 'page engine must be installed').toBeDefined();
  const ctx: EnginePageContext = { sourceId: '', url, titleHint };
  return engine!.loadPage!(ctx);
}

beforeAll(async () => {
  await uninstallModule(MODULE_ID);
  await uninstallModule(ENGINE_ID);
  const engineRes = await installModuleZip(buildModuleZip('page-engine'), createHostDeps());
  expect(engineRes.ok).toBe(true);
  const parserRes = await installModuleZip(buildModuleZip('rutor'), createHostDeps());
  expect(parserRes.ok).toBe(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('rutor parser module', () => {
  it('recognises site and internal URLs through the module registry', () => {
    expect(parserForUrl('https://rutor.info/')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://www.rutor.info/kino')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://rutor.is/seriali')?.id).toBe(MODULE_ID);
    expect(parserForUrl('rutor://browse/1/1')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://rutor.info.example.com/')).toBeUndefined();
    expect(parserForUrl('https://example.com/')).toBeUndefined();
  });

  it('returns the video categories without a network request', async () => {
    const page = await loadPage('https://rutor.info/categories');
    expect(page.title).toBe('rutor.info');
    expect(page.items.map((item) => item.name)).toEqual([
      'Зарубежные фильмы',
      'Наши фильмы',
      'Зарубежные сериалы',
      'Наши сериалы',
      'Телевизор',
      'Мультипликация',
      'Аниме',
    ]);
    expect(page.items[0]).toMatchObject({
      id: 'rutor:category:1',
      url: 'rutor://browse/1/1',
      kind: 'page',
    });
  });

  it('parses a category page with torrent rows and the next page', async () => {
    installFetch();
    const page = await loadPage('rutor://browse/1/1');
    expect(page.title).toBe('Зарубежные фильмы');
    expect(page.items).toHaveLength(2);
    // A catalog row is a page: the release screen decides playback.
    expect(page.items[0]).toMatchObject({
      id: 'rutor:1116188',
      name: 'Лучшие блинчики / Best Pancakes (2026) WEB-DLRip',
      url: 'rutor://torrent/1116188',
      kind: 'page',
      group: 'Зарубежные фильмы',
      size: '1.36 ГБ',
      seeds: 12,
      leeches: 3,
    });
    expect(page.items[0].description).toContain('25 Ноя 26');
    expect(page.nextPageUrl).toBe('rutor://browse/1/2');
    expect(page.controls?.[0]).toMatchObject({ type: 'search', param: 'q', label: 'Поиск' });
  });

  it('turns a search into the site query and keeps it for the next page', async () => {
    const fetchMock = installFetch();
    const page = await loadPage('rutor://browse/1/1?q=matrix');
    expect(page.title).toBe('Поиск: matrix');
    expect(page.items[0].name).toContain('Матрица');
    expect(page.controls?.[0].value).toBe('matrix');
    expect(page.nextPageUrl).toBe('rutor://browse/1/2?q=matrix');
    expect(fetchMock.mock.calls[0][0]).toBe('https://rutor.info/search/0/1/000/0/matrix');
  });

  it('keeps a single-file release as a read-then-play page', async () => {
    installFetch();
    const page = await loadPage('rutor://torrent/1116188');
    expect(page.title).toContain('Тестовый фильм');
    expect(page.forceList).toBe(true);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: 'rutor:1116188:play',
      name: 'Смотреть',
      kind: 'movie',
      url: 'magnet:?xt=urn:btih:bbbbbbbb&dn=test&tr=udp://opentor.net:6969&xs=https%3A%2F%2Fd.rutor.info%2Fdownload%2F1116188',
      logo: 'https://i129.fastpic.org/poster.jpg',
      directPlay: false,
    });
    // Known single file: the list view may auto-play it, so no keepInList.
    expect(page.items[0].keepInList).toBeUndefined();
    expect(page.items[0].descriptionHtml).toContain('Описание');
    expect(page.items[0].descriptionHtml).not.toContain('poster.jpg');
  });

  it('lists every video file of a multi-file release', async () => {
    installFetch();
    const page = await loadPage('rutor://torrent/222222');
    expect(page.title).toContain('Сезон');
    expect(page.forceList).toBe(true);
    expect(page.items.map((item) => item.name)).toEqual(['ep01.mkv', 'ep02.mkv']);
    expect(page.items[0].url).toBe(
      'http://TORRSERVE_IP:8090/stream/ep01.mkv?link=' +
        encodeURIComponent(
          'magnet:?xt=urn:btih:cccccccc&dn=season&xs=https%3A%2F%2Fd.rutor.info%2Fdownload%2F222222',
        ) +
        '&index=1&play',
    );
    expect(page.items[1].url).toContain('ep02.mkv');
    expect(page.items[1].url).toContain('&index=2&play');
    expect(page.items[0]).toMatchObject({
      kind: 'movie',
      standalone: true,
      logo: 'https://i129.fastpic.org/poster.jpg',
      group: 'Файлы',
    });
    expect(page.items[0].directPlay).toBeUndefined();
  });

  it('keeps the page when the .torrent file is unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === 'https://rutor.info/torrent/1116188') return htmlResponse(TORRENT_HTML);
        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    const page = await loadPage('rutor://torrent/1116188');
    expect(page.items).toHaveLength(1);
    // Unknown file count: the tile view keeps the page, the list view plays
    // at once (the engine resolves the files).
    expect(page.items[0]).toMatchObject({ name: 'Смотреть', directPlay: false });
    expect(page.items[0].keepInList).toBeUndefined();
  });

  it('adds the root categories when the source is checked', async () => {
    const source = await loadSourceContent('source-1', 'https://rutor.info/', 'auto');
    expect(source.sourceId).toBe('source-1');
    expect(source.type).toBe('fxml');
    expect(source.title).toBe('rutor.info');
    expect(source.items).toHaveLength(7);
    expect(source.items[0].url).toBe('rutor://browse/1/1');
  });

  it('accepts the site address with or without a trailing slash', async () => {
    const source = await loadSourceContent('source-2', 'https://rutor.info', 'auto');
    expect(source.items).toHaveLength(7);
    expect(source.items[0].url).toBe('rutor://browse/1/1');
  });

  it('parses internal URLs without relying on URL()', async () => {
    installFetch();
    const RealUrl = globalThis.URL;
    class NoCustomUrl extends RealUrl {
      constructor(input: string | URL, base?: string | URL) {
        if (String(input).startsWith('rutor:')) throw new TypeError('custom scheme');
        super(input, base);
      }
    }
    vi.stubGlobal('URL', NoCustomUrl);
    try {
      const page = await loadPage('rutor://browse/1/1');
      expect(page.items).toHaveLength(2);
      expect(page.title).toBe('Зарубежные фильмы');
    } finally {
      vi.stubGlobal('URL', RealUrl);
    }
  });

  it('edits search parameters on custom parser schemes without URL()', () => {
    expect(withPageParam('rutor://browse/1/1', 'q', 'матрица')).toBe(
      'rutor://browse/1/1?q=%D0%BC%D0%B0%D1%82%D1%80%D0%B8%D1%86%D0%B0',
    );
    expect(withPageParam('rutor://browse/1/1?q=old&x=1', 'q', 'new')).toBe(
      'rutor://browse/1/1?q=new&x=1',
    );
    expect(withPageParam('rutor://browse/1/1?q=old', 'q', '')).toBe('rutor://browse/1/1');
  });

  it('does not hang when a .torrent download returns an HTML error page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === 'https://rutor.info/torrent/1116188') return htmlResponse(TORRENT_HTML);
        if (url === 'https://d.rutor.info/download/1116188') return htmlResponse('<html><body>403 Forbidden</body></html>');
        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    const page = await loadPage('rutor://torrent/1116188');
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ name: 'Смотреть', directPlay: false });
  });
});
