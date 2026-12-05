import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

const ROOM = '0123456789abcdef01234567';

test('starts a TV web server and adds a playlist submitted from the phone', async ({ page }) => {
  await page.addInitScript((room) => {
    const calls: { method: string; parameters: Record<string, unknown> }[] = [];
    let polls = 0;
    (window as unknown as { __phoneCalls: typeof calls }).__phoneCalls = calls;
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
              onFailure: (error: unknown) => void;
            },
          ) => void;
        };
      };
    }).webOS = {
      fetchAppId: () => 'com.serg4.player',
      service: {
        request: (service, options) => {
          if (service !== 'luna://com.serg4.player.phone') {
            options.onFailure({ errorText: 'unsupported service' });
            return;
          }
          calls.push({ method: options.method, parameters: options.parameters });
          const respond = (value: unknown): void => {
            setTimeout(() => options.onSuccess(value), 0);
          };
          if (options.method === 'start') {
            respond({ returnValue: true, port: 8977, token: room, ips: ['192.168.1.50'] });
            return;
          }
          if (options.method === 'pending') {
            polls++;
            respond({
              returnValue: true,
              items:
                polls >= 2
                  ? [
                      {
                        url: 'http://phone.test/list.m3u',
                        name: 'Плейлист с телефона',
                        type: 'm3u',
                      },
                    ]
                  : [],
            });
            return;
          }
          if (options.method === 'stop') {
            respond({ returnValue: true });
            return;
          }
          options.onFailure({ errorText: 'unknown method' });
        },
      },
    };
  }, ROOM);

  let httpPolls = 0;
  await page.route('http://127.0.0.1:8977/api/pending**', (route) => {
    httpPolls++;
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        ok: true,
        items:
          httpPolls >= 2
            ? [
                {
                  url: 'http://phone.test/list.m3u',
                  name: 'Плейлист с телефона',
                  type: 'm3u',
                },
              ]
            : [],
      }),
    });
  });

  await page.route('http://127.0.0.1:8977/api/sync**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }),
  );
  await page.route('http://127.0.0.1:8977/api/ack-pending**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }),
  );
  await page.route('http://127.0.0.1:8977/api/actions**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true,"items":[]}' }),
  );
  await page.route('http://127.0.0.1:8977/api/ack**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' }),
  );

  await page.route('http://phone.test/list.m3u', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'audio/x-mpegurl',
      headers: { 'access-control-allow-origin': '*' },
      body: '#EXTM3U\n#EXTINF:-1,Phone channel\nhttp://phone.test/1.m3u8\n',
    }),
  );

  await waitForApp(page);
  await page.locator('.rail-edge').hover();
  await page.locator('.rail-item').filter({ hasText: 'Источники' }).click();
  await expect(page.getByRole('heading', { name: 'Источники' })).toBeVisible();

  await page.locator('.screen-head').getByRole('button', { name: 'С телефона' }).click();
  await expect(page.locator('.phone-add')).toBeVisible();
  await expect(page.locator('.phone-qr svg')).toBeVisible();
  const qrUrl = await page.locator('.phone-add-url').textContent();
  expect(qrUrl).toBe(`http://192.168.1.50:8977/?room=${ROOM}&v=2`);

  const card = page.locator('.source-card').filter({ hasText: 'Плейлист с телефона' });
  await expect(card).toBeVisible({ timeout: 12_000 });
  const source = await page.evaluate(() =>
    (window.__asp.sources.value as unknown as { url: string; name: string; type: string }[]).find(
      (entry) => entry.url === 'http://phone.test/list.m3u',
    ),
  );
  expect(source).toMatchObject({ name: 'Плейлист с телефона', type: 'm3u' });

  // The dialog stays open for further phone management, then closing it
  // stops the TV-side HTTP server again.
  await expect(page.locator('.phone-add')).toBeVisible();
  await expect(page.locator('.phone-add-status.ok')).toContainText('Плейлист добавлен');
  await page.locator('.dialog-foot').getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.locator('.phone-add')).toHaveCount(0, { timeout: 6_000 });
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __phoneCalls: { method: string }[] }).__phoneCalls.filter((call) => call.method === 'stop').length,
      ),
    )
    .toBeGreaterThan(0);
  expect(httpPolls).toBeGreaterThan(0);
  expect(
    await page.evaluate(() => (window as unknown as { __phoneCalls: { method: string }[] }).__phoneCalls.map((call) => call.method)),
  ).toEqual(expect.arrayContaining(['start', 'stop']));
});

