import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGINAL_CREATE_OBJECT_URL = URL.createObjectURL;

describe('poster-cache', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    URL.createObjectURL = ORIGINAL_CREATE_OBJECT_URL;
  });

  it('returns optimized poster URLs directly without JS fetch or object URL allocation', async () => {
    const createObjectUrlSpy = vi.fn(() => 'blob:unexpected');
    URL.createObjectURL = createObjectUrlSpy;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { optimizePosterUrl, resolveCachedPoster, queueCachePoster } = await import('../../src/data/poster-cache');

    expect(optimizePosterUrl('https://st.kp.yandex.net/images/film_big/9389142.jpg', true)).toBe(
      'https://st.kp.yandex.net/images/film_iphone/iphone360_9389142.jpg',
    );
    expect(optimizePosterUrl('https://kinopoiskapiunofficial.tech/images/posters/kp/9389142.jpg', true)).toBe(
      'https://st.kp.yandex.net/images/film_iphone/iphone360_9389142.jpg',
    );
    expect(optimizePosterUrl('https://avatars.mds.yandex.net/get-kinopoisk-image/123/abc/x1000', true)).toBe(
      'https://avatars.mds.yandex.net/get-kinopoisk-image/123/abc/360',
    );
    expect(optimizePosterUrl('https://image.tmdb.org/t/p/w500/abc.jpg', true)).toBe(
      'https://image.tmdb.org/t/p/w342/abc.jpg',
    );
    expect(optimizePosterUrl('https://st.kp.yandex.net/images/film_big/9389142.jpg', false)).toBe(
      'https://st.kp.yandex.net/images/film_big/9389142.jpg',
    );

    expect(resolveCachedPoster('https://st.kp.yandex.net/images/film_big/9389142.jpg', true)).toBe(
      'https://st.kp.yandex.net/images/film_iphone/iphone360_9389142.jpg',
    );
    expect(resolveCachedPoster('https://image.tmdb.org/t/p/w500/test-poster.jpg')).toBe(
      'https://image.tmdb.org/t/p/w500/test-poster.jpg',
    );

    queueCachePoster('https://st.kp.yandex.net/images/film_big/9389142.jpg');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createObjectUrlSpy).not.toHaveBeenCalled();
  });

  it('slugifies Cyrillic actor names for TorrentKino filmography lookup', async () => {
    const { slugifyPersonName } = await import('../../src/ui/components/DescriptionPanel');
    expect(slugifyPersonName('Иван Янковский')).toBe('ivan-yankovskiy');
    expect(slugifyPersonName('Паулина Андреева')).toBe('paulina-andreeva');
    expect(slugifyPersonName('Юра Борисов')).toBe('yura-borisov');
    expect(slugifyPersonName('Зак Брафф')).toBe('zak-braff');
  });
});
