import { describe, expect, it } from 'vitest';
import {
  clearModuleHostState,
  createHostApi,
  hydrateModuleSettings,
  moduleSettingValue,
  setModuleSetting,
  type HostApiDeps,
} from '../../src/modules/host-api';

const minimalDeps: HostApiDeps = {
  ui: {
    toast: () => {},
    confirm: async () => false,
    select: async () => null,
    input: async () => null,
  },
  openPlayer: () => {},
};

describe('module settings cache fallback isolation', () => {
  it('does not persist read fallbacks into settingsCache so new manifest defaults win on upgrade', async () => {
    const id = 'sp.test.settings-fallback';
    clearModuleHostState(id);
    await hydrateModuleSettings(id);

    const api = createHostApi(id, minimalDeps);
    expect(api.settings.get('catalogUrl', 'http://old.local/')).toBe('http://old.local/');

    // Flush any microtasks queued by getCache().
    await Promise.resolve();
    await Promise.resolve();

    expect(
      moduleSettingValue(id, {
        key: 'catalogUrl',
        label: 'Catalog URL',
        type: 'text',
        default: 'https://new.cloud/',
      }),
    ).toBe('https://new.cloud/');

    // Explicitly persisted value must still win over manifest default.
    await setModuleSetting(id, 'catalogUrl', 'https://user.custom/');
    expect(
      moduleSettingValue(id, {
        key: 'catalogUrl',
        label: 'Catalog URL',
        type: 'text',
        default: 'https://new.cloud/',
      }),
    ).toBe('https://user.custom/');
  });
});
