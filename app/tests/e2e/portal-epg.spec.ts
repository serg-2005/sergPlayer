import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

test('shows the current programme with time and progress right in the channel list', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: 'demo/demo.xmltv' }),
    );
  });
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addDemoSources();
    window.__asp.navigate({
      name: 'portal',
      sourceId: 'demo-fxml',
      url: 'demo/demo.fxml',
      title: 'Демо: каталог FXML',
    });
  });

  // A live channel row: logo tile, current programme, its time range and progress.
  const liveRow = page.locator('.portal-row').filter({ hasText: 'Demo Live 1' }).first();
  await expect(liveRow).toHaveClass(/live-row/);
  await expect(liveRow.locator('.portal-logo')).toHaveCount(1);
  // The demo guide ships an icon, so the tile shows the image instead of the
  // initials (the logo must never be drawn on top of the letters).
  await expect(liveRow.locator('.portal-logo img')).toHaveCount(1);
  await expect(liveRow.locator('.portal-logo .logo-initial')).toHaveCount(0);
  await expect(liveRow.locator('.row-epg-title')).toContainText('Demo Live 1:');
  await expect(liveRow.locator('.row-epg-meta')).toContainText('–');
  await expect(liveRow.locator('.row-epg-bar span')).toHaveCount(1);

  // The right panel describes the current programme and lists the next shows.
  const panel = page.locator('.portal-detail');
  await expect(panel.locator('.portal-detail-epg')).toHaveCount(1);
  await expect(panel.locator('.detail-epg-now .detail-epg-title')).toContainText('Big Buck Bunny:');
  await expect(panel.locator('.detail-epg-desc')).toContainText('EPG');
  await expect(panel.locator('.detail-epg-next .detail-epg-row').first()).toBeVisible();

  // A nested page row keeps the plain name + chevron layout.
  const pageRow = page.locator('.portal-row').filter({ hasText: 'Вторая страница каталога' }).first();
  await expect(pageRow.locator('.row-epg')).toHaveCount(0);
  await expect(pageRow.locator('.list-chevron')).toHaveCount(1);
});

test('the topbar clock is 24-hour and follows the timezone offset once', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: '' }),
    );
  });
  await waitForApp(page);

  const clock = (await page.locator('.topbar-clock').textContent()) ?? '';
  expect(clock).toMatch(/^\d{2}:\d{2}$/);
  expect(clock.includes('AM') || clock.includes('PM')).toBe(false);

  // The offset is applied to UTC once; the device timezone must not shift it
  // a second time. Verify the displayed value against UTC + offset.
  await page.evaluate(() => {
    window.__asp.settings.value = { ...window.__asp.settings.value, timezoneOffset: 5 };
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const offset = window.__asp.settings.value.timezoneOffset as number;
        const shifted = new Date(Date.now() + offset * 3600_000);
        const pad = (value: number): string => String(value).padStart(2, '0');
        const expected = `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
        const before = new Date(shifted.getTime() - 60_000);
        const previous = `${pad(before.getUTCHours())}:${pad(before.getUTCMinutes())}`;
        // The topbar refreshes every 15 s; near a minute boundary it may still
        // show the previous minute while the poll computes the new one.
        const shown = document.querySelector('.topbar-clock')?.textContent;
        return shown === expected || shown === previous;
      }),
    )
    .toBe(true);
});

test('keeps row focus and D-pad movement fast in a large EPG catalog', async ({ page }) => {
  const count = 300;
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = (offsetHours: number): string => {
    const date = new Date(Date.now() + offsetHours * 3600_000);
    return (
      `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
      `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())} +0000`
    );
  };
  const fxml = `<?xml version="1.0" encoding="UTF-8"?>
<items>
<playlist_name>Large catalog</playlist_name>
${Array.from({ length: count }, (_, index) => {
  const number = String(index + 1).padStart(3, '0');
  return `<channel><title><![CDATA[Канал ${number}]]></title><stream_url><![CDATA[http://stream.test/${number}.m3u8]]></stream_url></channel>`;
}).join('\n')}
</items>`;
  const guide = `<?xml version="1.0" encoding="UTF-8"?>
<tv>
${Array.from({ length: count }, (_, index) => {
  const number = String(index + 1).padStart(3, '0');
  const id = `ch${number}`;
  return (
    `<channel id="${id}"><display-name>Канал ${number}</display-name></channel>\n` +
    `<programme start="${stamp(-1)}" stop="${stamp(1)}" channel="${id}"><title>Передача ${number}</title></programme>`
  );
}).join('\n')}
</tv>`;

  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: 'http://guide.test/large.xml' }),
    );
  });
  await page.route('http://portal.test/large.xml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: fxml,
    }),
  );
  await page.route('http://guide.test/large.xml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: guide,
    }),
  );
  await waitForApp(page);
  await page.evaluate(() => {
    const id = window.__asp.addSource({
      name: 'Large',
      type: 'fxml',
      url: 'http://portal.test/large.xml',
    }).id;
    window.__asp.navigate({ name: 'portal', sourceId: id, url: 'http://portal.test/large.xml', title: 'Large' });
  });
  await expect(page.locator('.portal-row')).toHaveCount(count);
  await expect(page.locator('.portal-row').first()).toHaveClass(/focused/);
  // Wait until the guide has painted the live programme into every row.
  await expect(page.locator('.portal-row.live-row').first()).toContainText('Передача 001');

  // The highlight must survive the EPG re-render, then every D-pad press moves
  // exactly one row: direct index navigation replaced the old full-list scan.
  await expect(page.locator('.portal-row').first()).toHaveClass(/focused/);
  for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowDown');
  await expect(page.locator('.portal-row.focused .list-title')).toHaveText('Канал 026');
  await expect(page.locator('.portal-row.focused')).toHaveCount(1);
});
