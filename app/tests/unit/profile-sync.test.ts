import { beforeEach, describe, expect, it } from 'vitest';
import {
  activeProfileId,
  createProfile,
  DEFAULT_PROFILE_ID,
  deleteProfile,
  reloadProfilesRegistry,
  switchProfile,
} from '../../src/store/profiles';
import { favorites, toggleFavorite } from '../../src/store/favorites';
import { history, recordPlay, seriesProgress } from '../../src/store/history';
import {
  exportProfileSkipRanges,
  loadManualSkipRanges,
  saveManualSkipRanges,
} from '../../src/media/series-skip-prefs';
import {
  exportProfileTrackPrefs,
  loadSeriesTrackPref,
  saveSeriesTrackPref,
} from '../../src/media/series-track-prefs';
import {
  applyProfileSyncPayload,
  encodeSyncZip,
  exportProfileSyncPayload,
  mergeProfileSyncPayload,
  parseSyncBytes,
  SYNC_SCHEMA,
} from '../../src/data/profile-sync';
import { extractInfoHash, cleanReleaseTitle, transliterateRuToLatKeys } from '../../src/core/watch-identity';
import type { MediaItem } from '../../src/data/models';

const HASH_A = '0123456789abcdef0123456789abcdef01234567';

beforeEach(() => {
  localStorage.clear();
  reloadProfilesRegistry();
});

describe('watch-identity helpers', () => {
  it('extracts lowercase btih from magnet, query link and TorrServe stream URL', () => {
    expect(extractInfoHash(`magnet:?xt=urn:btih:${HASH_A.toUpperCase()}&dn=Test`)).toBe(HASH_A);
    expect(
      extractInfoHash(
        `http://192.168.1.98:8977/torrent/stream/movie.mkv?link=${encodeURIComponent(`magnet:?xt=urn:btih:${HASH_A}`)}&index=0&room=abc`,
      ),
    ).toBe(HASH_A);
    expect(extractInfoHash(`http://127.0.0.1:8090/stream/${HASH_A}/0`)).toBe(HASH_A);
    expect(extractInfoHash('https://example.com/video.mp4')).toBeUndefined();
  });

  it('cleans release filenames without stripping sequel numbers from clean human titles', () => {
    expect(cleanReleaseTitle('Mission.Cross.2.2026.1080p.NF.WEB-DL.H.264.mkv')).toBe('Mission Cross 2');
    expect(cleanReleaseTitle('Lilia.S01.2026.WEB-DL.1080p.mkv')).toBe('Lilia');
    expect(cleanReleaseTitle('Миссия: Крест 2')).toBe('Миссия: Крест 2');
    expect(cleanReleaseTitle('Мой папа — медведь 2')).toBe('Мой папа — медведь 2');
    expect(transliterateRuToLatKeys('Лиля')).toContain('lilia');
    expect(transliterateRuToLatKeys('ФГУП «Луч»')).toContain('fgupluch');
  });
});

describe('family profiles & isolation', () => {
  it('isolates favorites, history, skip timecodes and track prefs per profile', () => {
    const movieMain: MediaItem = { id: 'm1', name: 'Взрослый фильм', url: 'http://cdn/m1.mp4', kind: 'movie' };
    const movieKids: MediaItem = { id: 'k1', name: 'Мультфильм', url: 'http://cdn/k1.mp4', kind: 'movie' };

    toggleFavorite('src', 'm1', { item: movieMain });
    recordPlay('src', movieMain);
    saveManualSkipRanges('card:s1', { intro: { startSec: 10, endSec: 65 } });
    saveSeriesTrackPref('card:s1', { audio: { name: 'LostFilm', lang: 'ru', index: 0 } });

    const kids = createProfile({ name: 'Дети', kids: true });
    expect(switchProfile(kids.id)).toBe(true);
    expect(activeProfileId.value).toBe(kids.id);

    // Kids profile starts completely empty across all 4 blocks.
    expect(favorites.value).toEqual([]);
    expect(history.value).toEqual([]);
    expect(seriesProgress.value).toEqual([]);
    expect(loadManualSkipRanges('card:s1')).toEqual({});
    expect(loadSeriesTrackPref('card:s1')).toBeNull();

    // Write kids data
    toggleFavorite('src', 'k1', { item: movieKids });
    recordPlay('src', movieKids);
    saveManualSkipRanges('card:k1', { preview: { startSec: 5, endSec: 30 } });
    saveSeriesTrackPref('card:k1', { subtitle: { off: true } });

    // Switch back to default: all 4 blocks intact!
    switchProfile(DEFAULT_PROFILE_ID);
    expect(favorites.value).toEqual(['src|m1']);
    expect(history.value.map((e) => e.itemId)).toEqual(['m1']);
    expect(loadManualSkipRanges('card:s1').intro).toEqual({ startSec: 10, endSec: 65 });
    expect(loadSeriesTrackPref('card:s1')?.audio?.name).toBe('LostFilm');

    // Deleting kids profile switches safely and cleans up.
    expect(deleteProfile(kids.id)).toBe(true);
    expect(activeProfileId.value).toBe(DEFAULT_PROFILE_ID);
  });
});

