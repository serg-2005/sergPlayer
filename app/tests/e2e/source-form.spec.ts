import { expect, test, type Page } from '@playwright/test';
import { addDemoThroughUi, focusText, pressCode, railTo, waitForApp } from './helpers';

async function fillSourceField(page: Page, fieldIndex: number, value: string): Promise<void> {
  await page.locator('.dialog-field').nth(fieldIndex).locator('.field-button').click();
  await expect(page.locator('.kb')).toBeVisible();
  await page.keyboard.type(value);
  await expect(page.locator('.kb-display')).toContainText(value);
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('.kb')).toHaveCount(0);
}

async function openAddSourceDialog(page: Page): Promise<void> {
  await page.keyboard.press('Enter'); // the "Добавить источник" header button is autofocused
  await expect(page.locator('.dialog')).toBeVisible();
  await expect(page.locator('.dialog')).toContainText('Новый источник');
}

test('rejects an empty or malformed source form without closing the dialog', async ({ page }) => {
  await addDemoThroughUi(page);
  await railTo(page, 'Источники');
  await expect(page.getByRole('heading', { name: 'Источники' })).toBeVisible();

  const before = await page.evaluate(() => window.__asp.sources.value.length);
  await openAddSourceDialog(page);

  await page.locator('.dialog-foot .btn.primary').click();
  await expect(page.locator('.dialog-error')).toHaveText('Введите название');
  await expect(page.locator('.dialog')).toBeVisible();

  await fillSourceField(page, 1, 'Broken');
  await page.locator('.dialog-foot .btn.primary').click();
  await expect(page.locator('.dialog-error')).toHaveText('Введите адрес');

  await fillSourceField(page, 2, 'ftp://example/list.m3u');
  await page.locator('.dialog-foot .btn.primary').click();
  await expect(page.locator('.dialog-error')).toContainText('http://');

  expect(await page.evaluate(() => window.__asp.sources.value.length)).toBe(before);

  // Back closes the dialog without saving anything.
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);
  expect(await page.evaluate(() => window.__asp.sources.value.length)).toBe(before);
});

test('closes a single source dialog with Back and restores focus', async ({ page }) => {
  await addDemoThroughUi(page);
  await railTo(page, 'Источники');
  await openAddSourceDialog(page);

  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);
  await expect.poll(() => focusText(page)).toContain('Добавить источник');
  await expect(page.locator('.focused')).toBeVisible();
});

test('closes nested dialogs one by one with Back', async ({ page }) => {
  await addDemoThroughUi(page);
  await railTo(page, 'Источники');
  await openAddSourceDialog(page);

  await page.keyboard.press('Enter'); // first field: source type select
  await expect(page.locator('.dialog')).toHaveCount(2);
  await expect(page.locator('.dialog').last()).toContainText('Тип источника');

  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(1);
  await expect(page.locator('.dialog')).toContainText('Новый источник');

  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);
});

test('restores focus after closing a nested source dialog', async ({ page }) => {
  await addDemoThroughUi(page);
  await railTo(page, 'Источники');
  await openAddSourceDialog(page);

  await page.keyboard.press('Enter');
  await expect(page.locator('.dialog')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);

  await expect(page.locator('.focused')).toHaveCount(1);
  await expect.poll(() => focusText(page)).toContain('Добавить источник');
});

test('reports a blocked network request from the check button', async ({ page }) => {
  await page.route('**/blocked-list.m3u', (route) => route.abort('failed'));
  await waitForApp(page);
  await railTo(page, 'Источники');
  await openAddSourceDialog(page);

  await fillSourceField(page, 1, 'Blocked');
  await fillSourceField(page, 2, 'http://stream.invalid/blocked-list.m3u');

  await page.locator('.dialog-foot .btn').filter({ hasText: 'Проверить' }).click();
  await expect(page.locator('.check-result.err')).toContainText('Не удалось прочитать источник');
  await expect(page.locator('.check-result.err')).toContainText('CORS');
  await expect(page.locator('.dialog')).toBeVisible();
  expect(await page.evaluate(() => window.__asp.sources.value.length)).toBe(0);

  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);
});

test('saves a source and restores it after reload', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Источники');
  await expect(page.getByText('Источников пока нет')).toBeVisible();
  await openAddSourceDialog(page);

  await fillSourceField(page, 1, 'Persist');
  await fillSourceField(page, 2, 'demo/demo.m3u');
  await page.locator('.dialog-foot .btn.primary').click();

  await expect(page.locator('.dialog')).toHaveCount(0);
  await expect(page.locator('[data-source-id]').filter({ hasText: 'Persist' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__asp.sources.value.map((s) => s.name))).toEqual(['Persist']);

  await waitForApp(page); // reloads the document, localStorage survives
  await expect.poll(() => page.evaluate(() => window.__asp.sources.value.map((s) => s.name))).toEqual(['Persist']);

  await railTo(page, 'Источники');
  await expect(page.locator('[data-source-id]').filter({ hasText: 'Persist' })).toBeVisible();
  await page.locator('[data-source-id]').filter({ hasText: 'Persist' }).click();
  await expect(page.locator('.portal-screen')).toBeVisible();
  await page.locator('.folder-row').filter({ hasText: 'Демо · Фильмы' }).click();
  await expect(page.locator('.portal-row').filter({ hasText: 'Big Buck Bunny' }).first()).toBeVisible();
});

test('deletes a source with the red remote key and persists the deletion', async ({ page }) => {
  await addDemoThroughUi(page);
  await railTo(page, 'Источники');

  await page.keyboard.press('ArrowDown'); // header add button -> source/add card row
  for (let i = 0; i < 4 && !(await focusText(page)).includes('Демо: тестовое ТВ'); i++) {
    await page.keyboard.press('ArrowLeft');
  }
  expect(await focusText(page)).toContain('Демо: тестовое ТВ');

  await pressCode(page, 403); // red
  await expect(page.locator('.dialog')).toContainText('Удалить источник?');
  await expect(page.locator('.dialog')).toContainText('Демо: тестовое ТВ');
  await expect(page.locator('.focused')).toHaveCount(1);

  await page.keyboard.press('ArrowRight'); // cancel -> delete
  await page.keyboard.press('Enter');
  await expect(page.locator('.dialog')).toHaveCount(0);
  await expect(page.locator('.toast').filter({ hasText: 'Источник удалён' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__asp.sources.value.length)).toBe(1);

  await waitForApp(page);
  const names = await page.evaluate(() => window.__asp.sources.value.map((source) => source.name));
  expect(names).not.toContain('Демо: тестовое ТВ');
  expect(names).toContain('Демо: каталог FXML');
});
