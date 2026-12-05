import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

const CHANNEL_COUNT = 30;

const FXML = `<?xml version="1.0" encoding="UTF-8"?>
<items>
<playlist_name>Scroll test</playlist_name>
${Array.from({ length: CHANNEL_COUNT }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  return `<channel><title><![CDATA[Канал ${number}]]></title><stream_url><![CDATA[http://stream.test/${number}.m3u8]]></stream_url></channel>`;
}).join('\n')}
</items>`;

const pad = (value: number): string => String(value).padStart(2, '0');
const stamp = (offsetHours: number): string => {
  const date = new Date(Date.now() + offsetHours * 3600_000);
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())} +0000`
  );
};
const GUIDE = `<?xml version="1.0" encoding="UTF-8"?>
<tv>
${Array.from({ length: CHANNEL_COUNT }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  const id = `ch${number}`;
  return (
    `<channel id="${id}"><display-name>Канал ${number}</display-name></channel>\n` +
    `<programme start="${stamp(-1)}" stop="${stamp(1)}" channel="${id}"><title>Передача ${number}</title></programme>`
  );
}).join('\n')}
</tv>`;

test('the channel list scrolls with the remote and the highlight stays on screen', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: 'http://guide.test/guide.xml' }),
    );
  });
  await page.route('http://portal.test/channels.xml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: FXML,
    }),
  );
  await page.route('http://guide.test/guide.xml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: GUIDE,
    }),
  );
  await waitForApp(page);
  await page.evaluate(() => {
    const id = window.__asp.addSource({
      name: 'Scroll',
      type: 'fxml',
      url: 'http://portal.test/channels.xml',
    }).id;
    window.__asp.navigate({ name: 'portal', sourceId: id, url: 'http://portal.test/channels.xml', title: 'Scroll' });
  });
  await expect(page.locator('.portal-row')).toHaveCount(CHANNEL_COUNT);

  // Walk down well past the first screen: the list scrolls with the remote
  // and the highlight stays inside the visible area.
  for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowDown');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const box = document.querySelector('.portal-results-scroll');
        const focused = document.querySelector('.portal-row.focused');
        if (!box || !focused) return false;
        const b = box.getBoundingClientRect();
        const f = focused.getBoundingClientRect();
        return f.top >= b.top - 1 && f.bottom <= b.bottom + 1;
      }),
    )
    .toBe(true);

  // The list really scrolled and the focus did not freeze near the top.
  const scrollTop = await page.evaluate(() => document.querySelector('.portal-results-scroll')?.scrollTop ?? 0);
  expect(scrollTop).toBeGreaterThan(200);
  const row = (await page.locator('.portal-row.focused .list-title').textContent()) ?? '';
  expect(Number(row.match(/\d+/)?.[0] ?? 0)).toBeGreaterThan(10);

  // Walking back up returns to the top of the list. Extra presses would move
  // the focus on to the header buttons, so stop as soon as row 01 is reached.
  for (let i = 0; i < 20; i++) {
    const title = (await page.locator('.portal-row.focused .list-title').textContent()) ?? '';
    if (title.includes('Канал 01')) break;
    await page.keyboard.press('ArrowUp');
  }
  await expect(page.locator('.portal-row.focused .list-title')).toContainText('Канал 01');
});
