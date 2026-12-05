/**
 * F1b: the backup form is hidden by default, expands from the data tab, lets
 * the user pick modules per group, and the test hooks produce/restore real
 * zip archives.
 */
import { expect, test } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { installModuleForTest, railTo, waitForApp } from './helpers';

async function openBackupPanel(page: import('@playwright/test').Page): Promise<void> {
  await waitForApp(page);
  await railTo(page, 'Настройки');
  await page.getByRole('button', { name: /Источники и данные/ }).click();
  await page.locator('.list-row[data-item-id="backup-toggle"]').click();
  await expect(page.locator('.backup-panel')).toBeVisible();
}

test('backup form is hidden by default and expands from the data tab', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Настройки');
  await page.getByRole('button', { name: /Источники и данные/ }).click();

  const toggle = page.locator('.list-row[data-item-id="backup-toggle"]');
  await expect(toggle).toBeVisible();
  await expect(toggle).toContainText('Перенос и резервная копия');

  // Collapsed by default: no selectors, no panel.
  await expect(page.locator('.backup-panel')).toHaveCount(0);
  await expect(page.locator('[data-item-id^="backup-group-"]')).toHaveCount(0);
  await expect(page.locator('[data-item-id="backup-build"]')).toHaveCount(0);

  // One click on the row expands the form.
  await toggle.click();
  await expect(page.locator('.backup-panel')).toBeVisible();
  await expect(page.locator('[data-item-id="backup-group-plugins"]')).toContainText('Все');
  await expect(page.locator('[data-item-id="backup-group-engines"]')).toContainText('Все');
  await expect(page.locator('[data-item-id="backup-group-settings"]')).toContainText('Все');
  await expect(page.locator('[data-item-id="backup-favorites"]')).toBeVisible();
  await expect(page.locator('[data-item-id="backup-history"]')).toBeVisible();
  await expect(page.locator('[data-item-id="backup-build"]')).toBeVisible();
  await expect(page.locator('[data-item-id="backup-restore-phone"]')).toBeVisible();
  await expect(page.locator('[data-item-id="backup-restore-url"]')).toBeVisible();

  // Collapsing hides the selectors again.
  await toggle.click();
  await expect(page.locator('.backup-panel')).toHaveCount(0);
});

test('picks a concrete plugin and builds the archive block', async ({ page }) => {
  await waitForApp(page);
  await installModuleForTest(page, 'sp.torrserve');
  await openBackupPanel(page);

  const pluginsRow = page.locator('[data-item-id="backup-group-plugins"]');
  await expect(pluginsRow).toContainText('Все');

  // OK on the row opens the all/choose/none dialog.
  await pluginsRow.click();
  await expect(page.locator('.dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Выбрать…' }).click();

  // The sub-list shows the installed module, checked (started from «Все»).
  const item = page.locator('[data-item-id="backup-item-sp.torrserve"]');
  await expect(item).toBeVisible();
  await expect(item.locator('.option-check')).toBeVisible();
  await expect(pluginsRow).toContainText('Выбрано 1');

  // Uncheck → «Ничего», check again → «Выбрано 1».
  await item.click();
  await expect(pluginsRow).toContainText('Ничего');
  await item.click();
  await expect(pluginsRow).toContainText('Выбрано 1');

  // Build: the result block appears with size and both download buttons.
  await page.locator('[data-item-id="backup-build"]').click();
  const result = page.locator('.backup-result');
  await expect(result).toContainText('Архив готов');
  await expect(page.locator('[data-item-id="backup-download-phone"]')).toBeVisible();
  await expect(page.locator('[data-item-id="backup-download-browser"]')).toBeVisible();

  // Switching the group back to «Все» keeps the block (selection is live).
  await pluginsRow.click();
  await page.getByRole('button', { name: 'Все', exact: true }).click();
  await expect(pluginsRow).toContainText('Все');
});

test('buildBackupForTest produces a real zip with the module, restore round-trips', async ({ page }) => {
  await waitForApp(page);
  await installModuleForTest(page, 'sp.torrserve');

  const base64 = await page.evaluate(() =>
    window.__asp.buildBackupForTest({
      plugins: 'all',
      engines: 'all',
      parsers: 'all',
      settings: 'all',
      sources: 'all',
      skins: 'all',
      favorites: true,
      history: true,
    }),
  );
  expect(base64.length).toBeGreaterThan(64);

  // The archive is a real zip readable with fflate in Node.
  const bytes = Buffer.from(base64, 'base64');
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);
  const files = unzipSync(bytes);
  expect(files['modules/sp.torrserve.json']).toBeTruthy();
  const manifest = JSON.parse(strFromU8(files['backup.json'])) as { app: string; selection: { plugins: string } };
  expect(manifest.app).toBe('sergPlayer');
  expect(manifest.selection.plugins).toBe('all');
  const moduleRecord = JSON.parse(strFromU8(files['modules/sp.torrserve.json'])) as { id: string; builtin: boolean };
  expect(moduleRecord.id).toBe('sp.torrserve');
  expect(moduleRecord.builtin).toBe(false);

  // Mutate a setting, then restore the archive built from the old state.
  const before = await page.evaluate(() => window.__asp.settings.value.language);
  await page.evaluate(() => {
    const next = { ...window.__asp.settings.value };
    next.language = next.language === 'ru' ? 'en' : 'ru';
    window.__asp.settings.value = next;
  });
  expect(await page.evaluate(() => window.__asp.settings.value.language)).not.toBe(before);

  const result = await page.evaluate((data) => window.__asp.restoreBackupForTest(data), base64);
  expect(result.settings).toBe(true);
  expect(result.modules.some((entry) => entry.id === 'sp.torrserve' && entry.ok)).toBe(true);
  expect(await page.evaluate(() => window.__asp.settings.value.language)).toBe(before);
});
