/**
 * Host-side module settings: `setModuleSetting` (used by the Modules screen)
 * must behave exactly like the module calling `sp.settings.set` — persist to
 * KV, update the sync cache and fire the module's `changed` listeners. Also
 * covers `fetchModuleZip`, the URL-install download path.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHostApi, hydrateModuleSettings, moduleSettingValue, setModuleSetting, type HostApiDeps } from '../../src/modules/host-api';
import { fetchModuleZip } from '../../src/modules/installer';
import { readKv } from '../../src/modules/storage';
import { MODULE_MAX_BYTES } from '../../src/modules/types';

const deps: HostApiDeps = {
  ui: {
    toast: () => {},
    confirm: async () => false,
    select: async () => null,
    input: async () => null,
  },
  openPlayer: () => {},
  listSources: () => [],
};

describe('setModuleSetting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists to KV, updates the sync cache and fires changed listeners', async () => {
    const moduleId = 'settings-test-a';
    const api = createHostApi(moduleId, deps);
    await hydrateModuleSettings(moduleId);
    const changed = vi.fn();
    api.settings.changed('url', changed);

    await setModuleSetting(moduleId, 'url', 'http://192.168.1.82:8090');

    expect(await readKv(`setting:${moduleId}:url`)).toBe('http://192.168.1.82:8090');
    expect(moduleSettingValue(moduleId, { key: 'url', label: 'Адрес', type: 'text', default: '' })).toBe(
      'http://192.168.1.82:8090',
    );
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith('http://192.168.1.82:8090');
  });

  it('falls back to the default until a value is written', async () => {
    const moduleId = 'settings-test-b';
    const def = { key: 'enabled', label: 'Включить', type: 'toggle' as const, default: true };
    expect(moduleSettingValue(moduleId, def)).toBe(true);
    await hydrateModuleSettings(moduleId);
    expect(moduleSettingValue(moduleId, def)).toBe(true);
    await setModuleSetting(moduleId, 'enabled', false);
    expect(moduleSettingValue(moduleId, def)).toBe(false);
    expect(await readKv(`setting:${moduleId}:enabled`)).toBe(false);
  });

  it('does not fire listeners of other modules', async () => {
    const first = 'settings-test-c';
    const second = 'settings-test-d';
    const changedFirst = vi.fn();
    const changedSecond = vi.fn();
    createHostApi(first, deps).settings.changed('key', changedFirst);
    createHostApi(second, deps).settings.changed('key', changedSecond);

    await setModuleSetting(first, 'key', 'x');

    expect(changedFirst).toHaveBeenCalledWith('x');
    expect(changedSecond).not.toHaveBeenCalled();
  });

  it('writes through the shared cache so a module instance reads the new value', async () => {
    const moduleId = 'settings-test-e';
    const api = createHostApi(moduleId, deps);
    const changed = vi.fn();
    api.settings.changed('mode', changed);

    await setModuleSetting(moduleId, 'mode', 'dark');

    expect(changed).toHaveBeenCalledWith('dark');
    expect(api.settings.get('mode', '')).toBe('dark');
    expect(moduleSettingValue(moduleId, { key: 'mode', label: 'Режим', type: 'text', default: '' })).toBe('dark');
  });

  it('overwrites a previously stored value', async () => {
    const moduleId = 'settings-test-f';
    await setModuleSetting(moduleId, 'enabled', true);
    await setModuleSetting(moduleId, 'enabled', false);
    expect(await readKv(`setting:${moduleId}:enabled`)).toBe(false);
    expect(moduleSettingValue(moduleId, { key: 'enabled', label: '', type: 'toggle', default: true })).toBe(false);
  });
});

describe('fetchModuleZip', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('downloads archive bytes', async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 3, 4, 9, 8]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(bytes, { status: 200, headers: { 'content-length': String(bytes.byteLength) } })),
    );
    const result = await fetchModuleZip('https://mods.test/module.zip');
    expect(result).toEqual(bytes);
  });

  it('throws a network FetchError when the fetch rejects', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await expect(fetchModuleZip('https://mods.test/module.zip')).rejects.toMatchObject({
      name: 'FetchError',
      kind: 'network',
    });
  });

  it('throws an http FetchError for error statuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })));
    await expect(fetchModuleZip('https://mods.test/module.zip')).rejects.toMatchObject({
      kind: 'http',
      message: 'HTTP 404',
    });
  });

  it('rejects archives above the 5 MB limit declared by content-length', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x', { status: 200, headers: { 'content-length': String(MODULE_MAX_BYTES + 1) } })),
    );
    await expect(fetchModuleZip('https://mods.test/module.zip')).rejects.toMatchObject({ kind: 'tooLarge' });
  });

  it('rejects archives above the 5 MB limit by body size', async () => {
    const big = new Uint8Array(MODULE_MAX_BYTES + 1);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(big, { status: 200 })));
    await expect(fetchModuleZip('https://mods.test/module.zip')).rejects.toMatchObject({ kind: 'tooLarge' });
  });
});
