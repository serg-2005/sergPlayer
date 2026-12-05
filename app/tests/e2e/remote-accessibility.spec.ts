import { expect, test } from '@playwright/test';
import { addDemoThroughUi, focusText, pressCode, railTo, state } from './helpers';

test('channel actions are reachable with Menu, Info and colour keys', async ({ page }) => {
  await addDemoThroughUi(page);
  await page.keyboard.press('Enter'); // select "Все каналы" and focus the channel list
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);

  // Menu opens channel actions.
  await pressCode(page, 120);
  await expect(page.locator('.dialog')).toBeVisible();
  await expect(page.locator('.dialog')).toContainText('Смотреть');
  await expect(page.locator('.dialog')).toContainText('В избранное');
  await expect(page.locator('.focused')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);

  // Info opens the channel card with EPG now/next.
  await pressCode(page, 457);
  await expect(page.locator('.dialog')).toContainText('Действия с каналом');
  await expect(page.locator('.dialog')).toContainText('Big Buck Bunny');
  await expect(page.locator('.dialog')).toContainText('Сейчас');
  await expect(page.locator('.focused')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // Red toggles the favourite and the star appears in the row.
  await pressCode(page, 403);
  await expect(page.locator('.toast').filter({ hasText: 'Добавлено в избранное' })).toBeVisible();
  await expect(page.locator('.channels-list .channel-row.selected .channel-fav')).toBeVisible();
  await pressCode(page, 403);
  await expect(page.locator('.toast').filter({ hasText: 'Удалено из избранного' })).toBeVisible();

  // Green refreshes the playlist.
  await pressCode(page, 404);
  await expect(page.locator('.toast').filter({ hasText: 'Источник обновлён' })).toBeVisible();

  // Yellow opens the name filter; Back closes it and focus stays visible.
  await pressCode(page, 405);
  await expect(page.locator('.kb')).toBeVisible();
  await expect(page.locator('.kb-display')).toContainText('Фильтр по названию');
  await expect(page.locator('.focused')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.kb')).toHaveCount(0);
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);

  // Blue shows the channel info.
  await pressCode(page, 406);
  await expect(page.locator('.dialog')).toContainText('Действия с каналом');
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);
});

test('rapid D-pad repeat clamps at the last channel and plays it', async ({ page }) => {
  await addDemoThroughUi(page);
  await page.keyboard.press('Enter'); // focus the channel list
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);

  const total = await page.locator('.channels-list .channel-row').count();
  expect(total).toBeGreaterThan(4);

  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
  await expect(page.locator('.channels-list .channel-row.selected')).toContainText('PTS Shift');

  await page.keyboard.press('Enter');
  const snapshot = await page.evaluate(() => window.__asp.player.value);
  expect(snapshot.item?.name).toBe('PTS Shift');
  expect(snapshot.queueIndex).toBe(snapshot.queue.length - 1);
  expect(snapshot.open).toBe(true);

  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).open).toBe(false);
});

test('keeps exactly one visible focus target on every screen', async ({ page }) => {
  await addDemoThroughUi(page);

  const screens = ['Источники', 'Поиск', 'Избранное', 'История', 'Настройки', 'Главная'];
  for (const screen of screens) {
    await railTo(page, screen);
    const focused = page.locator('.focused');
    await expect(focused, `focus on ${screen}`).toHaveCount(1);
    await expect(focused).toBeVisible();
    const box = await focused.boundingBox();
    expect(box?.width, `focus box on ${screen}`).toBeGreaterThan(0);
    expect(box?.height, `focus box on ${screen}`).toBeGreaterThan(0);
    expect((await focusText(page)).length).toBeGreaterThan(0);
  }
});
