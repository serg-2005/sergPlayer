import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

test('exits through webOS without an extra in-app confirmation', async ({ page }) => {
  await page.addInitScript(() => {
    const probe = { calls: 0 };
    (window as unknown as { __exitProbe: typeof probe }).__exitProbe = probe;
    (window as unknown as { webOS: { platformBack: () => void } }).webOS = {
      platformBack: () => {
        probe.calls += 1;
      },
    };
  });
  await waitForApp(page);

  await page.keyboard.press('Escape');

  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __exitProbe: { calls: number } }).__exitProbe.calls))
    .toBe(1);
  await expect(page.locator('.dialog')).toHaveCount(0);
});
