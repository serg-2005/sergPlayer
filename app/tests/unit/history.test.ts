import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem, PlaybackListContext } from '../../src/data/models';
import { parseEpisodeInfo } from '../../src/core/episode-parse';
import {
  clearHistory,
  compactWatchData,
  history,
  markEntryWatched,
  recordPlay,
  seriesProgress,
  syncSeriesCatalogUpdates,
  updatePosition,
  watchedShowcaseEntries,
} from '../../src/store/history';
import { openModuleItems, modulePage } from '../../src/core/module-pages';
import { setPendingPlaybackIntent } from '../../src/media/player-state';
import { route } from '../../src/core/router';
import { recallCardOrigin } from '../../src/ui/screens/portal-memory';

const FILE: MediaItem = {
  id: 'rutor:42:file:2',
  name: 'Серия 02.mkv',
  url: 'http://TORRSERVE_IP:8090/stream/s02.mkv?link=abc&index=2&play',
  kind: 'movie',
  group: 'Файлы',
};

const LIST: PlaybackListContext = {
  pageUrl: 'rutor://torrent/42',
  pageTitle: 'Тестовый сериал',
  itemId: FILE.id,
  index: 1,
};

beforeEach(() => {
  localStorage.clear();
  history.value = [];
  seriesProgress.value = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('history store', () => {
  it('files a rewritten stream under the catalog file id', () => {
    const entry = recordPlay(
      'src',
      { ...FILE, id: 'hash-of-stream-url', url: 'http://127.0.0.1:8099/torrent/stream/s02.mkv' },
      { itemId: FILE.id },
    );

    expect(entry.key).toBe(`src|${FILE.id}`);
    expect(entry.itemId).toBe(FILE.id);
    expect(history.value[0].key).toBe(entry.key);
  });

  it('keeps the release file-list context through position updates', () => {
    const entry = recordPlay('src', FILE, { list: LIST });
    expect(entry.list).toEqual(LIST);

    updatePosition(entry.key, 42, 100);
    expect(history.value[0].position).toBe(42);
    expect(history.value[0].list).toEqual(LIST);

    // Replaying from elsewhere (no context passed) must not drop it.
    recordPlay('src', FILE);
    expect(history.value[0].list).toEqual(LIST);
    expect(JSON.parse(localStorage.getItem('asp4.history.v1') || '[]')[0].list).toEqual(LIST);
  });

  it('keeps old entries without a list context unchanged', () => {
    const entry = recordPlay('src', { ...FILE, id: 'plain' });
    expect(entry.list).toBeUndefined();
    expect(entry.key).toBe('src|plain');
    updatePosition(entry.key, 30, 60);
    expect(history.value[0]).toMatchObject({ position: 30, duration: 60 });
    expect(history.value[0].list).toBeUndefined();
  });

  it('deduplicates by the catalog id when a stream is replayed', () => {
    recordPlay('src', FILE, { list: LIST });
    const replay = recordPlay('src', { ...FILE, id: 'another-hash', url: 'http://127.0.0.1/new' }, { itemId: FILE.id });
    expect(history.value).toHaveLength(1);
    expect(replay.key).toBe(`src|${FILE.id}`);
    expect(replay.url).toBe('http://127.0.0.1/new');
    expect(replay.list).toEqual(LIST);
  });

  it('clears entries as before', () => {
    recordPlay('src', FILE, { list: LIST });
    clearHistory();
    expect(history.value).toHaveLength(0);
    expect(seriesProgress.value).toHaveLength(0);
  });

  it('tracks series progress across episodes, detects new episodes, and prioritizes them first', () => {
    expect(parseEpisodeInfo('Сериал S02E03/10.mkv')).toMatchObject({
      season: 2,
      episode: 3,
      totalEpisodes: 10,
      episodeKey: 's2e3',
    });

    const ep1: MediaItem = {
      id: 'ep1',
      name: 'Серия 01.mkv',
      url: 'http://cdn/ep1.mkv',
      kind: 'movie',
    };
    const ep2: MediaItem = {
      id: 'ep2',
      name: 'Серия 02.mkv',
      url: 'http://cdn/ep2.mkv',
      kind: 'movie',
    };
    const list1: PlaybackListContext = {
      pageUrl: 'rutor://torrent/100',
      pageTitle: 'Тестовый сериал',
      itemId: 'ep1',
      index: 0,
      cardId: 'series:test:2026',
      seriesTitle: 'Тестовый сериал',
      totalEpisodes: 4,
    };
    const list2: PlaybackListContext = { ...list1, itemId: 'ep2', index: 1 };

    const h1 = recordPlay('src', ep1, { list: list1 });
    markEntryWatched(h1.key);
    const h2 = recordPlay('src', ep2, { list: list2 });
    updatePosition(h2.key, 90, 100); // 90% => watched

    vi.advanceTimersByTime(5000);
    // Also record a standalone movie watched more recently.
    const movie: MediaItem = { id: 'mov1', name: 'Недавний фильм', url: 'http://cdn/m.mp4', kind: 'movie' };
    const hm = recordPlay('src', movie);
    updatePosition(hm.key, 500, 1000);

    // Without new episode, movie is newer so appears first.
    expect(watchedShowcaseEntries.value.map((w) => w.title)).toEqual(['Недавний фильм', 'Тестовый сериал']);
    const seriesItemBefore = watchedShowcaseEntries.value[1];
    expect(seriesItemBefore.progress).toBeCloseTo(0.5);
    expect(seriesItemBefore.progressText).toBe('2/4');

    // Catalog reports episode 3 is out -> series jumps to #1 with newEpisodeLabel.
    const updated = syncSeriesCatalogUpdates([
      {
        id: 'series:test:2026',
        kind: 'series',
        title: 'Тестовый сериал',
        badge: 'E03/4',
        lastEpisode: 3,
        totalEpisodes: 4,
      },
    ]);
    expect(updated).toBe(true);
    expect(watchedShowcaseEntries.value[0].title).toBe('Тестовый сериал');
    expect(watchedShowcaseEntries.value[0].newEpisodeLabel).toBe('E03');

    // Opening episode 3 clears the new episode badge.
    const ep3: MediaItem = { id: 'ep3', name: 'Серия 03.mkv', url: 'http://cdn/ep3.mkv', kind: 'movie' };
    recordPlay('src', ep3, { list: { ...list1, itemId: 'ep3', index: 2 } });
    expect(watchedShowcaseEntries.value[0].newEpisodeLabel).toBeUndefined();
  });

  it('never creates a "Torrent" card when item.group or list title is generic and backfills missing posters', () => {
    const ep1: MediaItem = {
      id: 'ep1',
      name: 'Клиника.S01E01.mkv',
      url: 'http://127.0.0.1:8099/torrent/stream?play',
      kind: 'movie',
      group: 'Torrent',
    };
    const ep2: MediaItem = {
      id: 'ep2',
      name: 'Клиника.S01E02.mkv',
      url: 'http://127.0.0.1:8099/torrent/stream?play2',
      kind: 'movie',
      group: 'Torrent',
    };
    recordPlay('src', ep1, {
      list: {
        pageUrl: 'module-items://sp.torrent.local/1',
        pageTitle: 'Torrent',
        itemId: 'ep1',
        index: 0,
      },
    });
    recordPlay('src', ep2);

    const titles = watchedShowcaseEntries.value.map((w) => w.title);
    expect(titles).not.toContain('Torrent');
    expect(titles[0]).toBe('Клиника');

    const mov: MediaItem = {
      id: 'mov:no-logo',
      name: 'Мой папа — медведь 2',
      url: 'http://cdn/bear2.mp4',
      kind: 'movie',
    };
    const mh = recordPlay('src', mov);
    updatePosition(mh.key, 120, 3600);

    const changed = syncSeriesCatalogUpdates([
      {
        id: 'series:klinika:2026',
        kind: 'series',
        title: 'Клиника',
        poster: 'https://example.com/klinika.jpg',
        kpId: '251568',
      },
      {
        id: 'movie:bear2:2026',
        kind: 'movie',
        title: 'Мой папа — медведь 2',
        poster: 'https://example.com/bear2.jpg',
        kpId: '11632614',
      },
    ]);
    expect(changed).toBe(true);
    const byTitle = new Map(watchedShowcaseEntries.value.map((w) => [w.title, w]));
    expect(byTitle.get('Клиника')?.logo).toBe('https://example.com/klinika.jpg');
    expect(byTitle.get('Мой папа — медведь 2')?.logo).toBe('https://example.com/bear2.jpg');
  });

  it('does not falsely show new-episode badge when watching ep1 of already-released S01E08 or seasonless file', () => {
    // 1) Watching ep1 when catalog already has S01E08 (catalogLatestNum = 10008)
    const ep1: MediaItem = { id: 's1e1', name: 'Серия 01.mkv', url: 'http://cdn/s1e1.mkv', kind: 'movie' };
    recordPlay('src', ep1, {
      list: {
        pageUrl: 'rutor://torrent/200',
        pageTitle: 'Уже вышедший сериал',
        cardId: 'series:already:2026',
        seriesTitle: 'Уже вышедший сериал',
        totalEpisodes: 8,
        catalogLatestNum: 10008,
      },
    });
    syncSeriesCatalogUpdates([
      { id: 'series:already:2026', kind: 'series', title: 'Уже вышедший сериал', badge: 'S01E08/8', lastSeason: 1, lastEpisode: 8 },
    ]);
    expect(watchedShowcaseEntries.value[0].newEpisodeLabel).toBeUndefined();

    // Later when S01E09 comes out, badge DOES appear
    syncSeriesCatalogUpdates([
      { id: 'series:already:2026', kind: 'series', title: 'Уже вышедший сериал', badge: 'S01E09/10', lastSeason: 1, lastEpisode: 9 },
    ]);
    expect(watchedShowcaseEntries.value[0].newEpisodeLabel).toBe('S01E09');

    // 2) Seasonless file (e5) vs catalog S03E05 must NOT trigger false badge
    const s3e5: MediaItem = { id: 'ep5', name: '05. Тест.mkv', url: 'http://cdn/05.mkv', kind: 'movie' };
    recordPlay('src', s3e5, {
      list: {
        pageUrl: 'rutor://torrent/300',
        pageTitle: 'Безсезонный сериал',
        cardId: 'series:noseason:2026',
        seriesTitle: 'Безсезонный сериал',
      },
    });
    syncSeriesCatalogUpdates([
      { id: 'series:noseason:2026', kind: 'series', title: 'Безсезонный сериал', badge: 'S03E05', lastSeason: 3, lastEpisode: 5 },
    ]);
    const noSeasonCard = watchedShowcaseEntries.value.find((w) => w.title === 'Безсезонный сериал');
    expect(noSeasonCard?.newEpisodeLabel).toBeUndefined();
  });

  it('compacts duplicate page:module-items Trigger records and clears stuck S04E08 badge', () => {
    const compacted = compactWatchData(
      [],
      [
        {
          seriesKey: 'page:module-items://sp.torrent.local/100',
          cardId: 'series:триггер:2026',
          kpId: '1100777',
          title: 'Триггер',
          sourceId: 'src',
          lastPosition: 100,
          lastDuration: 2800,
          watchedEpisodes: ['s4e7'],
          lastSeason: 4,
          lastEpisode: 7,
          knownLatestNum: 40008,
          newEpisodeLabel: 'S04E08',
          updatedAt: 1000,
        },
        {
          seriesKey: 'page:module-items://sp.torrent.local/200',
          cardId: 'series:триггер:2026',
          kpId: '1100777',
          title: 'Триггер',
          logo: 'https://img.example/trigger.jpg',
          sourceId: 'src',
          lastPosition: 1200,
          lastDuration: 2800,
          watchedEpisodes: ['s4e8'],
          lastSeason: 4,
          lastEpisode: 8,
          knownLatestNum: 40008,
          updatedAt: 5000,
        },
      ],
    );
    expect(compacted.changed).toBe(true);
    expect(compacted.series).toHaveLength(1);
    expect(compacted.series[0].seriesKey).toBe('card:series:триггер:2026');
    expect(compacted.series[0].newEpisodeLabel).toBeUndefined();
    expect(compacted.series[0].watchedEpisodes.sort()).toEqual(['s4e7', 's4e8']);
    expect(compacted.series[0].logo).toBe('https://img.example/trigger.jpg');
  });

  it('preserves Russian catalog card intent when opening a Latin torrent folder and upgrades Latin history via transliteration', () => {
    setPendingPlaybackIntent({
      sourceId: 'src',
      itemId: 'lilia-card',
      url: 'novinki://item/lilia',
      name: 'Лиля',
      logo: 'https://img.example/lilia.jpg',
      startAt: 0,
      list: {
        cardId: 'series:лиля:2026',
        kpId: '999001',
        seriesTitle: 'Лиля',
        poster: 'https://img.example/lilia.jpg',
      },
    });
    openModuleItems('sp.torrent.local', 'Lilia.S01.2026.WEB-DL.1080p', [
      { name: 'Lilia.S01.E01.mkv', url: 'http://127.0.0.1:8977/torrent/stream/1.mkv' },
    ], { sourceId: 'src' });

    const activeRoute = route.value;
    expect(activeRoute.name).toBe('portal');
    if (activeRoute.name === 'portal') {
      expect(activeRoute.title).toBe('Лиля');
      expect(modulePage(activeRoute.url)?.items[0]?.logo).toBe('https://img.example/lilia.jpg');
      expect(recallCardOrigin(activeRoute.url)).toMatchObject({
        cardId: 'series:лиля:2026',
        kpId: '999001',
        seriesTitle: 'Лиля',
        poster: 'https://img.example/lilia.jpg',
      });
    }

    // Also test transliteration backfill for legacy Latin history entry
    const mov = recordPlay('src', {
      id: 'legacy-mc2',
      name: 'Mission.Cross.2.2026.1080p.NF.WEB-DL.H.264.mkv',
      url: 'http://cdn/mc2.mkv',
      kind: 'movie',
    });
    updatePosition(mov.key, 300, 6000);
    expect(watchedShowcaseEntries.value[0].title).toBe('Mission Cross 2');

    const upgraded = syncSeriesCatalogUpdates([
      {
        id: 'movie:mission-cross-2:2026',
        kind: 'movie',
        title: 'Миссия: Крест 2',
        origTitle: 'Mission Cross 2',
        poster: 'https://img.example/mc2.jpg',
        kpId: '777002',
      },
    ]);
    expect(upgraded).toBe(true);
    expect(watchedShowcaseEntries.value[0].title).toBe('Миссия: Крест 2');
    expect(watchedShowcaseEntries.value[0].logo).toBe('https://img.example/mc2.jpg');
  });
});
