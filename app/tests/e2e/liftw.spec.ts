import { expect, test } from '@playwright/test';
import { installModuleForTest, waitForApp } from './helpers';

const SERIAL = {
  id: 94190,
  type: 3,
  name: 'Айда!',
  poster: 'https://img.test/aida.jpg',
  year: 2026,
  serial_status: '1 сезон 4 серия',
  quality: 'FHD',
  kp_rating: 7.1,
  imdb_rating: null,
};

const SERIAL_INFO = {
  id: 94190,
  name: 'Айда!',
  poster: 'https://img.test/aida.jpg',
  type: 3,
  serial_status: '1 сезон 4 серия',
  iframe_uri: 'https://embed.test/movie/94190',
  info: {
    name: 'Айда!',
    description: 'Криминальная драма.',
    year: '2026',
    time: '52 мин',
    genre: ['криминал', 'драма'],
    country: ['Россия'],
  },
};

async function routePoster(page: import('@playwright/test').Page): Promise<void> {
  await page.route('https://img.test/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#456"/></svg>',
    }),
  );
}

const SERIAL_HTML = `<html><script>
makePlayer({
  playlist: {
    open: false,
    seasons: [
      {"season":1,"blocked":false,"episodes":[
        {"episode":"1","hls":"https://cdn.test/1/master.m3u8?ha=1&hc=2","duration":3338},
        {"episode":"2","hls":"https://cdn.test/2/master.m3u8?ha=1&hc=2","duration":3240}
      ]},
      {"season":2,"blocked":false,"episodes":[
        {"episode":"1","hls":"https://cdn.test/3/master.m3u8?ha=1&hc=2","duration":3000}
      ]}
    ]
  }
});
</script></html>`;

test('opens Liftw from sources, walks categories and plays an episode', async ({ page }) => {
  await page.route('https://api.liftw.ws/**', (route) => {
    const url = route.request().url();
    if (url.includes('/list/categories')) {
      const category = new URL(url).searchParams.get('category');
      const body = category === 'series' ? [SERIAL] : [];
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body),
      });
    }
    if (url.includes('/info/94190')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(SERIAL_INFO),
      });
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.route('https://embed.test/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      headers: { 'access-control-allow-origin': '*' },
      body: SERIAL_HTML,
    }),
  );
  await page.route('https://cdn.test/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/vnd.apple.mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXT-X-ENDLIST\n',
    }),
  );

  await routePoster(page);
  await waitForApp(page);
  // The Lift catalog lives in external modules: install the page engine and
  // the Lift parser exactly like the user would (zip → in-app installer).
  await installModuleForTest(page, 'page-engine');
  await installModuleForTest(page, 'liftw');
  const sourceId = await page.evaluate(() =>
    window.__asp.addSource({
      name: 'Lift',
      type: 'auto',
      url: 'https://liftw.ws/reco.html',
    }).id,
  );
  await page.evaluate(
    (id) =>
      window.__asp.navigate({
        name: 'portal',
        sourceId: id,
        url: 'https://liftw.ws/reco.html',
        title: 'Lift',
      }),
    sourceId,
  );

  await expect(page.getByRole('heading', { name: 'Lift' })).toBeVisible();
  await expect(page.locator('.portal-row')).toHaveCount(7);
  await page.getByRole('button', { name: 'Сериалы', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Сериалы', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Айда!', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Айда!', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Айда!' })).toBeVisible();
  await expect(page.locator('.portal-row')).toHaveCount(3);
  await expect(page.locator('.tabs')).toContainText('Сезон 1');
  await expect(page.locator('.tabs')).toContainText('Сезон 2');
  await expect(page.locator('.portal-row').filter({ hasText: 'S01E01' })).toBeVisible();

  await expect(page.locator('.portal-detail-poster')).toBeVisible();
  await page.locator('.portal-row').filter({ hasText: 'S01E01' }).click();
  await expect.poll(async () => page.evaluate(() => window.__asp.player.value.open)).toBe(true);
  const playing = await page.evaluate(() => window.__asp.player.value);
  expect(playing.item?.name).toContain('S01E01');
  expect(playing.item?.url).toBe('https://cdn.test/1/master.m3u8?ha=1&hc=2');
});


test('sorts a Lift category and hides the description in grid mode', async ({ page }) => {
  const requests: string[] = [];
  await page.route('https://api.liftw.ws/**', (route) => {
    const url = route.request().url();
    requests.push(url);
    if (url.includes('/list/categories')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify([SERIAL]),
      });
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await routePoster(page);
  await waitForApp(page);
  await installModuleForTest(page, 'page-engine');
  await installModuleForTest(page, 'liftw');
  const id = await page.evaluate(() =>
    window.__asp.addSource({ name: 'Lift', type: 'auto', url: 'https://liftw.ws/reco.html' }).id,
  );
  await page.evaluate(
    (sourceId) =>
      window.__asp.navigate({
        name: 'portal',
        sourceId,
        url: 'https://liftw.ws/reco.html',
        title: 'Lift',
      }),
    id,
  );
  await page.getByRole('button', { name: 'Фильмы', exact: true }).click();
  await expect(page.locator('.portal-row')).toHaveCount(1);

  await page.getByRole('button', { name: /Сортировка:/ }).click();
  await page.getByRole('button', { name: 'По КиноПоиск' }).click();
  await expect
    .poll(() => requests.some((url) => url.includes('/list/categories') && /[?&]sort=kp(&|$)/.test(url)))
    .toBe(true);
  await expect(page.getByRole('button', { name: 'Сортировка: По КиноПоиск' })).toBeVisible();

  await page.getByRole('button', { name: 'Плитка' }).click();
  await expect(page.locator('.portal-detail')).toHaveCount(0);
  await expect(page.locator('.portal-body')).toHaveClass(/no-detail/);
  const tile = page.locator('.tile').first();
  const image = tile.locator('.tile-art.poster img');
  await expect(image).toBeVisible();
  const tileBox = await tile.boundingBox();
  const imageBox = await image.boundingBox();
  expect(tileBox && imageBox).toBeTruthy();
  expect(Math.abs((imageBox?.width || 0) - (tileBox?.width || 0))).toBeLessThan(4);
  expect(imageBox?.height || 0).toBeGreaterThan((imageBox?.width || 0) * 1.2);

  const size = page.locator('.tile-size-group');
  await expect(size).toContainText('33%');
  await page.getByRole('button', { name: 'Увеличить плитки' }).click();
  await expect(size).toContainText('43%');
  const larger = await tile.boundingBox();
  expect(larger?.width || 0).toBeGreaterThan((tileBox?.width || 0) * 1.2);
  await page.getByRole('button', { name: 'Уменьшить плитки' }).click();
  await expect(size).toContainText('33%');

  const fontGroup = page.locator('.font-size-group');
  const fontBefore = await tile.locator('.tile-name').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  await fontGroup.getByRole('button', { name: 'Увеличить шрифт каталога' }).click();
  await expect(fontGroup.locator('.detail-font-value')).toHaveText('110%');
  const fontAfter = await tile.locator('.tile-name').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(fontAfter).toBeGreaterThan(fontBefore * 1.05);
});
