import { expect, test, type Page } from '@playwright/test';
import { addDemoThroughUi, focusText, pressCode, railTo, state, waitForApp } from './helpers';

async function playLocalDemo(page: Page): Promise<void> {
  await addDemoThroughUi(page);
  for (let i = 0; i < 8; i++) {
    const label = await page.locator('.group-list .channel-row.selected').textContent();
    if (label?.includes('Фильмы')) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(page.locator('.group-list .channel-row.selected')).toContainText('Фильмы');
  await page.keyboard.press('Enter');
  await expect(page.locator('.channels-list.focused')).toHaveCount(1);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).status, { timeout: 20_000 }).toBe('playing');
}

async function playHlsDemo(page: Page): Promise<void> {
  await addDemoThroughUi(page);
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
}

test('seeks by default and reaches the bottom buttons with Down', async ({ page }) => {
  await playLocalDemo(page);

  await expect
    .poll(async () => (await state(page)).currentTime, { timeout: 10_000 })
    .toBeGreaterThan(1.5);
  const before = (await state(page)).currentTime;
  await page.keyboard.press('ArrowLeft');
  await expect
    .poll(async () => (await state(page)).currentTime)
    .toBeLessThan(before - 0.5);

  // Seek mode highlights the progress slider, never the play/pause icon.
  await expect(page.locator('.progress.seek-focused')).toHaveCount(1);
  await expect(page.locator('.pbutton.big.focused')).toHaveCount(0);

  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.player-layer.buttons-mode')).toHaveCount(1);
  await expect(page.locator('.player-bottom .pbutton.focused')).toHaveCount(1);
  await expect(page.locator('.progress.seek-focused')).toHaveCount(0);
  await expect(page.locator('.pbutton.big.focused')).toHaveCount(0);
  const first = await focusText(page);
  expect(first.length).toBeGreaterThan(0);

  await page.keyboard.press('ArrowRight');
  await expect.poll(() => focusText(page)).not.toBe(first);

  // Up from the buttons returns to the seek/progress mode.
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.player-layer.buttons-mode')).toHaveCount(0);
  await expect(page.locator('.player-bottom .pbutton.focused')).toHaveCount(0);
  await expect(page.locator('.progress.seek-focused')).toHaveCount(1);
  await expect(page.locator('.pbutton.big.focused')).toHaveCount(0);
  expect((await state(page)).open).toBe(true);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.player-layer.buttons-mode')).toHaveCount(1);

  await page.keyboard.press('Escape');
  await expect(page.locator('.player-layer.buttons-mode')).toHaveCount(0);
  expect((await state(page)).open).toBe(true);
});

test('shows channel logo, current programme and EPG in the channel list', async ({ page }) => {
  await waitForApp(page);
  const logo =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAANklEQVR4nO3QQQ0AMAgEwVKbWMIzBBV85gzsZSKr+x3uX8YdIECAAAECBAgQIECAAAECBFZgALskAyUjzYALAAAAAElFTkSuQmCC';
  await page.evaluate((channelLogo) => {
    window.__asp.addDemoSources();
    window.__asp.playerController.open(
      [
        {
          id: 'demo-live1',
          name: 'Demo Live 1',
          url: 'demo/sample.mp4',
          kind: 'live',
          tvgId: 'demo-live1',
          logo: channelLogo,
          description: 'Тестовое описание канала',
        },
        {
          id: 'demo-live2',
          name: 'Demo Live 2',
          url: 'demo/sample.mp4',
          kind: 'live',
          tvgId: 'demo-live2',
          logo: channelLogo,
          description: 'Второе описание канала',
        },
      ],
      0,
      'demo-m3u',
      'Демо: тестовое ТВ',
    );
  }, logo);

  await expect(page.locator('.player-logo img')).toBeVisible();
  await expect(page.locator('.player-epg')).toContainText('Demo Live 1:');
  await expect(page.locator('.player-epg-desc')).toBeVisible();
  await expect(page.locator('.progress.seek-focused')).toHaveCount(1);

  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.channel-drawer')).toBeVisible();
  await expect(page.locator('.channel-drawer-row .drawer-logo img')).toHaveCount(2);
  await expect(page.locator('.channel-drawer-row .drawer-now').first()).toContainText('Demo Live 1:');
  await expect(page.locator('.channel-drawer-row .drawer-now').nth(1)).toContainText('Demo Live 2:');
});

