import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const JACRED_SCRIPT = readFileSync(resolve(__dirname, '../../../modules/jacred/main.js'), 'utf8');

interface SearchResultItem {
  id: string;
  name: string;
  origTitle?: string;
  url: string;
  year?: string;
  quality?: string;
  size?: string;
  seeds?: number;
  translation?: string;
}

interface SearcherDef {
  id: string;
  search: (query: Record<string, unknown>, signal?: AbortSignal) => Promise<SearchResultItem[]>;
}

function loadJacred(opts: {
  mirrors: string;
  rows: Record<string, unknown>[];
  minSeeds?: string;
  maxResults?: string;
}) {
  const settingsMap: Record<string, string> = {
    mirrors: opts.mirrors,
    apiKey: '',
    minSeeds: opts.minSeeds ?? '1',
    maxResults: opts.maxResults ?? '25',
  };
  const fetchedUrls: string[] = [];
  let registered: SearcherDef | null = null;
  const fakeWindow: Record<string, unknown> = {
    __spModuleRegister: (register: (sp: unknown) => void) => {
      register({
        settings: {
          get: (key: string, def = '') => (key in settingsMap ? settingsMap[key] : def),
          changed: () => {},
        },
        http: {
          allowProxyHosts: vi.fn(),
          fetchText: vi.fn(async (url: string) => {
            fetchedUrls.push(url);
            return JSON.stringify({ Results: opts.rows });
          }),
        },
        utils: {
          cleanLabel: (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim(),
        },
        registerCardSearcher: (def: SearcherDef) => {
          registered = def;
        },
      });
    },
  };
  new Function('window', JACRED_SCRIPT)(fakeWindow);
  if (!registered) throw new Error('JacRed did not register a card searcher');
  return { searcher: registered as SearcherDef, fetchedUrls };
}

describe('sp.searcher.jacred', () => {
  it('supports freeSearch partial matching, clean titles, year extraction, and non-video filtering', async () => {
    const { searcher, fetchedUrls } = loadJacred({
      mirrors: 'jac.red',
      rows: [
        {
          Title: 'Форт. Возвращение легенды (2 сезон: 1-11 выпуски из 16) / 2026 / РУ / WEB-DL (1080p)',
          MagnetUri: 'magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          Seeders: 21,
          Size: 25 * 1024 * 1024 * 1024,
          Tracker: 'megapeer',
          CategoryDesc: 'TV Shows',
          info: { voices: ['Оригинал'] },
        },
        {
          Title: 'Форт аудиокнига (2026) MP3',
          MagnetUri: 'magnet:?xt=urn:btih:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
          Seeders: 50,
          Tracker: 'rutracker',
          CategoryDesc: 'Аудиокниги',
        },
        {
          Title: 'Форт OST (2026) FLAC',
          MagnetUri: 'magnet:?xt=urn:btih:cccccccccccccccccccccccccccccccccccccccc',
          Seeders: 15,
          Tracker: 'rutor',
          CategoryDesc: 'Музыка',
        },
      ],
    });

    const res = await searcher.search({ title: 'форт', freeSearch: true });
    expect(fetchedUrls[0]).toMatch(/^https:\/\/jac\.red\/api\/v2\.0\/indexers\/all\/results\?/);
    expect(res).toHaveLength(1);
    expect(res[0].name).toBe('Форт. Возвращение легенды (2 сезон: 1-11 выпуски из 16) / 2026 / РУ / WEB-DL (1080p)');
    expect(res[0].year).toBe('2026');
    expect(res[0].quality).toBe('1080p');
    expect(res[0].translation).toBe('Оригинал');
    expect(res[0].seeds).toBe(21);
  });

  it('keeps strict title matching for card search and strips (1 сезон: ...) suffix', async () => {
    const { searcher } = loadJacred({
      mirrors: 'https://jac.red',
      rows: [
        {
          Title: 'Дар небес (1 сезон: 1-8 серии из 8) / 2026 / РУ / WEB-DLRip (AVC)',
          MagnetUri: 'magnet:?xt=urn:btih:1111111111111111111111111111111111111111',
          Seeders: 12,
          Tracker: 'rutor',
        },
        {
          Title: 'Дар небес: Возвращение (2026) 1080p',
          MagnetUri: 'magnet:?xt=urn:btih:2222222222222222222222222222222222222222',
          Seeders: 30,
          Tracker: 'rutor',
        },
      ],
    });

    const res = await searcher.search({ title: 'Дар небес', year: '2026', kind: 'series', ru: true });
    expect(res).toHaveLength(1);
    expect(res[0].url).toContain('1111111111111111111111111111111111111111');
    expect(res[0].name).toContain('[');
  });

  it('normalizes public mirror to https and LAN host with port to http', async () => {
    const pub = loadJacred({ mirrors: 'jac.red', rows: [] });
    await pub.searcher.search({ title: 'test', freeSearch: true });
    expect(pub.fetchedUrls[0]).toMatch(/^https:\/\/jac\.red\//);

    const lan = loadJacred({ mirrors: '192.168.1.10:9117', rows: [] });
    await lan.searcher.search({ title: 'test', freeSearch: true });
    expect(lan.fetchedUrls[0]).toMatch(/^http:\/\/192\.168\.1\.10:9117\//);
  });
});
