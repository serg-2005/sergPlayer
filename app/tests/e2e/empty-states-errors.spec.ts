import { expect, test } from '@playwright/test';
import { focusText, railTo, waitForApp } from './helpers';

test('shows empty states on every content screen without losing remote focus', async ({ page }) => {
  await waitForApp(page);

  await page.locator('[data-fav-folder="playlists"] button').click();
  await expect(page.getByRole('heading', { name: 'Плейлисты' })).toBeVisible();
  await expect(page.getByText('В избранном пусто')).toBeVisible();
  await expect(page.locator('.focused')).toHaveCount(1);

  await railTo(page, 'История');
  await expect(page.getByText('История пуста')).toBeVisible();
  await expect(page.locator('.focused')).toHaveCount(1);

  await railTo(page, 'Поиск');
  await expect(page.getByText('Начните вводить название — результаты появятся ниже.')).toBeVisible();
  await expect(page.locator('.focused')).toHaveCount(1);
});

test('reports no search results and keeps focus after the keyboard closes', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Поиск');

  await page.keyboard.press('Enter'); // search button is autofocused
  await expect(page.locator('.kb')).toBeVisible();
  await page.keyboard.type('zzzz');
  await expect(page.locator('.kb-display')).toContainText('zzzz');
  await page.getByRole('button', { name: 'Готово' }).click();

  await expect(page.getByText('Ничего не найдено')).toBeVisible();
  await expect(page.locator('.focused')).toHaveCount(1);
  await expect(page.locator('.focused')).toBeVisible();
});

test('shows a CORS/network error for a blocked playlist and retries it', async ({ page }) => {
  await page.route('**/blocked.m3u', (route) => route.abort('failed'));
  await waitForApp(page);

  const sourceId = await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'Blocked',
      type: 'm3u',
      url: 'http://stream.invalid/blocked.m3u',
    });
    window.__asp.navigate({ name: 'tv', sourceId: source.id });
    return source.id;
  });
  expect(sourceId).toMatch(/^src_/);

  await expect(page.getByText('Не удалось загрузить плейлист')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/CORS/)).toBeVisible();

  // The retry button is reachable with the D-pad.
  let focused = await focusText(page);
  for (let i = 0; i < 6 && focused !== 'Повторить'; i++) {
    await page.keyboard.press('ArrowDown');
    focused = await focusText(page);
  }
  expect(focused).toBe('Повторить');

  await page.keyboard.press('Enter');
  await expect(page.getByText('Не удалось загрузить плейлист')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/CORS/)).toBeVisible();
});

test('retry keeps a visible focus target on the error screen', async ({ page }) => {
  await page.route('**/blocked.m3u', (route) => route.abort('failed'));
  await waitForApp(page);

  await page.evaluate(() => {
    const source = window.__asp.addSource({
      name: 'Blocked',
      type: 'm3u',
      url: 'http://stream.invalid/blocked.m3u',
    });
    window.__asp.navigate({ name: 'tv', sourceId: source.id });
  });

  await expect(page.getByText('Не удалось загрузить плейлист')).toBeVisible({ timeout: 20_000 });
  let focused = await focusText(page);
  for (let i = 0; i < 6 && focused !== 'Повторить'; i++) {
    await page.keyboard.press('ArrowDown');
    focused = await focusText(page);
  }
  expect(focused).toBe('Повторить');

  await page.keyboard.press('Enter');
  await expect(page.getByText('Не удалось загрузить плейлист')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.focused')).toHaveCount(1);
  await expect(page.locator('.focused')).toBeVisible();
});
