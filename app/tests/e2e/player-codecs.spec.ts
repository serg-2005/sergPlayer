import { expect, test } from '@playwright/test';
import { pressCode, waitForApp } from './helpers';

test('shows resolution and codecs in the player and its info panel', async ({ page }) => {
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.playerController.open(
      [{ id: 'codec-demo', name: 'Codec demo', url: 'demo/sample.mp4', kind: 'movie' }],
      0,
      'demo-m3u',
      'Demo',
    );
  });
  await expect.poll(async () => page.evaluate(() => window.__asp.player.value.status), { timeout: 20_000 }).toBe(
    'playing',
  );

  // Engines that know their codecs (hls.js) fill these fields; the overlay and
  // the info panel must render them next to the resolution.
  await page.evaluate(() => {
    const player = window.__asp.player as unknown as {
      value: Record<string, unknown>;
    };
    player.value = {
      ...player.value,
      width: 1920,
      height: 1080,
      videoCodec: 'H.264',
      audioCodec: 'AAC',
    };
  });

  const subtitle = page.locator('.player-subtitle');
  await expect(subtitle).toContainText('1920×1080');
  await expect(subtitle).toContainText('H.264 · AAC');

  await pressCode(page, 457);
  await expect(page.locator('.player-panel')).toBeVisible();
  await expect(page.locator('.player-panel')).toContainText('Кодек видео');
  await expect(page.locator('.player-panel')).toContainText('H.264');
  await expect(page.locator('.player-panel')).toContainText('Кодек аудио');
  await expect(page.locator('.player-panel')).toContainText('AAC');
});
