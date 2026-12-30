import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem } from '../../src/data/models';
import {
  cleanTrailerQueryTitle,
  clearTrailerCache,
  resolveTrailersForCard,
  scoreTrailerCandidate,
} from '../../src/media/trailer-service';
import { PlayerController } from '../../src/media/player';
import { initialPlayerState, player } from '../../src/media/player-state';
import { clearHistory, history } from '../../src/store/history';
import { DEFAULT_SETTINGS, updateSettings } from '../../src/core/settings';

function makeVideoStub(canPlayHls = true): HTMLVideoElement {
  const video = document.createElement('video');
  Object.defineProperty(video, 'duration', { configurable: true, get: () => 120 });
  let cur = 45;
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => cur,
    set: (v: number) => {
      cur = v;
    },
  });
  video.canPlayType = vi.fn((type: string) => (canPlayHls && /mpegurl/i.test(type) ? 'probably' : ''));
  video.play = vi.fn().mockResolvedValue(undefined);
  video.pause = vi.fn();
  video.load = vi.fn();
  return video;
}

describe('trailer-service', () => {
  beforeEach(() => {
    clearTrailerCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearTrailerCache();
    vi.restoreAllMocks();
  });

  it('cleanTrailerQueryTitle strips episode tags, brackets, and years', () => {
    expect(cleanTrailerQueryTitle('Дорогуша · S02')).toBe('Дорогуша');
    expect(cleanTrailerQueryTitle('Триггер [S04E08]')).toBe('Триггер');
    expect(cleanTrailerQueryTitle('Дюна: Часть вторая (2024)')).toBe('Дюна: Часть вторая');
  });

  it('scoreTrailerCandidate ranks official Russian trailer highest and filters noise', () => {
    const query = { title: 'Дорогуша', origTitle: 'Sweetpea', year: '2026', kind: 'series' as const };

    const fullRu = scoreTrailerCandidate(
      { id: '1', title: 'Дорогуша (2 сезон) — Русский трейлер (2026)', durationSec: 98, author: 'Кинопоиск Премьеры' },
      query,
    );
    const teaser = scoreTrailerCandidate(
      { id: '2', title: 'Дорогуша (2 сезон) — Русский тизер-трейлер (2026)', durationSec: 37, author: 'Melor Film' },
      query,
    );
    expect(fullRu).toBeGreaterThan(teaser);
    expect(teaser).toBeGreaterThan(25);

    // Rejects reviews, fan concepts, wrong titles, and bad durations
    expect(
      scoreTrailerCandidate(
        { id: '3', title: 'Дорогуша — Обзор и разбор трейлера (2026)', durationSec: 180, author: 'Blog' },
        query,
      ),
    ).toBe(-1000);
    expect(
      scoreTrailerCandidate(
        { id: '4', title: 'Дорогуша — Фан-трейлер концепт (2026)', durationSec: 110, author: 'Fan' },
        query,
      ),
    ).toBe(-1000);
    expect(
      scoreTrailerCandidate(
        { id: '5', title: 'Дорогуша 1 серия полностью', durationSec: 180, author: 'Pirate' },
        query,
      ),
    ).toBe(-1000);
    expect(
      scoreTrailerCandidate(
        { id: '6', title: 'Дорогуша — Трейлер (2026)', durationSec: 15, author: 'Short' },
        query,
      ),
    ).toBe(-1000);
    expect(
      scoreTrailerCandidate(
        { id: '7', title: 'Дорогуша — Трейлер (2026)', durationSec: 450, author: 'Long' },
        query,
      ),
    ).toBe(-1000);
    expect(
      scoreTrailerCandidate(
        { id: '8', title: 'Совершенно другой фильм — Русский трейлер (2026)', durationSec: 120, author: 'Кинопоиск' },
        query,
      ),
    ).toBe(-1000);

    // Wrong year hard-rejected
    const wrongYear = scoreTrailerCandidate(
      { id: '9', title: 'Дорогуша — Трейлер (2012)', durationSec: 120, author: 'Channel' },
      query,
    );
    expect(wrongYear).toBe(-1000);
  });

  it('rejects 1998 Dirty Work trailer for 2026 movie, checks publicationTs & description meta year, and allows modest series season gap', () => {
    const dirtyHands2026 = {
      title: 'Грязная работа',
      origTitle: 'Dirty Hands',
      year: '2026',
      kind: 'movie' as const,
    };

    // Exact bug reproduction: 1998 trailer re-uploaded in 2026
    expect(
      scoreTrailerCandidate(
        {
          id: 'dw1998',
          title: 'Официальный трейлер "Грязная работа (1998)"',
          durationSec: 155,
          author: 'rukino.ru',
          publicationTs: '2026-02-15T22:29:58',
        },
        dirtyHands2026,
      ),
    ).toBe(-1000);

    // Time-travel rejection: year-less title uploaded long before release year
    expect(
      scoreTrailerCandidate(
        {
          id: 'oldUpload',
          title: 'Грязная работа — Официальный трейлер',
          durationSec: 120,
          author: 'Channel',
          publicationTs: '2018-05-01T10:00:00',
        },
        dirtyHands2026,
      ),
    ).toBe(-1000);

    // Description metadata year rejection
    expect(
      scoreTrailerCandidate(
        {
          id: 'descOldYear',
          title: 'Грязная работа — Русский трейлер',
          durationSec: 120,
          author: 'Channel',
          description: 'Год выхода: 1998. Комедия',
        },
        dirtyHands2026,
      ),
    ).toBe(-1000);

    // Historical plot year in description must NOT reject
    expect(
      scoreTrailerCandidate(
        {
          id: 'descPlotYear',
          title: 'Грязная работа — Русский трейлер',
          durationSec: 120,
          author: 'Channel',
          description: 'События разворачиваются в 1942 году',
        },
        dirtyHands2026,
      ),
    ).toBeGreaterThanOrEqual(25);

    // Multi-season series tolerance (diff <= 6 allowed with season marker, larger gap rejected)
    const triggerSeries = { title: 'Триггер', year: '2026', kind: 'series' as const };
    expect(
      scoreTrailerCandidate(
        {
          id: 'tr2020',
          title: 'Триггер (1 сезон) — Русский трейлер (2020)',
          durationSec: 120,
          author: 'Кинопоиск',
        },
        triggerSeries,
      ),
    ).toBeGreaterThanOrEqual(25);
    expect(
      scoreTrailerCandidate(
        {
          id: 'tr2014',
          title: 'Триггер (1 сезон) — Русский трейлер (2014)',
          durationSec: 120,
          author: 'Кинопоиск',
        },
        triggerSeries,
      ),
    ).toBe(-1000);
  });

  it('resolveTrailersForCard rejects 1998 Russian result and falls back to origTitle search', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = decodeURIComponent(String(input));
      if (url.includes('rutube.ru/api/search/video/')) {
        if (url.includes('Dirty Hands')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 'dh2026',
                  title: 'Dirty Hands (2026) Official Trailer',
                  duration: 132,
                  author: { name: 'Official Studio' },
                  publication_ts: '2026-03-01T12:00:00',
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 'dw1998',
                title: 'Официальный трейлер "Грязная работа (1998)"',
                duration: 155,
                author: { name: 'rukino.ru' },
                publication_ts: '2026-02-15T22:29:58',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('rutube.ru/api/play/options/dh2026/')) {
        return new Response(
          JSON.stringify({ video_balancer: { m3u8: 'https://bl.rutube.ru/route/dh2026.m3u8' } }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const resolved = await resolveTrailersForCard({
      title: 'Грязная работа',
      origTitle: 'Dirty Hands',
      year: '2026',
      kind: 'movie',
    });
    expect(resolved).toHaveLength(1);
    expect(resolved[0]).toMatchObject({
      id: 'dh2026',
      url: 'https://bl.rutube.ru/route/dh2026.m3u8',
    });
    expect(fetchSpy.mock.calls.length).toBe(4); // ru+year, ru no year, origTitle+year, play(dh2026)
  });

  it('rejects foreign movies/cartoons for Russian series "Великолепная пятёрка" and rejects series for movies', () => {
    const vpSeries = {
      title: 'Великолепная пятерка',
      year: '2026',
      kind: 'series' as const,
      ru: true,
      country: 'Россия',
    };

    // Korean movie with subtitles
    expect(
      scoreTrailerCandidate(
        {
          id: 'kr-sub',
          title: 'Великолепная пятерка — Русский трейлер 2 (субтитры, фильм, 2025)',
          durationSec: 71,
          author: 'CANALFILM',
        },
        vpSeries,
      ),
    ).toBe(-1000);

    // Cartoon
    expect(
      scoreTrailerCandidate(
        {
          id: 'cartoon',
          title: 'Великолепная пятерка — Трейлер мультфильма (2023)',
          durationSec: 64,
          author: 'Кино Трейлеры',
        },
        vpSeries,
      ),
    ).toBe(-1000);

    // Foreign origin stated in description (even without "фильм" in title)
    expect(
      scoreTrailerCandidate(
        {
          id: 'kr-desc',
          title: 'Великолепная пятёрка — Трейлер (2025)',
          durationSec: 90,
          author: 'Channel',
          description: '«Великолепная пятёрка» (2025) — южнокорейский фантастический боевик',
        },
        vpSeries,
      ),
    ).toBe(-1000);

    // Real Russian series trailer
    const realSeries = scoreTrailerCandidate(
      {
        id: 'vp-real',
        title: 'Великолепная пятёрка/Сериал/2026/8сезон/Трейлер',
        durationSec: 30,
        author: 'Трейлеры',
      },
      vpSeries,
    );
    expect(realSeries).toBeGreaterThanOrEqual(25);

    // Movie card rejects series trailer
    const movieQuery = {
      title: 'Триггер',
      year: '2026',
      kind: 'movie' as const,
    };
    expect(
      scoreTrailerCandidate(
        {
          id: 'tr-series',
          title: 'Триггер (сериал, 2026) — трейлер',
          durationSec: 112,
          author: 'Кинопоиск',
        },
        movieQuery,
      ),
    ).toBe(-1000);
  });

  it('resolveTrailersForCard falls back without year, resolves m3u8, and caches results', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('rutube.ru/api/search/video/')) {
        if (url.includes('2026')) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 'vid1',
                title: 'Триггер 4 — Русский трейлер',
                duration: 112,
                thumbnail_url: 'https://pic.rutube.ru/1.jpg',
                author: { name: 'Кинопоиск Премьеры' },
              },
              {
                id: 'vid2',
                title: 'Триггер 4 — Тизер-трейлер',
                duration: 45,
                author: { name: 'Melor Film' },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('rutube.ru/api/play/options/vid1/')) {
        return new Response(
          JSON.stringify({ video_balancer: { m3u8: 'https://bl.rutube.ru/route/vid1.m3u8' } }),
          { status: 200 },
        );
      }
      if (url.includes('rutube.ru/api/play/options/vid2/')) {
        return new Response(
          JSON.stringify({ video_balancer: { m3u8: 'https://bl.rutube.ru/route/vid2.m3u8' } }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const first = await resolveTrailersForCard({ title: 'Триггер', year: '2026', kind: 'series' });
    expect(first).toHaveLength(2);
    expect(first[0]).toMatchObject({
      id: 'vid1',
      url: 'https://bl.rutube.ru/route/vid1.m3u8',
      durationSec: 112,
    });
    const callsAfterFirst = fetchSpy.mock.calls.length;
    expect(callsAfterFirst).toBe(4); // search(year) + search(no year) + play(vid1) + play(vid2)

    const second = await resolveTrailersForCard({ title: 'Триггер', year: '2026', kind: 'series' });
    expect(second).toEqual(first);
    expect(fetchSpy.mock.calls.length).toBe(callsAfterFirst); // served from cache
  });

  it('rejects partial/prefix title collisions like "Король и Шут", "Король Лев 3", "King Conan" for Indian movie "Король" (King)', () => {
    const kingMovie = {
      title: 'Король',
      origTitle: 'King',
      year: '2026',
      kind: 'movie' as const,
      country: 'Индия',
    };

    expect(
      scoreTrailerCandidate(
        { id: 'kish', title: 'Король и Шут. Навсегда — Трейлер (2026)', durationSec: 103, author: 'Кинопоиск' },
        kingMovie,
      ),
    ).toBe(-1000);

    expect(
      scoreTrailerCandidate(
        { id: 'lion3', title: 'Король Лев 3: КИОН (Трейлер 2026)', durationSec: 114, author: 'Cinematic Kingdom' },
        kingMovie,
      ),
    ).toBe(-1000);

    expect(
      scoreTrailerCandidate(
        { id: 'conan', title: 'King Conan — Teaser Trailer (2026)', durationSec: 152, author: 'Channel' },
        kingMovie,
      ),
    ).toBe(-1000);

    expect(
      scoreTrailerCandidate(
        { id: 'sequel', title: 'Король 2 — Русский трейлер (2026)', durationSec: 120, author: 'Кинопоиск' },
        kingMovie,
      ),
    ).toBe(-1000);

    // Exact matches (RU, dual RU/EN, EN with cast after pipe, quoted) still pass cleanly
    expect(
      scoreTrailerCandidate(
        { id: 'ok-ru', title: 'Король (2026) — Официальный русский трейлер', durationSec: 130, author: 'Кинопоиск' },
        kingMovie,
      ),
    ).toBeGreaterThanOrEqual(25);

    expect(
      scoreTrailerCandidate(
        { id: 'ok-dual', title: 'Король / King (2026) — Русский трейлер', durationSec: 130, author: 'Channel' },
        kingMovie,
      ),
    ).toBeGreaterThanOrEqual(25);

    expect(
      scoreTrailerCandidate(
        { id: 'ok-en', title: 'King (2026) | Official Trailer | Shah Rukh Khan', durationSec: 130, author: 'Red Chillies' },
        kingMovie,
      ),
    ).toBeGreaterThanOrEqual(25);

    expect(
      scoreTrailerCandidate(
        { id: 'ok-india', title: 'Индийский фильм Король 2026 — Трейлер', durationSec: 120, author: 'Indian Movies' },
        kingMovie,
      ),
    ).toBeGreaterThanOrEqual(25);
  });
});

describe('PlayerController trailer flags', () => {
  let controller: PlayerController;
  let video: HTMLVideoElement;

  beforeEach(() => {
    localStorage.clear();
    clearHistory();
    player.value = { ...initialPlayerState };
    controller = new PlayerController();
    video = makeVideoStub(true);
    controller.attach(video);
  });

  afterEach(() => {
    controller.close();
    controller.detach();
    updateSettings({ playerEngine: DEFAULT_SETTINGS.playerEngine });
  });

  it('noHistory prevents watch history writes and forceNative overrides hlsjs preference', () => {
    updateSettings({ playerEngine: 'hlsjs' });
    const trailer: MediaItem = {
      id: 'trailer:vid1',
      name: 'Трейлер',
      url: 'https://bl.rutube.ru/route/vid1.m3u8',
      kind: 'movie',
      noHistory: true,
      forceNative: true,
    };
    controller.open([trailer], 0, 'trailer', 'Трейлер', 0);
    expect(player.value.engine).toBe('native');
    expect(player.value.resumeOffer).toBeUndefined();
    expect(history.value).toHaveLength(0);

    controller.close();
    expect(history.value).toHaveLength(0);
  });
});
