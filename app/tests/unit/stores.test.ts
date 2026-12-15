import { beforeEach, describe, expect, it } from 'vitest';
import {
  activeFavoriteEntries,
  classifyFavoriteCategory,
  FAV_ITEMS_KEY,
  favoriteEntries,
  favorites,
  isFavorite,
  pruneFavoritesForSource,
  toggleFavorite,
} from '../../src/store/favorites';
import { clearHistory, continueList, history, recordPlay, updatePosition } from '../../src/store/history';
import { addSource, removeSource, sources } from '../../src/store/sources';
import { registerParser, parsers } from '../../src/modules/registry';
import type { MediaItem, SourceConfig } from '../../src/data/models';

const movie: MediaItem = {
  id: 'film',
  name: 'Film',
  url: 'http://cdn/film.mp4',
  kind: 'movie',
  group: 'Movies',
};

const live: MediaItem = {
  id: 'channel',
  name: 'Channel',
  url: 'http://cdn/channel.m3u8',
  kind: 'live',
  group: 'Live',
};

beforeEach(() => {
  localStorage.clear();
  favorites.value = [];
  favoriteEntries.value = [];
  history.value = [];
  sources.value = [];
  parsers.value = [];
});

describe('favorites store', () => {
  it('toggles and persists favorites', () => {
    expect(isFavorite('src', 'one')).toBe(false);
    expect(toggleFavorite('src', 'one')).toBe(true);
    expect(isFavorite('src', 'one')).toBe(true);
    expect(JSON.parse(localStorage.getItem('asp4.favorites.v1') || '[]')).toEqual(['src|one']);
    expect(toggleFavorite('src', 'one')).toBe(false);
    expect(isFavorite('src', 'one')).toBe(false);
  });

  it('persists full FavoriteEntry metadata and classifies playlists vs parsers', () => {
    const m3uSource: SourceConfig = { id: 'm3u1', name: 'My TV', type: 'm3u', url: 'http://tv/list.m3u', createdAt: 1 };
    const fxmlSource: SourceConfig = { id: 'fx1', name: 'Catalog', type: 'fxml', url: 'http://cat/index.fxml', createdAt: 1 };

    expect(classifyFavoriteCategory(m3uSource, live)).toBe('playlists');
    expect(classifyFavoriteCategory(fxmlSource, { ...movie, kind: 'movie' })).toBe('parsers');
    expect(classifyFavoriteCategory(fxmlSource, live)).toBe('playlists');

    registerParser({
      id: 'freetv-test',
      name: 'FreeTV',
      engine: 'page',
      moduleId: 'freetv-mod',
      favoriteCategory: 'playlists',
      match: (u) => u.startsWith('freetv://'),
    });
    expect(
      classifyFavoriteCategory(
        { id: 'ftv', name: 'Бесплатное ТВ', type: 'auto', url: 'freetv://', createdAt: 1 },
        { id: 'ftv:0', name: 'News', url: 'freetv://group/News', kind: 'page' },
      ),
    ).toBe('playlists');

    expect(toggleFavorite('m3u1', live.id, { item: live, source: m3uSource })).toBe(true);
    expect(toggleFavorite('fx1', movie.id, { item: movie, source: fxmlSource })).toBe(true);
    expect(activeFavoriteEntries.value).toHaveLength(2);
    expect(activeFavoriteEntries.value.find((e) => e.key === 'm3u1|channel')?.category).toBe('playlists');
    expect(activeFavoriteEntries.value.find((e) => e.key === 'fx1|film')?.category).toBe('parsers');

    const stored = JSON.parse(localStorage.getItem(FAV_ITEMS_KEY) || '[]') as { key: string }[];
    expect(stored.map((e) => e.key).sort()).toEqual(['fx1|film', 'm3u1|channel']);

    pruneFavoritesForSource('m3u1');
    expect(favorites.value).toEqual(['fx1|film']);
    expect(activeFavoriteEntries.value.map((e) => e.key)).toEqual(['fx1|film']);
  });
});

describe('history store', () => {
  it('records plays and keeps positions', () => {
    const entry = recordPlay('src', movie);
    expect(history.value[0]).toMatchObject({ itemId: 'film', kind: 'movie', position: 0 });
    updatePosition(entry.key, 42, 100);
    expect(history.value[0].position).toBe(42);
    expect(continueList.value).toHaveLength(1);
  });

  it('does not offer live channels at position 0 as continue-watching', () => {
    recordPlay('src', live);
    expect(continueList.value).toHaveLength(0);
    updatePosition(history.value[0].key, 30, 0);
    expect(continueList.value).toHaveLength(1);
  });

  it('deduplicates and clears', () => {
    recordPlay('src', movie);
    recordPlay('src', movie);
    expect(history.value).toHaveLength(1);
    clearHistory();
    expect(history.value).toHaveLength(0);
  });
});

describe('sources store', () => {
  it('adds and removes a source', () => {
    const source = addSource({ name: 'My list', type: 'm3u', url: 'http://host/list.m3u' });
    expect(sources.value).toHaveLength(1);
    expect(source.id).toMatch(/^src_/);
    removeSource(source.id);
    expect(sources.value).toHaveLength(0);
  });
});
