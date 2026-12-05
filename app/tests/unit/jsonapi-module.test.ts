/**
 * The jsonapi engine (modules/jsonapi, engine id 'jsonapi') executes the
 * CONFIGS of declarative parsers (kind parser, engine 'jsonapi', no entry).
 * These tests install the real engine zip plus in-test parser configs and
 * drive root loads, page loads, both pagination styles and error paths.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import type { MediaItem } from '../../src/data/models';
import { loadSourceContent } from '../../src/data/source-loader';
import { createHostDeps } from '../../src/modules/deps';
import { installModuleZip, setModuleEnabled, uninstallModule } from '../../src/modules/installer';
import { engineForSource, findEngine, parserForUrl } from '../../src/modules/registry';

const ENGINE_MODULE_ID = 'sp.engine.jsonapi';
const ENGINE_ID = 'jsonapi';
const PARSER_ID = 'sp.parser.jsontest';
const MODULES_ROOT = join(process.cwd(), '..', 'modules');

function buildEngineZip(): Uint8Array {
  const dir = join(MODULES_ROOT, 'jsonapi');
  return zipSync(
    {
      'manifest.json': new Uint8Array(readFileSync(join(dir, 'manifest.json'))),
      'main.js': new Uint8Array(readFileSync(join(dir, 'main.js'))),
    },
    { level: 6 },
  );
}

/** Declarative parser zip: manifest only, NO entry file. */
function buildParserZip(id: string, config: Record<string, unknown>): Uint8Array {
  const manifest = {
    schema: 1,
    kind: 'parser',
    id,
    name: 'JSON Test',
    version: '1.0.0',
    minApi: 1,
    engine: ENGINE_ID,
    requires: [ENGINE_MODULE_ID],
    config,
  };
  return zipSync({ 'manifest.json': new Uint8Array(Buffer.from(JSON.stringify(manifest))) }, { level: 6 });
}

const ROOT_CONFIG = {
  match: { hosts: ['api.test.local'] },
  root: {
    itemsPath: 'data.items',
    fields: { id: 'id', name: 'title', url: 'stream', logo: 'poster', group: 'category', description: 'plot' },
    kind: 'movie',
    nextPagePath: 'data.next',
    groupsPath: 'data.groups',
  },
};

const PAGE1 = JSON.stringify({
  data: {
    items: [
      { id: 42, title: 'Movie One', stream: 'https://cdn.test.local/42.m3u8', poster: '/img/42.jpg', category: 'Movies', plot: 'First' },
      { id: 43, title: 'Movie Two', stream: 'https://cdn.test.local/43.mp4', category: 'Movies' },
    ],
    next: 'https://api.test.local/catalog?page=2',
    groups: ['Movies', 'Series'],
  },
});

const PAGE2 = JSON.stringify({
  data: {
    items: [{ id: 44, title: 'Movie Three', stream: 'https://cdn.test.local/44.mp4', category: 'Series' }],
    next: '',
  },
});

function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
}

function stubFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://api.test.local/catalog') return textResponse(PAGE1);
      if (url === 'https://api.test.local/catalog?page=2') return textResponse(PAGE2);
      if (url === 'https://api.test.local/broken') return textResponse('{broken json');
      if (url === 'https://api.test.local/noitems') return textResponse(JSON.stringify({ data: {} }));
      if (/^https:\/\/api\.test\.local\/list\?page=\d+$/.test(url)) {
        const page = Number(url.split('page=')[1]);
        if (page >= 3) return textResponse(JSON.stringify({ data: { items: [] } }));
        return textResponse(
          JSON.stringify({
            data: { items: [{ id: page * 10, title: `Item ${page}`, stream: `https://cdn.test.local/${page}.mp4` }] },
          }),
        );
      }
      return textResponse('', 404);
    }),
  );
}