test('accumulates several seek presses before committing one seek', async ({ page }) => {  await playHlsDemo(page);
  await expect
    .poll(async () => (await state(page)).currentTime, { timeout: 10_000 })
    .toBeGreaterThan(1);

  // Dispatch both presses in the same browser task: the debounce must keep the
  // video untouched while the pending target accumulates. This avoids a
  // cross-process round-trip racing the 550 ms timer on a loaded CI machine.
  const result = await page.evaluate(() => {
    const pressRight = () => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'keyCode', { value: 39 });
      window.dispatchEvent(event);
    };
    const video = document.querySelector('video');
    const player = window.__asp.player as unknown as { value: { currentTime: number } };
    const before = video?.currentTime || 0;
    pressRight();
    const afterFirst = video?.currentTime || 0;
    const previewFirst = player.value.currentTime;
    pressRight();
    const afterSecond = video?.currentTime || 0;
    const previewSecond = player.value.currentTime;
    return { before, afterFirst, afterSecond, previewFirst, previewSecond };
  });

  expect(result.afterFirst).toBeLessThan(result.before + 2);
  expect(result.afterSecond).toBeLessThan(result.before + 2);
  expect(result.previewFirst).toBeGreaterThan(result.before + 5);
  expect(result.previewSecond).toBeGreaterThan(result.before + 15);

  // The seek commits on key-up, not on a timer: releasing the button applies
  // the accumulated target in one jump.
  await page.evaluate(() => {
    const event = new KeyboardEvent('keyup', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'keyCode', { value: 39 });
    window.dispatchEvent(event);
  });
  await expect
    .poll(() => page.evaluate(() => document.querySelector('video')?.currentTime || 0), { timeout: 3000 })
    .toBeGreaterThan(result.before + 15);
  const committed = await page.evaluate(() => document.querySelector('video')?.currentTime || 0);
  expect(Math.abs(committed - result.previewSecond)).toBeLessThan(2);
});

test('every player overlay and colour action is reachable with the remote', async ({ page }) => {
  await playLocalDemo(page);

  // Info opens the stream panel and Back only closes the panel.
  await pressCode(page, 457);
  await expect(page.locator('.player-panel')).toBeVisible();
  await expect(page.locator('.player-panel')).toContainText('Информация о потоке');
  await page.keyboard.press('Escape');
  await expect(page.locator('.player-panel')).toHaveCount(0);
  expect((await state(page)).open).toBe(true);

  // Menu toggles the same panel without closing the player.
  await pressCode(page, 120);
  await expect(page.locator('.player-panel')).toBeVisible();
  await pressCode(page, 120);
  await expect(page.locator('.player-panel')).toHaveCount(0);
  expect((await state(page)).open).toBe(true);

  // Red adds to favorites and shows a badge.
  await pressCode(page, 403);
  expect((await state(page)).favorite).toBe(true);
  await expect(page.locator('.player-controls .chip')).toContainText('Избранное');
  await pressCode(page, 403);
  expect((await state(page)).favorite).toBe(false);

  // Green/yellow/blue open the audio/subtitle/quality dialogs. The local MP4
  // has no extra tracks, so each dialog reports that instead of failing.
  const panels: { code: number; title: string }[] = [
    { code: 404, title: 'Аудио' },
    { code: 405, title: 'Субтитры' },
    { code: 406, title: 'Качество' },
  ];
  for (const panel of panels) {
    await pressCode(page, panel.code);
    await expect(page.locator('.dialog')).toBeVisible();
    await expect(page.locator('.dialog')).toContainText(panel.title);
    await expect(page.locator('.dialog')).toContainText('Дополнительные дорожки не найдены');
    await expect(page.locator('.focused')).toHaveCount(1);
    await expect(page.locator('.focused')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.dialog')).toHaveCount(0);
    expect((await state(page)).open).toBe(true);
  }

  // Back closes the player once no overlay is left.
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).open).toBe(false);
});

