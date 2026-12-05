import { expect, test } from '@playwright/test';
import { railTo, waitForApp } from './helpers';

async function openSkins(page: import('@playwright/test').Page): Promise<void> {
  await railTo(page, 'Настройки');
  await page.getByRole('button', { name: /Интерфейс/ }).click();
  await page.locator('.list-row').filter({ hasText: 'Скин' }).click();
  await expect(page.locator('.dialog-title')).toContainText('Скин');
}

test('switches between the ten built-in skins and keeps the choice', async ({ page }) => {
  await waitForApp(page);
  await openSkins(page);
  await page.getByRole('button', { name: 'OLED Black' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.skin)).toBe('oled');
  await expect(page.locator('.list-row').filter({ hasText: 'Скин' })).toContainText('OLED Black');

  await waitForApp(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.skin)).toBe('oled');

  await openSkins(page);
  await page.getByRole('button', { name: 'ForkPlayer' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.skin)).toBe('classic');
  expect(
    await page.evaluate(() => getComputedStyle(document.body).fontFamily),
  ).toContain('Georgia');
  expect(
    await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()),
  ).toBe('#a9d6f5');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(
    'classic-background.jpg',
  );
});

test('imports a custom colour skin from a URL', async ({ page }) => {
  await page.route('https://skins.test/test-skin.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        schema: 1,
        id: 'e2e-skin',
        name: 'E2E Skin',
        radius: 'sharp',
        font: 'sans',
        body: 'flat',
        tokens: {
          bg0: '#020617',
          bg1: '#020617',
          bg2: '#0f172a',
          accent: '#22d3ee',
          accent2: '#a78bfa',
          text: '#f8fafc',
          text2: '#cbd5e1',
          text3: '#94a3b8',
        },
      }),
    }),
  );

  await waitForApp(page);
  await openSkins(page);
  await page.getByRole('button', { name: 'Добавить свой скин по URL…' }).click();
  await expect(page.locator('.kb')).toBeVisible();
  await page.keyboard.type('https://skins.test/test-skin.json');
  await expect(page.locator('.kb-display')).toContainText('https://skins.test/test-skin.json');
  await page.getByRole('button', { name: 'Готово' }).click();

  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.skin), { timeout: 10_000 }).toBe('e2e-skin');
  await expect(page.locator('.list-row').filter({ hasText: 'Скин' })).toContainText('E2E Skin');
  await waitForApp(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.skin)).toBe('e2e-skin');
});

test('keeps ForkPlayer playlist rows compact like the old list', async ({ page }) => {
  await page.route('**/compact.fxml**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: `<items><playlist_name>Compact</playlist_name>
        <channel><title>Первый ролик</title><stream_url>https://cdn.example/1.mp4</stream_url><description>Описание</description></channel>
        <channel><title>Второй ролик</title><stream_url>https://cdn.example/2.mp4</stream_url><description>Описание</description></channel>
        <channel><title>Третий ролик</title><stream_url>https://cdn.example/3.mp4</stream_url><description>Описание</description></channel>
      </items>`,
    }),
  );

  await waitForApp(page);
  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'Compact',
      type: 'fxml',
      url: 'https://compact.test/compact.fxml',
    });
    const api = window.__asp as unknown as { settings: { value: Record<string, unknown> } };
    api.settings.value = { ...api.settings.value, skin: 'classic' };
    window.__asp.navigate({
      name: 'portal',
      sourceId: source.id,
      url: 'https://compact.test/compact.fxml',
      title: 'Compact',
    });
  });

  await expect(page.locator('.portal-row')).toHaveCount(3);
  const metrics = await page.evaluate(() => {
    const list = document.querySelector('.portal-list') as HTMLElement;
    const row = document.querySelector('.portal-row') as HTMLElement;
    return {
      gap: parseFloat(getComputedStyle(list).gap),
      rowHeight: row.getBoundingClientRect().height,
    };
  });
  expect(metrics.gap).toBeLessThan(4);
  expect(metrics.rowHeight).toBeLessThan(75);
});
