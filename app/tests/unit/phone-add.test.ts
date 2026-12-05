import { describe, expect, it } from 'vitest';
import {
  choosePhoneIp,
  normalisePhoneItem,
  phoneBackupUrl,
  phonePageUrl,
  phonePlaylistName,
} from '../../src/core/phone-add';

describe('phone page address', () => {
  it('picks a LAN IPv4 address and ignores loopback and link-local ones', () => {
    expect(choosePhoneIp(['127.0.0.1', '169.254.10.2', '192.168.1.50'])).toBe('192.168.1.50');
    expect(choosePhoneIp(['172.17.0.1', '10.0.0.7'])).toBe('10.0.0.7');
    expect(choosePhoneIp([])).toBe('');
    expect(choosePhoneIp(undefined)).toBe('');
  });

  it('builds the QR target on the TV-owned HTTP server with a cache-busting v=2', () => {
    // v=2 busts the cached phone page in the TV's browser after an update.
    expect(phonePageUrl({ port: 8977, token: '0123456789abcdef01234567', ips: ['192.168.1.50'] })).toBe(
      'http://192.168.1.50:8977/?room=0123456789abcdef01234567&v=2',
    );
    expect(phonePageUrl({ port: 8977, token: 'x', ips: ['127.0.0.1'] })).toBe('');
    expect(phonePageUrl({ port: -1, token: 'x', ips: ['192.168.1.50'] })).toBe('');
    expect(phonePageUrl({ port: 70000, token: 'x', ips: ['192.168.1.50'] })).toBe('');
    expect(phonePageUrl(null)).toBe('');
  });

  it('builds the backup download link with the room token', () => {
    expect(
      phoneBackupUrl({ port: 8977, token: '0123456789abcdef01234567', ips: ['192.168.1.50'] }, 'b1'),
    ).toBe('http://192.168.1.50:8977/api/backup/b1?room=0123456789abcdef01234567');
    expect(phoneBackupUrl({ port: 8977, token: 't', ips: ['127.0.0.1'] }, 'b1')).toBe('');
    expect(phoneBackupUrl(null, 'b1')).toBe('');
    expect(phoneBackupUrl({ port: 8977, token: 't', ips: ['192.168.1.50'] }, '')).toBe('');
  });
});

describe('phone playlist payload', () => {
  it('uses a readable name when the form left it empty', () => {
    expect(phonePlaylistName('http://example.com/list.m3u', 'fallback')).toBe('example.com · list.m3u');
    expect(phonePlaylistName('http://provider.test/get.php?username=u', 'fallback')).toBe('provider.test');
    expect(phonePlaylistName('not a url', 'fallback')).toBe('fallback');
  });

  it('trims a valid submission and defaults unknown types to auto', () => {
    expect(
      normalisePhoneItem(
        {
          url: ' http://192.168.1.82/test.xml ',
          name: '  Домашний ',
          type: 'unknown',
          epgUrl: ' http://guide.test/tv.xml ',
          username: ' user ',
          password: ' pass ',
        },
        'fallback',
      ),
    ).toEqual({
      url: 'http://192.168.1.82/test.xml',
      name: 'Домашний',
      type: 'auto',
      epgUrl: 'http://guide.test/tv.xml',
      username: 'user',
      password: 'pass',
    });
  });

  it('rejects broken or unsafe links and drops a non-HTTP guide address', () => {
    expect(normalisePhoneItem({ url: 'javascript:alert(1)' }, 'fallback')).toBeNull();
    expect(normalisePhoneItem({ url: '' }, 'fallback')).toBeNull();
    expect(normalisePhoneItem(null, 'fallback')).toBeNull();
    expect(normalisePhoneItem({ url: 'magnet:?xt=urn:btih:abc', epgUrl: 'file:///x' }, 'fallback')).toMatchObject({
      type: 'auto',
      name: 'fallback',
      epgUrl: undefined,
    });
  });
});
