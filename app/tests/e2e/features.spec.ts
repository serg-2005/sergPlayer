import { expect, test } from '@playwright/test';
import { focusText, railTo, waitForApp } from './helpers';

test('URL keyboard has http://, https://, / and . keys', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Источники');
  await page.keyboard.press('Enter');
  await expect(page.locator('.dialog')).toBeVisible();

  await page.locator('.dialog-field').nth(2).locator('.field-button').click();
  await expect(page.locator('.kb')).toBeVisible();
  await expect(page.locator('.kb-quick .kb-key')).toHaveCount(4);
  for (const key of ['http://', 'https://', '/', '.']) {
    await expect(page.locator('.kb-quick').getByRole('button', { name: key, exact: true })).toHaveCount(1);
  }

  await page.locator('.kb-quick').getByRole('button', { name: 'https://', exact: true }).click();
  await expect(page.locator('.kb-display')).toContainText('https://');
  await page.locator('.kb-quick').getByRole('button', { name: '/', exact: true }).click();
  await expect(page.locator('.kb-display')).toContainText('https:///');
  await page.getByRole('button', { name: 'Очистить' }).click();
  await expect(page.locator('.kb-display .placeholder')).toBeVisible();
  await page.keyboard.press('Escape');
});

test('network identity settings are available', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Настройки');
  await page.getByRole('button', { name: /Источники и данные/ }).click();
  await expect(page.getByText('Передавать MAC и User-Agent')).toBeVisible();
  await expect(page.getByText('MAC-адрес')).toBeVisible();
  await expect(page.getByText('User-Agent', { exact: true })).toBeVisible();
  const focused = await focusText(page);
  expect(focused.length).toBeGreaterThan(0);
});
