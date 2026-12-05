/**
 * The saved source (per-playlist MAC/UA/proxy overrides) must travel with
 * every request the app makes for that playlist: the M3U root download, a
 * catalog page and all five Xtream API calls. Regression: identity only
 * reached some of them because the engines fetched without `ctx.source`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/settings';
import type { SourceConfig } from '../../src/data/models';
import { loadSourceConfig } from '../../src/data/source-loader';
import { clearPortalCache, loadPortalPage } from '../../src/data/portal-service';
import { sources } from '../../src/store/sources';

const PROVIDER = {
  sendIdentity: true,
  deviceMac: 'aa:bb:cc:dd:ee:ff',
  deviceId: 'device-1',
  userAgent: 'ProviderUA',
};

function textResponse(body: string, data?: unknown): Response {
  const bytes = new TextEncoder().encode(body);
  return {
    ok: true,
    status: 200,
    statusText: '',
    headers: { get: () => null },
    body: null,
    arrayBuffer: async () => bytes.buffer.slice(0),
    text: async () => (data === undefined ? body : JSON.stringify(data)),
  } as unknown as Response;
}

function source(
  id: string,
  type: SourceConfig['type'],
  url: string,
  extra: Partial<SourceConfig> = {},
): SourceConfig {
  return { id, name: id, type, url, createdAt: 0, provider: { ...PROVIDER }, ...extra };
}

function expectIdentity(requestUrl: string): void {
  const url = new URL(String(requestUrl));
  expect(url.searchParams.get('box_mac')).toBe(PROVIDER.deviceMac);
  expect(url.searchParams.get('device_id')).toBe(PROVIDER.deviceId);
  expect(url.searchParams.get('ua')).toBe(PROVIDER.userAgent);
}

beforeEach(() => {
  localStorage.clear();
  // Global identity is off: any identity in the requests comes from the source.
  saveSettings({ ...DEFAULT_SETTINGS, sendIdentity: false, deviceMac: '', deviceId: '', userAgent: '', proxyTemplate: '' });
  sources.value = [];
  clearPortalCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearPortalCache();
});

describe('provider identity reaches playlist fetches', () => {
  it('sends the source identity on the M3U root download', async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      textResponse('#EXTM3U\n#EXTINF:-1 group-title="G",One\nhttp://cdn/one.m3u8'),
    );
    vi.stubGlobal('fetch', fetchMock);

    const playlist = await loadSourceConfig(source('m3u-src', 'm3u', 'http://host/list.m3u'));

    expect(playlist.items).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectIdentity(String(fetchMock.mock.calls[0][0]));
  });

  it('routes the M3U root download through the source proxy template', async () => {
    const fetchMock = vi.fn(async (_url: string) => textResponse('#EXTM3U\n#EXTINF:-1,One\nhttp://cdn/one.m3u8'));
    vi.stubGlobal('fetch', fetchMock);

    await loadSourceConfig(
      source('proxy-src', 'm3u', 'http://host/list.m3u', {
        provider: { sendIdentity: false, proxyTemplate: 'http://proxy.local/?url={url}' },
      }),
    );

    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `http://proxy.local/?url=${encodeURIComponent('http://host/list.m3u')}`,
    );
  });

  it('sends the source identity when downloading an FXML catalog page', async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      textResponse(
        '<items><channel><title>A</title><stream_url>http://cdn/a.m3u8</stream_url></channel></items>',
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const page = await loadPortalPage('http://host/catalog.fxml', undefined, {
      source: source('fxml-src', 'fxml', 'http://host/catalog.fxml'),
    });

    expect(page.items).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectIdentity(String(fetchMock.mock.calls[0][0]));
  });
});

describe('provider identity reaches Xtream requests', () => {
  it('sends the source identity on all five API calls', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(String(url));
        if (url.includes('action=get_live_categories')) return textResponse('', [{ category_id: '1', category_name: 'News' }]);
        if (url.includes('action=get_live_streams')) return textResponse('', [{ name: 'One', stream_id: 11, category_id: '1' }]);
        if (url.includes('action=get_vod_categories')) return textResponse('', [{ category_id: '2', category_name: 'Movies' }]);
        if (url.includes('action=get_vod_streams')) return textResponse('', [{ name: 'Film', stream_id: 22, category_id: '2' }]);
        return textResponse('', { user_info: { auth: 1 } });
      }),
    );

    // The «Проверить» dialog loads exactly this shape: a draft source that is
    // not in the store yet, so fetchXtream must use options.source.
    const playlist = await loadSourceConfig(
      source('xtream-src', 'xtream', 'http://tv.example', { username: 'u', password: 'p' }),
    );

    expect(playlist.items.map((item) => item.id)).toEqual(['live:11', 'vod:22']);
    expect(calls).toHaveLength(5);
    for (const call of calls) expectIdentity(call);
  });
});
