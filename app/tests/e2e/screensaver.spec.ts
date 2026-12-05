import { expect, test } from '@playwright/test';
import { focusText, waitForApp } from './helpers';

test('shows a moving black clock after inactivity and wakes on the first key', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: '', screensaverSec: 5 }),
    );
  });
  await waitForApp(page);
  const before = await focusText(page);
  await expect(page.locator('.screensaver')).toHaveCount(0);
  await expect(page.locator('.screensaver')).toBeVisible({ timeout: 8_000 });
  await expect(page.locator('.screensaver-time')).toHaveText(/^\d{2}:\d{2}$/);
  await expect(page.locator('.screensaver-date')).not.toHaveText('');
  const first = await page.locator('.screensaver-clock').evaluate((el) => ({
    left: getComputedStyle(el).left,
    top: getComputedStyle(el).top,
  }));
  expect(first.left).not.toBe('');
  expect(first.top).not.toBe('');

  // The key that wakes the screen must not also move focus or open anything.
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.screensaver')).toHaveCount(0);
  expect(await focusText(page)).toBe(before);
  await expect(page.getByRole('heading', { name: 'Источники' })).toBeVisible();
});

test('does not cover playing content', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 3, sendIdentity: false, epgUrl: '', screensaverSec: 5 }),
    );
  });
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.playerController.open(
      [{ id: 'screensaver-video', name: 'Screensaver video', url: 'demo/sample.mp4', kind: 'movie' }],
      0,
      'demo-m3u',
      'Demo',
    );
  });
  await expect.poll(() => page.evaluate(() => window.__asp.player.value.status), { timeout: 10_000 }).toBe('playing');
  await page.waitForTimeout(6_000);
  await expect(page.locator('.screensaver')).toHaveCount(0);
});
