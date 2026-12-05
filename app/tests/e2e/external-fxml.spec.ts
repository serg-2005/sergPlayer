import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

const ROOT = `<?xml version="1.0" encoding="UTF-8"?>
<items>
  <playlist_name>External parser</playlist_name>
  <catalog_options>
    <option type="search" title="Поиск" param="search" placeholder="Название" />
  </catalog_options>
  <channel><title>Фильмы</title><playlist_url>http://parser.test/index.php?type=catalog&amp;cat=films&amp;page=1</playlist_url></channel>
  <channel><title>Сериалы</title><playlist_url>http://parser.test/index.php?type=catalog&amp;cat=series&amp;page=1</playlist_url></channel>
</items>`;

const CATALOG = `<?xml version="1.0" encoding="UTF-8"?>
<items>
  <playlist_name>Фильмы · Популярные</playlist_name>
  <catalog_options>
    <option type="sort" title="Сортировка" param="sort" value="popular">
      <value key="popular">По популярности</value>
      <value key="new">По дате</value>
    </option>
    <option type="search" title="Поиск" param="search" placeholder="Название" />
  </catalog_options>
  <channel>
    <title>Фильм</title>
    <description>Описание фильма</description>
    <playlist_url>http://parser.test/index.php?id=1</playlist_url>
  </channel>
  <next_page_url>http://parser.test/index.php?type=catalog&amp;cat=films&amp;page=2</next_page_url>
</items>`;

const ITEM = `<?xml version="1.0" encoding="UTF-8"?>
<items>
  <playlist_name>Фильм</playlist_name>
  <channel>
    <title>▶ Смотреть <font color="gold">4K</font></title>
    <stream_url>http://parser.test/hls.php/playlist.m3u8?url=x</stream_url>
    <force_hlsjs>1</force_hlsjs>
    <audio_names><audio_name>Дубляж</audio_name><audio_name>Оригинал</audio_name></audio_names>
    <description><![CDATA[<b>Описание</b>]]></description>
  </channel>
</items>`;

const SEARCH = JSON.stringify({
  playlist_name: 'Поиск: matrix',
  channels: [{ title: 'Найденный фильм', stream_url: 'http://parser.test/stream.m3u8' }],
});

test('opens a PHP/FXML parser as a native catalog and follows nested parser pages', async ({ page }) => {
  await page.route('http://parser.test/index.php**', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('id') === '1') {
      return route.fulfill({ status: 200, contentType: 'text/xml', body: ITEM });
    }
    if (url.searchParams.get('type') === 'catalog') {
      return route.fulfill({ status: 200, contentType: 'text/xml', body: CATALOG });
    }
    if (url.searchParams.get('type') === 'search') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: SEARCH });
    }
    return route.fulfill({ status: 200, contentType: 'text/xml', body: ROOT });
  });

  await waitForApp(page);
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'External parser',
      type: 'auto',
      url: 'http://parser.test/index.php',
    });
    window.__asp.navigate({
      name: 'portal',
      sourceId: source.id,
      url: 'http://parser.test/index.php',
      title: 'External parser',
    });
  });

  await expect(page.locator('.portal-row')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Фильмы', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Фильмы', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Фильмы', exact: true })).toBeVisible();
  const toolbar = page.locator('.catalog-toolbar');
  await expect(toolbar.getByRole('button', { name: /Сортировка: По популярности/ })).toBeVisible();
  await toolbar.getByRole('button', { name: /Сортировка: По популярности/ }).click();
  await page.getByRole('button', { name: 'По дате' }).click();
  await expect(toolbar.getByRole('button', { name: /Сортировка: По дате/ })).toBeVisible();
  await expect(page.locator('.portal-row').filter({ hasText: 'Фильм' })).toBeVisible();
  await page.locator('.portal-row').filter({ hasText: 'Фильм' }).click();
  await expect(page.locator('.portal-row').filter({ hasText: 'Смотреть' })).toBeVisible();
  await expect(page.locator('.portal-row .list-title font')).toHaveCSS('color', 'rgb(255, 215, 0)');
  await expect(page.locator('.portal-html b')).toHaveText('Описание');
  const itemToolbar = page.locator('.catalog-toolbar');
  await expect(itemToolbar.getByRole('button', { name: 'Качество: Авто' })).toHaveCount(0);
  await expect(itemToolbar.getByRole('button', { name: 'Озвучка: Авто' })).toHaveCount(0);
  await page.locator('.portal-row').filter({ hasText: 'Смотреть' }).click();
  await expect.poll(async () => page.evaluate(() => window.__asp.player.value.open), { timeout: 10_000 }).toBe(true);
  const item = await page.evaluate(
    () =>
      window.__asp.player.value.item as unknown as { forceHlsjs?: boolean; audioNames?: string[] },
  );
  expect(item?.forceHlsjs).toBe(true);
  expect(item?.audioNames).toEqual(['Дубляж', 'Оригинал']);
});

test('runs playlist-provided search on the external parser', async ({ page }) => {
  const requests: string[] = [];
  await page.route('http://parser.test/index.php**', (route) => {
    const url = new URL(route.request().url());
    requests.push(url.toString());
    if (url.searchParams.get('search')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: SEARCH });
    }
    return route.fulfill({ status: 200, contentType: 'text/xml', body: ROOT });
  });

  await waitForApp(page);
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'External search',
      type: 'auto',
      url: 'http://parser.test/index.php',
    });
    window.__asp.navigate({
      name: 'portal',
      sourceId: source.id,
      url: 'http://parser.test/index.php',
      title: 'External search',
    });
  });
  await expect(page.locator('.portal-row')).toHaveCount(2);
  await page.locator('.catalog-toolbar').getByRole('button', { name: 'Поиск', exact: true }).click();
  await page.keyboard.type('matrix');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('.portal-row').filter({ hasText: 'Найденный фильм' })).toBeVisible();
  expect(requests.some((url) => /[?&]search=matrix(&|$)/.test(url))).toBe(true);
});
