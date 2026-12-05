/**
 * The Free TV parser (modules/freetv) runs on the external page engine, like
 * the other catalog parsers: the module directories are zipped, installed
 * through the real installer and driven through the registry.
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
const MODULE_ID = 'sp.parser.freetv';
const SOURCE_URL = 'https://raw.githubusercontent.com/Dimonovich/TV/Dimonovich/FREE/TV';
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

const PLAYLIST = `#EXTM3U url-tvg="https://example.com/epg.xml"

#EXTINF:-1 group-title="Новости" tvg-logo="https://img/one.png" tvg-id="news1",Первый канал
http://stream.example/one.m3u8
#EXTINF:-1 group-title="Новости", Второй канал
http://stream.example/two.m3u8
#EXTINF:-1 group-title="Кино",Кино 1
http://stream.example/three.m3u8
#EXTINF:-1 group-title="Торрент ТВ",ACE канал
http://127.0.0.1:6878/ace/getstream?id=50bc2f512793f1e745fb5bd5b5a6afca199c2d19
`;

function installFetch() {
  const fetchMock = vi.fn(
    async () => new Response(PLAYLIST, { status: 200, headers: { 'content-type': 'audio/x-mpegurl' } }),
  );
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
  expect((await installModuleZip(buildModuleZip('freetv'), createHostDeps())).ok).toBe(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('free TV parser module', () => {
  it('claims the playlist URL and its internal scheme', () => {
    expect(parserForUrl(SOURCE_URL)?.id).toBe(MODULE_ID);
    expect(parserForUrl('freetv://group/%D0%9A%D0%B8%D0%BD%D0%BE')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://example.com/playlist.m3u')).toBeUndefined();
  });

  it('lists playlist groups as catalogue sections with the playlist in each group URL', async () => {
    installFetch();
    const source = await loadSourceContent('source-1', SOURCE_URL, 'auto');
    expect(source.items).toHaveLength(2);
    // A group page must know which playlist it came from: the source URL is
    // carried as `?src=`, so a non-default playlist still resolves correctly.
    expect(source.items[0]).toMatchObject({
      name: 'Новости',
      url: `freetv://group/%D0%9D%D0%BE%D0%B2%D0%BE%D1%81%D1%82%D0%B8?src=${encodeURIComponent(SOURCE_URL)}`,
      kind: 'page',
      description: '2 канала',
    });
    expect(source.items[1].description).toBe('1 канал');
    // ACE sections need the AceStream engine and stay hidden by default.
    expect(source.items.map((item) => item.name)).not.toContain('Торрент ТВ');
  });

  it('loads a group page from the src carried in its URL', async () => {
    const customUrl = 'https://raw.githubusercontent.com/Dimonovich/TV/Dimonovich/FREE/Custom';
    const fetchMock = installFetch();
    const source = await loadSourceContent('source-2', customUrl, 'auto');
    expect(source.items[0].url).toBe(
      `freetv://group/%D0%9D%D0%BE%D0%B2%D0%BE%D1%81%D1%82%D0%B8?src=${encodeURIComponent(customUrl)}`,
    );

    const page = await loadPage(source.items[0].url);
    expect(page.items).toHaveLength(2);
    // The group page fetched the playlist named in `src`, not the built-in one
    // (the network layer may append its own tracking query params).
    const calls = fetchMock.mock.calls;
    const lastCall = calls[calls.length - 1] as unknown[] | undefined;
    const fetched = new URL(String(lastCall?.[0]));
    expect(fetched.origin + fetched.pathname).toBe(customUrl);
  });

  it('turns a group into live channels with logos and tvg ids', async () => {
    installFetch();
    const source = await loadSourceContent('source-1', SOURCE_URL, 'auto');
    const page = await loadPage(source.items[0].url);
    expect(page.title).toBe('Новости');
    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({
      name: 'Первый канал',
      url: 'http://stream.example/one.m3u8',
      kind: 'live',
      group: 'Новости',
      logo: 'https://img/one.png',
      tvgId: 'news1',
    });
    expect(page.items[1].logo).toBeUndefined();
  });
});
