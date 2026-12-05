import { expect, test } from '@playwright/test';
import { installModuleForTest, openModuleGroup, railTo, waitForApp } from './helpers';

test('opens the Modules screen from the rail', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Модули');
  await openModuleGroup(page, 'Плагины');
  await expect(page.getByRole('heading', { name: 'Модули' })).toBeVisible();
  await expect(page.locator('.screen-head')).toContainText('Расширения и парсеры источников');
  // Install actions are always reachable.
  await expect(page.locator('.list-row').filter({ hasText: 'Установить по URL' })).toBeVisible();
  await expect(page.locator('.list-row').filter({ hasText: 'С телефона' })).toBeVisible();
});

test('installs a module and shows its settings section', async ({ page }) => {
  await waitForApp(page);
  await installModuleForTest(page, 'sp.torrserve');
  await railTo(page, 'Модули');
  await openModuleGroup(page, 'Плагины');

  const row = page.locator('.list-row[data-item-id="sp.torrserve"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText('TorrServe');
  await expect(row.locator('.chip')).toHaveText('включён');

  // Module settings live in the "Управление модулями" panel (open by default)
  // under a group titled with the module name.
  const settingsSection = page.locator('.section').filter({ hasText: 'TORRSERVE_IP' });
  await expect(settingsSection).toContainText('TorrServe');
  await expect(settingsSection.locator('.list-row').filter({ hasText: 'TORRSERVE_IP' })).toBeVisible();
  await expect(settingsSection.locator('.list-row').filter({ hasText: 'Включить TorrServe' })).toBeVisible();
});

test('disables a module and enables it again', async ({ page }) => {
  await waitForApp(page);
  await installModuleForTest(page, 'sp.torrserve');

  await railTo(page, 'Модули');
  await openModuleGroup(page, 'Плагины');
  const row = page.locator('.list-row[data-item-id="sp.torrserve"]');
  await row.click();
  await page.getByRole('button', { name: 'Выключить', exact: true }).click();
  await expect(row.locator('.chip')).toHaveText('выключен');

  // Enable it again.
  await row.click();
  await page.getByRole('button', { name: 'Включить', exact: true }).click();
  await expect(row.locator('.chip')).toHaveText('включён');
});

test('deletes an installed module from its actions', async ({ page }) => {
  await waitForApp(page);
  await installModuleForTest(page, 'sp.torrserve');
  await railTo(page, 'Модули');
  await openModuleGroup(page, 'Плагины');

  await page.getByRole('button', { name: /TorrServe/ }).first().click();
  await page.getByRole('button', { name: 'Удалить', exact: true }).click();
  // Confirmation dialog: the option dialog is closed, the danger button is next.
  await page.getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.getByRole('button', { name: /TorrServe/ }).first()).toHaveCount(0);
  await expect(
    page.locator('.section').filter({ hasText: 'Настройки модулей' }).locator('.list-row').filter({ hasText: 'TORRSERVE_IP' }),
  ).toHaveCount(0);
});

test('shows a module menu item and opens its flow', async ({ page }) => {
  await waitForApp(page);
  await installModuleForTest(page, 'sp.parental');
  await railTo(page, 'Модули');
  await openModuleGroup(page, 'Плагины');

  // The module renders its own strings in the browser locale (English here),
  // so match the row by the module id shown as its subtitle.
  const menuRow = page.locator('.list-row[data-item-id="sp.parental"]');
  await expect(menuRow).toBeVisible();
  await menuRow.click();
  // The PIN flow starts with a password input dialog; cancel it with Back.
  await expect(page.locator('.dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.dialog')).toHaveCount(0);
});

test('rejects an invalid zip installed by URL with an error toast', async ({ page }) => {
  await page.route('https://mods.test/broken.zip', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/zip',
      headers: { 'access-control-allow-origin': '*' },
      body: 'this is not a zip archive',
    }),
  );
  await waitForApp(page);
  await railTo(page, 'Модули');
  await openModuleGroup(page, 'Плагины');

  await page.locator('.list-row').filter({ hasText: 'Установить по URL' }).click();
  await expect(page.locator('.kb')).toBeVisible();
  await page.keyboard.type('https://mods.test/broken.zip');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.locator('.toast').filter({ hasText: 'Не удалось установить модуль' })).toBeVisible();
});
