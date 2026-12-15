import { expect, test } from '@playwright/test';
import { addDemoThroughUi, focusText, railTo, waitForApp } from './helpers';

test('changes language with the remote and restores it', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Настройки');
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();
  expect(await focusText(page)).toBe('Общие');

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter'); // language select
  await expect(page.locator('.dialog')).toBeVisible();
  await expect.poll(() => focusText(page)).toBe('Русский');
  await page.keyboard.press('ArrowDown'); // English
  await expect.poll(() => focusText(page)).toBe('English');
  await page.keyboard.press('Enter');
  await expect(page.locator('.rail-item').filter({ hasText: 'Settings' })).toBeVisible();
  expect(await page.evaluate(() => window.__asp.settings.value.language)).toBe('en');

  // Back to Russian (the language row regains focus when the dialog closes).
  await expect.poll(() => focusText(page)).toBe('Language');
  await page.keyboard.press('Enter');
  await expect(page.locator('.dialog')).toBeVisible();
  await expect.poll(() => focusText(page)).toBe('English');
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => focusText(page)).toBe('Русский');
  await page.keyboard.press('Enter');
  await expect(page.locator('.rail-item').filter({ hasText: 'Настройки' })).toBeVisible();
});

test('switches settings categories and opens diagnostics', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Настройки');
  await page.getByRole('button', { name: /Интерфейс/ }).click();
  await expect(page.getByText('Размер интерфейса')).toBeVisible();
  await page.getByRole('button', { name: /О приложении/ }).click();
  await expect(page.getByText('Диагностика', { exact: true })).toBeVisible();
  await page.locator('.list-row').filter({ hasText: 'Диагностика' }).click();
  await expect(page.getByRole('heading', { name: 'Диагностика' })).toBeVisible();
  await expect(page.locator('.legacy-table')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Отключено в бете' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Журнал' })).toHaveCount(0);
  await expect(page.locator('.log-line')).toHaveCount(0);
});

test('opens feedback from About with a Telegram QR code', async ({ page }) => {
  await waitForApp(page);
  await railTo(page, 'Настройки');
  await page.getByRole('button', { name: /О приложении/ }).click();
  const row = page.locator('.list-row').filter({ hasText: 'Обратная связь' });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByRole('dialog', { name: 'Обратная связь' })).toBeVisible();
  await expect(page.locator('.feedback-title')).toContainText('@sergplayer_bot');
  const qr = page.locator('.feedback-qr');
  await expect(qr).toBeVisible();
  await expect
    .poll(() => qr.evaluate((image) => (image as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await page.locator('.dialog-foot').getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.locator('.feedback-card')).toHaveCount(0);
});

test('air mouse can hover and click controls', async ({ page }) => {
  await waitForApp(page);
  // The drawer starts collapsed: an air mouse opens it from the left edge.
  await page.locator('.rail-edge').hover();
  await expect(page.locator('.rail')).toHaveClass(/open/);
  await page.locator('.rail-item').filter({ hasText: 'Настройки' }).hover();
  await expect(page.locator('.rail-item.focused')).toContainText('Настройки');
  await page.locator('.rail-item').filter({ hasText: 'Настройки' }).click();
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();
  await page.locator('.list-row').filter({ hasText: 'Язык' }).hover();
  await expect(page.locator('.list-row.focused')).toContainText('Язык');
});

test('fits the 1280x720 TV surface', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await addDemoThroughUi(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
  await expect(page.locator('.rail-item')).toHaveCount(6);
  await expect(page.locator('.channel-row').first()).toBeVisible();
});
