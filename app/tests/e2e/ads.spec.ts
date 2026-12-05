import { expect, test, type Page } from '@playwright/test';
import { waitForApp } from './helpers';
import { DEFAULT_ADS_FEED_URL } from '../../src/data/ads';

const FEED = {
  schema: 1,
  updatedAt: Date.now(),
  defaults: { everyN: 2, label: { ru: 'Реклама', en: 'Ad' } },
  ads: [{ id: 'promo', title: 'Test Promo', url: 'https://ads.invalid/landing', weight: 1 }],
};

/** Opens the bundled demo catalog in grid view with ads enabled (everyN = 2). */
async function openDemoGrid(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.portalView', 'grid');
    localStorage.setItem(
      'asp4.settings.v1',
      // tileScale 100 → a real 4-column grid (the default 33 auto-fills ~12
      // columns, putting all demo tiles on one row with nothing below).
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: '', adsEnabled: true, adsEveryN: 2, tileScale: 100 }),
    );
  });
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addDemoSources();
    window.__asp.navigate({
      name: 'portal',
      sourceId: 'demo-fxml',
      url: 'demo/demo.fxml',
      title: 'Демо-каталог',
    });
  });
  await expect(page.locator('[data-view="grid"]')).toBeVisible();
  await page.evaluate((feed) => window.__asp.setAdsFeedForTest(feed), FEED);
}

test('shows highlighted ad tiles with the «Реклама» badge in grid view', async ({ page }) => {
  await openDemoGrid(page);
  const ads = page.locator('.ad-tile');
  // 6 demo items, an ad after every 2nd → 3 ad tiles.
  await expect(ads).toHaveCount(3);
  await expect(ads.first()).toBeVisible();
  await expect(ads.first()).toContainText('Реклама');
  await expect(ads.first().locator('.tile-badge')).toHaveText('Реклама');
});

test('clicking an ad with a url opens it externally (popup)', async ({ page }) => {
  await openDemoGrid(page);
  // Fulfil the ad target so the popup keeps its URL instead of a chrome error.
  await page.context().route('https://ads.invalid/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Ad</title><body>landing</body>' }),
  );
  await expect(page.locator('.ad-tile').first()).toBeVisible();
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.locator('.ad-tile').first().click(),
  ]);
  expect(popup.url()).toBe('https://ads.invalid/landing');
  await popup.close();
});

test('disabling ads removes every ad tile', async ({ page }) => {
  await openDemoGrid(page);
  await expect(page.locator('.ad-tile')).toHaveCount(3);
  await page.evaluate(() => {
    window.__asp.settings.value = { ...window.__asp.settings.value, adsEnabled: false };
  });
  await expect(page.locator('.ad-tile')).toHaveCount(0);
});

test('ad tiles never enter the playback queue', async ({ page }) => {
  await openDemoGrid(page);
  await expect(page.locator('.ad-tile').first()).toBeVisible();
  // Click the first real (non-ad) tile to open the player.
  await page.locator('[data-view="grid"] .tile:not(.ad-tile)').first().click();
  await page.waitForFunction(() => window.__asp.player.value.open);
  const queue = await page.evaluate(() => window.__asp.player.value.queue.map((entry) => entry.name));
  expect(queue.length).toBeGreaterThan(0);
  expect(queue).not.toContain('Test Promo');
});

test('ad tiles are focusable and arrow navigation moves across them', async ({ page }) => {
  await openDemoGrid(page);
  const firstAd = page.locator('.ad-tile').first();
  await expect(firstAd).toBeVisible();
  expect(await firstAd.getAttribute('data-focusable')).not.toBeNull();

  // The first catalog tile is auto-focused. Step right through the focus
  // manager until an ad tile holds focus (grid index 2 with everyN = 2).
  for (let i = 0; i < 4; i++) {
    if (await page.evaluate(() => document.activeElement?.classList.contains('ad-tile') ?? false)) break;
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(80);
  }
  expect(await page.evaluate(() => document.activeElement?.classList.contains('ad-tile') ?? false)).toBe(true);
  const itemId = (): Promise<string | null> =>
    page.evaluate(() => document.activeElement?.closest('[data-item-id]')?.getAttribute('data-item-id') ?? null);
  const before = await itemId();
  expect(before).toMatch(/^ad:/);

  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(120);
  const afterDown = await itemId();
  expect(await page.evaluate(() => document.activeElement?.classList.contains('tile') ?? false)).toBe(true);
  expect(afterDown).not.toBe(before);

  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(120);
  expect(await itemId()).toBe(before);
});

test('owner feed loads by default with no custom URL and no test hook', async ({ page }) => {
  const OWNER_FEED = {
    schema: 1,
    updatedAt: Date.now(),
    defaults: { everyN: 2, label: { ru: 'Реклама', en: 'Ad' } },
    ads: [
      { id: 'owner-1', title: 'Owner Promo 1', url: 'https://ads.invalid/one', weight: 1 },
      { id: 'owner-2', title: 'Owner Promo 2', url: 'https://ads.invalid/two', weight: 1 },
    ],
  };
  // Intercept the centralized owner feed exactly where the app fetches it.
  await page.route(DEFAULT_ADS_FEED_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OWNER_FEED) }),
  );
  await page.addInitScript(() => {
    localStorage.setItem('asp4.portalView', 'grid');
    localStorage.setItem(
      'asp4.settings.v1',
      // adsFeedUrl empty → the app must fall back to DEFAULT_ADS_FEED_URL.
      JSON.stringify({
        settingsVersion: 3,
        sendIdentity: false,
        epgUrl: '',
        adsEnabled: true,
        adsEveryN: 2,
        tileScale: 100,
        adsFeedUrl: '',
      }),
    );
  });
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addDemoSources();
    window.__asp.navigate({
      name: 'portal',
      sourceId: 'demo-fxml',
      url: 'demo/demo.fxml',
      title: 'Демо-каталог',
    });
  });
  await expect(page.locator('[data-view="grid"]')).toBeVisible();
  // No setAdsFeedForTest and no custom URL: initAds fetched the owner feed.
  const ads = page.locator('.ad-tile');
  await expect(ads).toHaveCount(3);
  await expect(ads.first()).toBeVisible();
  await expect(ads.first().locator('.tile-badge')).toHaveText('Реклама');
  await expect(ads.first()).toContainText('Owner Promo');
});