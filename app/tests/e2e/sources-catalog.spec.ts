import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

test('opens an M3U source in the catalog with folder navigation', async ({ page }) => {
  const grouped = 700;
  const root = 10;
  const body = [
    '#EXTM3U',
    ...Array.from({ length: root }, (_, index) => {
      const number = String(index + 1).padStart(3, '0');
      return `#EXTINF:-1,Root ${number}\nhttp://stream.invalid/root-${number}.m3u8`;
    }),
    ...Array.from({ length: grouped }, (_, index) => {
      const number = String(index + 1).padStart(3, '0');
      return `#EXTINF:-1 group-title="Group ${index % 2}",Channel ${number}\nhttp://stream.invalid/${number}.m3u8`;
    }),
  ].join(String.fromCharCode(10));
  await page.route('**/large.m3u', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/x-mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body,
    }),
  );

  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addSource({ name: 'Large M3U', type: 'm3u', url: 'http://stream.invalid/large.m3u' });
  });
  await page.locator('.rail-edge').hover();
  await page.locator('.rail-item').filter({ hasText: 'Источники' }).click();
  await page.locator('.source-card').filter({ hasText: 'Large M3U' }).click();

  await expect(page.locator('.portal-screen')).toBeVisible();
  await expect(page.locator('.tv-layout')).toHaveCount(0);
  await expect(page.locator('.folder-row')).toHaveCount(3);
  await expect(page.locator('.folder-row').filter({ hasText: 'Корневые' })).toContainText('10');
  await expect(page.locator('.folder-row').filter({ hasText: 'Group 0' })).toBeVisible();

  // Root channels get their own "Корневые" folder.
  await page.locator('.folder-row').filter({ hasText: 'Корневые' }).click();
  await expect(page.locator('.portal-folder-bar')).toContainText('Корневые');
  await expect(page.locator('.portal-row')).toHaveCount(10);

  // Back returns to the folder list, not out of the source.
  await page.keyboard.press('Escape');
  await expect(page.locator('.folder-row')).toHaveCount(3);

  await page.locator('.folder-row').filter({ hasText: 'Group 0' }).click();
  await expect(page.locator('.portal-row')).toHaveCount(300);
  await expect(page.locator('.portal-more .btn')).toContainText('Показать ещё');
  await page.locator('.portal-more .btn').click();
  await expect(page.locator('.portal-row')).toHaveCount(350);
  await expect(page.locator('.portal-more .btn')).toHaveCount(0);
});

test('uses a flat list when a playlist has no folders', async ({ page }) => {
  const body = [
    '#EXTM3U',
    ...Array.from(
      { length: 5 },
      (_, index) => `#EXTINF:-1,Flat ${index + 1}\nhttp://stream.invalid/flat-${index + 1}.m3u8`,
    ),
  ].join('\n');
  await page.route('**/flat.m3u', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/x-mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body,
    }),
  );
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addSource({ name: 'Flat M3U', type: 'm3u', url: 'http://stream.invalid/flat.m3u' });
  });
  await page.locator('.rail-edge').hover();
  await page.locator('.rail-item').filter({ hasText: 'Источники' }).click();
  await page.locator('.source-card').filter({ hasText: 'Flat M3U' }).click();
  await expect(page.locator('.portal-screen')).toBeVisible();
  await expect(page.locator('.folder-row')).toHaveCount(0);
  await expect(page.locator('.portal-row')).toHaveCount(5);
});


test('loads the guide attached to an M3U playlist', async ({ page }) => {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = (offsetHours: number): string => {
    const date = new Date(Date.now() + offsetHours * 3600_000);
    return (
      `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
      `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())} +0000`
    );
  };
  const body = [
    '#EXTM3U url-tvg="http://guide.test/m3u.xml"',
    '#EXTINF:-1 tvg-id="c1" group-title="Новости",Канал Один',
    'http://stream.invalid/one.m3u8',
    '#EXTINF:-1 tvg-id="c2" group-title="Новости",Канал Два',
    'http://stream.invalid/two.m3u8',
    '#EXTINF:-1,Корневой канал',
    'http://stream.invalid/root.m3u8',
  ].join(String.fromCharCode(10));
  const guide =
    '<?xml version="1.0" encoding="UTF-8"?><tv>' +
    '<channel id="c1"><display-name>Канал Один</display-name></channel>' +
    '<channel id="c2"><display-name>Канал Два</display-name></channel>' +
    `<programme start="${stamp(-1)}" stop="${stamp(1)}" channel="c1"><title>Новости дня</title></programme>` +
    `<programme start="${stamp(-1)}" stop="${stamp(1)}" channel="c2"><title>Вечерний выпуск</title></programme>` +
    '</tv>';
  await page.route('**/guide.m3u', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/x-mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body,
    }),
  );
  await page.route('http://guide.test/m3u.xml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: guide,
    }),
  );
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addSource({ name: 'Guide M3U', type: 'm3u', url: 'http://stream.invalid/guide.m3u' });
  });
  await page.locator('.rail-edge').hover();
  await page.locator('.rail-item').filter({ hasText: 'Источники' }).click();
  await page.locator('.source-card').filter({ hasText: 'Guide M3U' }).click();
  await page.locator('.folder-row').filter({ hasText: 'Новости' }).click();
  await expect(page.locator('.portal-row').filter({ hasText: 'Канал Один' }).locator('.row-epg-title')).toContainText(
    'Новости дня',
    { timeout: 15_000 },
  );
  await expect(page.locator('.portal-row').filter({ hasText: 'Канал Два' }).locator('.row-epg-title')).toContainText(
    'Вечерний выпуск',
  );
});
