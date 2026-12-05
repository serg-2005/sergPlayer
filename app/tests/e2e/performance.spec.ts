import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

test('keeps a 10 000-channel playlist responsive', async ({ page }) => {
  const lines = ['#EXTM3U'];
  for (let i = 0; i < 10_000; i++) {
    lines.push(`#EXTINF:-1 tvg-id="c${i}" group-title="Group ${i % 20}",Channel ${i}`);
    lines.push(`http://stream.invalid/${i}.m3u8`);
  }
  await page.route('**/big.m3u', (route) => route.fulfill({ status: 200, contentType: 'audio/x-mpegurl', body: lines.join('\n') }));

  await waitForApp(page);
  const sourceId = await page.evaluate(() => {
    const source = window.__asp.addSource({ name: 'Big playlist', type: 'm3u', url: 'http://stream.invalid/big.m3u' });
    window.__asp.navigate({ name: 'tv', sourceId: source.id });
    return source.id;
  });
  expect(sourceId).toMatch(/^src_/);

  await expect(page.locator('.channels-list .channel-row').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.group-list .channel-row.selected')).toContainText('Все каналы');
  await page.keyboard.press('Enter'); // focus the channel list
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);

  const rendered = await page.locator('.channels-list .channel-row').count();
  expect(rendered).toBeLessThan(80);

  // Rapid D-pad movement must accumulate correctly even before re-render.
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
  await expect(page.locator('.channels-list .channel-row.selected')).toContainText('Channel 30');
  expect(await page.locator('.channels-list .channel-row').count()).toBeLessThan(80);
});
