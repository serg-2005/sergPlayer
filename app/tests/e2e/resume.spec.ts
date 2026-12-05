import { expect, test } from '@playwright/test';
import { addDemoThroughUi, pressCode, railTo, state } from './helpers';

test('resumes an HLS VOD from the saved history position', async ({ page }) => {
  await addDemoThroughUi(page);

  // Open the local HLS demo group and start its single channel.
  for (let i = 0; i < 8; i++) {
    const label = await page.locator('.group-list .channel-row.selected').textContent();
    if (label?.includes('HLS')) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(page.locator('.group-list .channel-row.selected')).toContainText('HLS');
  await page.keyboard.press('Enter');
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).status, { timeout: 20_000 }).toBe('playing');

  // Several presses accumulate into one seek after the short pause.
  await pressCode(page, 39);
  await pressCode(page, 39);
  await expect.poll(async () => (await state(page)).currentTime).toBeGreaterThan(15);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).open).toBe(false);

  await railTo(page, 'История');
  const row = page.locator('.list-row').filter({ hasText: 'HLS демо' });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator('.player-resume')).toBeVisible();
  await page.getByRole('button', { name: /Продолжить с/ }).click();
  await expect.poll(async () => (await state(page)).status, { timeout: 20_000 }).toBe('playing');
  await expect.poll(async () => (await state(page)).currentTime, { timeout: 10_000 }).toBeGreaterThan(15);
});
