/**
 * Embedded modules of the "full" ipk: the marker in index.html is the only
 * switch (a store ipk has none), archives are installed/upgraded when newer
 * than the installed version, and the manifest signature is remembered so
 * repeat launches with the same manifest do not touch the network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { installModuleZip } = vi.hoisted(() => ({
  installModuleZip: vi.fn(async (_bytes: Uint8Array, _deps: unknown) => ({ ok: true as const, record: {} })),
}));

vi.mock('../../src/modules/installer', () => ({ installModuleZip }));

import { EMBEDDED_DONE_KEY, installEmbeddedModules } from '../../src/core/embedded-modules';
import { moduleRecords } from '../../src/modules/registry';

const fetchMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML = '';
  moduleRecords.value = [];
  installModuleZip.mockClear();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
  moduleRecords.value = [];
});

describe('installEmbeddedModules', () => {
  it('does nothing without the sp-full marker', async () => {
    await installEmbeddedModules();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(installModuleZip).not.toHaveBeenCalled();
    expect(localStorage.getItem(EMBEDDED_DONE_KEY)).toBeNull();
  });

  it('installs a manifest archive once and skips zips on repeat launch with same manifest', async () => {
    document.head.innerHTML = '<meta name="sp-full" content="1" />';
    fetchMock.mockImplementation(async (url: unknown) => {
      if (String(url).endsWith('modules-manifest.json')) {
        return { ok: true, json: async () => ['sp.eim-1.0.0.zip'] };
      }
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    });

    await installEmbeddedModules();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('modules/sp.eim-1.0.0.zip');
    expect(installModuleZip).toHaveBeenCalledTimes(1);
    const [bytes, deps] = installModuleZip.mock.calls[0];
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
    expect(deps).toBeTruthy();
    expect(localStorage.getItem(EMBEDDED_DONE_KEY)).toBe('sp.eim-1.0.0.zip');

    // Same manifest signature short-circuits zip fetches on the next launch.
    fetchMock.mockClear();
    installModuleZip.mockClear();
    await installEmbeddedModules();
    expect(fetchMock).toHaveBeenCalledTimes(1); // manifest only
    expect(installModuleZip).not.toHaveBeenCalled();
  });

  it('upgrades an already-installed module when the bundled version is newer', async () => {
    document.head.innerHTML = '<meta name="sp-full" content="1" />';
    localStorage.setItem(EMBEDDED_DONE_KEY, 'sp.eim-1.0.0.zip');
    moduleRecords.value = [
      {
        id: 'sp.eim',
        manifest: { schema: 1, kind: 'plugin', id: 'sp.eim', name: 'EIM', version: '1.0.0', minApi: 1 },
        files: {},
        enabled: true,
        builtin: false,
        installedAt: 1,
      },
    ];
    fetchMock.mockImplementation(async (url: unknown) => {
      if (String(url).endsWith('modules-manifest.json')) {
        return { ok: true, json: async () => ['sp.eim-1.1.0.zip'] };
      }
      return { ok: true, arrayBuffer: async () => new Uint8Array([9, 8]).buffer };
    });

    await installEmbeddedModules();

    expect(installModuleZip).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[1][0]).toBe('modules/sp.eim-1.1.0.zip');
    expect(localStorage.getItem(EMBEDDED_DONE_KEY)).toBe('sp.eim-1.1.0.zip');
  });

  it('does not overwrite an installed module whose version is equal or newer', async () => {
    document.head.innerHTML = '<meta name="sp-full" content="1" />';
    moduleRecords.value = [
      {
        id: 'sp.eim',
        manifest: { schema: 1, kind: 'plugin', id: 'sp.eim', name: 'EIM', version: '1.2.0', minApi: 1 },
        files: {},
        enabled: true,
        builtin: false,
        installedAt: 1,
      },
    ];
    fetchMock.mockImplementation(async (url: unknown) => {
      if (String(url).endsWith('modules-manifest.json')) {
        return { ok: true, json: async () => ['sp.eim-1.1.0.zip'] };
      }
      return { ok: true, arrayBuffer: async () => new Uint8Array([9, 8]).buffer };
    });

    await installEmbeddedModules();

    expect(fetchMock).toHaveBeenCalledTimes(1); // manifest only, no zip download
    expect(installModuleZip).not.toHaveBeenCalled();
    expect(localStorage.getItem(EMBEDDED_DONE_KEY)).toBe('sp.eim-1.1.0.zip');
  });
});