test('switches audio and subtitle tracks from the colour-key dialogs', async ({ page }) => {
  await playLocalDemo(page);

  // The native demo has no alternative tracks; populate the snapshot so the
  // dialogs expose selectable rows and the controller wiring is exercised.
  await page.evaluate(() => {
    const player = window.__asp.player as unknown as { value: Record<string, unknown> };
    player.value = {
      ...player.value,
      audioTracks: [
        { id: 0, name: 'Русский', lang: 'ru' },
        { id: 1, name: 'English', lang: 'en' },
      ],
      audioIndex: 0,
      subtitleTracks: [{ id: 0, name: 'Forced', lang: 'ru' }],
      subtitleIndex: -1,
    };
  });

  await pressCode(page, 404);
  await expect(page.locator('.dialog')).toContainText('Аудио');
  await expect.poll(() => focusText(page)).toBe('Русский (ru)');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => focusText(page)).toBe('English (en)');
  await page.keyboard.press('Enter');
  await expect(page.locator('.dialog')).toHaveCount(0);
  expect((await state(page)).audioIndex).toBe(1);

  await pressCode(page, 405);
  await expect(page.locator('.dialog')).toContainText('Субтитры');
  await expect.poll(() => focusText(page)).toBe('Выкл.');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => focusText(page)).toBe('Forced (ru)');
  await page.keyboard.press('Enter');
  await expect(page.locator('.dialog')).toHaveCount(0);
  expect((await state(page)).subtitleIndex).toBe(0);
});

test('switches HLS quality from the blue-key dialog', async ({ page }) => {
  await playHlsDemo(page);
  await expect.poll(async () => (await state(page)).levels.length, { timeout: 10_000 }).toBeGreaterThan(0);

  const levels = await page.evaluate(() => {
    const player = window.__asp.player as unknown as { value: { levels: { index: number; label: string }[] } };
    return player.value.levels;
  });
  expect(levels.length).toBeGreaterThan(0);

  await pressCode(page, 406);
  await expect(page.locator('.dialog')).toContainText('Качество');
  await expect(page.locator('.dialog')).toContainText('Авто');
  await expect(page.locator('.dialog')).toContainText(levels[0].label);

  await page.keyboard.press('ArrowDown'); // first concrete level
  await page.keyboard.press('Enter');
  await expect(page.locator('.dialog')).toHaveCount(0);
  await expect.poll(async () => (await state(page)).levelIndex).toBe(levels[0].index);
  expect((await state(page)).open).toBe(true);
});

test('saves playback progress and lists it in History after a reload', async ({ page }) => {
  await playLocalDemo(page);

  await pressCode(page, 39); // +10 s
  await pressCode(page, 39);
  await pressCode(page, 27); // Back closes the player
  await expect.poll(async () => (await state(page)).open).toBe(false);

  await railTo(page, 'История');
  const row = page.locator('.list-row').filter({ hasText: 'Big Buck Bunny (локально' });
  await expect(row).toBeVisible();
  await expect(row.locator('.list-value')).toContainText('%');

  await waitForApp(page);
  await railTo(page, 'История');
  await expect(page.locator('.list-row').filter({ hasText: 'Big Buck Bunny (локально' })).toBeVisible();
});


test('automatically advances to the next movie in the queue', async ({ page }) => {
  await waitForApp(page);
  await page.evaluate(() => {
    window.__asp.playerController.open(
      [
        { id: 'auto-next-a', name: 'Auto next A', url: 'demo/sample.mp4', kind: 'movie' },
        { id: 'auto-next-b', name: 'Auto next B', url: 'demo/sample.mp4', kind: 'movie' },
      ],
      0,
      'auto-next',
      'Auto next',
    );
  });
  await expect.poll(async () => (await state(page)).status, { timeout: 15_000 }).toBe('playing');
  await page.evaluate(() => {
    const video = document.querySelector('video') as HTMLVideoElement | null;
    if (video && Number.isFinite(video.duration)) video.currentTime = Math.max(0, video.duration - 0.25);
  });
  await expect.poll(async () => (await state(page)).item?.name, { timeout: 15_000 }).toBe('Auto next B');
  expect((await state(page)).queueIndex).toBe(1);
  expect((await state(page)).open).toBe(true);
});
