import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchXtream, normalizeBaseUrl, parseXtreamInput } from '../../src/data/parsers/xtream';

const JSON_HEADERS = { ok: true, status: 200, text: async () => '' };

function response(data: unknown) {
  return { ok: true, status: 200, text: async () => JSON.stringify(data) } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseXtreamInput', () => {
  it('builds credentials from host, login and password', () => {
    expect(parseXtreamInput('http://tv.example:8080', 'user', 'pass')).toEqual({
      origin: 'http://tv.example:8080',
      username: 'user',
      password: 'pass',
    });
  });

  it('extracts credentials from player_api.php', () => {
    expect(parseXtreamInput('http://tv.example/player_api.php?username=u&password=p')).toEqual({
      origin: 'http://tv.example',
      username: 'u',
      password: 'p',
    });
  });

  it('supports get.php links and normalises the base', () => {
    expect(normalizeBaseUrl('tv.example:8080/')).toBe('http://tv.example:8080');
    expect(parseXtreamInput('http://tv.example/get.php?username=u&password=p&type=m3u_plus')).toMatchObject({
      origin: 'http://tv.example',
      username: 'u',
    });
  });

  it('rejects incomplete credentials', () => {
    expect(parseXtreamInput('http://tv.example', '', '')).toBeNull();
  });
});

describe('fetchXtream', () => {
  it('loads live channels and VOD with playable URLs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/player_api.php?username=u&password=p')) {
          return response({ user_info: { auth: 1 }, server_info: { url: 'tv.example' } });
        }
        if (url.includes('action=get_live_categories')) {
          return response([{ category_id: '1', category_name: 'News' }]);
        }
        if (url.includes('action=get_live_streams')) {
          return response([
            { num: 1, name: 'One', stream_id: 11, stream_icon: 'http://img/1.png', epg_channel_id: 'one', category_id: '1', tv_archive: 1, tv_archive_duration: 48 },
          ]);
        }
        if (url.includes('action=get_vod_categories')) {
          return response([{ category_id: '2', category_name: 'Movies' }]);
        }
        if (url.includes('action=get_vod_streams')) {
          return response([{ name: 'Film', stream_id: 22, container_extension: 'mkv', category_id: '2' }]);
        }
        return { ...JSON_HEADERS, text: async () => '[]' } as Response;
      }),
    );

    const result = await fetchXtream({ origin: 'http://tv.example', username: 'u', password: 'p' }, 'src1');
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      id: 'live:11',
      name: 'One',
      group: 'News',
      kind: 'live',
      tvgId: 'one',
      url: 'http://tv.example/live/u/p/11.m3u8',
    });
    expect(result.items[0].altUrls).toEqual(['http://tv.example/live/u/p/11.ts']);
    expect(result.items[1]).toMatchObject({
      id: 'vod:22',
      name: 'Film',
      group: 'Фильмы · Movies',
      kind: 'movie',
      url: 'http://tv.example/movie/u/p/22.mkv',
    });
    expect(result.epgUrl).toContain('/xmltv.php?username=u&password=p');
    expect(result.warnings).toContain('xtream.seriesDisabled');
  });

  it('throws on failed authentication', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response({ user_info: { auth: 0, message: 'Bad login' } })),
    );
    await expect(fetchXtream({ origin: 'http://tv.example', username: 'u', password: 'p' }, 'src1')).rejects.toThrow(
      'Bad login',
    );
  });
});
