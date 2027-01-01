import { beforeEach, describe, expect, it } from 'vitest';
import { buildLgMediaLaunchParams, buildPylonLaunchParams, classifyWebosApps } from '../../src/core/external-players';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../src/core/settings';

describe('external-players (webOS)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('classifies, deduplicates, filters, and orders installed webOS apps', () => {
    const apps = classifyWebosApps([
      { id: 'com.serg4.player', title: 'sergPlayer' },
      { id: 'com.webos.app.hdmi1', title: 'HDMI 1' },
      { id: 'com.webos.app.inputcommon', title: 'Inputs' },
      { id: 'com.netflix.ninja', title: 'Netflix' },
      { id: 'com.webos.app.browser', title: 'Web Browser' },
      { id: 'org.xbmc.kodi', title: 'Kodi' },
      { id: 'org.xbmc.kodi', title: 'Kodi duplicate' },
      { id: 'com.webos.app.mediadiscovery', title: 'Media Player' },
      { id: 'tv.plex.app', title: 'Plex' },
      { id: 'io.seedpipe.webos', title: 'Seedpipe' },
      { id: 'torrserv.matrix.app', title: 'Torrserver MatriX' },
    ]);

    expect(apps.map((a) => a.id)).toEqual([
      'com.webos.app.mediadiscovery',
      'org.xbmc.kodi',
      'tv.plex.app',
      'com.webos.app.browser',
      'com.netflix.ninja',
      'io.seedpipe.webos',
      'torrserv.matrix.app',
    ]);
    expect(apps.filter((a) => a.knownPlayer).map((a) => a.id)).toEqual([
      'com.webos.app.mediadiscovery',
      'org.xbmc.kodi',
      'tv.plex.app',
      'com.webos.app.browser',
    ]);
  });

  it('builds DMR payload with correct MIME type and resume position', () => {
    const mkv = buildLgMediaLaunchParams({
      url: 'http://127.0.0.1:8977/torrent/stream/movie.mkv?play',
      title: 'Movie MKV',
      positionSec: 120.7,
    }) as { payload: Array<{ fullPath: string; fileName: string; deviceType: string; lastPlayPosition: number; dlnaInfo: { protocolInfo: string } }> };

    expect(mkv.payload[0].fullPath).toBe('http://127.0.0.1:8977/torrent/stream/movie.mkv?play');
    expect(mkv.payload[0].fileName).toBe('Movie MKV');
    expect(mkv.payload[0].deviceType).toBe('DMR');
    expect(mkv.payload[0].lastPlayPosition).toBe(120700);
    expect(mkv.payload[0].dlnaInfo.protocolInfo).toContain('video/x-matroska');

    const mp4 = buildLgMediaLaunchParams({
      url: 'http://example.com/clip.mp4',
      positionSec: 2,
    }) as { payload: Array<{ lastPlayPosition: number; dlnaInfo: { protocolInfo: string } }> };
    expect(mp4.payload[0].lastPlayPosition).toBe(-1);
    expect(mp4.payload[0].dlnaInfo.protocolInfo).toContain('video/mp4');

    const hls = buildLgMediaLaunchParams({
      url: 'http://example.com/live/index.m3u8',
    }) as { payload: Array<{ dlnaInfo: { protocolInfo: string } }> };
    expect(hls.payload[0].dlnaInfo.protocolInfo).toContain('application/vnd.apple.mpegurl');
  });

  it('sanitizes externalPlayerId and externalPlayerName in settings', () => {
    saveSettings({ ...DEFAULT_SETTINGS, externalPlayerId: 'ask', externalPlayerName: 'Ignored' });
    expect(loadSettings().externalPlayerId).toBe('ask');
    expect(loadSettings().externalPlayerName).toBe('');

    saveSettings({ ...DEFAULT_SETTINGS, externalPlayerId: 'org.xbmc.kodi', externalPlayerName: 'Kodi' });
    expect(loadSettings().externalPlayerId).toBe('org.xbmc.kodi');
    expect(loadSettings().externalPlayerName).toBe('Kodi');

    saveSettings({ ...DEFAULT_SETTINGS, externalPlayerId: 'bad id!@#', externalPlayerName: 'Bad' });
    expect(loadSettings().externalPlayerId).toBe('');
    expect(loadSettings().externalPlayerName).toBe('');
  });

  it('classifies Pylon and builds { play, title, at } launch params', () => {
    const apps = classifyWebosApps([
      { id: 'com.webos.app.browser', title: 'Web Browser' },
      { id: 'com.sostk.vplayer', title: 'Pylon' },
    ]);
    expect(apps[0]).toMatchObject({ id: 'com.sostk.vplayer', kind: 'pylon', knownPlayer: true });

    expect(
      buildPylonLaunchParams({
        url: 'http://192.168.1.98:8977/torrent/stream/ep1.mkv?play',
        title: 'Episode 1',
        positionSec: 95.9,
      }),
    ).toEqual({
      play: 'http://192.168.1.98:8977/torrent/stream/ep1.mkv?play',
      title: 'Episode 1',
      at: 95,
    });

    expect(
      buildPylonLaunchParams({
        url: 'http://192.168.1.98:8977/torrent/stream/ep1.mkv?play',
        positionSec: 3,
      }),
    ).toEqual({
      play: 'http://192.168.1.98:8977/torrent/stream/ep1.mkv?play',
    });
  });

  it('classifies Outplay and Kodi forks as known players', () => {
    const apps = classifyWebosApps([
      { id: 'com.webos.app.browser', title: 'Web Browser' },
      { id: 'com.dasun.outplay', title: 'Outplay' },
      { id: 'org.zakugif.kodi.felprobe25', title: 'Kodi FEL 25' },
    ]);
    expect(apps).toEqual([
      { id: 'org.zakugif.kodi.felprobe25', title: 'Kodi FEL 25', kind: 'kodi', knownPlayer: true },
      { id: 'com.dasun.outplay', title: 'Outplay', kind: 'outplay', knownPlayer: true },
      { id: 'com.webos.app.browser', title: 'Web Browser', kind: 'browser', knownPlayer: true },
    ]);
  });
});
