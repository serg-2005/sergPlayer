import { describe, expect, it } from 'vitest';
import { loadSourceConfig, loadSourceContent } from '../../src/data/source-loader';
import { builtinEngineDefs } from '../../src/data/engines';

describe('built-in engines', () => {
  it('exposes all built-in engines', () => {
    // The `page` engine (catalog sites) ships as an external module and is
    // covered by page-engine.test.ts together with its parsers.
    const ids = builtinEngineDefs().map((engine) => engine.id).sort();
    expect(ids).toEqual(['fxml', 'json', 'm3u', 'xmltv', 'xtream']);
  });
});

describe('loadSourceContent', () => {
  it('auto-detects and parses M3U text', async () => {
    const playlist = await loadSourceContent(
      's1',
      'http://host/list.m3u',
      'auto',
      { text: '#EXTM3U\n#EXTINF:-1 group-title="G",One\nhttp://host/one.m3u8' },
    );
    expect(playlist.type).toBe('m3u');
    expect(playlist.items[0].name).toBe('One');
    expect(playlist.groups).toEqual(['G']);
  });

  it('turns an HLS media playlist into a single stream', async () => {
    const playlist = await loadSourceContent('s1', 'http://host/stream.m3u8', 'm3u', {
      text: '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nseg.ts',
    });
    expect(playlist.items).toHaveLength(1);
    expect(playlist.items[0].url).toBe('http://host/stream.m3u8');
    expect(playlist.warnings).toContain('m3u.singleStream');
  });

  it('parses JSON portals', async () => {
    const playlist = await loadSourceContent('s1', 'http://host/page.json', 'json', {
      text: JSON.stringify([{ title: 'Film', url: 'http://host/film.mp4' }]),
    });
    expect(playlist.items[0]).toMatchObject({ name: 'Film', kind: 'movie' });
  });

  it('rejects XMLTV for a media source', async () => {
    await expect(
      loadSourceContent('s1', 'http://host/epg.xml', 'auto', {
        text: '<tv><programme start="1" stop="2" channel="a"/></tv>',
      }),
    ).rejects.toThrow(/XMLTV/);
  });

  it('rejects unknown formats', async () => {
    await expect(loadSourceContent('s1', 'http://host/unknown', 'auto', { text: 'hello' })).rejects.toThrow(
      /формат/,
    );
  });
});

describe('demo fixtures', () => {
  it('loads the bundled demo M3U without network access', async () => {
    const playlist = await loadSourceConfig(
      {
        id: 'demo-m3u',
        name: 'Demo',
        type: 'm3u',
        url: 'demo/demo.m3u',
        epgUrl: 'demo/demo.xmltv',
        createdAt: 0,
        demo: true,
      },
      { includeVod: false },
    );
    expect(playlist.items.length).toBeGreaterThanOrEqual(8);
    expect(playlist.groups).toContain('Демо · Фильмы');
    expect(playlist.items.some((item) => item.url.endsWith('/demo/sample.mp4'))).toBe(true);
  });

  it('loads the bundled demo FXML catalog', async () => {
    const playlist = await loadSourceConfig({
      id: 'demo-fxml',
      name: 'Catalog',
      type: 'fxml',
      url: 'demo/demo.fxml',
      createdAt: 0,
      demo: true,
    });
    expect(playlist.items.length).toBe(6);
    expect(playlist.items.some((item) => item.kind === 'page')).toBe(true);
    expect(playlist.items.some((item) => item.name === 'Tears of Steel')).toBe(true);
  });
});
