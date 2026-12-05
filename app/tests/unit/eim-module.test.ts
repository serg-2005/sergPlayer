/**
 * TV input registration (webOS EIM) lives in an external module
 * (modules/eim). These tests drive it through the module system: the
 * directory is zipped, installed via installModuleZip, and the luna service
 * is a mock on window.webOS (the real bridge does not exist outside webOS).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { createHostDeps } from '../../src/modules/deps';
import { createHostApi, hydrateModuleSettings } from '../../src/modules/host-api';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { settingsSections } from '../../src/modules/registry';

const MODULE_ID = 'sp.eim';
const MODULE_DIR = join(process.cwd(), '..', 'modules', 'eim');

function buildEimZip(): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'manifest.json': new Uint8Array(readFileSync(join(MODULE_DIR, 'manifest.json'))),
    'main.js': new Uint8Array(readFileSync(join(MODULE_DIR, 'main.js'))),
  };
  return zipSync(files, { level: 6 });
}

interface EimCall {
  method: string;
  parameters: Record<string, unknown>;
}

interface WebOSMock {
  calls: EimCall[];
  /** Runs the 3000 ms startup re-registration timer captured from the module. */
  flushStartup: () => void;
}

/**
 * Mocks window.webOS (service.request success) and captures 3000 ms timers so
 * the startup re-registration can be triggered without waiting real seconds.
 */
function stubWebOS(): WebOSMock {
  const calls: EimCall[] = [];
  const delayed: (() => void)[] = [];
  // Bound BEFORE the spy replaces window.setTimeout, or the mock would call
  // itself recursively.
  const originalSetTimeout = window.setTimeout.bind(window) as unknown as (
    handler: TimerHandler,
    timeout?: number,
  ) => number;
  (window as unknown as { webOS: unknown }).webOS = {
    fetchAppId: () => 'com.serg4.player',
    service: {
      request: (
        service: string,
        options: { method: string; parameters: Record<string, unknown>; onSuccess: () => void },
      ) => {
        if (service === 'luna://com.webos.service.eim') {
          calls.push({ method: options.method, parameters: options.parameters });
        }
        originalSetTimeout(() => options.onSuccess(), 0);
      },
    },
  };
  vi.spyOn(window, 'setTimeout').mockImplementation(
    ((handler: TimerHandler, timeout?: number) => {
      if (timeout === 3000 && typeof handler === 'function') {
        delayed.push(handler as () => void);
        return 0 as unknown as ReturnType<typeof window.setTimeout>;
      }
      return originalSetTimeout(handler, timeout);
    }) as unknown as (callback: () => void, delay?: number) => ReturnType<typeof window.setTimeout>,
  );
  return {
    calls,
    flushStartup: () => {
      for (const cb of delayed) cb();
      delayed.length = 0;
    },
  };
}

/** Writes the module's `enabled` setting exactly like its own API would. */
async function setEnabled(value: boolean): Promise<void> {
  const api = createHostApi(MODULE_ID, createHostDeps());
  await hydrateModuleSettings(MODULE_ID);
  await api.settings.set('enabled', value);
}

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as unknown as { webOS?: unknown }).webOS;
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  await uninstallModule(MODULE_ID).catch(() => undefined);
});

describe('EIM module installation', () => {
  it('registers a settings section with an enabled toggle', async () => {
    const res = await installModuleZip(buildEimZip(), createHostDeps());
    expect(res.ok).toBe(true);
    const section = settingsSections.value.find((entry) => entry.id === 'eim');
    expect(section).toBeDefined();
    expect(section?.settings.map((setting) => setting.key)).toContain('enabled');
  });
});

describe('EIM toggle behaviour', () => {
  async function installWithWebOS(): Promise<WebOSMock> {
    const mock = stubWebOS();
    const res = await installModuleZip(buildEimZip(), createHostDeps());
    expect(res.ok, JSON.stringify(res)).toBe(true);
    return mock;
  }

  it('adds the app to the input selector when the toggle turns on', async () => {
    const mock = await installWithWebOS();
    await setEnabled(true);
    await vi.waitFor(() => expect(mock.calls.length).toBe(1));
    expect(mock.calls[0].method).toBe('addDevice');
    expect(mock.calls[0].parameters).toMatchObject({
      appId: 'com.serg4.player',
      type: 'MVPD_IP',
      label: 'sergPlayer',
      pigImage: '/app-icon-film.png',
    });
  });

  it('removes the app when the toggle turns off', async () => {
    const mock = await installWithWebOS();
    await setEnabled(true);
    await vi.waitFor(() => expect(mock.calls.length).toBe(1));
    await setEnabled(false);
    await vi.waitFor(() => expect(mock.calls.length).toBe(2));
    expect(mock.calls[1].method).toBe('deleteDevice');
    expect(mock.calls[1].parameters).toMatchObject({ appId: 'com.serg4.player' });
  });

  it('re-applies the saved registration quietly at startup', async () => {
    // Enable the setting BEFORE the module boots, like a stored config.
    await setEnabled(true);

    const mock = stubWebOS();
    const res = await installModuleZip(buildEimZip(), createHostDeps());
    expect(res.ok).toBe(true);
    mock.flushStartup();
    await vi.waitFor(() => expect(mock.calls.length).toBe(1));
    expect(mock.calls[0].method).toBe('addDevice');
    // Startup re-registration must not show the system popup.
    expect(mock.calls[0].parameters).toMatchObject({ showPopup: false });
  });

  it('removes the registration when the module is uninstalled', async () => {
    const mock = await installWithWebOS();
    await setEnabled(true);
    await vi.waitFor(() => expect(mock.calls.length).toBe(1));
    await uninstallModule(MODULE_ID);
    await vi.waitFor(() => expect(mock.calls.length).toBe(2));
    expect(mock.calls[1].method).toBe('deleteDevice');
  });
});
