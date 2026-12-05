import { expect, test } from '@playwright/test';
import { installModuleForTest, state, waitForApp } from './helpers';

test('resolves a magnet from a normal M3U through TorrServe', async ({ page }) => {
  const base = 'http://127.0.0.1:4173';
  await page.route('**/torrent-list.m3u', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/x-mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body: '#EXTM3U\n#EXTINF:-1 group-title="Torrents",Legal torrent\nmagnet:?xt=urn:btih:abc',
    }),
  );
  await page.route('**/stream/playlists.m3u**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/x-mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body: `#EXTM3U\n#EXTINF:0,Sample.mp4\n${base}/demo/sample.mp4`,
    }),
  );

  await waitForApp(page);
  // TorrServe lives in an external module now (LG store requirement).
  await installModuleForTest(page, 'sp.torrserve');
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'Torrent list',
      type: 'm3u',
      url: 'http://stream.invalid/torrent-list.m3u',
    });
    window.__asp.navigate({ name: 'tv', sourceId: source.id });
  });

  const row = page.locator('.channels-list .channel-row').first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.click();

  await expect
    .poll(async () => (await state(page)).status, { timeout: 15_000 })
    .toBe('playing');
  const playing = await state(page);
  expect(playing.item?.name).toBe('Sample.mp4');
  expect(playing.item?.url).toContain('/demo/sample.mp4');
  expect(playing.error).toBeUndefined();
});

test('plays a prebuilt TORRSERVE_IP link and renders HTML description', async ({ page }) => {
  await page.route('**/torrent-page.fxml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: `<?xml version="1.0" encoding="UTF-8"?><items><channel>
        <title>Torrent file</title>
        <stream_url><![CDATA[http://TORRSERVE_IP:8090/stream/fname?link=magnet%3A%3Fxt%3Durn%3Abtih%3Aabc&index=1&play]]></stream_url>
        <description><![CDATA[<font color="palegreen">HTML описание</font><br><b>1080p</b>]]></description>
      </channel></items>`,
    }),
  );
  await page.route('**/echo', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/plain',
      headers: { 'access-control-allow-origin': '*' },
      body: 'MatriX.135',
    }),
  );
  await page.route('**/stream/fname**', (route) =>
    route.fulfill({ path: 'public/demo/sample.mp4', contentType: 'video/mp4' }),
  );

  await waitForApp(page);
  // TorrServe lives in an external module now (LG store requirement).
  await installModuleForTest(page, 'sp.torrserve');
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'RUTOR-like',
      type: 'fxml',
      url: 'http://stream.invalid/torrent-page.fxml',
    });
    window.__asp.navigate({
      name: 'portal',
      sourceId: source.id,
      url: 'http://stream.invalid/torrent-page.fxml',
      title: 'RUTOR-like',
    });
  });

  await expect(page.locator('.portal-row').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.portal-detail')).toContainText('HTML описание');
  await expect(page.locator('.portal-html b')).toHaveText('1080p');
  await page.locator('.portal-row').first().click();

  await expect
    .poll(async () => (await state(page)).status, { timeout: 15_000 })
    .toBe('playing');
  const playing = await state(page);
  expect(playing.item?.url).toContain('127.0.0.1:8090/stream/fname');
  expect(playing.error).toBeUndefined();
});
