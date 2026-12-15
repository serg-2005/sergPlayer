import { expect, test, type Page } from '@playwright/test';
import { addDemoThroughUi, railTo, state, waitForApp } from './helpers';

async function longPressEnter(page: Page): Promise<void> {
  await page.keyboard.down('Enter');
  await page.waitForTimeout(650);
  await page.keyboard.up('Enter');
}

test('removes Favorites rail tab and shows Playlists and Parsers tiles on Sources and Home', async ({ page }) => {
  await waitForApp(page);

  await expect(page.locator('.rail-item')).toHaveCount(6);
  await expect(page.locator('.rail-item').filter({ hasText: 'Избранное' })).toHaveCount(0);

  // Sources screen shows both always-visible tiles with star badges even when empty.
  const playlistsTile = page.locator('[data-fav-folder="playlists"]');
  const parsersTile = page.locator('[data-fav-folder="parsers"]');
  await expect(playlistsTile).toBeVisible();
  await expect(parsersTile).toBeVisible();
  await expect(playlistsTile.locator('.fav-tile-star')).toBeVisible();
  await expect(parsersTile.locator('.fav-tile-star')).toBeVisible();

  // Home screen also shows both tiles.
  await railTo(page, 'Главная');
  await expect(page.locator('[data-fav-folder="playlists"]')).toBeVisible();
  await expect(page.locator('[data-fav-folder="parsers"]')).toBeVisible();
  await expect(page.locator('[data-fav-folder="playlists"] .fav-tile-star')).toBeVisible();
  await expect(page.locator('[data-fav-folder="parsers"] .fav-tile-star')).toBeVisible();
});

test('adds and removes playlist and parser items via long-press OK and differentiates folder views', async ({ page }) => {
  await page.route('**/fav-list.m3u', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/x-mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body: [
        '#EXTM3U',
        '#EXTINF:-1,Первый Канал',
        'http://stream.invalid/one.m3u8',
        '#EXTINF:-1,Второй Канал',
        'http://stream.invalid/two.m3u8',
      ].join('\n'),
    }),
  );

  await page.route('**/fav-catalog.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        title: 'Каталог фильмов',
        items: [
          {
            id: 'mov-1',
            name: 'Тестовый Фильм',
            url: 'http://stream.invalid/movie.mp4',
            kind: 'movie',
            description: 'Описание тестового фильма для линейного вида.',
          },
          {
            id: 'mov-2',
            name: 'Второй Фильм',
            url: 'http://stream.invalid/movie2.mp4',
            kind: 'movie',
            description: 'Описание второго фильма.',
          },
        ],
      }),
    }),
  );

  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addSource({ name: 'Мой Плейлист', type: 'm3u', url: 'http://stream.invalid/fav-list.m3u' });
    window.__asp.addSource({ name: 'Мой Парсер', type: 'json', url: 'http://stream.invalid/fav-catalog.json' });
  });

  // 1. Open M3U source and long-press OK on the first channel.
  await page.locator('.source-card').filter({ hasText: 'Мой Плейлист' }).click();
  await expect(page.locator('.portal-row').first()).toBeVisible();
  await page.locator('.portal-row').first().hover();
  await longPressEnter(page);

  await expect(page.locator('.toast').filter({ hasText: 'Добавлено в избранное' })).toBeVisible();
  await expect(page.locator('.portal-row').first().locator('.item-fav-star')).toBeVisible();

  // Back to Sources, open "Плейлисты": must be strictly linear (no grid/list toggle button).
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-fav-folder="playlists"]')).toContainText('1');
  await page.locator('[data-fav-folder="playlists"] button').click();
  await expect(page.getByRole('heading', { name: 'Плейлисты' })).toBeVisible();
  await expect(page.locator('.portal-list .portal-row')).toHaveCount(1);
  await expect(page.locator('.portal-row').first()).toContainText('Первый Канал');
  await expect(page.locator('.portal-row').first().locator('.item-fav-star')).toBeVisible();
  await expect(page.locator('.screen-head').getByRole('button', { name: /^(Плитка|Список)$/ })).toHaveCount(0);

  // Back to Sources, open JSON catalog source and long-press OK on the movie item.
  await page.keyboard.press('Escape');
  await page.locator('.source-card').filter({ hasText: 'Мой Парсер' }).click();
  await expect(page.locator('.portal-row').first()).toBeVisible();
  await page.locator('.portal-row').first().hover();
  await longPressEnter(page);
  await expect(page.locator('.portal-row').first().locator('.item-fav-star')).toBeVisible();

  // Back to Sources, open "Парсеры": defaults to grid, has toggle to list (with DescriptionPanel) and back.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-fav-folder="parsers"]')).toContainText('1');
  await page.locator('[data-fav-folder="parsers"] button').click();
  await expect(page.getByRole('heading', { name: 'Парсеры' })).toBeVisible();
  await expect(page.locator('.grid .tile')).toHaveCount(1);
  await expect(page.locator('.grid .tile .tile-fav-star')).toBeVisible();

  // Switch Parsers folder to list mode and verify description panel appears.
  await page.locator('.screen-head').getByRole('button', { name: 'Список' }).click();
  await expect(page.locator('.portal-list .portal-row')).toHaveCount(1);
  await expect(page.locator('.portal-detail')).toContainText('Описание тестового фильма');

  // Repeat long-press OK inside Parsers removes the item and keeps focus valid.
  await page.locator('.portal-row').first().hover();
  await longPressEnter(page);
  await expect(page.locator('.toast').filter({ hasText: 'Удалено из избранного' })).toBeVisible();
  await expect(page.getByText('В избранном пусто')).toBeVisible();
  await expect(page.locator('.focused')).toHaveCount(1);
});

test('player Star button adds live TV channel to Playlists favorites and toggles highlight', async ({ page }) => {
  await addDemoThroughUi(page);

  await page.locator('.channels-list .channel-row').first().click();
  await expect.poll(async () => (await state(page)).open).toBe(true);
  const channelName = (await state(page)).item?.name || '';

  // Click the Star button in player bottom controls.
  const starBtn = page.locator('.player-controls .pbutton[aria-label="В избранное"]');
  await starBtn.click();
  expect((await state(page)).favorite).toBe(true);
  await expect(page.locator('.player-controls .pbutton.is-fav')).toBeVisible();

  // Close player and go to Sources -> Плейлисты: the channel must be saved there!
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).open).toBe(false);
  await railTo(page, 'Источники');
  await page.locator('[data-fav-folder="playlists"] button').click();
  await expect(page.getByRole('heading', { name: 'Плейлисты' })).toBeVisible();
  await expect(page.locator('.portal-row').filter({ hasText: channelName })).toBeVisible();

  // Play from Playlists and click Star again to remove.
  await page.locator('.portal-row').filter({ hasText: channelName }).click();
  await expect.poll(async () => (await state(page)).open).toBe(true);
  await page.locator('.player-controls .pbutton.is-fav').click();
  expect((await state(page)).favorite).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.getByText('В избранном пусто')).toBeVisible();
});
