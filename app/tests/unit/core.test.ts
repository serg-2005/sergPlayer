import { describe, expect, it } from 'vitest';
import { isStreamPlaylist } from '../../src/data/detect';
import { engineForContent } from '../../src/modules/registry';
import { formatTime, hashString, mediaKind, normalizeGithubUrl, resolveUrl, cleanLabel } from '../../src/core/utils';
import { eventToCommand } from '../../src/core/keys';
import { installInput, pushKeyHandler } from '../../src/core/input';
import { routeForSource } from '../../src/core/startup';

function keyEvent(code: number, key = ''): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key });
  Object.defineProperty(event, 'keyCode', { value: code });
  return event;
}

it('dispatches remote Back from a text input without swallowing Backspace', () => {
  const input = document.createElement('input');
  document.body.append(input);
  const stopInput = installInput();
  let backCount = 0;
  const stopHandler = pushKeyHandler((command) => {
    if (command !== 'back') return false;
    backCount++;
    return true;
  });
  try {
    input.dispatchEvent(keyEvent(8, 'Backspace'));
    expect(backCount).toBe(0);
    input.dispatchEvent(keyEvent(461));
    input.dispatchEvent(keyEvent(27, 'Escape'));
    expect(backCount).toBe(2);
  } finally {
    stopHandler();
    stopInput();
    input.remove();
  }
});

describe('content detection', () => {
  it('detects playlist and portal formats through the engine registry', () => {
    expect(engineForContent('#EXTM3U\n#EXTINF:-1,Ch\nhttp://x/y.m3u8', '')?.id).toBe('m3u');
    expect(engineForContent('<tv><programme start="1" stop="2" channel="a"/></tv>', '')?.id).toBe('xmltv');
    expect(engineForContent('<fxml><page/></fxml>', '')?.id).toBe('fxml');
    expect(engineForContent('{"channels":[]}', '')?.id).toBe('json');
    expect(engineForContent('\uFEFF22 {"playlist_name":"x","channels":[]}', '')?.id).toBe('json');
    expect(engineForContent('hello', '')).toBeUndefined();
  });

  it('recognises HLS media playlists', () => {
    expect(isStreamPlaylist('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\na.ts')).toBe(true);
    expect(isStreamPlaylist('#EXTM3U\n#EXTINF:-1,Channel\nhttp://x/y.m3u8')).toBe(false);
  });
});

describe('utils', () => {
  it('formats durations', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(65_000)).toBe('01:05');
    expect(formatTime(3_725_000)).toBe('1:02:05');
  });

  it('resolves relative URLs', () => {
    expect(resolveUrl('next.xml', 'https://host/a/page.xml')).toBe('https://host/a/next.xml');
    expect(resolveUrl('http://absolute/x', 'https://host/')).toBe('http://absolute/x');
  });

  it('turns GitHub blob pages into raw files', () => {
    expect(
      normalizeGithubUrl('https://github.com/alexm13tiktok-eng/Dimonovich-iptv/blob/main/dimonovich.m3u'),
    ).toBe('https://raw.githubusercontent.com/alexm13tiktok-eng/Dimonovich-iptv/main/dimonovich.m3u');
    expect(
      normalizeGithubUrl('https://github.com/owner/repo/raw/main/tv/list.m3u'),
    ).toBe('https://raw.githubusercontent.com/owner/repo/main/tv/list.m3u');
    expect(normalizeGithubUrl('https://raw.githubusercontent.com/owner/repo/main/list.m3u')).toBe(
      'https://raw.githubusercontent.com/owner/repo/main/list.m3u',
    );
  });

  it('classifies media URLs', () => {
    expect(mediaKind('http://x/live.m3u8')).toBe('live');
    expect(mediaKind('http://x/film.mp4')).toBe('movie');
    expect(mediaKind('http://x/page')).toBe('item');
  });

  it('hashes deterministically', () => {
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).not.toBe(hashString('abd'));
    expect(hashString('abc')).toHaveLength(8);
  });

  it('cleans labels', () => {
    expect(cleanLabel('  a\u0001  b  ')).toBe('a b');
    expect(cleanLabel(null)).toBe('');
  });
});

describe('remote key mapping', () => {
  it('maps webOS navigation keys', () => {
    expect(eventToCommand(keyEvent(37, 'ArrowLeft'))).toBe('left');
    expect(eventToCommand(keyEvent(38, 'ArrowUp'))).toBe('up');
    expect(eventToCommand(keyEvent(39, 'ArrowRight'))).toBe('right');
    expect(eventToCommand(keyEvent(40, 'ArrowDown'))).toBe('down');
    expect(eventToCommand(keyEvent(13, 'Enter'))).toBe('ok');
    expect(eventToCommand(keyEvent(461))).toBe('back');
    expect(eventToCommand(keyEvent(10009))).toBe('back');
  });

  it('maps media and colour keys', () => {
    expect(eventToCommand(keyEvent(33))).toBe('chup');
    expect(eventToCommand(keyEvent(34))).toBe('chdown');
    expect(eventToCommand(keyEvent(415))).toBe('play');
    expect(eventToCommand(keyEvent(19))).toBe('pause');
    expect(eventToCommand(keyEvent(403))).toBe('red');
    expect(eventToCommand(keyEvent(404))).toBe('green');
    expect(eventToCommand(keyEvent(405))).toBe('yellow');
    expect(eventToCommand(keyEvent(406))).toBe('blue');
    expect(eventToCommand(keyEvent(457))).toBe('info');
  });

  it('ignores regular typing', () => {
    expect(eventToCommand(keyEvent(65, 'a'))).toBeNull();
  });
});

describe('startup route', () => {
  it('opens every saved source in the catalog', () => {
    expect(
      routeForSource({ id: 's1', name: 'Owner', type: 'auto', url: 'http://host/test.xml', createdAt: 1 }),
    ).toMatchObject({ name: 'portal', sourceId: 's1', url: 'http://host/test.xml' });
    expect(
      routeForSource({ id: 's2', name: 'IPTV', type: 'm3u', url: 'http://host/list.m3u', createdAt: 1 }),
    ).toEqual({ name: 'portal', sourceId: 's2', url: 'http://host/list.m3u', title: 'IPTV' });
  });
});
