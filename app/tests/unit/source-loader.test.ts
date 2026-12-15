import { afterEach, describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { loadSourceContent } from '../../src/data/source-loader';
import { builtinEngineDefs } from '../../src/data/engines';

afterEach(() => {
  vi.unstubAllGlobals();
});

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

  it('loads a zipped M3U playlist fetched from the network', async () => {
    const m3u = '#EXTM3U\n#EXTINF:-1 group-title="G",One\nhttp://host/one.m3u8';
    const zip = zipSync({ 'list.m3u': new Uint8Array(strToU8(m3u)) });
    const buffer = new Uint8Array(zip).buffer;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: { get: () => 'application/zip' },
        body: null,
        arrayBuffer: async () => buffer,
        text: async () => '',
      })),
    );

    const playlist = await loadSourceContent('s1', 'http://host/upload.zip', 'auto');
    expect(playlist.type).toBe('m3u');
    expect(playlist.items.map((item) => item.name)).toEqual(['One']);
    expect(playlist.items[0].url).toBe('http://host/one.m3u8');
  });
});
