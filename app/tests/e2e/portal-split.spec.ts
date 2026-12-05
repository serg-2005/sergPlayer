import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

const describe = (index: number): string =>
  index === 0 ? '<description><![CDATA[<b>Rich description</b><br>Подробности]]></description>' : '';

function channel(index: number): string {
  return `<channel><title>Film ${index}</title><stream_url>https://cdn.example/${index}.mp4</stream_url>${describe(index)}</channel>`;
}

test('keeps the split layout for the whole catalog and loads next pages', async ({ page }) => {
  await page.route('**/split-page1.fxml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: `<items><playlist_name>Split</playlist_name>${[0, 1, 2, 3, 4, 5].map(channel).join('')}
        <next_page_url>http://stream.invalid/split-page2.fxml</next_page_url></items>`,
    }),
  );
  await page.route('**/split-page2.fxml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: `<items><playlist_name>Split 2</playlist_name>${channel(6)}</items>`,
    }),
  );

  await waitForApp(page);
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'Split catalog',
      type: 'fxml',
      url: 'http://stream.invalid/split-page1.fxml',
    });
    window.__asp.navigate({
      name: 'portal',
      sourceId: source.id,
      url: 'http://stream.invalid/split-page1.fxml',
      title: 'Split catalog',
    });
  });

  await expect(page.locator('.portal-row')).toHaveCount(6);
  await expect(page.locator('.portal-row').first()).toHaveClass(/focused/);
  await expect(page.locator('.portal-body')).toHaveClass(/with-detail/);
  await expect(page.locator('.portal-html b')).toHaveText('Rich description');

  const left = await page.locator('.portal-results').boundingBox();
  const right = await page.locator('.portal-detail').boundingBox();
  expect(left && right).toBeTruthy();
  expect(Math.abs((left?.width || 0) - (right?.width || 0))).toBeLessThan(40);

  // Film 1 has no description, but the catalog contains one, so the split
  // layout must stay stable instead of rebuilding the page on every focus.
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.portal-body')).toHaveClass(/with-detail/);
  await expect(page.locator('.portal-detail')).toBeVisible();
  const stillSplit = await page.locator('.portal-detail').boundingBox();
  expect(stillSplit?.width || 0).toBeGreaterThan(300);

  // The third ArrowDown reaches the tail and triggers the next page request.
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await expect(page.locator('.portal-row')).toHaveCount(7, { timeout: 10_000 });
  await expect(page.locator('.portal-row').filter({ hasText: 'Film 6' })).toBeVisible();
});


test('uses the full width when no catalog item has a description', async ({ page }) => {
  await page.route('**/plain-page.fxml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body:
        '<items><playlist_name>Plain</playlist_name>' +
        [1, 2, 3]
          .map((index) => `<channel><title>Plain ${index}</title><stream_url>https://cdn.example/${index}.mp4</stream_url></channel>`)
          .join('') +
        '</items>',
    }),
  );
  await waitForApp(page);
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'Plain catalog',
      type: 'fxml',
      url: 'http://stream.invalid/plain-page.fxml',
    });
    window.__asp.navigate({
      name: 'portal',
      sourceId: source.id,
      url: 'http://stream.invalid/plain-page.fxml',
      title: 'Plain catalog',
    });
  });
  await expect(page.locator('.portal-row')).toHaveCount(3);
  await expect(page.locator('.portal-body')).toHaveClass(/no-detail/);
  await expect(page.locator('.portal-detail')).toHaveCount(0);
  const full = await page.locator('.portal-results').boundingBox();
  expect(full?.width || 0).toBeGreaterThan(900);
});

test('hides the description panel in grid mode and restores it in list mode', async ({ page }) => {
  await page.route('**/grid-page.fxml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body:
        '<items><playlist_name>Grid</playlist_name>' +
        [1, 2, 3]
          .map(
            (index) =>
              `<channel><title>Grid ${index}</title><stream_url>https://cdn.example/${index}.mp4</stream_url>` +
              `<description>Description ${index}</description></channel>`,
          )
          .join('') +
        '</items>',
    }),
  );
  await waitForApp(page);
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'Grid catalog',
      type: 'fxml',
      url: 'http://stream.invalid/grid-page.fxml',
    });
    window.__asp.navigate({
      name: 'portal',
      sourceId: source.id,
      url: 'http://stream.invalid/grid-page.fxml',
      title: 'Grid catalog',
    });
  });
  await expect(page.locator('.portal-row')).toHaveCount(3);
  await expect(page.locator('.portal-body')).toHaveClass(/with-detail/);
  await expect(page.locator('.portal-detail')).toBeVisible();

  await page.getByRole('button', { name: 'Плитка' }).click();
  await expect(page.locator('.portal-body')).toHaveClass(/no-detail/);
  await expect(page.locator('.portal-detail')).toHaveCount(0);
  await expect(page.locator('.tile')).toHaveCount(3);
  await expect(page.locator('.tile-size-group')).toBeVisible();

  await page.getByRole('button', { name: 'Список' }).click();
  await expect(page.locator('.portal-body')).toHaveClass(/with-detail/);
  await expect(page.locator('.portal-detail')).toBeVisible();
});
