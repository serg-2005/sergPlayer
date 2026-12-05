import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { installModuleForTest, openModuleGroup, railTo, waitForApp } from './helpers';

const MODULE_DIR = join(process.cwd(), '..', 'modules', 'torrent-local');

test.beforeAll(() => {
  // The module zip must contain the esbuild engine bundle. Rebuild only when
  // it is missing (the repo normally carries the built engine.js).
  if (!existsSync(join(MODULE_DIR, 'engine.js'))) {
    execSync(`node ${join(MODULE_DIR, '..', 'build.mjs')} torrent-local`, {
      cwd: join(MODULE_DIR, '..', '..'),
      stdio: 'pipe',
    });
  }
});

test('installs sp.torrent.local: module visible with settings, no service → unavailable, app alive', async ({ page }) => {
  await waitForApp(page);
  await installModuleForTest(page, 'sp.torrent.local');

  await railTo(page, 'Модули');
  await openModuleGroup(page, 'Плагины');
  const row = page.locator('.list-row[data-item-id="sp.torrent.local"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText('Torrent (локально)');
  await expect(row.locator('.chip')).toHaveText('включён');

  const settingsSection = page.locator('.section').filter({ hasText: 'Включить локальный torrent' });
  await expect(settingsSection).toContainText('Torrent (локально)');
  await expect(settingsSection.locator('.list-row').filter({ hasText: 'Включить локальный torrent' })).toBeVisible();
  await expect(settingsSection.locator('.list-row').filter({ hasText: 'Статус движка' })).toBeVisible();

  // The app stays fully alive (no phone service in the browser).
  await railTo(page, 'Источники');
  await expect(page.locator('.screen-head')).toContainText('Источники');

  // Back to Modules: the engine never came up (no service), so the status
  // setting shows 'unavailable'. No real torrent is played here.
  await railTo(page, 'Модули');
  await openModuleGroup(page, 'Плагины');
  const statusRow = page.locator('.list-row').filter({ hasText: 'Статус движка' });
  await expect(statusRow).toContainText('unavailable');

  // The app is still alive after the module's async init finished.
  await railTo(page, 'Источники');
  await expect(page.locator('.screen-head')).toContainText('Источники');
});
