import { expect, test } from '@playwright/test';
import { installModuleForTest, waitForApp } from './helpers';

const PLAY_URL = 'http://torr.test:8090/stream/Film.mkv?link=dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c&index=2&play';
const STAT_URL = 'http://torr.test:8090/stream/Film.mkv?link=dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c&index=2&stat';
const CACHE_URL = 'http://torr.test:8090/cache';

test('shows buffer fill, speed and peers for a TorrServe stream', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: '' }),
    );
  });

  let statCalls = 0;
  await page.route(STAT_URL, (route) => {
    statCalls += 1;
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        title: 'Film.mkv',
        hash: 'dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c',
        stat: 3,
        stat_string: 'Torrent working',
        torrent_size: 1_000_000,
        total_peers: 506,
        active_peers: 3,
        connected_seeders: 2,
        bytes_read: statCalls === 1 ? 100_000 : 400_000,
        file_stats: [
          { id: 1, path: 'Film.en.srt', length: 140 },
          { id: 2, path: 'Film.mkv', length: 1_000_000 },
        ],
      }),
    });
  });
  let cacheCalls = 0;
  await page.route(CACHE_URL, (route) => {
    cacheCalls += 1;
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        Capacity: 67_108_864, // the configured 64 MB preload buffer
        Filled: cacheCalls === 1 ? 13_421_772 : 36_909_875,
      }),
    });
  });
  // Keep the video request pending so the player stays in "loading" and the
  // stat card remains on screen.
  await page.route(PLAY_URL, () => {
    /* intentionally unresolved */
  });

  await waitForApp(page);
  // The stats provider comes from the external TorrServe module.
  await installModuleForTest(page, 'sp.torrserve');
  await page.evaluate(() => {
    window.__asp.playerController.open(
      [
        {
          id: 'torr1',
          name: 'Film.mkv',
          url: 'http://torr.test:8090/stream/Film.mkv?link=dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c&index=2&play',
          kind: 'movie',
        },
      ],
      0,
      'src-torr',
      'TorrServe',
    );
  });

  await expect(page.locator('.stream-stat')).toBeVisible();
  await expect(page.locator('.stream-stat-title')).toContainText('Буферизация торрента');
  await expect(page.locator('.stream-stat-name')).toHaveText('Film.mkv');
  // The polls arrive quickly; wait for the second sample and assert the
  // steady state: the denominator is the 64 MB preload buffer, not the file.
  await expect(page.locator('.stream-stat')).toContainText('55%', { timeout: 8000 });
  await expect(page.locator('.stream-stat')).toContainText('Буфер: 35.2 МБ из 64.0 МБ');
  await expect(page.locator('.stream-stat')).toContainText('Пиры: 3 из 506 · Сидеры: 2');
  await expect(page.locator('.stream-stat')).toContainText('Скорость:');
  expect(statCalls).toBeGreaterThanOrEqual(2);
  expect(cacheCalls).toBeGreaterThanOrEqual(2);

  await page.keyboard.press('Escape');
  await expect.poll(async () => page.evaluate(() => window.__asp.player.value.open)).toBe(false);
  await expect(page.locator('.stream-stat')).toHaveCount(0);
});

test('reports that the torrent is still connecting when stats fail', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: '' }),
    );
  });
  await page.route(STAT_URL, (route) =>
    route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }),
  );
  await page.route(PLAY_URL, () => {
    /* intentionally unresolved */
  });

  await waitForApp(page);
  await installModuleForTest(page, 'sp.torrserve');
  await page.evaluate(() => {
    window.__asp.playerController.open(
      [
        {
          id: 'torr1',
          name: 'Film.mkv',
          url: 'http://torr.test:8090/stream/Film.mkv?link=dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c&index=2&play',
          kind: 'movie',
        },
      ],
      0,
      'src-torr',
      'TorrServe',
    );
  });

  await expect(page.locator('.stream-stat-title')).toContainText('Буферизация торрента');
  await expect(page.locator('.stream-stat')).toContainText('Подключение к торренту');
  await expect(page.locator('.stream-stat-bar')).toHaveCount(0);
});
