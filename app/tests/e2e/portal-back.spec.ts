import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

const COUNT = 26;
const PAGE_URL = 'http://portal.test/sub.xml';

const LIST = `<?xml version="1.0" encoding="UTF-8"?>
<items>
<playlist_name>Back test</playlist_name>
${Array.from({ length: COUNT - 1 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  return `<channel><title><![CDATA[Канал ${number}]]></title><stream_url><![CDATA[http://stream.test/${number}.m3u8]]></stream_url></channel>`;
}).join('\n')}
<channel><title><![CDATA[Открыть вложенную]]></title><playlist_url><![CDATA[${PAGE_URL}]]></playlist_url></channel>
</items>`;

const SUB = `<?xml version="1.0" encoding="UTF-8"?>
<items>
<playlist_name>Вложенная</playlist_name>
<channel><title><![CDATA[Вложенный канал]]></title><stream_url><![CDATA[http://stream.test/sub.m3u8]]></stream_url></channel>
</items>`;

test('returns to the same playlist row after leaving a nested page', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: '' }),
    );
  });
  await page.route('http://portal.test/list.xml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: LIST,
    }),
  );
  await page.route(PAGE_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: SUB,
    }),
  );

  await waitForApp(page);
  await page.evaluate(() => {
    const id = window.__asp.addSource({ name: 'Back', type: 'fxml', url: 'http://portal.test/list.xml' }).id;
    window.__asp.navigate({
      name: 'portal',
      sourceId: id,
      url: 'http://portal.test/list.xml',
      title: 'Back',
    });
  });
  await expect(page.locator('.portal-row')).toHaveCount(COUNT);

  // Move the list near the bottom, then open the nested page from there.
  await page.evaluate(() => {
    const box = document.querySelector('.portal-results-scroll');
    if (box) box.scrollTop = 1200;
  });
  const scrolled = await page.evaluate(
    () => document.querySelector('.portal-results-scroll')?.scrollTop ?? 0,
  );
  expect(scrolled).toBeGreaterThan(500);

  await page.locator('.portal-row').filter({ hasText: 'Открыть вложенную' }).click();
  await expect(page.getByRole('heading', { name: 'Открыть вложенную' })).toBeVisible();
  await expect(page.locator('.portal-row')).toHaveCount(1);

  // Back to the parent list: the same row must be focused, not row 01.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Back' })).toBeVisible();
  await expect(page.locator('.portal-row')).toHaveCount(COUNT);
  await expect(page.locator('.portal-row.focused')).toContainText('Открыть вложенную');
  const restoredTop = await page.evaluate(
    () => document.querySelector('.portal-results-scroll')?.scrollTop ?? 0,
  );
  expect(restoredTop).toBeGreaterThan(500);
});
