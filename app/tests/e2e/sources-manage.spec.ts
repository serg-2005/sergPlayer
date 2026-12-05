import { expect, test } from '@playwright/test';
import { focusText, waitForApp } from './helpers';

test('edits and deletes playlists from the TV, and switches the source view', async ({ page }) => {
  // Inline edit/delete/default actions exist only in the list view. The app
  // starts on Sources and reads the view once on mount, so the view must be
  // set before the first page load, not after it.
  await page.addInitScript(() => localStorage.setItem('asp4.sourcesView', 'list'));
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.addSource({ name: 'Управляемый', type: 'm3u', url: 'http://manage.test/a.m3u' });
    window.__asp.addSource({ name: 'Второй', type: 'm3u', url: 'http://manage.test/b.m3u' });
  });
  await page.locator('.rail-edge').hover();
  await page.locator('.rail-item').filter({ hasText: 'Источники' }).click();
  await expect(page.getByRole('heading', { name: 'Источники' })).toBeVisible();

  const first = page.locator('.source-card').filter({ hasText: 'Управляемый' });
  await expect(first).toBeVisible();

  // The default playlist can be selected from the card and is persisted.
  await page.getByRole('button', { name: 'Сделать по умолчанию: Второй' }).click();
  await expect
    .poll(() => page.evaluate(() => window.__asp.settings.value.defaultSourceId))
    .toBe(await page.evaluate(() => window.__asp.sources.value.find((source) => source.name === 'Второй')?.id));
  // The default source is marked by its action button (is-default), not a chip.
  await expect(page.locator('.source-card').filter({ hasText: 'Второй' }).locator('.source-action.is-default')).toContainText(
    'По умолчанию',
  );

  // Edit is a visible focusable action in the list view. Put focus on it
  // directly: D-pad geometry from the header is covered elsewhere, and the
  // card-level actions are what this test checks.
  // Land on the card's first action with the D-pad, then step right to Edit.
  await page.locator('.source-card').filter({ hasText: 'Управляемый' }).getByRole('button', { name: /^Сделать по умолчанию:/ }).hover();
  let focused = await focusText(page);
  for (let i = 0; i < 6 && !focused.startsWith('Изменить:'); i++) {
    await page.keyboard.press('ArrowRight');
    focused = await focusText(page);
  }
  expect(focused).toMatch(/^Изменить:/);

  // The whole source card is highlighted, not just the small action button:
  // the D-pad focus lives on a child button, so the card uses :focus-within.
  const focusedCard = page.locator('.source-card:focus-within');
  await expect(focusedCard).toHaveCount(1);
  const focusStyle = await focusedCard.evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundImage, shadow: style.boxShadow };
  });
  expect(focusStyle.background).toContain('linear-gradient');
  expect(focusStyle.shadow).not.toBe('none');

  await page.getByRole('button', { name: 'Изменить: Управляемый' }).click();
  await expect(page.locator('.dialog-title')).toHaveText('Изменить источник');
  await page.locator('.dialog-foot').getByRole('button', { name: 'Отмена' }).click();
  await expect(first).toBeVisible();

  // Grid/list switch applies to the source cards themselves. The view is
  // already the list (set above), so the toggle offers "Плитка" to go back.
  await expect(page.locator('.sources-list')).toBeVisible();
  await expect(page.locator('.source-card.list-mode')).toHaveCount(2);
  await expect(page.locator('.source-add.list-mode')).toHaveCount(1);
  // Delete is also available without the phone or the context menu. It is a
  // list-view action, so run it before switching back to the tile view.
  await page.getByRole('button', { name: 'Удалить: Управляемый' }).click();
  await expect(page.locator('.dialog-title')).toHaveText('Удалить источник?');
  await page.locator('.dialog-foot').getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(first).toHaveCount(0);
  await expect(page.locator('.source-card')).toHaveCount(1);

  await page.locator('.screen-head').getByRole('button', { name: 'Плитка' }).click();
  await expect(page.locator('.sources-grid')).toBeVisible();
});
