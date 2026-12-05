import { beforeEach, describe, expect, it } from 'vitest';
import { favorites, isFavorite, toggleFavorite } from '../../src/store/favorites';
import { clearHistory, continueList, history, recordPlay, updatePosition } from '../../src/store/history';
import { addDemoSources, addSource, removeSource, sources } from '../../src/store/sources';
import type { MediaItem } from '../../src/data/models';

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
  history.value = [];
  sources.value = [];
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

  it('adds demo sources once', () => {
    expect(addDemoSources()).toBe(2);
    expect(addDemoSources()).toBe(0);
    expect(sources.value.map((source) => source.id).sort()).toEqual(['demo-fxml', 'demo-m3u']);
  });
});
