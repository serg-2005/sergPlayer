import { expect, test, type Page } from '@playwright/test';
import { gzipSync } from 'fflate';
import { waitForApp } from './helpers';

const LOGO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAANklEQVR4nO3QQQ0AMAgEwVKbWMIzBBV85gzsZSKr+x3uX8YdIECAAAECBAgQIECAAAECBFZgALskAyUjzYALAAAAAElFTkSuQmCC';

/** `YYYYMMDDHHMMSS +0000` for "now plus N hours". */
function stamp(offsetHours: number): string {
  const date = new Date(Date.now() + offsetHours * 3600_000);
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0');
  return (
    `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())} +0000`
  );
}

const GUIDE = `<tv>
  <channel id="ch1"><display-name>Demo Guide Channel</display-name><icon src="${LOGO}" /></channel>
  <programme start="${stamp(-1)}" stop="${stamp(1)}" channel="ch1">
    <title>Утренний выпуск</title><desc>Описание текущей передачи</desc>
  </programme>
  <programme start="${stamp(1)}" stop="${stamp(2)}" channel="ch1"><title>Следующая передача</title></programme>
</tv>`;

async function openChannel(page: Page, epgUrl: string): Promise<void> {
  await page.addInitScript(
    (url) => {
      localStorage.setItem('asp4.noSeed', '1');
      localStorage.setItem(
        'asp4.settings.v1',
        JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: url }),
      );
    },
    epgUrl,
  );
  await waitForApp(page);
  await page.evaluate(() => {
    const id = window.__asp.addSource({ name: 'Guide test', type: 'm3u', url: 'demo/demo.m3u' }).id;
    window.__asp.playerController.open(
      [{ id: 'guide-1', name: 'Demo Guide Channel', url: 'demo/sample.mp4', kind: 'live' }],
      0,
      id,
      'Guide test',
    );
  });
  await expect.poll(() => page.evaluate(() => window.__asp.player.value.open)).toBe(true);
}

test('a TV channel reports the guide download and then shows the current programme', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested = 0;
  await page.route('http://guide.test/guide.xml.gz', async (route) => {
    requested += 1;
    await gate;
    await route.fulfill({
      status: 200,
      contentType: 'application/octet-stream',
      headers: { 'access-control-allow-origin': '*' },
      body: Buffer.from(gzipSync(new TextEncoder().encode(GUIDE))),
    });
  });

  await openChannel(page, 'http://guide.test/guide.xml.gz');

  // While the 50 MB archive is on its way the panel says so instead of staying empty.
  await expect(page.locator('.player-top.visible .player-epg-status.loading')).toHaveCount(1);
  await expect(page.locator('.player-epg-status')).toContainText('Программа передач загружается');
  await expect(page.locator('.player-epg-now')).toHaveCount(0);

  release();
  await expect(page.locator('.player-epg-now')).toContainText('Утренний выпуск', { timeout: 15_000 });
  // The icon comes from the guide, because the playlist item has none.
  await expect(page.locator('.player-logo img')).toHaveAttribute('src', LOGO);
  await expect(page.locator('.player-epg-desc')).toHaveText('Описание текущей передачи');
  await expect(page.locator('.player-epg-next')).toContainText('Следующая передача');
  await expect(page.locator('.player-epg-status')).toHaveCount(0);
  // The guide was downloaded as one gzip archive.
  expect(requested).toBe(1);
  const state = await page.evaluate(() => {
    const source = window.__asp.player.value.sourceId as string;
    return window.__asp.epgRuntimes.value[source]?.state;
  });
  expect(state).toBe('ready');
});

test('an unreachable guide is reported instead of a silently empty panel', async ({ page }) => {
  await page.route('http://guide.test/missing.xml', (route) =>
    route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }),
  );

  await openChannel(page, 'http://guide.test/missing.xml');

  await expect(page.locator('.player-epg-status.error')).toContainText('Программа передач недоступна', {
    timeout: 15_000,
  });
  await expect(page.locator('.player-epg-now')).toHaveCount(0);
  // The channel still plays.
  await expect.poll(async () => page.evaluate(() => window.__asp.player.value.status), { timeout: 20_000 }).toBe(
    'playing',
  );
});
