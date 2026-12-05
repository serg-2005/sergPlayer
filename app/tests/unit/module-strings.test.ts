/**
 * Module localization (task B): manifest.strings + sp.t/sp.locale, the
 * localizeText helper, and the installer's strings validation.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/settings';
import { localizeText } from '../../src/core/i18n';
import { createHostApi, type HostApiDeps } from '../../src/modules/host-api';
import { installModuleZip, uninstallModule, validateManifest } from '../../src/modules/installer';

const stubDeps: HostApiDeps = {
  ui: { toast: () => {}, confirm: async () => false, select: async () => null, input: async () => null },
  openPlayer: () => {},
  listSources: () => [],
};

const STRINGS = {
  ru: { hello: 'Привет, {name}!', onlyRu: 'Только по-русски' },
  en: { hello: 'Hello, {name}!' },
};

beforeEach(() => {
  saveSettings({ ...DEFAULT_SETTINGS });
});

describe('sp.t with module strings', () => {
  it('resolves module strings in the current language and interpolates params', () => {
    const api = createHostApi('sp.test.strings', stubDeps, STRINGS);
    expect(api.locale()).toBe('ru');
    expect(api.t('hello', { name: 'Мир' })).toBe('Привет, Мир!');
    saveSettings({ ...DEFAULT_SETTINGS, language: 'en' });
    expect(api.locale()).toBe('en');
    expect(api.t('hello', { name: 'World' })).toBe('Hello, World!');
  });

  it('falls back to the other module language, then to core i18n, then to the key', () => {
    const api = createHostApi('sp.test.strings', stubDeps, STRINGS);
    saveSettings({ ...DEFAULT_SETTINGS, language: 'en' });
    // en dictionary has no onlyRu → ru module string wins over the raw key.
    expect(api.t('onlyRu')).toBe('Только по-русски');
    // Core keys still work.
    expect(api.t('nav.settings')).toBe('Settings');
    saveSettings({ ...DEFAULT_SETTINGS, language: 'ru' });
    expect(api.t('nav.settings')).toBe('Настройки');
    expect(api.t('no.such.key')).toBe('no.such.key');
  });

  it('installed modules expose strings without passing them explicitly', async () => {
    const id = 'sp.test.installedstrings';
    await uninstallModule(id);
    const manifest = {
      schema: 1,
      kind: 'plugin',
      id,
      name: { ru: 'Строки', en: 'Strings' },
      version: '1.0.0',
      minApi: 1,
      entry: 'main.js',
      strings: STRINGS,
    };
    const code = 'function register(sp) { sp.log.info(sp.t("hello", { name: "x" })); }\n' +
      'if (typeof window !== "undefined" && window.__spModuleRegister) window.__spModuleRegister(register);';
    const zip = zipSync(
      {
        'manifest.json': new Uint8Array(Buffer.from(JSON.stringify(manifest))),
        'main.js': new Uint8Array(Buffer.from(code)),
      },
      { level: 6 },
    );
    const result = await installModuleZip(zip, stubDeps);
    expect(result.ok).toBe(true);
    // No explicit strings argument: the host reads the stored record.
    const api = createHostApi(id, stubDeps);
    expect(api.t('hello', { name: 'ТВ' })).toBe('Привет, ТВ!');
    saveSettings({ ...DEFAULT_SETTINGS, language: 'en' });
    expect(api.t('hello', { name: 'TV' })).toBe('Hello, TV!');
    await uninstallModule(id);
  });
});

describe('localizeText helper', () => {
  it('picks the requested language when both exist', () => {
    expect(localizeText({ ru: 'Имя', en: 'Name' }, 'ru')).toBe('Имя');
    expect(localizeText({ ru: 'Имя', en: 'Name' }, 'en')).toBe('Name');
  });

  it('passes strings through and prefers ru for single-language objects', () => {
    expect(localizeText('Plain', 'en')).toBe('Plain');
    expect(localizeText({ ru: 'Имя' }, 'en')).toBe('Имя');
    expect(localizeText({ en: 'Name' }, 'ru')).toBe('Name');
    expect(localizeText(undefined, 'ru', 'fallback')).toBe('fallback');
    expect(localizeText(null, 'en', 'fallback')).toBe('fallback');
  });
});

describe('manifest.strings validation', () => {
  const base = { schema: 1, kind: 'plugin', id: 'sp.test.badstrings', name: 'X', version: '1.0.0', minApi: 1, entry: 'main.js' };

  it('rejects non-object strings and non-string values', () => {
    expect(validateManifest({ ...base, strings: [] }).ok).toBe(false);
    expect(validateManifest({ ...base, strings: { ru: { a: 1 } } })).toMatchObject({ ok: false });
    const bad = validateManifest({ ...base, strings: { ru: { a: 1 } } });
    if (!bad.ok) expect(bad.error).toContain('strings.ru');
    expect(validateManifest({ ...base, strings: { ru: { a: 'ok' }, en: { a: 'ok' } } }).ok).toBe(true);
  });
});

describe('bundled modules ship ru/en strings in parity', () => {
  it.each(['parental', 'eim', 'page-engine', 'jsonapi'])('%s manifest has matching ru/en keys', (dir) => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), '..', 'modules', dir, 'manifest.json'), 'utf8'));
    const ru = Object.keys(manifest.strings?.ru ?? {}).sort();
    const en = Object.keys(manifest.strings?.en ?? {}).sort();
    expect(ru.length).toBeGreaterThan(0);
    expect(ru).toEqual(en);
  });
});