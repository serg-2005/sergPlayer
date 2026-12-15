import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

const settings = (nativeKeyboard: boolean): Record<string, unknown> => ({
  sendIdentity: false,
  settingsVersion: 2,
  epgUrl: '',
  nativeKeyboard,
});

test('uses the webOS platform keyboard when the setting is on', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('asp4.settings.v1', JSON.stringify(value)), settings(true));
  await waitForApp(page);
  await page.evaluate(() => window.__asp.navigate({ name: 'search' }));
  await expect(page.getByRole('heading', { name: 'Поиск' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.dialog input.text-input')).toBeVisible();
  await expect(page.locator('.kb')).toHaveCount(0);
  // The system keyboard covers the lower third: the dialog sits at the top.
  await expect(page.locator('.overlay-backdrop.dialog-top')).toHaveCount(1);
  const box = await page.locator('.dialog').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeLessThan(1080 / 3);
});

test('uses the in-app keyboard when the setting is off', async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem('asp4.settings.v1', JSON.stringify(value)), settings(false));
  await waitForApp(page);
  await page.evaluate(() => window.__asp.navigate({ name: 'search' }));
  await expect(page.getByRole('heading', { name: 'Поиск' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.kb')).toBeVisible();
  await expect(page.locator('.dialog input.text-input')).toHaveCount(0);
  // The in-app keyboard is part of the dialog: it stays centered.
  await expect(page.locator('.overlay-backdrop.dialog-top')).toHaveCount(0);
});
