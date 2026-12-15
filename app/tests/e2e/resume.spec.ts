import { expect, test } from '@playwright/test';
import { addDemoThroughUi, pressCode, railTo, state, waitForApp } from './helpers';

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

test('returns to the release file list and resumes the watched file', async ({ page }) => {
  // A release page with several files: the list is the destination, not a
  // single detached stream (force_list mirrors the rutor/nnmclub pages).
  const release = `<?xml version="1.0" encoding="UTF-8"?><items>
    <playlist_name>Сериал</playlist_name><force_list>1</force_list>
    <channel><title>Серия 1</title>
      <stream_url>http://127.0.0.1:4173/demo/hls/index.m3u8</stream_url></channel>
    <channel><title>Серия 2</title>
      <stream_url>http://127.0.0.1:4173/demo/hls/index.m3u8</stream_url></channel>
  </items>`;
  await page.route('http://portal.test/release.fxml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      headers: { 'access-control-allow-origin': '*' },
      body: release,
    }),
  );

  await waitForApp(page);
  const sourceId = await page.evaluate(() =>
    window.__asp.addSource({ name: 'Release', type: 'fxml', url: 'http://portal.test/release.fxml' }).id,
  );
  await page.evaluate(
    (id) =>
      window.__asp.navigate({
        name: 'portal',
        sourceId: id,
        url: 'http://portal.test/release.fxml',
        title: 'Release',
      }),
    sourceId,
  );
  await expect(page.locator('.portal-row')).toHaveCount(2);

  await page.locator('.portal-row').filter({ hasText: 'Серия 2' }).click();
  await expect.poll(async () => (await state(page)).status, { timeout: 20_000 }).toBe('playing');
  await pressCode(page, 39);
  await pressCode(page, 39);
  await expect.poll(async () => (await state(page)).currentTime).toBeGreaterThan(15);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).open).toBe(false);

  await railTo(page, 'История');
  const row = page.locator('.list-row').filter({ hasText: 'Серия 2' });
  await expect(row).toBeVisible();
  await row.click();

  // The history entry leads back to the release list, focused on the file,
  // instead of opening that one file immediately.
  await expect(page.locator('.portal-row')).toHaveCount(2);
  await expect(page.locator('.portal-row.focused')).toContainText('Серия 2');
  expect((await state(page)).open).toBe(false);

  await page.keyboard.press('Enter');
  await expect(page.locator('.player-resume')).toBeVisible();
  await page.getByRole('button', { name: /Продолжить с/ }).click();
  await expect.poll(async () => (await state(page)).status, { timeout: 20_000 }).toBe('playing');
  await expect.poll(async () => (await state(page)).currentTime, { timeout: 10_000 }).toBeGreaterThan(15);
});
