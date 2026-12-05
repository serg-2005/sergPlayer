import { expect, test, type Page } from '@playwright/test';
import { installModuleForTest, waitForApp } from './helpers';

/** Types a PIN on the on-screen keyboard and confirms it. */
async function enterPin(page: Page, pin: string): Promise<void> {
  const dialog = page.locator('.dialog');
  for (const digit of pin) {
    await dialog.getByRole('button', { name: digit, exact: true }).click();
  }
  // Masked entry: the display shows bullets, never the typed digits.
  await expect(page.locator('.kb-display')).toContainText('•');
  await expect(page.locator('.kb-display')).not.toContainText(new RegExp(`[${pin}]`));
  await dialog.locator('.kb-key').filter({ hasText: /^(Готово|Done)$/ }).first().click();
}

const PIN_TITLE = /^(Введите PIN|Enter PIN)$/;

test('parental PIN gate locks the app until the right PIN is entered', async ({ page }) => {
  await waitForApp(page);
  await installModuleForTest(page, 'sp.parental');

  // Arm the gate: SHA-256 hash of '1234' + enabled (persisted module settings).
  await page.evaluate(async () => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('1234'));
    const hash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    await window.__asp.setModuleSettingForTest('sp.parental', 'pinHash', hash);
    await window.__asp.setModuleSettingForTest('sp.parental', 'pinEnabled', true);
  });

  await page.reload();
  await page.waitForFunction(() => !!window.__asp);

  // The gate asks for the PIN right at startup.
  await expect(page.locator('.dialog-title')).toHaveText(PIN_TITLE);
  await enterPin(page, '9999');

  // Wrong PIN → the full-screen lock stub replaces the app.
  await expect(page.locator('.gate-lock')).toBeVisible();
  await expect(page.locator('.gate-lock-icon')).toBeVisible();
  await expect(page.locator('.app-shell')).toHaveCount(0);

  // Unlock → the gate re-asks; the right PIN opens the app.
  await page.getByRole('button', { name: /Разблокировать|Unlock/ }).click();
  await expect(page.locator('.dialog-title')).toHaveText(PIN_TITLE);
  await enterPin(page, '1234');

  await expect(page.getByText('sergPlayer', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.gate-lock')).toHaveCount(0);
});
