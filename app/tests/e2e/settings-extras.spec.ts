import { expect, test } from '@playwright/test';
import { installModuleForTest, waitForApp } from './helpers';

async function openDemoCatalog(page: import('@playwright/test').Page): Promise<void> {
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addDemoSources();
    window.__asp.navigate({
      name: 'portal',
      sourceId: 'demo-fxml',
      url: 'demo/demo.fxml',
      title: 'Демо: каталог FXML',
    });
  });
  await expect(page.locator('.portal-row')).toHaveCount(6);
  await expect(page.locator('.portal-detail-body')).toBeVisible();
}

test('A−/A+ resize the description text and persist', async ({ page }) => {
  await openDemoCatalog(page);
  const body = page.locator('.portal-detail-body');
  const before = await body.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  const controls = page.locator('.font-size-group').filter({ hasText: 'Шрифт описания' });
  await expect(controls).toBeVisible();

  // The description font buttons sit in the catalog toolbar above the list:
  // go up into the toolbar first, then walk Right along it to A− and A+.
  await page.keyboard.press('ArrowUp');
  for (let i = 0; i < 12 && (await page.locator('.detail-font-btn.focused').count()) === 0; i++) {
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.locator('.detail-font-btn.focused')).toHaveText('A−');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.detail-font-btn.focused')).toHaveText('A+');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => parseFloat(await body.evaluate((element) => getComputedStyle(element).fontSize)))
    .toBeGreaterThan(before);
  expect(await page.evaluate(() => window.__asp.settings.value.descriptionFontScale)).toBe(110);

  await page.getByRole('button', { name: 'Уменьшить шрифт описания' }).click();
  await expect
    .poll(async () => parseFloat(await body.evaluate((element) => getComputedStyle(element).fontSize)))
    .toBeCloseTo(before, 1);
  expect(await page.evaluate(() => window.__asp.settings.value.descriptionFontScale)).toBe(100);
});

test('font controls can be hidden in settings', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asp4.noSeed', '1');
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({
        settingsVersion: 3,
        sendIdentity: false,
        epgUrl: '',
        descriptionFontControls: false,
      }),
    );
  });
  await openDemoCatalog(page);
  await expect(page.locator('.portal-detail-body')).toBeVisible();
  await expect(page.locator('.font-size-group').filter({ hasText: 'Шрифт описания' })).toHaveCount(0);
});

test('registers the app in the TV input selector through the EIM module', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: { service: string; method: string; parameters: Record<string, unknown> }[] = [];
    (window as unknown as { __eimCalls: typeof calls }).__eimCalls = calls;
    (window as unknown as {
      webOS: {
        fetchAppId: () => string;
        service: {
          request: (
            service: string,
            options: {
              method: string;
              parameters: Record<string, unknown>;
              onSuccess: (result: unknown) => void;
            },
          ) => void;
        };
      };
    }).webOS = {
      fetchAppId: () => 'com.serg4.player',
      service: {
        request: (service, options) => {
          if (service === 'luna://com.webos.service.eim') {
            calls.push({ service, method: options.method, parameters: options.parameters });
          }
          setTimeout(() => options.onSuccess({ returnValue: true }), 0);
        },
      },
    };
  });
  await waitForApp(page);
  // EIM moved out of the core into the sp.eim plugin; the module settings UI
  // is not rendered yet, so the toggle is driven through the test hook.
  await installModuleForTest(page, 'sp.eim');
  await page.evaluate(() => window.__asp.setModuleSettingForTest('sp.eim', 'enabled', true));

  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __eimCalls: unknown[] }).__eimCalls.length))
    .toBe(1);
  const added = await page.evaluate(
    () => (window as unknown as { __eimCalls: { method: string; parameters: Record<string, unknown> }[] }).__eimCalls[0],
  );
  expect(added.method).toBe('addDevice');
  expect(added.parameters).toMatchObject({
    appId: 'com.serg4.player',
    type: 'MVPD_IP',
    label: 'sergPlayer',
    pigImage: '/app-icon-film.png',
  });

  // Turning it off removes the app from the selector.
  await page.evaluate(() => window.__asp.setModuleSettingForTest('sp.eim', 'enabled', false));
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __eimCalls: unknown[] }).__eimCalls.length))
    .toBe(2);
  const removed = await page.evaluate(
    () => (window as unknown as { __eimCalls: { method: string; parameters: Record<string, unknown> }[] }).__eimCalls[1],
  );
  expect(removed.method).toBe('deleteDevice');
  expect(removed.parameters).toMatchObject({ appId: 'com.serg4.player' });
});