beforeAll(async () => {
  await uninstallModule(PARSER_ID);
  await uninstallModule(ENGINE_MODULE_ID);
  expect((await installModuleZip(buildEngineZip(), createHostDeps())).ok).toBe(true);
  expect((await installModuleZip(buildParserZip(PARSER_ID, ROOT_CONFIG), createHostDeps())).ok).toBe(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('jsonapi engine with a declarative parser', () => {
  it('claims the source URL and maps the root response to MediaItem[]', async () => {
    stubFetch();
    expect(parserForUrl('https://api.test.local/catalog')?.id).toBe(PARSER_ID);
    expect(engineForSource({ type: 'auto', url: 'https://api.test.local/catalog' })?.id).toBe(ENGINE_ID);

    const playlist = await loadSourceContent('src', 'https://api.test.local/catalog', 'auto');
    expect(playlist.type).toBe('json');
    expect(playlist.items).toHaveLength(2);
    expect(playlist.items[0]).toMatchObject({
      id: '42',
      name: 'Movie One',
      url: 'https://cdn.test.local/42.m3u8',
      kind: 'movie',
      logo: 'https://api.test.local/img/42.jpg',
      group: 'Movies',
      description: 'First',
    });
    expect(playlist.groups).toEqual(['Movies', 'Series']);
  });

  it('loadPage follows nextPagePath and stops on an empty value', async () => {
    stubFetch();
    const engine = findEngine(ENGINE_ID);
    expect(engine?.loadPage).toBeDefined();
    const page1 = await engine!.loadPage!({ sourceId: '', url: 'https://api.test.local/catalog' });
    expect(page1.items).toHaveLength(2);
    expect(page1.nextPageUrl).toBe('https://api.test.local/catalog?page=2');
    const page2 = await engine!.loadPage!({ sourceId: '', url: 'https://api.test.local/catalog?page=2' });
    expect(page2.items[0].name).toBe('Movie Three');
    expect(page2.nextPageUrl).toBeUndefined();
  });

  it('paginates through a {page} URL template and stops on empty items', async () => {
    const id = 'sp.parser.jsontemplate';
    await uninstallModule(id);
    const config = {
      match: { hosts: ['api.test.local'], schemes: [] },
      root: {
        url: 'https://api.test.local/list?page={page}',
        itemsPath: 'data.items',
        fields: { id: 'id', name: 'title', url: 'stream' },
      },
    };
    // The template parser must not steal the /catalog URL from ROOT_CONFIG:
    // match() is host-built from hosts, so both claim api.test.local — the
    // FIRST registered parser wins. Uninstall the root parser for this test.
    await setModuleEnabled(PARSER_ID, false, createHostDeps());
    try {
      expect((await installModuleZip(buildParserZip(id, config), createHostDeps())).ok).toBe(true);
      stubFetch();
      const engine = findEngine(ENGINE_ID)!;
      const page1 = await engine.loadPage!({ sourceId: '', url: 'https://api.test.local/list' });
      expect(page1.items[0].name).toBe('Item 1');
      expect(page1.nextPageUrl).toBe('https://api.test.local/list?page=2');
      const page2 = await engine.loadPage!({ sourceId: '', url: page1.nextPageUrl! });
      expect(page2.items[0].name).toBe('Item 2');
      expect(page2.nextPageUrl).toBe('https://api.test.local/list?page=3');
      const page3 = await engine.loadPage!({ sourceId: '', url: page2.nextPageUrl! });
      expect(page3.items).toHaveLength(0);
      expect(page3.nextPageUrl).toBeUndefined();
    } finally {
      await uninstallModule(id);
      await setModuleEnabled(PARSER_ID, true, createHostDeps());
    }
  });

  it('supports {url} templates with the encoded source URL', async () => {
    const id = 'sp.parser.jsonurl';
    await uninstallModule(id);
    await setModuleEnabled(PARSER_ID, false, createHostDeps());
    try {
      const config = {
        match: { hosts: ['api.test.local'] },
        root: {
          url: 'https://api.test.local/list?page={page}&src={url}',
          itemsPath: 'data.items',
          fields: { id: 'id', name: 'title', url: 'stream' },
        },
      };
      expect((await installModuleZip(buildParserZip(id, config), createHostDeps())).ok).toBe(true);
      const seen: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          seen.push(String(input));
          return textResponse(JSON.stringify({ data: { items: [{ id: 1, title: 'X', stream: 'https://cdn.test.local/x.mp4' }] } }));
        }),
      );
      const engine = findEngine(ENGINE_ID)!;
      await engine.loadPage!({ sourceId: '', url: 'https://api.test.local/anything' });
      expect(seen[0]).toBe(
        'https://api.test.local/list?page=1&src=' + encodeURIComponent('https://api.test.local/anything'),
      );
    } finally {
      await uninstallModule(id);
      await setModuleEnabled(PARSER_ID, true, createHostDeps());
    }
  });

  it('reports clear errors for broken JSON and a missing items path', async () => {
    stubFetch();
    const engine = findEngine(ENGINE_ID)!;
    await expect(engine.loadPage!({ sourceId: '', url: 'https://api.test.local/broken' })).rejects.toThrow(/не является JSON/);
    await expect(engine.loadPage!({ sourceId: '', url: 'https://api.test.local/noitems' })).rejects.toThrow(
      /нет массива элементов/,
    );
  });

  it('uses ctx.text without a network request', async () => {
    const engine = findEngine(ENGINE_ID)!;
    const page = await engine.loadPage!({ sourceId: '', url: 'https://api.test.local/catalog', text: PAGE2 });
    expect(page.items[0].name).toBe('Movie Three');
  });

  it('parsers are ignored while the engine module is disabled', async () => {
    await setModuleEnabled(ENGINE_MODULE_ID, false, createHostDeps());
    try {
      expect(parserForUrl('https://api.test.local/catalog')).toBeUndefined();
      expect(engineForSource({ type: 'auto', url: 'https://api.test.local/catalog' })).toBeUndefined();
    } finally {
      await setModuleEnabled(ENGINE_MODULE_ID, true, createHostDeps());
    }
    expect(parserForUrl('https://api.test.local/catalog')?.id).toBe(PARSER_ID);
  });

  it('installing a parser without its engine fails with a clear message', async () => {
    const id = 'sp.parser.jsonorphan';
    await uninstallModule(id);
    await setModuleEnabled(ENGINE_MODULE_ID, false, createHostDeps());
    try {
      const result = await installModuleZip(buildParserZip(id, ROOT_CONFIG), createHostDeps());
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain('Сначала установите sp.engine.jsonapi');
    } finally {
      await setModuleEnabled(ENGINE_MODULE_ID, true, createHostDeps());
    }
  });

  it('falls back to hashed ids and URL-derived kinds without explicit fields', async () => {
    const id = 'sp.parser.jsonminimal';
    await uninstallModule(id);
    await setModuleEnabled(PARSER_ID, false, createHostDeps());
    try {
      const config = {
        match: { hosts: ['minimal.test.local'] },
        root: { itemsPath: 'items', fields: { name: 'title', url: 'link' } },
      };
      expect((await installModuleZip(buildParserZip(id, config), createHostDeps())).ok).toBe(true);
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          textResponse(JSON.stringify({ items: [{ title: 'Live', link: 'https://cdn.test.local/live.m3u8' }] })),
        ),
      );
      const playlist = await loadSourceContent('src', 'https://minimal.test.local/feed', 'auto');
      const item: MediaItem = playlist.items[0];
      expect(item.name).toBe('Live');
      expect(item.kind).toBe('live');
      expect(item.id).toBeTruthy();
      // Stable across loads: the hash derives from the URL, not randomness.
      const again = await loadSourceContent('src', 'https://minimal.test.local/feed', 'auto');
      expect(again.items[0].id).toBe(item.id);
    } finally {
      await uninstallModule(id);
      await setModuleEnabled(PARSER_ID, true, createHostDeps());
    }
  });
});