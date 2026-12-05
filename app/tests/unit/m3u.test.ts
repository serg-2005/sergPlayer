import { describe, expect, it } from 'vitest';
import { parseM3U } from '../../src/data/parsers/m3u';

describe('parseM3U', () => {
  it('parses quoted attributes, groups and logos', () => {
    const playlist = [
      '#EXTM3U',
      '#EXTINF:-1 tvg-id="one" tvg-logo="http://logo/one.png" group-title="Новости",Первый',
      'http://example.com/one.m3u8',
      '#EXTINF:-1 tvg-id="two" group-title="Спорт",Второй',
      'http://example.com/two.ts',
    ].join('\n');
    const result = parseM3U(playlist);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      name: 'Первый',
      group: 'Новости',
      tvgId: 'one',
      logo: 'http://logo/one.png',
      kind: 'live',
    });
    expect(result.items[1].group).toBe('Спорт');
    expect(result.groups).toEqual(['Новости', 'Спорт']);
  });

  it('accepts unquoted attributes', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF:-1 tvg-id=abc group-title=News,Channel\nhttp://x/y.m3u8');
    expect(result.items[0].tvgId).toBe('abc');
    expect(result.items[0].group).toBe('News');
  });

  it('accepts EXTINF lines missing the leading hash', () => {
    const result = parseM3U(
      ['#EXTM3U', 'EXTINF:-1 group-title="RELAX",Ocean Vibes', 'http://x/ocean.m3u8'].join(
        String.fromCharCode(10),
      ),
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ name: 'Ocean Vibes', group: 'RELAX' });
    expect(result.groups).toEqual(['RELAX']);
  });

  it('does not use a query string as a bare-URL channel name', () => {
    const result = parseM3U(
      ['#EXTM3U', 'http://host/get.php?username=user&password=pass'].join(String.fromCharCode(10)),
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0].name).toBe('host');
    expect(result.items[0].name).not.toContain('?');
  });

  it('survives EXTINF without a duration', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF: tvg-id="x",No Duration\nhttp://x/y.m3u8');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].name).toBe('No Duration');
  });

  it('reads EXTVLCOPT headers and EXTGRP', () => {
    const result = parseM3U(
      [
        '#EXTM3U',
        '#EXTGRP:Кино',
        '#EXTVLCOPT:http-user-agent=TestAgent/1.0',
        '#EXTVLCOPT:http-referrer=http://ref/',
        '#EXTINF:-1,Фильм',
        'http://x/movie.mp4',
      ].join('\n'),
    );
    const item = result.items[0];
    expect(item.group).toBe('Кино');
    expect(item.headers).toEqual({ 'User-Agent': 'TestAgent/1.0', Referer: 'http://ref/' });
    expect(item.kind).toBe('movie');
  });

  it('resolves relative URLs against the playlist location', () => {
    const result = parseM3U('#EXTM3U\n#EXTINF:-1,Local\nstream/one.m3u8', 'http://host/lists/list.m3u');
    expect(result.items[0].url).toBe('http://host/lists/stream/one.m3u8');
  });

  it('detects an HLS media playlist instead of treating segments as channels', () => {
    const result = parseM3U('#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nseg1.ts\n#EXTINF:10,\nseg2.ts');
    expect(result.hlsMediaPlaylist).toBe(true);
    expect(result.items).toHaveLength(0);
  });

  it('handles CRLF and BOM', () => {
    const result = parseM3U('\uFEFF#EXTM3U\r\n#EXTINF:-1,Channel\r\nhttp://x/y.ts\r\n');
    expect(result.items).toHaveLength(1);
  });

  it('parses a 10 000-channel playlist', () => {
    const lines = ['#EXTM3U'];
    for (let i = 0; i < 10_000; i++) {
      lines.push(`#EXTINF:-1 tvg-id="c${i}" group-title="G${i % 20}",Channel ${i}`);
      lines.push(`http://host/${i}.m3u8`);
    }
    const started = performance.now();
    const result = parseM3U(lines.join('\n'));
    expect(result.items).toHaveLength(10_000);
    expect(result.groups).toHaveLength(20);
    expect(result.items[9_999].name).toBe('Channel 9999');
    expect(performance.now() - started).toBeLessThan(4000);
  });

  it('keeps EXTGRP for subsequent entries', () => {
    const result = parseM3U(
      ['#EXTM3U', '#EXTGRP:Group A', '#EXTINF:-1,One', 'http://x/1.m3u8', '#EXTINF:-1,Two', 'http://x/2.m3u8'].join('\n'),
    );
    expect(result.items.map((item) => item.group)).toEqual(['Group A', 'Group A']);
  });

  it('reads the EPG URL from the EXT M3U header', () => {
    const result = parseM3U(
      ['#EXTM3U url-tvg="epg.xml"', '#EXTINF:-1,One', 'http://host/1.m3u8'].join('\n'),
      'http://host/lists/list.m3u',
    );
    expect(result.epgUrl).toBe('http://host/lists/epg.xml');
  });

  it('keeps catchup metadata', () => {
    const result = parseM3U(
      '#EXTM3U\n#EXTINF:-1 catchup="append" catchup-source="?utc=${start}" catchup-days="3",Ch\nhttp://x/ch.m3u8',
    );
    expect(result.items[0].catchup).toBe('append');
    expect(result.items[0].catchupSource).toBe('?utc=${start}');
  });
});
