import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

test('opens the selected default playlist at startup', async ({ page }) => {
  const id = 'src_default';
  await page.addInitScript((sourceId) => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.sources.v1',
      JSON.stringify([
        { id: sourceId, name: 'Default playlist', type: 'm3u', url: 'http://default.test/list.m3u' },
      ]),
    );
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({
        settingsVersion: 3,
        sendIdentity: false,
        epgUrl: '',
        defaultSourceId: sourceId,
      }),
    );
  }, id);
  await page.route('http://default.test/list.m3u', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/x-mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body: '#EXTM3U\n#EXTINF:-1,Default One\nhttp://stream.invalid/1.m3u8\n#EXTINF:-1,Default Two\nhttp://stream.invalid/2.m3u8\n',
    }),
  );

  await waitForApp(page);
  await expect(page.locator('.portal-screen')).toBeVisible();
  await expect(page.locator('.portal-row')).toHaveCount(2);
  await expect(page.locator('.portal-row').filter({ hasText: 'Default One' })).toBeVisible();
});
