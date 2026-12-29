import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const NOVINKI_SCRIPT = readFileSync(resolve(__dirname, '../../../modules/novinki/main.js'), 'utf8');
const CODEC_KEY = 'sP4#n0v1nkI!r3fK3y_2026';

function encodeRefToken(obj: unknown): string {
  const bytes = Buffer.from(JSON.stringify(obj), 'utf8');
  const out = Buffer.alloc(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[i] ^ CODEC_KEY.charCodeAt(i % CODEC_KEY.length) ^ ((i * 31 + 17) & 0xff);
  }
  return 'sp1.' + out.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

interface ParserDef {
  loadPage: (ctx: { url: string }) => Promise<{ items: { id: string; url: string; kind: string; directPlay?: boolean; parserId?: string }[] }>;
}

function loadNovinki(opts: { hasNnmParser: boolean; items: Record<string, unknown>[] }) {
  let registered: ParserDef | null = null;
  const fakeWindow: Record<string, unknown> = {
    __spModuleRegister: (register: (sp: unknown) => void) => {
      register({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
        settings: {
          get: (_k: string, def = '') => def,
          changed: () => {},
        },
        http: {
          allowProxyHosts: vi.fn(),
          fetchText: vi.fn(async (url: string) => {
            if (url.endsWith('movies.json')) {
              return JSON.stringify({ schema: 3, resources: ['rt', 'tk', 'fx', 'sv'], items: opts.items });
            }
            return JSON.stringify({ schema: 3, resources: ['rt', 'tk', 'fx', 'sv'], items: [] });
          }),
        },
        utils: {
          cleanLabel: (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim(),
        },
        parsers: {
          forEngine: () => (opts.hasNnmParser ? [{ id: 'sp.parser.nnmclub' }] : []),
        },
        cardSearchers: { list: () => [] },
        registerParser: (def: ParserDef) => {
          registered = def;
        },
      });
    },
  };
  new Function('window', NOVINKI_SCRIPT)(fakeWindow);
  if (!registered) throw new Error('novinki did not register parser');
  return registered as ParserDef;
}

describe('novinki NNM-Club direct magnet playback', () => {
  const sampleItem = {
    id: 'movie:клифф:2026',
    kind: 'movie',
    title: 'Новые похождения Клиффа Бута',
    year: '2026',
    sc: ['nnm'],
    k: encodeRefToken({
      nnm: [
        ['1906972', '1080p', '4.86 GB', 45, 'Новые похождения Клиффа Бута (2026) 1080p', 'cb0e3446f54a1ab5c229eccfe0f70ca1b9742302'],
        ['1906973', '720p', '2.0 GB', 10, 'Без BTIH (2026) 720p'],
      ],
    }),
  };

  it('plays NNM entries with BTIH directly as magnet links without sp.parser.nnmclub', async () => {
    const parser = loadNovinki({ hasNnmParser: false, items: [sampleItem] });
    const page = await parser.loadPage({ url: `novinki://item/movies/${encodeURIComponent(sampleItem.id)}` });
    expect(page.items).toHaveLength(1);
    expect(page.items[0].url).toContain('magnet:?xt=urn:btih:cb0e3446f54a1ab5c229eccfe0f70ca1b9742302');
    expect(page.items[0].kind).toBe('movie');
    expect(page.items[0].directPlay).toBe(false);
    expect(page.items[0].parserId).toBeUndefined();
  });

  it('falls back to nnm://topic/... for entries without BTIH when sp.parser.nnmclub is installed', async () => {
    const parser = loadNovinki({ hasNnmParser: true, items: [sampleItem] });
    const page = await parser.loadPage({ url: `novinki://item/movies/${encodeURIComponent(sampleItem.id)}` });
    expect(page.items).toHaveLength(2);
    expect(page.items[0].url).toContain('magnet:?xt=urn:btih:cb0e3446f54a1ab5c229eccfe0f70ca1b9742302');
    expect(page.items[1].url).toBe('nnm://topic/1906973');
    expect(page.items[1].parserId).toBe('sp.parser.nnmclub');
  });
});
