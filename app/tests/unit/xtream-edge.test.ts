import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchXtream,
  normalizeBaseUrl,
  parseXtreamInput,
  type XtreamCredentials,
} from '../../src/data/parsers/xtream';

const CREDS: XtreamCredentials = { origin: 'http://tv.example:8080', username: 'u', password: 'p' };

interface RouteMap {
  [fragment: string]: { status?: number; body?: unknown; text?: string; ok?: boolean };
}

function stubFetch(routes: RouteMap): ReturnType<typeof vi.fn> {
  const calls: string[] = [];
  const fn = vi.fn(async (url: string) => {
    calls.push(url);
    const action = /[?&]action=([^&]+)/.exec(url)?.[1];
    const fragment = action
      ? `action=${action}`
      : Object.keys(routes).find((key) => !key.startsWith('action=') && url.includes(key));
    if (!fragment || !routes[fragment]) return { ok: false, status: 404, text: async () => '' } as Response;
    const route = routes[fragment];
    return {
      ok: route.ok ?? (route.status ?? 200) < 400,
      status: route.status ?? 200,
      text: async () => (route.text !== undefined ? route.text : JSON.stringify(route.body)),
    } as Response;
  });
  vi.stubGlobal('fetch', fn);
  (fn as unknown as { calls: string[] }).calls = calls;
  return fn as unknown as ReturnType<typeof vi.fn>;
}

const INFO_ROUTE = { '/player_api.php?username=u&password=p': { body: { user_info: { auth: 1 } } } };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseXtreamInput edge cases', () => {
  it('prefers explicit credentials over query parameters', () => {
    expect(parseXtreamInput('http://host/player_api.php?username=a&password=b', ' user ', ' pass ')).toEqual({
      origin: 'http://host',
      username: 'user',
      password: 'pass',
    });
  });

  it('trims whitespace and accepts uppercase schemes', () => {
    expect(parseXtreamInput('  HTTP://Host:1234/path  ', 'u', 'p')).toEqual({
      origin: 'http://host:1234',
      username: 'u',
      password: 'p',
    });
  });

  it('accepts a host without a scheme', () => {
    expect(parseXtreamInput('host:8080', 'u', 'p')?.origin).toBe('http://host:8080');
  });

  it('rejects empty input, empty passwords and unparsable URLs', () => {
    expect(parseXtreamInput('', 'u', 'p')).toBeNull();
    expect(parseXtreamInput('http://host', 'u', '')).toBeNull();
    expect(parseXtreamInput('http://', 'u', 'p')).toBeNull();
  });

  it('normalises base URLs', () => {
    expect(normalizeBaseUrl('https://host:443/path/')).toBe('https://host');
    expect(normalizeBaseUrl('tv.example:8080')).toBe('http://tv.example:8080');
    expect(normalizeBaseUrl('')).toBe('');
  });

  it('rejects malformed hosts', () => {
    expect(normalizeBaseUrl('not a url')).toBe('');
  });
});