describe('sync-v1 4-block merge', () => {
  it('merges favorites, watch progress, skip ranges and track prefs while respecting tombstones', () => {
    const baseTime = 1_700_000_000_000;
    const local = {
      schema: SYNC_SCHEMA,
      exportedAt: baseTime + 1000,
      profile: {
        id: DEFAULT_PROFILE_ID,
        name: 'Основной',
        color: '#3b82f6',
        createdAt: baseTime,
        updatedAt: baseTime + 100,
      },
      favorites: {
        items: [
          {
            canonicalId: 'card:keep',
            entry: {
              key: 'src|keep',
              category: 'parsers' as const,
              sourceId: 'src',
              sourceName: 'Test',
              item: { id: 'keep', name: 'Keep', url: 'http://x/keep', kind: 'movie' as const },
              addedAt: baseTime + 500,
            },
            updatedAt: baseTime + 500,
          },
          {
            canonicalId: 'card:deleted',
            entry: {
              key: 'src|deleted',
              category: 'parsers' as const,
              sourceId: 'src',
              sourceName: 'Test',
              item: { id: 'deleted', name: 'Deleted', url: 'http://x/del', kind: 'movie' as const },
              addedAt: baseTime + 100,
            },
            updatedAt: baseTime + 100,
          },
        ],
        rawKeys: ['src|keep', 'src|deleted'],
        tombstones: {},
      },
      watch: {
        history: [
          {
            key: 'src|e1',
            sourceId: 'src',
            itemId: 'e1',
            name: 'Show S01E01.mkv',
            url: `http://127.0.0.1:8090/stream/${HASH_A}/0`,
            kind: 'movie' as const,
            position: 120,
            duration: 1800,
            updatedAt: baseTime + 500,
            cardId: 'series:show',
            seriesKey: 'card:series:show',
            seriesTitle: 'Show',
            season: 1,
            episode: 1,
          },
        ],
        seriesProgress: [
          {
            seriesKey: 'card:series:show',
            cardId: 'series:show',
            title: 'Show',
            sourceId: 'src',
            lastPosition: 120,
            lastDuration: 1800,
            watchedEpisodes: ['s1e1'],
            lastSeason: 1,
            lastEpisode: 1,
            knownLatestNum: 10002,
            newEpisodeLabel: 'S01E02',
            updatedAt: baseTime + 500,
          },
        ],
        tombstones: {},
      },
      skipRanges: {
        entries: {
          'card:show': { intro: { startSec: 15, endSec: 75 }, updatedAt: baseTime + 100 },
          'card:rm': { intro: { startSec: 10, endSec: 40 }, updatedAt: baseTime + 100 },
        },
        tombstones: {},
      },
      trackPrefs: {
        'card:show': { audio: { name: 'Old', lang: 'en', index: 0 }, updatedAt: baseTime + 100 },
      },
    };

    const remote = {
      schema: SYNC_SCHEMA,
      exportedAt: baseTime + 2000,
      profile: {
        id: DEFAULT_PROFILE_ID,
        name: 'Основной',
        color: '#3b82f6',
        createdAt: baseTime,
        updatedAt: baseTime + 50,
      },
      favorites: {
        items: [],
        rawKeys: [],
        tombstones: { 'card:deleted': baseTime + 800, 'src|deleted': baseTime + 800 },
      },
      watch: {
        history: [
          {
            key: 'other|e2',
            sourceId: 'other',
            itemId: 'e2',
            name: 'Show S01E02.mkv',
            url: `magnet:?xt=urn:btih:${HASH_A}`,
            kind: 'movie' as const,
            position: 600,
            duration: 1800,
            updatedAt: baseTime + 1500,
            cardId: 'series:show',
            seriesKey: 'card:series:show',
            seriesTitle: 'Шоу',
            logo: 'https://img.example/show.jpg',
            season: 1,
            episode: 2,
          },
        ],
        seriesProgress: [
          {
            seriesKey: 'card:series:show',
            cardId: 'series:show',
            title: 'Шоу',
            logo: 'https://img.example/show.jpg',
            sourceId: 'other',
            lastPosition: 600,
            lastDuration: 1800,
            watchedEpisodes: ['s1e2'],
            lastSeason: 1,
            lastEpisode: 2,
            knownLatestNum: 10002,
            updatedAt: baseTime + 1500,
          },
        ],
        tombstones: {},
      },
      skipRanges: {
        entries: {
          'card:show': { intro: { startSec: 20, endSec: 90 }, updatedAt: baseTime + 900 },
        },
        tombstones: { 'card:rm': baseTime + 900 },
      },
      trackPrefs: {
        'card:show': { audio: { name: 'Дубляж', lang: 'ru', index: 1 }, updatedAt: baseTime + 900 },
      },
    };

    const merged = mergeProfileSyncPayload(local, remote);
    // Favorites: deleted tombstoned, keep survives.
    expect(merged.favorites.items.map((i) => i.canonicalId)).toEqual(['card:keep']);
    expect(merged.favorites.rawKeys).not.toContain('src|deleted');

    // Watch: episodes united, Cyrillic title + poster kept, stuck S01E02 cleared!
    expect(merged.watch.seriesProgress).toHaveLength(1);
    expect(merged.watch.seriesProgress[0].title).toBe('Шоу');
    expect(merged.watch.seriesProgress[0].logo).toBe('https://img.example/show.jpg');
    expect(merged.watch.seriesProgress[0].watchedEpisodes.sort()).toEqual(['s1e1', 's1e2']);
    expect(merged.watch.seriesProgress[0].newEpisodeLabel).toBeUndefined();

    // Skip ranges: newer wins, deleted tombstoned.
    expect(merged.skipRanges.entries['card:show']?.intro).toEqual({ startSec: 20, endSec: 90 });
    expect(merged.skipRanges.entries['card:rm']).toBeUndefined();

    // Track prefs: newer wins.
    expect(merged.trackPrefs['card:show']?.audio?.name).toBe('Дубляж');

    // Round-trip via zip container
    const zip = encodeSyncZip(merged);
    const decoded = parseSyncBytes(zip);
    expect(decoded.schema).toBe(SYNC_SCHEMA);
    applyProfileSyncPayload(merged, 'replace');
    expect(exportProfileSkipRanges().entries['card:show']?.intro).toEqual({ startSec: 20, endSec: 90 });
    expect(exportProfileTrackPrefs()['card:show']?.audio?.name).toBe('Дубляж');
    expect(exportProfileSyncPayload().favorites.items).toHaveLength(1);
  });

  it('keeps a newer live profile alive when the older remote copy is deleted', () => {
    const base = 1_700_000_000_000;
    const local = exportProfileSyncPayload(DEFAULT_PROFILE_ID);
    const live = { ...local, profile: { ...local.profile, updatedAt: base + 200 } };
    const deletedOlder = {
      ...local,
      profile: { ...local.profile, updatedAt: base + 100, deletedAt: base + 150 },
    };
    expect(mergeProfileSyncPayload(live, deletedOlder).profile.deletedAt).toBeUndefined();
    const deletedNewer = {
      ...local,
      profile: { ...local.profile, updatedAt: base + 300, deletedAt: base + 300 },
    };
    expect(mergeProfileSyncPayload(live, deletedNewer).profile.deletedAt).toBe(base + 300);
  });
});
