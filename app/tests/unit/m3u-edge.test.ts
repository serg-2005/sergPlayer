import { describe, expect, it } from 'vitest';
import { parseM3U } from '../../src/data/parsers/m3u';

describe('parseM3U edge cases', () => {
  it('splits the display name at the first comma outside quotes', () => {
    const result = parseM3U(
      '#EXTM3U\n#EXTINF:-1 tvg-name="A, B" group-title="G",Real, Name\nhttp://x/y.ts',
    );
    expect(result.items[0].name).toBe('Real, Name');
    expect(result.items[0].group).toBe('G');
  });

  it('handles single-quoted attributes that contain commas', () => {
    const result = parseM3U("#EXTM3U\n#EXTINF:-1 group-title='A, B',Канал\nhttp://x/y.ts");
    expect(result.items[0].name).toBe('Канал');
    expect(result.items[0].group).toBe('A, B');
  });

  it('keeps catchup metadata with a relative URL and an unquoted source', () => {
    const result = parseM3U(
      [
        '#EXTM3U',
        '#EXTINF:-1 catchup="append" catchup-source="?utc={start}&end={stop}" tvg-chno="7",Channel',
        'streams/ch.ts',
      ].join('\n'),
      'http://host/lists/main.m3u',
    );
    const item = result.items[0];
    expect(item.url).toBe('http://host/lists/streams/ch.ts');
    expect(item.catchup).toBe('append');
    expect(item.catchupSource).toBe('?utc={start}&end={stop}');
    expect(item.number).toBe(7);
  });

  it('drops a non-numeric channel number', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF:-1 tvg-chno="abc",Ch\nhttp://x/ch.m3u8');
    expect(result.items[0].number).toBeUndefined();
  });

  it('is case-insensitive for attribute names', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF:-1 GROUP-TITLE="News" TVG-ID="n1",Ch\nhttp://x/ch.m3u8');
    expect(result.items[0].group).toBe('News');
    expect(result.items[0].tvgId).toBe('n1');
  });

  it('applies EXTGRP to all following channels until the next EXTGRP', () => {
    const result = parseM3U(
      [
        '#EXTM3U',
        '#EXTGRP:G1',
        '#EXTINF:-1,A',
        'http://x/a.ts',
        '#EXTINF:-1,B',
        'http://x/b.ts',
        '#EXTGRP:G2',
        '#EXTINF:-1,C',
        'http://x/c.ts',
      ].join('\n'),
    );
    expect(result.items.map((item) => item.group)).toEqual(['G1', 'G1', 'G2']);
    expect(result.groups).toEqual(['G1', 'G2']);
  });

  it('warns about broken EXTHTTP JSON', () => {
    const bad = parseM3U(['#EXTM3U', '#EXTHTTP:{oops', '#EXTINF:-1,Ch', 'http://x/ch.m3u8'].join('\n'));
    expect(bad.warnings).toContain('playlist.badExthttp');
    expect(bad.items[0].headers).toBeUndefined();
  });

  it('merges JSON headers from EXTHTTP', () => {
    const good = parseM3U(
      [
        '#EXTM3U',
        '#EXTHTTP:{"User-Agent":"UA/1","Referer":"http://r/"}',
        '#EXTINF:-1,Ch',
        'http://x/ch.m3u8',
      ].join('\n'),
    );
    expect(good.warnings).not.toContain('playlist.badExthttp');
    expect(good.items[0].headers).toEqual({ 'User-Agent': 'UA/1', Referer: 'http://r/' });
  });

  it('accepts a bare URL list without EXTINF', () => {
    const result = parseM3U('#EXTM3U\nhttp://host/one.m3u8\nrtsp://host/two');
    expect(result.items).toHaveLength(2);
    expect(result.items[0].name).toBe('one.m3u8');
    expect(result.items[1].url).toBe('rtsp://host/two');
  });

  it('warns about a missing EXTM3U header', () => {
    const result = parseM3U('#EXTINF:-1,Ch\nhttp://x/ch.m3u8');
    expect(result.warnings).toContain('playlist.noExtM3u');
    expect(result.items).toHaveLength(1);
  });

  it('warns about dangling EXTINF records', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF:-1,Lonely');
    expect(result.warnings).toContain('playlist.danglingExtinf');
    expect(result.warnings).toContain('playlist.empty');
    expect(result.items).toEqual([]);
  });

  it('returns no items and no warnings for an empty playlist', () => {
    const result = parseM3U('#EXTM3U\n# just a comment');
    expect(result.items).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('resolves protocol-relative URLs against the playlist scheme', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF:-1,Ch\n//cdn.example/ch.m3u8', 'https://host/list.m3u');
    expect(result.items[0].url).toBe('https://cdn.example/ch.m3u8');
  });

  it('keeps URL query strings when resolving relative paths', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF:-1,Ch\nch.m3u8?token=a%20b', 'http://host/dir/list.m3u');
    expect(result.items[0].url).toBe('http://host/dir/ch.m3u8?token=a%20b');
  });

  it('detects HLS master playlists (STREAM-INF) as media playlists', () => {
    const result = parseM3U(
      [
        '#EXTM3U',
        '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=1280x720',
        '720/index.m3u8',
      ].join('\n'),
    );
    expect(result.hlsMediaPlaylist).toBe(true);
    expect(result.items).toHaveLength(0);
  });

  it('does not throw on malformed percent-escapes', () => {
    expect(() =>
      parseM3U('#EXTM3U\n#EXTINF:-1 tvg-id="x",\nhttp://host/bad%E0%A4%A.m3u8'),
    ).not.toThrow();
  });

  it('does not throw on malformed percent-escapes in a bare URL list', () => {
    expect(() => parseM3U('#EXTM3U\nhttp://host/bad%E0%A4%A.m3u8')).not.toThrow();
  });
});
