import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

const OPTIONS = `<catalog_options>
  <option type="sort" title="Сортировка" param="sort" value="popular">
    <value key="popular">По популярности</value>
    <value key="new">По дате</value>
  </option>
  <option type="search" title="Поиск" param="q" placeholder="Название" />
  <option type="season" title="Сезон" param="season" value="1">
    <value key="1">1 сезон</value>
    <value key="2">2 сезон</value>
  </option>
</catalog_options>`;

test('renders FXML sort, search and season controls in the catalog toolbar', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/options.fxml**', (route) => {
    const url = new URL(route.request().url());
    requests.push(url.toString());
    const season = url.searchParams.get('season') || '1';
    const query = url.searchParams.get('q') || '';
    const title = season === '2' ? 'Episode season 2' : 'Episode season 1';
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: `<items><playlist_name>Options catalog</playlist_name>${OPTIONS}
        <channel><title>${title}${query ? ` / ${query}` : ''}</title>
        <stream_url>https://cdn.example/${season}.mp4</stream_url>
        <description>Season ${season}</description></channel>
        <channel><title>Second ${season}</title>
        <stream_url>https://cdn.example/${season}-b.mp4</stream_url>
        <description>Second row keeps the catalog visible</description></channel></items>`,
    });
  });

  await waitForApp(page);
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'Options catalog',
      type: 'fxml',
      url: 'http://stream.invalid/options.fxml',
    });
    window.__asp.navigate({
      name: 'portal',
      sourceId: source.id,
      url: 'http://stream.invalid/options.fxml',
      title: 'Options catalog',
    });
  });

  // Two rows: a one-item page would auto-play in list view and never show
  // the toolbar this test is about.
  await expect(page.locator('.portal-row')).toHaveCount(2);
  const toolbar = page.locator('.catalog-toolbar');
  await expect(toolbar.getByRole('button', { name: /Сортировка: По популярности/ })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Сезон: 1 сезон' })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Поиск' })).toBeVisible();

  // Season selection changes the server-side page URL.
  await toolbar.getByRole('button', { name: 'Сезон: 1 сезон' }).click();
  await page.getByRole('button', { name: '2 сезон' }).click();
  await expect(page.locator('.portal-row').first()).toContainText('Episode season 2');
  await expect
    .poll(() => requests.some((url) => /[?&]season=2(&|$)/.test(url)))
    .toBe(true);
  await expect(toolbar.getByRole('button', { name: 'Сезон: 2 сезон' })).toBeVisible();

  // Search also travels to the server and keeps the selected season.
  await toolbar.getByRole('button', { name: 'Поиск' }).click();
  await page.keyboard.type('matrix');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('.portal-row').first()).toContainText('matrix');
  const searchRequest = requests[requests.length - 1];
  expect(searchRequest).toContain('q=matrix');
  expect(searchRequest).toContain('season=2');

  // Sort keeps the previous parameters.
  await toolbar.getByRole('button', { name: /Сортировка:/ }).click();
  await page.getByRole('button', { name: 'По дате' }).click();
  await expect
    .poll(() => requests.some((url) => /[?&]sort=new(&|$)/.test(url)))
    .toBe(true);
  await expect(toolbar.getByRole('button', { name: /Сортировка: По дате/ })).toBeVisible();

  // The font regulator works on list rows and is independent of the tile size.
  const fontGroup = toolbar.locator('.font-size-group').first();
  await expect(fontGroup).toBeVisible();
  // It belongs above the file list, not above the description panel.
  expect(await fontGroup.evaluate((element) => !!element.closest('.catalog-toolbar-left'))).toBe(true);
  const before = await page
    .locator('.portal-row .list-title')
    .first()
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  await toolbar.locator('.font-size-group').getByRole('button', { name: 'Увеличить шрифт каталога' }).click();
  await expect(toolbar.locator('.font-size-group .detail-font-value').first()).toHaveText('110%');
  const after = await page
    .locator('.portal-row .list-title')
    .first()
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(after).toBeGreaterThan(before * 1.05);
});
