import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllCache,
  deletePlaylistCache,
  readEpgCache,
  readPlaylistCache,
  writeEpgCache,
  writePlaylistCache,
} from '../../src/data/cache';
import type { EpgData, LoadedPlaylist } from '../../src/data/models';

const playlist: LoadedPlaylist = {
  sourceId: 'cache-test',
  type: 'm3u',
  items: [{ id: 'one', name: 'One', url: 'http://x/one.m3u8', kind: 'live' }],
  groups: ['G'],
  warnings: [],
  fetchedAt: 1,
};

const epg: EpgData = {
  channels: [{ id: 'one', names: ['One'] }],
  programmes: [],
  fetchedAt: 1,
};

describe('IndexedDB cache', () => {
  beforeEach(async () => {
    await clearAllCache();
  });

  it('stores and reads playlists', async () => {
    await writePlaylistCache(playlist);
    const record = await readPlaylistCache('cache-test');
    expect(record?.playlist.items[0].name).toBe('One');
    expect(record?.savedAt).toBeGreaterThan(0);
  });

  it('deletes a playlist', async () => {
    await writePlaylistCache(playlist);
    await deletePlaylistCache('cache-test');
    expect(await readPlaylistCache('cache-test')).toBeNull();
  });

  it('stores EPG data', async () => {
    await writeEpgCache('epg:test', epg);
    expect((await readEpgCache('epg:test'))?.data.channels[0].id).toBe('one');
  });

  it('clears every store', async () => {
    await writePlaylistCache(playlist);
    await writeEpgCache('epg:test', epg);
    await clearAllCache();
    expect(await readPlaylistCache('cache-test')).toBeNull();
    expect(await readEpgCache('epg:test')).toBeNull();
  });
});
