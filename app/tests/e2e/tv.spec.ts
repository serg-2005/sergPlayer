import { expect, test } from '@playwright/test';
import { addDemoThroughUi, pressCode, state } from './helpers';

test('plays the local demo channel and closes back to TV', async ({ page }) => {
  await addDemoThroughUi(page);

  for (let i = 0; i < 8; i++) {
    const label = await page.locator('.group-list .channel-row.selected').textContent();
    if (label?.includes('Фильмы')) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(page.locator('.group-list .channel-row.selected')).toContainText('Фильмы');
  await page.keyboard.press('Enter'); // apply group, focus channels
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); // local sample
  await page.keyboard.press('Enter');

  await expect
    .poll(async () => (await state(page)).status, { timeout: 15_000 })
    .toBe('playing');
  const playing = await state(page);
  expect(playing.open).toBe(true);
  expect(playing.item?.name).toContain('локально');
  expect(playing.live).toBe(false);
  expect(playing.duration).toBeGreaterThan(8);
  expect(playing.engine).toBe('native');

  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).open).toBe(false);
  await expect(page.locator('.tv-layout')).toBeVisible();
});

test('zaps channels with CH+ / CH- and closes overlays with Back', async ({ page }) => {
  await addDemoThroughUi(page);
  await page.evaluate(() => {
    window.__asp.playerController.open(
      [
        { id: 'a', name: 'Alpha', url: 'demo/sample.mp4', kind: 'live' },
        { id: 'b', name: 'Beta', url: 'demo/sample.mp4', kind: 'live' },
      ],
      0,
      'test',
      'Test',
    );
  });
  await expect.poll(async () => (await state(page)).status, { timeout: 15_000 }).toBe('playing');

  await pressCode(page, 34); // CH down
  await expect.poll(async () => (await state(page)).item?.name).toBe('Beta');
  await expect.poll(async () => (await state(page)).status, { timeout: 15_000 }).toBe('playing');

  await pressCode(page, 33); // CH up
  await expect.poll(async () => (await state(page)).item?.name).toBe('Alpha');
  await pressCode(page, 33); // already first: must not wrap to the last channel
  await expect.poll(async () => (await state(page)).item?.name).toBe('Alpha');
  await pressCode(page, 34); // CH down to the last channel
  await pressCode(page, 34); // already last: must not wrap to the first channel
  await expect.poll(async () => (await state(page)).item?.name).toBe('Beta');
  await pressCode(page, 33); // back to the first channel

  await page.keyboard.press('ArrowUp'); // open channel drawer
  await expect.poll(async () => (await state(page)).channelList).toBe(true);
  await page.keyboard.press('Escape'); // closes the drawer, not the player
  expect((await state(page)).open).toBe(true);
  expect((await state(page)).channelList).toBe(false);

  await page.keyboard.press('ArrowUp'); // open drawer again
  await page.keyboard.press('ArrowDown'); // select the next channel
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).item?.name).toBe('Beta');
  expect((await state(page)).open).toBe(true);

  await page.keyboard.press('Escape'); // close player
  await expect.poll(async () => (await state(page)).open).toBe(false);
});

test('shows a recoverable error screen for a broken stream', async ({ page }) => {
  await addDemoThroughUi(page);
  await page.evaluate(() => {
    window.__asp.playerController.open(
      [{ id: 'bad', name: 'Broken', url: 'demo/missing.mp4', kind: 'movie' }],
      0,
      'test',
      'Test',
    );
  });
  await expect.poll(async () => (await state(page)).status, { timeout: 15_000 }).toBe('error');
  await expect(page.getByText('Не удалось воспроизвести')).toBeVisible();
  const focused = await page.evaluate(() => window.__asp.focusDebug()?.text);
  expect(focused).toBe('Повторить');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).open).toBe(false);
});

test('plays HLS through hls.js and detects VOD duration', async ({ page }) => {
  await addDemoThroughUi(page);
  // Move the group selection to "Демо · HLS".
  for (let i = 0; i < 8; i++) {
    const label = await page.locator('.group-list .channel-row.selected').textContent();
    if (label?.includes('HLS')) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(page.locator('.group-list .channel-row.selected')).toContainText('HLS');
  await page.keyboard.press('Enter');
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);
  await page.keyboard.press('Enter'); // the group has a single channel

  await expect.poll(async () => (await state(page)).status, { timeout: 20_000 }).toBe('playing');
  const playing = await state(page);
  expect(playing.engine).toBe('hlsjs');
  expect(playing.live).toBe(false);
  expect(playing.duration).toBeGreaterThan(20);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).open).toBe(false);
});
