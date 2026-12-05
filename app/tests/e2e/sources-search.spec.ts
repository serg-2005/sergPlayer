import { expect, test } from '@playwright/test';
import { addDemoThroughUi, railTo, waitForApp } from './helpers';

test('adds an M3U source through the dialog and opens it', async ({ page }) => {
  await addDemoThroughUi(page);
  await railTo(page, 'Источники');
  await expect(page.getByRole('heading', { name: 'Источники' })).toBeVisible();

  await page.keyboard.press('Enter'); // header "Добавить источник" is autofocused
  await expect(page.locator('.dialog')).toBeVisible();

  // Open the name field directly; the remote can reach it with Down, but the
  // field order is not what this test is about.
  await page.locator('.field-button').nth(1).click();
  await expect(page.locator('.kb')).toBeVisible();
  await page.keyboard.type('Test');
  await expect(page.locator('.kb-display')).toContainText('Test');
  await page.getByRole('button', { name: 'Готово' }).click();

  await expect(page.locator('.kb')).toHaveCount(0);
  await page.locator('.field-button').nth(2).click();
  await expect(page.locator('.kb')).toBeVisible();
  await page.keyboard.type('demo/demo.m3u');
  await expect(page.locator('.kb-display')).toContainText('demo/demo.m3u');
  await page.getByRole('button', { name: 'Готово' }).click();

  await page.locator('.dialog-foot .btn.primary').click(); // Добавить
  await expect(page.locator('.overlay-backdrop')).toHaveCount(0);
  await expect(page.getByText('Test', { exact: true })).toBeVisible();

  // The new source is parsed and playable.
  await page.locator('[data-source-id]').filter({ hasText: 'Test' }).click();
  await expect(page.locator('.portal-screen')).toBeVisible();
  await expect
    .poll(async () => page.evaluate(() => window.__asp.sources.value.length))
    .toBe(3);
  await page.locator('.folder-row').filter({ hasText: 'Демо · Фильмы' }).click();
  await expect(page.locator('.portal-row').filter({ hasText: 'Big Buck Bunny' }).first()).toBeVisible();
});

test('searches across channels and portal items', async ({ page }) => {
  await addDemoThroughUi(page);
  await railTo(page, 'Поиск');
  await expect(page.getByRole('heading', { name: 'Поиск' })).toBeVisible();

  await page.keyboard.press('Enter'); // search button
  await expect(page.locator('.kb')).toBeVisible();
  await page.keyboard.type('big');
  await expect(page.locator('.kb-display')).toContainText('big');
  await page.getByRole('button', { name: 'Готово' }).click();

  await expect(page.locator('.list-row').filter({ hasText: 'Big Buck Bunny' }).first()).toBeVisible();
  const count = await page.locator('.list-row').filter({ hasText: 'Big Buck Bunny' }).count();
  expect(count).toBeGreaterThanOrEqual(2);
});

test('opens a nested FXML page from the demo catalog', async ({ page }) => {
  await addDemoThroughUi(page);
  await railTo(page, 'Источники');
  await page.locator('[data-source-id="demo-fxml"]').click();
  await expect(page.getByRole('heading', { name: 'Демо: каталог FXML' })).toBeVisible();
  await expect(page.locator('.portal-row')).toHaveCount(6);
  await expect(page.locator('.portal-row').first()).toHaveClass(/focused/);
  await expect(page.locator('.portal-row').filter({ hasText: 'Tears of Steel' })).toBeVisible();
  await expect(page.locator('.portal-detail')).toContainText('Классический тестовый HLS-поток');

  await page.getByRole('button', { name: 'Плитка' }).click();
  await expect(page.locator('.grid .tile')).toHaveCount(6);
  await page.getByRole('button', { name: 'Список' }).click();
  await expect(page.locator('.portal-row')).toHaveCount(6);

  await page.locator('.portal-row').filter({ hasText: 'Вторая страница' }).click();
  await expect(page.getByRole('heading', { name: 'Вторая страница каталога' })).toBeVisible();
  await expect(page.locator('.portal-row').filter({ hasText: 'PTS Shift' })).toBeVisible();
});

