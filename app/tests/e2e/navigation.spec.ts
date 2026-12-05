import { expect, test } from '@playwright/test';
import { addDemoThroughUi, focusText, railTo, waitForApp } from './helpers';

test('boots into Sources when no default playlist is selected', async ({ page }) => {
  await waitForApp(page);
  await expect(page.locator('.rail-item')).toHaveCount(7);
  await expect(page.getByRole('heading', { name: 'Источники' })).toBeVisible();
  expect(await focusText(page)).toBe('Добавить источник');

  // The Home onboarding demo still opens the catalog, not the old TV screen.
  await page.evaluate(() => window.__asp.navigate({ name: 'home' }));
  await expect(page.getByText('Телевидение начинается здесь')).toBeVisible();
  await page.getByRole('button', { name: 'Попробовать демо' }).click();
  await page.waitForFunction(() => window.__asp.routeStack.value.some((route) => route.name === 'portal'));
  await expect(page.locator('.portal-screen')).toBeVisible();
  await expect(page.locator('.portal-row')).toHaveCount(6);
});

test('visits every rail destination with the D-pad', async ({ page }) => {
  await addDemoThroughUi(page);

  await railTo(page, 'Источники');
  await expect(page.getByRole('heading', { name: 'Источники' })).toBeVisible();

  await railTo(page, 'Поиск');
  await expect(page.getByRole('heading', { name: 'Поиск' })).toBeVisible();

  await railTo(page, 'Избранное');
  await expect(page.getByRole('heading', { name: 'Избранное' })).toBeVisible();

  await railTo(page, 'История');
  await expect(page.getByRole('heading', { name: 'История' })).toBeVisible();

  await railTo(page, 'Настройки');
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();

  await railTo(page, 'Главная');
  await expect(page.getByText('Добро пожаловать')).toBeVisible();
});

test('keeps focus visible when leaving content for the rail', async ({ page }) => {
  await addDemoThroughUi(page);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(150);
  const scope = await page.evaluate(() => window.__asp.focusDebug()?.scope);
  expect(scope).toBe('rail');
  await expect(page.locator('.rail-item.focused')).toHaveCount(1);
  // The rail is a horizontal top bar: Right walks along its items, Down
  // returns to the content underneath.
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__asp.focusDebug()?.scope)).toBe('content');
});

test('starts collapsed, reveals from the left edge and hides again', async ({ page }) => {
  await waitForApp(page);
  // The drawer no longer opens at startup: the app starts straight into the
  // content, without the open-then-auto-hide animation.
  await expect(page.locator('.rail')).not.toHaveClass(/open/);

  await page.locator('.rail-edge').hover();
  await expect(page.locator('.rail')).toHaveClass(/open/);
  await page.mouse.move(900, 500);
  await expect(page.locator('.rail')).not.toHaveClass(/open/, { timeout: 3000 });

  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('ArrowLeft');
    if ((await page.evaluate(() => window.__asp.focusDebug()?.scope)) === 'rail') break;
  }
  await expect(page.locator('.rail')).toHaveClass(/open/);
  await expect(page.locator('.rail-item.focused')).toHaveCount(1);
});