describe('fetchXtream error handling', () => {
  it('tolerates a failing categories request', async () => {
    stubFetch({
      ...INFO_ROUTE,
      'action=get_live_categories': { status: 500 },
      'action=get_live_streams': { body: [{ stream_id: 1, name: 'One', category_id: '9' }] },
      'action=get_vod_categories': { body: [] },
      'action=get_vod_streams': { body: [] },
    });

    const result = await fetchXtream(CREDS, 'src');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ name: 'One', group: 'Без группы' });
  });

  it('tolerates a failing VOD categories request', async () => {
    stubFetch({
      ...INFO_ROUTE,
      'action=get_live_categories': { body: [] },
      'action=get_live_streams': { body: [] },
      'action=get_vod_categories': { status: 503 },
      'action=get_vod_streams': { body: [{ stream_id: 2, name: 'Film', category_id: '7' }] },
    });

    const result = await fetchXtream(CREDS, 'src');
    expect(result.items[0]).toMatchObject({ group: 'Фильмы · Без группы', kind: 'movie' });
  });

  it('keeps live channels when the VOD endpoint breaks', async () => {
    stubFetch({
      ...INFO_ROUTE,
      'action=get_live_categories': { body: [{ category_id: '1', category_name: 'Live' }] },
      'action=get_live_streams': { body: [{ stream_id: 1, name: 'One', category_id: '1' }] },
      'action=get_vod_categories': { body: [] },
      'action=get_vod_streams': { status: 500 },
    });

    const result = await fetchXtream(CREDS, 'src');
    expect(result.items).toHaveLength(1);
    expect(result.warnings).toContain('xtream.vodFailed');
  });

  it('fails the whole load when the live stream list is unavailable', async () => {
    stubFetch({
      ...INFO_ROUTE,
      'action=get_live_categories': { body: [{ category_id: '1', category_name: 'Live' }] },
      'action=get_live_streams': { status: 500 },
    });

    await expect(fetchXtream(CREDS, 'src')).rejects.toThrow(/HTTP 500/);
  });

  it('reports HTTP errors and invalid JSON from the auth endpoint', async () => {
    stubFetch({ '/player_api.php?username=u&password=p': { status: 500 } });
    await expect(fetchXtream(CREDS, 'src')).rejects.toThrow(/HTTP 500/);

    vi.unstubAllGlobals();
    stubFetch({ '/player_api.php?username=u&password=p': { text: '<html>login</html>' } });
    await expect(fetchXtream(CREDS, 'src')).rejects.toThrow(/invalid JSON/);
  });

  it('uses a generic message when auth fails without a server message', async () => {
    stubFetch({ '/player_api.php?username=u&password=p': { body: { user_info: { auth: 0 } } } });
    await expect(fetchXtream(CREDS, 'src')).rejects.toThrow('Xtream: авторизация не удалась');
  });

  it('skips VOD requests when includeVod is false', async () => {
    const fetchMock = stubFetch({
      ...INFO_ROUTE,
      'action=get_live_categories': { body: [] },
      'action=get_live_streams': { body: [{ stream_id: 1, name: 'One' }] },
    });

    const result = await fetchXtream(CREDS, 'src', { includeVod: false });
    expect(result.items).toHaveLength(1);
    expect(result.warnings).toEqual(['xtream.seriesDisabled']);
    const urls = (fetchMock as unknown as { calls: string[] }).calls;
    expect(urls.some((url) => url.includes('get_vod'))).toBe(false);
  });
});

describe('fetchXtream item mapping', () => {
  it('handles missing names, unknown categories and archive flags', async () => {
    stubFetch({
      ...INFO_ROUTE,
      'action=get_live_categories': { body: [{ category_id: '1', category_name: '' }] },
      'action=get_live_streams': {
        body: [
          { stream_id: 7, name: '', category_id: '1', tv_archive: 0 },
          { stream_id: 8, name: ' Eighth ', category_id: '5', tv_archive: 1, tv_archive_duration: 24, num: 8 },
          { stream_id: null, name: 'No id' },
        ],
      },
      'action=get_vod_categories': { body: [] },
      'action=get_vod_streams': { body: [] },
    });

    const result = await fetchXtream(CREDS, 'src');
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      id: 'live:7',
      name: 'Канал 7',
      group: 'Без группы',
      catchup: undefined,
    });
    expect(result.items[1]).toMatchObject({
      id: 'live:8',
      name: 'Eighth',
      number: 8,
      catchup: 'default',
      description: 'Архив 24 ч',
    });
  });

  it('encodes credentials in generated URLs', async () => {
    stubFetch({
      '/player_api.php?username=u%20ser&password=p%40ss%2F1': { body: { user_info: { auth: 1 } } },
      'action=get_live_categories': { body: [] },
      'action=get_live_streams': { body: [{ stream_id: 5, name: 'One' }] },
      'action=get_vod_categories': { body: [] },
      'action=get_vod_streams': { body: [] },
    });

    const result = await fetchXtream(
      { origin: 'http://tv.example', username: 'u ser', password: 'p@ss/1' },
      'src',
    );
    expect(result.items[0].url).toBe('http://tv.example/live/u%20ser/p%40ss%2F1/5.m3u8');
    expect(result.epgUrl).toBe('http://tv.example/xmltv.php?username=u%20ser&password=p%40ss%2F1');
  });

  it('returns an empty item list for an empty panel', async () => {
    stubFetch({
      ...INFO_ROUTE,
      'action=get_live_categories': { body: [] },
      'action=get_live_streams': { body: [] },
      'action=get_vod_categories': { body: [] },
      'action=get_vod_streams': { body: [] },
    });

    const result = await fetchXtream(CREDS, 'src');
    expect(result.items).toEqual([]);
    expect(result.groups).toEqual([]);
    expect(result.warnings).toEqual(['xtream.seriesDisabled']);
  });

  it('defaults the VOD extension to mp4', async () => {
    stubFetch({
      ...INFO_ROUTE,
      'action=get_live_categories': { body: [] },
      'action=get_live_streams': { body: [] },
      'action=get_vod_categories': { body: [] },
      'action=get_vod_streams': { body: [{ stream_id: 9, name: 'Film' }] },
    });

    const result = await fetchXtream(CREDS, 'src');
    expect(result.items[0].url).toBe('http://tv.example:8080/movie/u/p/9.mp4');
  });
});
