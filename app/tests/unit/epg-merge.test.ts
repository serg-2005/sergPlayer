import { describe, expect, it } from 'vitest';
import type { EpgData, LoadedPlaylist, SourceConfig } from '../../src/data/models';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/settings';
import { epgUrlList, mergeEpg, splitEpgUrls } from '../../src/store/data';

type ChannelSpec = [id: string, names: string[], icon?: string];
type ProgrammeSpec = [channelId: string, start: number, stop: number, title: string];

function guide(channels: ChannelSpec[], programmes: ProgrammeSpec[]): EpgData {
  return {
    channels: channels.map(([id, names, icon]) => ({ id, names, icon })),
    programmes: programmes.map(([channelId, start, stop, title]) => ({ channelId, start, stop, title })),
    fetchedAt: 1,
  };
}

describe('splitEpgUrls', () => {
  it('splits a comma or newline separated list and drops blanks and repeats', () => {
    expect(splitEpgUrls(' http://a.test/g.xml , http://b.test/g.xml.gz;\nhttp://a.test/g.xml ')).toEqual([
      'http://a.test/g.xml',
      'http://b.test/g.xml.gz',
    ]);
    expect(splitEpgUrls('')).toEqual([]);
    expect(splitEpgUrls(undefined)).toEqual([]);
  });

  it('resolves bundled and relative addresses', () => {
    expect(splitEpgUrls('demo/demo.xmltv, http://a.test/g.xml')).toEqual([
      new URL('demo/demo.xmltv', window.location.href).href,
      'http://a.test/g.xml',
    ]);
  });

  it('ignores fragments that are not addresses', () => {
    expect(splitEpgUrls('javascript:alert(1),, not a url, http://a.test/g.xml')).toEqual(['http://a.test/g.xml']);
  });
});

describe('mergeEpg', () => {
  it('returns a single guide untouched', () => {
    const only = guide([['a', ['A']]], [['a', 10, 20, 'one']]);
    expect(mergeEpg([only])).toBe(only);
    expect(mergeEpg([])).toEqual({ channels: [], programmes: [], fetchedAt: expect.any(Number) });
  });

  it('folds a channel with the same name into the first guide', () => {
    // The small feed only knows the morning; the full one has the evening.
    const small = guide([['1', ['TV 1000', 'TV 1000备用'], 'http://img.test/1.png']], [['1', 100, 200, 'Morning']]);
    const full = guide([['x1', ['TV 1000']]], [
      ['x1', 100, 200, 'Morning'],
      ['x1', 200, 300, 'Evening'],
    ]);
    const merged = mergeEpg([small, full]);
    expect(merged.channels.map((channel) => channel.id)).toEqual(['1']);
    expect(merged.channels[0].icon).toBe('http://img.test/1.png');
    // The repeated morning programme is dropped, the new evening one is kept.
    expect(merged.programmes.map((programme) => [programme.channelId, programme.title])).toEqual([
      ['1', 'Morning'],
      ['1', 'Evening'],
    ]);
  });

  it('keeps different channels apart and borrows a missing icon', () => {
    const schedule = guide(
      [
        ['s', ['one'], 'http://img.test/late.png'],
        ['t', ['Two']],
      ],
      [
        ['s', 1, 2, 'a'],
        ['t', 3, 4, 'b'],
      ],
    );
    const icons = guide([['i', ['One'], 'http://img.test/one.png']], []);
    const merged = mergeEpg([schedule, icons]);
    // The schedule came first: its ids and its icon win, "Two" stays on its own.
    expect(merged.channels.map((channel) => [channel.id, channel.icon])).toEqual([
      ['s', 'http://img.test/late.png'],
      ['t', undefined],
    ]);
    expect(merged.programmes.map((programme) => programme.channelId)).toEqual(['s', 't']);

    const borrowed = mergeEpg([guide([['i', ['One']]], []), guide([['s', ['one'], 'http://img.test/s.png']], [])]);
    expect(borrowed.channels.map((channel) => channel.id)).toEqual(['i']);
    expect(borrowed.channels[0].icon).toBe('http://img.test/s.png');
  });

  it('adds the names and keeps programmes of channels that only exist in a schedule', () => {
    const merged = mergeEpg([
      guide([['g', ['Ghost']]], []),
      guide([], [['ghost', 1, 2, 'a']]),
      guide([['h', ['Ghost HD']]], [['h', 3, 4, 'b']]),
    ]);
    expect(merged.channels.map((channel) => [channel.id, channel.names])).toEqual([['g', ['Ghost', 'Ghost HD']]]);
    expect(merged.programmes.map((programme) => [programme.channelId, programme.title])).toEqual([
      ['ghost', 'a'],
      ['g', 'b'],
    ]);
  });
});

describe('epgUrlList', () => {
  const source = (epgUrl?: string): SourceConfig =>
    ({ id: 's', name: 'S', type: 'm3u', url: 'http://source.test/tv.m3u', createdAt: 0, epgUrl }) as SourceConfig;
  const playlist = (epgUrl?: string): LoadedPlaylist =>
    ({
      sourceId: 's',
      type: 'm3u',
      items: [],
      groups: [],
      warnings: [],
      fetchedAt: 0,
      epgUrl,
    }) as LoadedPlaylist;

  it('uses a playlist guide and never adds the shared default on top of it', () => {
    saveSettings({ ...DEFAULT_SETTINGS, epgUrl: 'http://global.test/default.xml' });
    expect(epgUrlList(source(), playlist('http://playlist.test/a.xml,http://playlist.test/b.xml'))).toEqual([
      'http://playlist.test/a.xml',
      'http://playlist.test/b.xml',
    ]);
    expect(epgUrlList(source('http://source.test/own.xml'), playlist())).toEqual(['http://source.test/own.xml']);
  });

  it('falls back to the shared guide only when the source has none', () => {
    saveSettings({ ...DEFAULT_SETTINGS, epgUrl: 'http://global.test/default.xml' });
    expect(epgUrlList(source(), playlist())).toEqual(['http://global.test/default.xml']);
    saveSettings({ ...DEFAULT_SETTINGS });
  });
});