test('searches inside a playlist search provider', async ({ page }) => {
  const root = `<?xml version="1.0" encoding="UTF-8"?><items><playlist_name>Search portal</playlist_name>
    <channel><title>Поиск в каталоге</title><search_on>Введите запрос</search_on>
    <playlist_url>http://portal.test/search.php</playlist_url></channel></items>`;
  const results = `<?xml version="1.0" encoding="UTF-8"?><items><playlist_name>Результаты</playlist_name>
    <channel><title>Matrix Result</title><stream_url>http://stream.invalid/matrix.m3u8</stream_url></channel></items>`;
  await page.route('http://portal.test/search-root.fxml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: root,
    }),
  );
  await page.route('http://portal.test/search.php**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: results,
    }),
  );
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addSource({
      name: 'Search portal',
      type: 'fxml',
      url: 'http://portal.test/search-root.fxml',
    });
    window.__asp.navigate({ name: 'search' });
  });
  await expect(page.getByRole('heading', { name: 'Поиск' })).toBeVisible();
  await page.getByRole('button', { name: 'Введите название' }).first().click();
  await expect(page.locator('.kb')).toBeVisible();
  await page.keyboard.type('matrix');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByText('Matrix Result')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Search portal ·/)).toBeVisible();
});

test('shows local search results before a slow portal provider finishes', async ({ page }) => {
  const root = `<?xml version="1.0" encoding="UTF-8"?><items><playlist_name>Mixed portal</playlist_name>
    <channel><title>Local Match</title><stream_url>http://stream.invalid/local.m3u8</stream_url></channel>
    <channel><title>Slow provider</title><search_on>Введите запрос</search_on>
    <playlist_url>http://portal.test/slow-search.php</playlist_url></channel></items>`;
  await page.route('http://portal.test/slow-root.fxml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: root,
    }),
  );
  await page.route('http://portal.test/slow-search.php**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 9000));
    await route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: '<items></items>',
    });
  });
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addSource({ name: 'Mixed portal', type: 'fxml', url: 'http://portal.test/slow-root.fxml' });
    window.__asp.navigate({ name: 'search' });
  });
  await expect(page.getByRole('heading', { name: 'Поиск' })).toBeVisible();
  await page.getByRole('button', { name: 'Введите название' }).first().click();
  await page.keyboard.type('local');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByText('Local Match')).toBeVisible({ timeout: 5_000 });
});

test('finds search providers on nested catalog pages', async ({ page }) => {
  const root = `<?xml version="1.0" encoding="UTF-8"?><items><playlist_name>Root</playlist_name>
    <channel><title>RUTOR3</title><playlist_url>http://portal.test/nested.fxml</playlist_url></channel></items>`;
  const nested = `<?xml version="1.0" encoding="UTF-8"?><items><playlist_name>RUTOR3</playlist_name>
    <channel><title>Поиск</title><search_on>Введите запрос</search_on>
    <playlist_url>http://portal.test/provider.php</playlist_url></channel></items>`;
  const results = `<?xml version="1.0" encoding="UTF-8"?><items><playlist_name>Results</playlist_name>
    <channel><title>Terminator Result</title><stream_url>http://stream.invalid/terminator.m3u8</stream_url></channel></items>`;
  await page.route('http://portal.test/nested-root.fxml', (route) =>
    route.fulfill({ status: 200, contentType: 'text/xml', headers: { 'access-control-allow-origin': '*' }, body: root }),
  );
  await page.route('http://portal.test/nested.fxml', (route) =>
    route.fulfill({ status: 200, contentType: 'text/xml', headers: { 'access-control-allow-origin': '*' }, body: nested }),
  );
  await page.route('http://portal.test/provider.php**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/xml', headers: { 'access-control-allow-origin': '*' }, body: results }),
  );
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addSource({ name: 'Nested search', type: 'fxml', url: 'http://portal.test/nested-root.fxml' });
    window.__asp.navigate({ name: 'search' });
  });
  await expect(page.getByRole('heading', { name: 'Поиск' })).toBeVisible();
  await page.getByRole('button', { name: 'Введите название' }).first().click();
  await page.keyboard.type('terminator');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByText('Terminator Result')).toBeVisible({ timeout: 15_000 });
});
