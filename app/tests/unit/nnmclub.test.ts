/**
 * The NNM-Club parser must claim only its own host. A foreign catalog can
 * carry an nnmclub.to URL in its query string (the noname release page embeds
 * the .torrent download URL), and a substring match used to hijack it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { createHostDeps } from '../../src/modules/deps';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { parserForUrl } from '../../src/modules/registry';

const ENGINE_ID = 'sp.engine.page';
const MODULE_ID = 'sp.parser.nnmclub';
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

beforeAll(async () => {
  await uninstallModule(MODULE_ID);
  await uninstallModule(ENGINE_ID);
  expect((await installModuleZip(buildModuleZip('page-engine'), createHostDeps())).ok).toBe(true);
  expect((await installModuleZip(buildModuleZip('nnmclub'), createHostDeps())).ok).toBe(true);
});

describe('nnmclub parser matching', () => {
  it('claims its own hosts and internal scheme', () => {
    expect(parserForUrl('https://nnmclub.to/forum/portal.php')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://www.nnmclub.to/')?.id).toBe(MODULE_ID);
    expect(parserForUrl('nnm://topic/123')?.id).toBe(MODULE_ID);
  });

  it('does not claim another catalog that embeds an nnmclub.to URL', () => {
    const release =
      'http://192.168.1.82/noname/index.php?t=https://nnmclub.to/forum/download.php?id=1&idp=2';
    expect(parserForUrl(release)).toBeUndefined();
  });
});

const TOPIC_HTML = `<html><head><title>Test :: NNM-Club</title></head><body>
  <span class="postbody">Story</span>
  <a href="magnet:?xt=urn:btih:aaaaaaaa">m</a>
</body></html>`;
// Guests get no download link on the topic page; the catalog row supplies it.
const SINGLE_TORRENT = `d8:announce22:udp://opentor.net:69694:infod6:lengthi1000e4:name8:test.mkv12:piece lengthi16384e6:pieces20:${'a'.repeat(20)}ee`;

function base64(text: string): string {
  return Buffer.from(text, 'binary').toString('base64');
}

/** Just enough bencode for the .torrent fixtures below. */
function bencode(value: unknown): string {
  if (typeof value === 'number') return `i${value}e`;
  if (typeof value === 'string') return `${Buffer.byteLength(value, 'binary')}:${value}`;
  if (Array.isArray(value)) return `l${value.map(bencode).join('')}e`;
  const dict = value as Record<string, unknown>;
  return `d${Object.keys(dict).map((key) => `${bencode(key)}${bencode(dict[key])}`).join('')}e`;
}

// A bare string instead of a list is a broken tier; the old regex also glued
// the bencode that follows each URL into the "URL" itself.
const BROKEN_ANNOUNCE_LIST = bencode({
  'announce-list': [
    ['http://a.example:6969/announce', 'udp://b.example:6969/announce'],
    'udp://not-a-tier.example:6969/announce',
  ],
  info: { length: 1000, name: 'test.mkv' },
});

function streamOf(itemUrl: string): string {
  return decodeURIComponent(new URL(itemUrl).searchParams.get('link') || '');
}

describe('nnmclub release page', () => {
  it('reads the catalog download link for the torrent and keeps the requested url', async () => {
    const calls: string[] = [];
    const deps = {
      ...createHostDeps(),
      fetchProxied: async (url: string, options?: { headers?: Record<string, string> }) => {
        calls.push(url);
        if (url.includes('viewtopic.php')) {
          return JSON.stringify({ status: 200, setCookie: [], bodyBase64: base64(TOPIC_HTML) });
        }
        if (url.includes('download.php')) {
          expect(options?.headers?.Referer).toContain('viewtopic.php');
          return JSON.stringify({ status: 200, setCookie: [], bodyBase64: base64(SINGLE_TORRENT) });
        }
        throw new Error(`unexpected fetch ${url}`);
      },
    };
    await uninstallModule(MODULE_ID);
    expect((await installModuleZip(buildModuleZip('nnmclub'), deps)).ok).toBe(true);

    const download = 'https://nnmclub.to/forum/download.php?id=42';
    const url = `nnm://topic/1?dl=${encodeURIComponent(download)}`;
    const page = await parserForUrl(url)?.loadPage?.({ sourceId: '', url, titleHint: '' });
    expect(page?.url).toBe(url);
    expect(calls.some((entry) => entry.includes('download.php?id=42'))).toBe(true);
    expect(page?.items).toHaveLength(1);
    expect(page?.items[0]).toMatchObject({ name: 'Смотреть', kind: 'movie', directPlay: false });
    expect(page?.items[0].url).toContain('index=1');
    // The announce key still reaches the magnet through the bdecoded dict.
    expect(streamOf(String(page?.items[0].url))).toContain('tr=udp://opentor.net:6969');
  });

  it('reads announce tiers from the torrent without gluing raw bencode', async () => {
    const deps = {
      ...createHostDeps(),
      fetchProxied: async (url: string) => {
        if (url.includes('viewtopic.php')) {
          return JSON.stringify({ status: 200, setCookie: [], bodyBase64: base64(TOPIC_HTML) });
        }
        if (url.includes('download.php')) {
          return JSON.stringify({ status: 200, setCookie: [], bodyBase64: base64(BROKEN_ANNOUNCE_LIST) });
        }
        throw new Error(`unexpected fetch ${url}`);
      },
    };
    await uninstallModule(MODULE_ID);
    expect((await installModuleZip(buildModuleZip('nnmclub'), deps)).ok).toBe(true);

    const download = 'https://nnmclub.to/forum/download.php?id=43';
    const url = `nnm://topic/2?dl=${encodeURIComponent(download)}`;
    const page = await parserForUrl(url)?.loadPage?.({ sourceId: '', url, titleHint: '' });
    expect(page?.items).toHaveLength(1);
    const stream = streamOf(String(page?.items[0].url));
    const trackers = stream
      .split('&')
      .filter((part) => part.startsWith('tr='))
      .map((part) => part.slice(3));
    expect(trackers).toContain('http://a.example:6969/announce');
    expect(trackers).toContain('udp://b.example:6969/announce');
    expect(trackers).toContain('http://bt.searchtor.to/announce');
    expect(trackers).not.toContain('udp://not-a-tier.example:6969/announce');
    // The old regex glued the following bencode into the URL ("...announce" + "l29:...").
    expect(trackers.some((tracker) => /\d+:/.test(tracker))).toBe(false);
  });

  it('does not hang when a .torrent download returns an HTML error page', async () => {
    const deps = {
      ...createHostDeps(),
      fetchProxied: async (url: string) => {
        if (url.includes('viewtopic.php')) {
          return JSON.stringify({ status: 200, setCookie: [], bodyBase64: base64(TOPIC_HTML) });
        }
        if (url.includes('download.php')) {
          return JSON.stringify({ status: 200, setCookie: [], bodyBase64: base64('<html>403 Forbidden</html>') });
        }
        throw new Error(`unexpected fetch ${url}`);
      },
    };
    await uninstallModule(MODULE_ID);
    expect((await installModuleZip(buildModuleZip('nnmclub'), deps)).ok).toBe(true);

    const download = 'https://nnmclub.to/forum/download.php?id=44';
    const url = `nnm://topic/3?dl=${encodeURIComponent(download)}`;
    const page = await parserForUrl(url)?.loadPage?.({ sourceId: '', url, titleHint: '' });
    expect(page?.items).toHaveLength(1);
    expect(page?.items[0]).toMatchObject({ name: 'Смотреть', directPlay: false });
  });
});

