/**
 * Installer additions: requires enforcement, minApi vs MODULE_API_VERSION,
 * manifest.settings auto-registration, and detailed skin rejection reasons.
 */
import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { createHostDeps } from '../../src/modules/deps';
import { installModuleZip, setModuleEnabled, uninstallModule } from '../../src/modules/installer';
import { settingsSections, moduleRecord } from '../../src/modules/registry';

function zipOf(manifest: Record<string, unknown>, code?: string): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'manifest.json': new Uint8Array(Buffer.from(JSON.stringify(manifest))),
  };
  if (code != null) files['main.js'] = new Uint8Array(Buffer.from(code));
  return zipSync(files, { level: 6 });
}

const NOOP_CODE =
  'function register(sp) {}\n' +
  'if (typeof window !== "undefined" && window.__spModuleRegister) window.__spModuleRegister(register);\n';

describe('requires enforcement', () => {
  it('refuses a parser whose engine module is not installed', async () => {
    const id = 'sp.test.orphan';
    await uninstallModule(id);
    const manifest = {
      schema: 1, kind: 'parser', id, name: 'Orphan', version: '1.0.0', minApi: 1,
      engine: 'page', requires: ['sp.engine.page'],
      config: { match: { hosts: ['orphan.test.local'] } },
    };
    const result = await installModuleZip(zipOf(manifest), createHostDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('Сначала установите sp.engine.page');
  });

  it('refuses to re-enable a module whose dependency got disabled', async () => {
    const engineId = 'sp.test.depengine';
    const dependentId = 'sp.test.dependent';
    await uninstallModule(dependentId);
    await uninstallModule(engineId);
    const engineManifest = {
      schema: 1, kind: 'plugin', id: engineId, name: 'Dep', version: '1.0.0', minApi: 1, entry: 'main.js',
    };
    const dependentManifest = {
      schema: 1, kind: 'plugin', id: dependentId, name: 'Dependent', version: '1.0.0', minApi: 1,
      entry: 'main.js', requires: [engineId],
    };
    expect((await installModuleZip(zipOf(engineManifest, NOOP_CODE), createHostDeps())).ok).toBe(true);
    expect((await installModuleZip(zipOf(dependentManifest, NOOP_CODE), createHostDeps())).ok).toBe(true);

    await setModuleEnabled(engineId, false, createHostDeps());
    await setModuleEnabled(dependentId, false, createHostDeps());
    const blocked = await setModuleEnabled(dependentId, true, createHostDeps());
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toContain(engineId);

    await setModuleEnabled(engineId, true, createHostDeps());
    expect((await setModuleEnabled(dependentId, true, createHostDeps())).ok).toBe(true);
    await uninstallModule(dependentId);
    await uninstallModule(engineId);
  });
});

describe('minApi', () => {
  it('rejects modules requiring a newer host API', async () => {
    const manifest = {
      schema: 1, kind: 'plugin', id: 'sp.test.future', name: 'Future', version: '1.0.0', minApi: 2, entry: 'main.js',
    };
    const result = await installModuleZip(zipOf(manifest, NOOP_CODE), createHostDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('Модуль требует более новую версию приложения');
  });
});

describe('manifest.settings auto-registration', () => {
  const id = 'sp.test.autosettings';
  const manifest = {
    schema: 1, kind: 'plugin', id, name: { ru: 'Автонастройки', en: 'Auto settings' },
    version: '1.0.0', minApi: 1, entry: 'main.js',
    settings: [
      { key: 'enabled', label: { ru: 'Включить', en: 'Enable' }, type: 'toggle', default: true },
      { key: 'host', label: 'Host', type: 'text', default: '127.0.0.1' },
    ],
  };

  it('registers a section titled with the module name; disable removes it, enable restores', async () => {
    await uninstallModule(id);
    expect((await installModuleZip(zipOf(manifest, NOOP_CODE), createHostDeps())).ok).toBe(true);
    const section = settingsSections.value.find((entry) => entry.moduleId === id);
    expect(section).toBeDefined();
    expect(section?.id).toBe(id);
    expect(section?.title).toEqual({ ru: 'Автонастройки', en: 'Auto settings' });
    expect(section?.settings).toHaveLength(2);

    await setModuleEnabled(id, false, createHostDeps());
    expect(settingsSections.value.some((entry) => entry.moduleId === id)).toBe(false);
    await setModuleEnabled(id, true, createHostDeps());
    expect(settingsSections.value.some((entry) => entry.moduleId === id)).toBe(true);
    await uninstallModule(id);
  });

  it('keeps a previously disabled module disabled on upgrade with preserveDisabled', async () => {
    const upId = 'sp.test.preservedisabled';
    await uninstallModule(upId);
    const v1 = {
      schema: 1, kind: 'plugin', id: upId, name: 'KeepOff',
      version: '1.0.0', minApi: 1, entry: 'main.js',
    };
    const v2 = { ...v1, version: '1.1.0' };
    expect((await installModuleZip(zipOf(v1, NOOP_CODE), createHostDeps())).ok).toBe(true);
    expect((await setModuleEnabled(upId, false, createHostDeps())).ok).toBe(true);

    const upgraded = await installModuleZip(zipOf(v2, NOOP_CODE), createHostDeps(), { preserveDisabled: true });
    expect(upgraded.ok).toBe(true);
    expect(moduleRecord(upId)?.manifest.version).toBe('1.1.0');
    expect(moduleRecord(upId)?.enabled).toBe(false);
    await uninstallModule(upId);
  });

  it('does not duplicate a section the code registered with the same id', async () => {
    await uninstallModule(id);
    const code =
      `function register(sp) { sp.registerSettings({ id: ${JSON.stringify(id)}, title: 'Code section', settings: [{ key: 'x', label: 'X', type: 'toggle' }] }); }\n` +
      'if (typeof window !== "undefined" && window.__spModuleRegister) window.__spModuleRegister(register);\n';
    expect((await installModuleZip(zipOf(manifest, code), createHostDeps())).ok).toBe(true);
    const sections = settingsSections.value.filter((entry) => entry.moduleId === id);
    expect(sections).toHaveLength(1);
    expect(sections[0].title).toBe('Code section');
    await uninstallModule(id);
  });

  it('rejects malformed settings definitions', async () => {
    const bad = { ...manifest, id: 'sp.test.badsettings', settings: [{ key: 'x', type: 'unknown' }] };
    const result = await installModuleZip(zipOf(bad, NOOP_CODE), createHostDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('settings');
  });
});

describe('skin rejection reasons', () => {
  it('surfaces validateSkin reasons instead of a generic message', async () => {
    const manifest = {
      schema: 1, kind: 'skin', id: 'skin.testbadreasons', name: 'Bad', version: '1.0.0', minApi: 1,
      config: { schema: 1, id: 'testbadreasons', name: 'Bad', tokens: { accent: 'not-a-color', bg0: '#000' } },
    };
    const result = await installModuleZip(zipOf(manifest), createHostDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Некорректный цвет в tokens.accent');
  });

  it('accepts a valid skin module and rejects builtin ids', async () => {
    const good = {
      schema: 1, kind: 'skin', id: 'skin.testgoodreasons', name: 'Good', version: '1.0.0', minApi: 1,
      config: { schema: 1, id: 'testgoodreasons', name: 'Good', tokens: { accent: '#34d399' } },
    };
    expect((await installModuleZip(zipOf(good), createHostDeps())).ok).toBe(true);
    await uninstallModule('skin.testgoodreasons');

    const builtin = { ...good, id: 'skin.testbuiltin', config: { ...good.config, id: 'oled' } };
    const result = await installModuleZip(zipOf(builtin), createHostDeps());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('встроенным скином');
  });
});