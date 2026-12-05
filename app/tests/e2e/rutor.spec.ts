import { expect, test } from '@playwright/test';
import { installModuleForTest, state, waitForApp } from './helpers';

const LIST_HTML = `<html><body><table>
  <tr class="gai">
    <td>25 Ноя 26</td>
    <td colspan="2">
      <a class="downgif" href="//d.rutor.info/download/1116188">D</a>
      <a href="magnet:?xt=urn:btih:aaaaaaaa&amp;dn=test">M</a>
      <a href="/torrent/1116188/luchshie-blinchiki">Лучшие блинчики / Best Pancakes (2026) WEB-DLRip</a>
    </td>
    <td align="right">1.36&nbsp;GB</td>
    <td align="center"><span class="green">12</span> <span class="red">3</span></td>
  </tr>
  <tr class="tum">
    <td>24 Ноя 26</td>
    <td colspan="2"><a href="/torrent/222222/second-film">Второй фильм (2025) BDRip 1080p</a></td>
    <td align="right">2.10&nbsp;GB</td>
    <td align="center"><span class="green">5</span> <span class="red">1</span></td>
  </tr>
</table><p><a href="/browse/1/1/0/0">След. &gt;&gt;</a></p></body></html>`;

const SEARCH_HTML = `<html><body><table>
  <tr class="gai">
    <td>25 Ноя 26</td>
    <td colspan="2"><a href="/torrent/1116188/matrica">Матрица / The Matrix (1999) BDRip</a></td>
    <td align="right">1.20&nbsp;GB</td>
    <td align="center"><span class="green">8</span> <span class="red">2</span></td>
  </tr>
</table></body></html>`;

const TORRENT_HTML = `<html><head><title>rutor.info :: Тестовый фильм</title></head><body>
  <h1>Тестовый фильм / Test Film (2026) WEB-DL 1080p</h1>
  <div id="download">
    <a href="magnet:?xt=urn:btih:bbbbbbbb&amp;dn=test&amp;tr=udp://opentor.net:6969">magnet</a>
    <a href="//d.rutor.info/download/1116188">download</a>
  </div>
  <table id="details">
    <tr><td><img src="https://i129.fastpic.org/poster.jpg" style="float:right" />
      <b>Название</b>: Тестовый фильм<br /><b>Год выхода</b>: 2026<br />
      <b><u>О фильме</u></b>: Описание <b>фильма</b>.
    </td></tr>
  </table>
</body></html>`;

test('opens rutor.info categories, searches and shows a torrent card', async ({ page }) => {
  // Reproduce TV firmware that does not round-trip custom URL schemes through URL().
  await page.addInitScript(() => {
    const RealUrl = window.URL;
    class TvUrl extends RealUrl {
      constructor(input: string | URL, base?: string | URL) {
        if (String(input).startsWith('rutor:')) throw new TypeError('custom scheme');
        super(input, base);
      }
    }
    window.URL = TvUrl as typeof URL;
  });

  await page.route('https://rutor.info/**', (route) => {
    const url = route.request().url();
    if (url.includes('/browse/0/1/0/0')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        headers: { 'access-control-allow-origin': '*' },
        body: LIST_HTML,
      });
    }
    if (url.includes('/search/0/1/000/0/')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        headers: { 'access-control-allow-origin': '*' },
        body: SEARCH_HTML,
      });
    }
    if (url.includes('/torrent/1116188')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        headers: { 'access-control-allow-origin': '*' },
        body: TORRENT_HTML,
      });
    }
    return route.fulfill({ status: 404, body: 'not found' });
  });
  // The .torrent host is a separate origin; 404 keeps the parser on its
  // "unknown file count" fallback, so the release page stays visible here.
  await page.route('https://d.rutor.info/**', (route) =>
    route.fulfill({
      status: 404,
      headers: { 'access-control-allow-origin': '*' },
      body: 'not found',
    }),
  );
  await page.route('**fastpic**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#456"/></svg>',
    }),
  );

  await waitForApp(page);
  // The rutor catalog lives in external modules: install the page engine and
  // the rutor parser exactly like the user would (zip → in-app installer).
  await installModuleForTest(page, 'page-engine');
  await installModuleForTest(page, 'rutor');
  const sourceId = await page.evaluate(() =>
    window.__asp.addSource({ name: 'rutor', type: 'auto', url: 'https://rutor.info/' }).id,
  );
  await page.evaluate(
    (id) =>
      window.__asp.navigate({
        name: 'portal',
        sourceId: id,
        url: 'https://rutor.info/',
        title: 'rutor',
      }),
    sourceId,
  );

  await expect(page.locator('.portal-row')).toHaveCount(7);
  await expect(page.locator('.portal-row').filter({ hasText: 'Зарубежные фильмы' })).toBeVisible();

  await page.locator('.portal-row').filter({ hasText: 'Зарубежные фильмы' }).click();
  await expect(page.locator('.portal-row')).toHaveCount(2);
  await expect(page.locator('.portal-row').first()).toContainText('Лучшие блинчики');
  await expect(page.locator('.portal-detail')).toContainText('1.36 ГБ');
  await expect(page.locator('.screen-breadcrumbs')).toContainText('rutor');
  await expect(page.locator('.screen-breadcrumbs')).toContainText('Зарубежные фильмы');
  await expect(page.locator('.portal-detail-chips')).toHaveCount(0);

  // The description font controls sit above the panel instead of covering text.
  const toolbarBox = await page.locator('.catalog-toolbar').boundingBox();
  const panelBox = await page.locator('.portal-detail').boundingBox();
  expect(toolbarBox).not.toBeNull();
  expect(panelBox).not.toBeNull();
  expect(toolbarBox!.y + toolbarBox!.height).toBeLessThanOrEqual(panelBox!.y + 1);

  // Search stays inside the selected rutor category.
  await page.locator('.catalog-toolbar').getByRole('button', { name: 'Поиск' }).click();
  await page.keyboard.type('matrix');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('.portal-row')).toHaveCount(1);
  await expect(page.locator('.portal-row')).toContainText('Матрица');
  await expect(page.locator('.screen-head')).toContainText('Поиск: matrix');

  // Open a torrent card: the .torrent download is not mocked here, so the file
  // count is unknown. Per the catalog contract an unknown count behaves like a
  // single file: the LIST view starts playback at once (no "Смотреть" row).
  await page.locator('.portal-row').first().click();
  await expect.poll(async () => (await state(page)).open).toBe(true);
  await expect.poll(async () => (await state(page)).item?.name).toContain('Смотреть');
  await page.evaluate(() => window.__asp.playerController.close());
  await expect.poll(async () => (await state(page)).open).toBe(false);

  // Clicking the playlist crumb jumps straight back to the category root.
  await page.locator('.screen-breadcrumbs').getByRole('button', { name: 'rutor' }).click();
  await expect(page.locator('.portal-row')).toHaveCount(7);
  await expect(page.locator('.screen-breadcrumbs').getByRole('button', { name: 'rutor' })).toHaveCount(0);
});