test('updates an existing playlist with the same URL and deletes from the phone', async ({ page }) => {
  const room = 'abcdef0123456789abcdef01';
  await page.addInitScript((token) => {
    (window as unknown as {
      webOS: {
        service: {
          request: (
            service: string,
            options: {
              method: string;
              parameters: Record<string, unknown>;
              onSuccess: (result: unknown) => void;
              onFailure: (error: unknown) => void;
            },
          ) => void;
        };
      };
    }).webOS = {
      service: {
        request: (service, options) => {
          if (service !== 'luna://com.serg4.player.phone') {
            options.onFailure({ errorText: 'unsupported service' });
            return;
          }
          const respond = (value: unknown): void => {
            setTimeout(() => options.onSuccess(value), 0);
          };
          if (options.method === 'start') {
            respond({ returnValue: true, port: 8977, token, ips: ['192.168.1.50'] });
          } else if (options.method === 'pending') {
            respond({ returnValue: true, items: [] });
          } else {
            respond({ returnValue: true });
          }
        },
      },
    };
  }, room);

  const json = (body: unknown) => ({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(body),
  });
  await page.route('http://127.0.0.1:8977/api/pending**', (route) =>
    route.fulfill(
      json({
        ok: true,
        items: [{ url: 'http://phone.test/list.m3u', name: 'Новое имя', type: 'm3u' }],
      }),
    ),
  );
  await page.route('http://127.0.0.1:8977/api/actions**', (route) =>
    route.fulfill(
      json({
        ok: true,
        items: [{ id: 'a1', action: 'delete', source: { id: 'source-to-delete' } }],
      }),
    ),
  );
  await page.route('http://127.0.0.1:8977/api/ack-pending**', (route) => route.fulfill(json({ ok: true })));
  await page.route('http://127.0.0.1:8977/api/ack**', (route) => route.fulfill(json({ ok: true })));
  await page.route('http://127.0.0.1:8977/api/sync**', (route) => route.fulfill(json({ ok: true })));

  await waitForApp(page);
  const ids = await page.evaluate(() => {
    const keep = window.__asp.addSource({
      name: 'Старое имя',
      type: 'm3u',
      url: 'http://phone.test/list.m3u',
    }).id;
    const remove = window.__asp.addSource({
      name: 'Удалить меня',
      type: 'm3u',
      url: 'http://other.test/b.m3u',
    }).id;
    return { keep, remove };
  });
  await page.evaluate((removeId) => {
    // The action queued by the phone refers to this id.
    const original = window.__asp.sources.value;
    window.__asp.sources.value = original.map((source) =>
      source.id === removeId ? { ...source, id: 'source-to-delete' } : source,
    );
  }, ids.remove);

  await page.locator('.rail-edge').hover();
  await page.locator('.rail-item').filter({ hasText: 'Источники' }).click();
  await page.locator('.screen-head').getByRole('button', { name: 'С телефона' }).click();

  await expect(page.locator('.source-card').filter({ hasText: 'Новое имя' })).toBeVisible({ timeout: 12_000 });
  await expect(page.locator('.source-card').filter({ hasText: 'Удалить меня' })).toHaveCount(0);
  const count = await page.evaluate(
    () =>
      window.__asp.sources.value.filter((source) => (source as unknown as { url: string }).url === 'http://phone.test/list.m3u')
        .length,
  );
  expect(count).toBe(1);
});
