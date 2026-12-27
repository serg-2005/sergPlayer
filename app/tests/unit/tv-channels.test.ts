import { beforeEach, describe, expect, it } from 'vitest';
import { buildTvChannelsPayload } from '../../src/core/tv-channels';
import type { FavoriteEntry, HistoryEntry, SeriesWatchRecord } from '../../src/data/models';
import { favoriteEntries, favorites } from '../../src/store/favorites';
import { history, seriesProgress } from '../../src/store/history';
import { sources } from '../../src/store/sources';

describe('tv-channels grouping and deduplication', () => {
  beforeEach(() => {
    sources.value = [
      { id: 'rutor', name: 'Rutor', type: 'm3u', url: 'https://example.com', createdAt: 0 },
      { id: 'iptv', name: 'IPTV', type: 'm3u', url: 'https://example.com/tv.m3u', createdAt: 0 },
    ];
    favorites.value = [];
    favoriteEntries.value = [];
    history.value = [];
    seriesProgress.value = [];
  });

  it('collapses multiple watched episodes of the same series into one recent card with latest resume data', () => {
    const rec: SeriesWatchRecord = {
      seriesKey: 'card:series:tulsa:2026',
      cardId: 'series:tulsa:2026',
      kpId: '12345',
      title: 'Король Талсы',
      logo: 'https://img.example.com/tulsa.jpg',
      sourceId: 'rutor',
      pageUrl: 'rutor://torrent/1110730',
      lastEntryKey: 'rutor|ep2',
      lastPosition: 640,
      lastDuration: 2400,
      watchedEpisodes: ['1:1', '1:2'],
      lastSeason: 4,
      lastEpisode: 2,
      totalEpisodes: 10,
      knownLatestNum: 40002,
      updatedAt: 2000,
    };
    const ep1: HistoryEntry = {
      key: 'rutor|ep1',
      sourceId: 'rutor',
      itemId: 'ep1',
      name: 'Tulsa.King.S04E01.1080p.mkv',
      url: 'http://127.0.0.1:8080/ep1',
      logo: 'https://img.example.com/tulsa.jpg',
      kind: 'movie',
      position: 2300,
      duration: 2400,
      updatedAt: 1000,
      seriesKey: rec.seriesKey,
      cardId: rec.cardId,
      kpId: rec.kpId,
      seriesTitle: rec.title,
      season: 4,
      episode: 1,
    };
    const ep2: HistoryEntry = {
      ...ep1,
      key: 'rutor|ep2',
      itemId: 'ep2',
      name: 'Tulsa.King.S04E02.1080p.mkv',
      url: 'http://127.0.0.1:8080/ep2',
      position: 640,
      updatedAt: 2000,
      episode: 2,
    };
    seriesProgress.value = [rec];
    history.value = [ep1, ep2];

    const payload = buildTvChannelsPayload();
    const recent = payload.channels.find((c) => c.key === 'recent')!.programs;
    expect(recent).toHaveLength(1);
    expect(recent[0].id).toBe('recent:series:card:series:tulsa:2026');
    expect(recent[0].title).toBe('Король Талсы');
    expect(recent[0].description).toContain('S04E02');
    expect(recent[0].description).toContain('2/10');
    expect(recent[0].playbackPositionMillis).toBe(640_000);
    expect(recent[0].intentUri).toContain('itemId=ep2');
    expect(recent[0].intentUri).toContain('startAt=640');
  });

  it('collapses multi-file release entries without seriesProgress by cardId, pageUrl, title, or poster+description', () => {
    history.value = [
      {
        key: 'rutor|f1',
        sourceId: 'rutor',
        itemId: 'f1',
        name: 'Show.Name.S01E01.mkv',
        url: 'http://127.0.0.1/f1',
        logo: 'https://img.example.com/s1.jpg',
        kind: 'movie',
        position: 100,
        duration: 1800,
        updatedAt: 1000,
        list: { pageUrl: 'rutor://torrent/99', cardId: 'series:show:2026' },
      },
      {
        key: 'rutor|f2',
        sourceId: 'rutor',
        itemId: 'f2',
        name: 'Show.Name.S01E02.mkv',
        url: 'http://127.0.0.1/f2',
        logo: 'https://img.example.com/s1.jpg',
        kind: 'movie',
        position: 200,
        duration: 1800,
        updatedAt: 2000,
        list: { pageUrl: 'rutor://torrent/99', cardId: 'series:show:2026' },
      },
      {
        key: 'rutor|b1',
        sourceId: 'rutor',
        itemId: 'b1',
        name: 'Other.Series.S02E01.mkv',
        url: 'http://127.0.0.1/b1',
        logo: 'https://img.example.com/other.jpg',
        kind: 'movie',
        position: 120,
        duration: 1800,
        updatedAt: 1500,
      },
      {
        key: 'rutor|b2',
        sourceId: 'rutor',
        itemId: 'b2',
        name: 'Other.Series.S02E03.mkv',
        url: 'http://127.0.0.1/b2',
        logo: 'https://img.example.com/other.jpg',
        kind: 'movie',
        position: 300,
        duration: 1800,
        updatedAt: 2500,
      },
      {
        key: 'rutor|p1',
        sourceId: 'rutor',
        itemId: 'p1',
        name: 'Part Alpha',
        url: 'http://127.0.0.1/p1',
        logo: 'https://img.example.com/same.jpg',
        group: 'Same desc',
        kind: 'movie',
        position: 60,
        duration: 900,
        updatedAt: 500,
      },
      {
        key: 'rutor|p2',
        sourceId: 'rutor',
        itemId: 'p2',
        name: 'Part Beta',
        url: 'http://127.0.0.1/p2',
        logo: 'https://img.example.com/same.jpg',
        group: 'Same desc',
        kind: 'movie',
        position: 90,
        duration: 900,
        updatedAt: 600,
      },
    ];

    const recent = buildTvChannelsPayload().channels.find((c) => c.key === 'recent')!.programs;
    // Note: Part Alpha/Beta have different names so their descriptions differ unless equal;
    // Show.Name and Other.Series collapse into 1 each.
    expect(recent.filter((p) => /Show Name/i.test(p.title))).toHaveLength(1);
    expect(recent.filter((p) => /Other Series/i.test(p.title))).toHaveLength(1);
    expect(recent.find((p) => /Show Name/i.test(p.title))?.playbackPositionMillis).toBe(200_000);
    expect(recent.find((p) => /Other Series/i.test(p.title))?.playbackPositionMillis).toBe(300_000);
  });

  it('keeps distinct live TV channels separate in recent', () => {
    history.value = [
      {
        key: 'iptv|ch1',
        sourceId: 'iptv',
        itemId: 'ch1',
        name: 'Первый канал',
        url: 'https://tv.example.com/1.m3u8',
        group: 'Эфирные',
        kind: 'live',
        position: 0,
        duration: 0,
        updatedAt: 1000,
      },
      {
        key: 'iptv|ch2',
        sourceId: 'iptv',
        itemId: 'ch2',
        name: 'Россия 1',
        url: 'https://tv.example.com/2.m3u8',
        group: 'Эфирные',
        kind: 'live',
        position: 0,
        duration: 0,
        updatedAt: 2000,
      },
      {
        key: 'iptv|ch2dup',
        sourceId: 'iptv',
        itemId: 'ch2dup',
        name: 'Россия 1',
        url: 'https://tv.example.com/2b.m3u8',
        group: 'Эфирные',
        kind: 'live',
        position: 0,
        duration: 0,
        updatedAt: 1500,
      },
    ];

    const recent = buildTvChannelsPayload().channels.find((c) => c.key === 'recent')!.programs;
    expect(recent).toHaveLength(2);
    expect(recent.map((p) => p.title)).toEqual(['Россия 1', 'Первый канал']);
  });

  it('deduplicates favorite entries sharing cardId, pageUrl, or non-live series title', () => {
    const mkFav = (key: string, name: string, addedAt: number, extra?: Partial<FavoriteEntry>): FavoriteEntry => ({
      key,
      category: 'parsers',
      sourceId: 'rutor',
      sourceName: 'Rutor',
      addedAt,
      item: {
        id: key,
        name,
        url: `https://example.com/${key}`,
        kind: 'movie',
        logo: 'https://img.example.com/fav.jpg',
        description: 'Описание шоу',
      },
      ...extra,
    });

    favoriteEntries.value = [
      mkFav('f1', 'Фоллаут S01E01', 100, { list: { pageUrl: 'rutor://torrent/10', cardId: 'series:fallout:2024' } }),
      mkFav('f2', 'Фоллаут S01E02', 200, { list: { pageUrl: 'rutor://torrent/10', cardId: 'series:fallout:2024' } }),
      mkFav('f3', 'Фоллаут S01E03', 300),
      mkFav('f4', 'Уникальный фильм', 400, {
        item: {
          id: 'f4',
          name: 'Уникальный фильм',
          url: 'https://example.com/f4',
          kind: 'movie',
          logo: 'https://img.example.com/unique.jpg',
          description: 'Другое описание',
        },
      }),
    ];
    favorites.value = ['f1', 'f2', 'f3', 'f4'];

    const favPrograms = buildTvChannelsPayload().channels.find((c) => c.key === 'favorites')!.programs;
    expect(favPrograms).toHaveLength(2);
    expect(favPrograms.map((p) => p.title)).toEqual(['Уникальный фильм', 'Фоллаут S01E03']);
  });
});
