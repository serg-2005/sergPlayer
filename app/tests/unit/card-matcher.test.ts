import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { createHostDeps } from '../../src/modules/deps';
import { setModuleSetting } from '../../src/modules/host-api';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { cardSearchers } from '../../src/modules/registry';

const MODULES_ROOT = join(process.cwd(), '..', 'modules');

function buildModuleZip(dirName: string): Uint8Array {
  const dir = join(MODULES_ROOT, dirName);
  return zipSync(
    {
      'manifest.json': new Uint8Array(readFileSync(join(dir, 'manifest.json'))),
      'main.js': new Uint8Array(readFileSync(join(dir, 'main.js'))),
    },
    { level: 6 },
  );
}

describe('cardSearcher strict matching (Яростная vs Яростная атака)', () => {
  beforeAll(async () => {
    await uninstallModule('sp.searcher.jacred');
    await uninstallModule('sp.balancer.online');
    await uninstallModule('sp.parser.torrentkino');
    await uninstallModule('sp.parser.rutor');
    await uninstallModule('sp.parser.filmix');
    await uninstallModule('sp.parser.seasonvar');
    await uninstallModule('sp.engine.page');
    expect((await installModuleZip(buildModuleZip('page-engine'), createHostDeps())).ok).toBe(true);
    expect((await installModuleZip(buildModuleZip('torrentkino'), createHostDeps())).ok).toBe(true);
    expect((await installModuleZip(buildModuleZip('rutor'), createHostDeps())).ok).toBe(true);
    expect((await installModuleZip(buildModuleZip('filmix'), createHostDeps())).ok).toBe(true);
    expect((await installModuleZip(buildModuleZip('seasonvar'), createHostDeps())).ok).toBe(true);
    expect((await installModuleZip(buildModuleZip('jacred'), createHostDeps())).ok).toBe(true);
    await setModuleSetting('sp.searcher.jacred', 'mirrors', 'https://jacred.test');
    expect((await installModuleZip(buildModuleZip('balancers'), createHostDeps())).ok).toBe(true);
  });

  afterAll(async () => {
    await uninstallModule('sp.searcher.jacred');
    await uninstallModule('sp.balancer.online');
    await uninstallModule('sp.parser.torrentkino');
    await uninstallModule('sp.parser.rutor');
    await uninstallModule('sp.parser.filmix');
    await uninstallModule('sp.parser.seasonvar');
    await uninstallModule('sp.engine.page');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('jacred rejects "Яростная атака", wrong kind, and wrong year while keeping exact series hits', async () => {
    const jr = cardSearchers.value.find((s) => s.id === 'jacred');
    expect(jr).toBeDefined();

    const mockResults = [
      {
        Title: 'Яростная атака (2026) WEB-DL 1080p',
        MagnetUri: 'magnet:?xt=urn:btih:1111111111111111111111111111111111111111',
        Seeders: 120,
        Size: 4_000_000_000,
        types: ['movie'],
      },
      {
        Title: 'Яростная [S01E01-08] (2026) WEB-DL 1080p',
        MagnetUri: 'magnet:?xt=urn:btih:2222222222222222222222222222222222222222',
        Seeders: 85,
        Size: 6_000_000_000,
        types: ['serial'],
      },
      {
        Title: 'Яростная / Fierce (2026) S01 WEB-DL',
        MagnetUri: 'magnet:?xt=urn:btih:3333333333333333333333333333333333333333',
        Seeders: 42,
        Size: 3_000_000_000,
        types: ['serial'],
      },
      {
        Title: 'Яростная (2026) HDRip',
        MagnetUri: 'magnet:?xt=urn:btih:4444444444444444444444444444444444444444',
        Seeders: 99,
        Size: 1_500_000_000,
        types: ['movie'],
        CategoryDesc: 'Зарубежные фильмы',
      },
      {
        Title: 'Яростная [S01] (2019) 1080p',
        MagnetUri: 'magnet:?xt=urn:btih:5555555555555555555555555555555555555555',
        Seeders: 60,
        Size: 5_000_000_000,
        types: ['serial'],
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(mockResults), { status: 200 })),
    );

    const hits = await jr!.search({
      title: 'Яростная',
      origTitle: 'Fierce',
      year: '2026',
      kind: 'series',
    });

    expect(hits.map((h) => h.url)).toEqual([
      'magnet:?xt=urn:btih:2222222222222222222222222222222222222222',
      'magnet:?xt=urn:btih:3333333333333333333333333333333333333333',
    ]);

    // And when searching for movie, series releases are rejected
    const movieHits = await jr!.search({
      title: 'Яростная',
      year: '2026',
      kind: 'movie',
    });
    expect(movieHits.map((h) => h.url)).toEqual([
      'magnet:?xt=urn:btih:4444444444444444444444444444444444444444',
    ]);
  });

  it('torrentkino cardSearcher rejects movie "Яростная атака" when querying series "Яростная"', async () => {
    const tk = cardSearchers.value.find((s) => s.id === 'torrentkino');
    expect(tk).toBeDefined();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.includes('/api/search')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  kinopoiskId: '999001',
                  slug: 'yarostnaya-ataka-2026',
                  title: 'Яростная атака',
                  originalTitle: 'Furious Attack',
                  year: 2026,
                  contentType: 'movie',
                },
                {
                  kinopoiskId: '999002',
                  slug: 'yarostnaya-2026',
                  title: 'Яростная',
                  originalTitle: 'Fierce',
                  year: 2026,
                  contentType: 'tv-series',
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response('<html></html>', { status: 200 });
      }),
    );

    const hits = await tk!.search({
      title: 'Яростная',
      origTitle: 'Fierce',
      year: '2026',
      kind: 'series',
    });

    expect(hits).toHaveLength(1);
    expect(hits[0].url).toBe('torrentkino://film/yarostnaya-2026');
  });

  it('balancers Kodik & AniLibria reject "Яростная атака" when querying series "Яростная" without kpId', async () => {
    const bal = cardSearchers.value.find((s) => s.id === 'balancers');
    expect(bal).toBeDefined();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.includes('kodik-api.com')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 'movie-1',
                  type: 'foreign-movie',
                  link: '//kodik.info/video/1',
                  title: 'Яростная атака',
                  title_orig: 'Furious Attack',
                  year: 2026,
                  translation: { title: 'Дубляж' },
                },
                {
                  id: 'serial-1',
                  type: 'foreign-serial',
                  link: '//kodik.info/serial/2',
                  title: 'Яростная',
                  title_orig: 'Fierce',
                  year: 2026,
                  translation: { title: 'LostFilm' },
                  seasons: { '1': { episodes: { '1': '//kodik.info/seria/1' } } },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (u.includes('api.anilibria.app/api/v1/app/search/releases')) {
          return new Response(
            JSON.stringify([
              { id: 10, name: { main: 'Яростная атака', english: 'Furious Attack' }, year: 2026 },
            ]),
            { status: 200 },
          );
        }
        return new Response('{}', { status: 404 });
      }),
    );

    const hits = await bal!.search({
      title: 'Яростная',
      origTitle: 'Fierce',
      year: '2026',
      kind: 'series',
    });

    expect(hits).toHaveLength(1);
    expect(hits[0].name).toContain('LostFilm');
    expect(hits[0].name).not.toContain('атака');
  });

  it('Russian "Красота" (2026, Россия) rejects American "The Beauty" (2026) across jacred, torrentkino, filmix, balancers, seasonvar, and rutor', async () => {
    const ruQuery = {
      title: 'Красота',
      ru: true,
      country: 'Россия',
      year: '2026',
      kind: 'series' as const,
    };

    // 1) JacRed
    const jr = cardSearchers.value.find((s) => s.id === 'jacred')!;
    const jrResults = [
      {
        Title: 'Красота / The Beauty [S01E01-08] (2026) WEB-DL 1080p',
        MagnetUri: 'magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        Seeders: 250,
        Size: 8_000_000_000,
        types: ['serial'],
      },
      {
        Title: 'Красота (2026) S01 WEB-DL 1080p LostFilm',
        MagnetUri: 'magnet:?xt=urn:btih:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        Seeders: 180,
        Size: 6_000_000_000,
        types: ['serial'],
      },
      {
        Title: 'Красота (2026) S01 WEB-DL',
        MagnetUri: 'magnet:?xt=urn:btih:cccccccccccccccccccccccccccccccccccccccc',
        Seeders: 150,
        Size: 5_000_000_000,
        types: ['serial'],
        CategoryDesc: 'Зарубежные сериалы',
      },
      {
        Title: 'Красота (2026) S01 WEBRip',
        MagnetUri: 'magnet:?xt=urn:btih:dddddddddddddddddddddddddddddddddddddddd',
        Seeders: 140,
        Size: 5_000_000_000,
        types: ['serial'],
        info: { originalname: 'The Beauty' },
      },
      {
        Title: 'Красота [01x01-07 из 08] (2026) WEBRip-AVC от ExKinoRay',
        MagnetUri: 'magnet:?xt=urn:btih:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
        Seeders: 60,
        Size: 4_500_000_000,
        types: ['serial'],
      },
      {
        Title: 'Красота (Россия) [S01] (2026) 1080p',
        MagnetUri: 'magnet:?xt=urn:btih:ffffffffffffffffffffffffffffffffffffffff',
        Seeders: 45,
        Size: 7_000_000_000,
        types: ['serial'],
      },
    ];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(jrResults), { status: 200 })));
    const jrHits = await jr.search(ruQuery);
    expect(jrHits.map((h) => h.url)).toEqual([
      'magnet:?xt=urn:btih:eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      'magnet:?xt=urn:btih:ffffffffffffffffffffffffffffffffffffffff',
    ]);

    // 2) TorrentKino (including kpId mismatch guard)
    const tk = cardSearchers.value.find((s) => s.id === 'torrentkino')!;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/api/search')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  kinopoiskId: '555111',
                  slug: 'krasota-the-beauty-2026',
                  title: 'Красота',
                  originalTitle: 'The Beauty',
                  year: 2026,
                  contentType: 'tv-series',
                },
                {
                  kinopoiskId: '555222',
                  slug: 'krasota-ru-2026',
                  title: 'Красота',
                  originalTitle: '',
                  year: 2026,
                  contentType: 'tv-series',
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response('<html></html>', { status: 200 });
      }),
    );
    const tkHits = await tk.search(ruQuery);
    expect(tkHits.map((h) => h.url)).toEqual(['torrentkino://film/krasota-ru-2026']);
    const tkWrongKp = await tk.search({ ...ruQuery, kpId: '999999' });
    expect(tkWrongKp).toHaveLength(0);

    // 3) Filmix
    const fx = cardSearchers.value.find((s) => s.id === 'filmix')!;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(
        JSON.stringify([
          { id: 1, title: 'Красота', original_title: 'The Beauty', year: 2026, section: 7, countries: ['США'] },
          { id: 187777, title: 'Красота', original_title: '', year: 2026, section: 7, countries: ['Россия'] },
        ]),
        { status: 200 },
      )),
    );
    const fxHits = await fx.search(ruQuery);
    expect(fxHits.map((h) => h.url)).toEqual(['filmix://post/187777']);

    // 4) Balancers (Kodik rejects foreign-serial & skips AniLibria for RU)
    const bal = cardSearchers.value.find((s) => s.id === 'balancers')!;
    let anilibriaCalled = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.includes('kodik-api.com')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 'us-beauty',
                  type: 'foreign-serial',
                  link: '//kodik.info/serial/us',
                  title: 'Красота',
                  title_orig: 'The Beauty',
                  year: 2026,
                  translation: { title: 'ColdFilm' },
                  seasons: { '1': { episodes: { '1': '//kodik.info/seria/1' } } },
                },
                {
                  id: 'ru-beauty',
                  type: 'russian-serial',
                  link: '//kodik.info/serial/ru',
                  title: 'Красота',
                  title_orig: '',
                  year: 2026,
                  translation: { title: 'Оригинал' },
                  seasons: { '1': { episodes: { '1': '//kodik.info/seria/2' } } },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (u.includes('anilibria')) {
          anilibriaCalled = true;
          return new Response(JSON.stringify([]), { status: 200 });
        }
        return new Response('[]', { status: 200 });
      }),
    );
    const balHits = await bal.search(ruQuery);
    expect(anilibriaCalled).toBe(false);
    expect(balHits).toHaveLength(1);
    expect(balHits[0].name).toContain('Оригинал');
    expect(balHits[0].name).not.toContain('ColdFilm');

    // 5) Seasonvar (strips "(Россия)", rejects "Красота / The Beauty" & "(США)")
    const sv = cardSearchers.value.find((s) => s.id === 'seasonvar')!;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(
        `<html><body>
          <div class="pgs-search-wrap"><div class="pgs-search-info"><a href="/serial-99001-Krasota_The_Beauty.html">Красота / The Beauty</a><p>США</p></div></div>
          <div class="pgs-search-wrap"><div class="pgs-search-info"><a href="/serial-99002-Krasota_SShA.html">Красота (США)</a><p>США</p></div></div>
          <div class="pgs-search-wrap"><div class="pgs-search-info"><a href="/serial-51050-Krasota_Rossiya.html">Красота (Россия)</a><p>Россия</p></div></div>
        </body></html>`,
        { status: 200 },
      )),
    );
    const svHits = await sv.search(ruQuery);
    expect(svHits).toHaveLength(1);
    expect(svHits[0].url).toBe('https://seasonvar.ru/serial-51050-Krasota_Rossiya.html');

    // 6) Rutor (queries category 16 "Наши сериалы" and rejects foreign/dubbed rows)
    const rt = cardSearchers.value.find((s) => s.id === 'rutor')!;
    const rutorUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const u = String(input);
        rutorUrls.push(u);
        return new Response(
          `<html><body><table>
            <tr class="gai"><td>04 Дек 26</td><td><a href="/torrent/2001">Красота / The Beauty [S01] (2026) WEB-DL</a></td><td align="right">4.0 GB</td><td><span class="green">100</span><span class="red">5</span></td></tr>
            <tr class="tum"><td>04 Дек 26</td><td><a href="/torrent/2002">Красота [01x01-07 из 08] (2026) WEBRip</a></td><td align="right">4.63 GB</td><td><span class="green">80</span><span class="red">3</span></td></tr>
          </table></body></html>`,
          { status: 200 },
        );
      }),
    );
    const rtHits = await rt.search(ruQuery);
    expect(rutorUrls.some((u) => u.includes('/search/0/16/'))).toBe(true);
    expect(rutorUrls.some((u) => u.includes('/search/0/4/'))).toBe(false);
    expect(rtHits.map((h) => h.url)).toEqual(['rutor://torrent/2002']);
  });

  it('Reverse: Foreign "Красота" (origTitle: "The Beauty", ru: false) keeps foreign hits and rejects RU-only or different origTitle', async () => {
    const foreignQuery = {
      title: 'Красота',
      origTitle: 'The Beauty',
      ru: false,
      year: '2026',
      kind: 'series' as const,
    };

    const jr = cardSearchers.value.find((s) => s.id === 'jacred')!;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(
        JSON.stringify([
          {
            Title: 'Красота / The Beauty [S01E01-08] (2026) WEB-DL',
            MagnetUri: 'magnet:?xt=urn:btih:1212121212121212121212121212121212121212',
            Seeders: 200,
            Size: 6_000_000_000,
            types: ['serial'],
          },
          {
            Title: 'Красота / Beauty Queen [S01] (2026) WEB-DL',
            MagnetUri: 'magnet:?xt=urn:btih:3434343434343434343434343434343434343434',
            Seeders: 90,
            Size: 5_000_000_000,
            types: ['serial'],
          },
          {
            Title: 'Красота (Россия) [S01] (2026) WEBRip',
            MagnetUri: 'magnet:?xt=urn:btih:5656565656565656565656565656565656565656',
            Seeders: 110,
            Size: 4_500_000_000,
            types: ['serial'],
          },
        ]),
        { status: 200 },
      )),
    );
    const jrHits = await jr.search(foreignQuery);
    expect(jrHits.map((h) => h.url)).toEqual([
      'magnet:?xt=urn:btih:1212121212121212121212121212121212121212',
    ]);

    const bal = cardSearchers.value.find((s) => s.id === 'balancers')!;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('kodik-api.com')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 'ru-1',
                  type: 'russian-serial',
                  link: '//kodik.info/serial/ru',
                  title: 'Красота',
                  title_orig: '',
                  year: 2026,
                  translation: { title: 'Оригинал' },
                  seasons: { '1': { episodes: { '1': '//kodik.info/seria/ru' } } },
                },
                {
                  id: 'us-1',
                  type: 'foreign-serial',
                  link: '//kodik.info/serial/us',
                  title: 'Красота',
                  title_orig: 'The Beauty',
                  year: 2026,
                  translation: { title: 'LostFilm' },
                  seasons: { '1': { episodes: { '1': '//kodik.info/seria/us' } } },
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response('[]', { status: 200 });
      }),
    );
    const balHits = await bal.search(foreignQuery);
    expect(balHits).toHaveLength(1);
    expect(balHits[0].name).toContain('LostFilm');

    const sv = cardSearchers.value.find((s) => s.id === 'seasonvar')!;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(
        `<html><body>
          <div class="pgs-search-wrap"><div class="pgs-search-info"><a href="/serial-51050-Krasota_Rossiya.html">Красота (Россия)</a><p></p></div></div>
          <div class="pgs-search-wrap"><div class="pgs-search-info"><a href="/serial-99001-Krasota_The_Beauty.html">Красота / The Beauty</a><p></p></div></div>
        </body></html>`,
        { status: 200 },
      )),
    );
    const svHits = await sv.search(foreignQuery);
    expect(svHits.map((h) => h.url)).toEqual([
      'https://seasonvar.ru/serial-99001-Krasota_The_Beauty.html',
    ]);
  });
});
