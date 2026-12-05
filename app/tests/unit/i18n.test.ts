import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/settings';
import { plural, t } from '../../src/core/i18n';

beforeEach(() => {
  saveSettings({ ...DEFAULT_SETTINGS });
});

describe('i18n', () => {
  it('translates Russian and English strings', () => {
    saveSettings({ ...DEFAULT_SETTINGS, language: 'ru' });
    expect(t('nav.settings')).toBe('Настройки');
    saveSettings({ ...DEFAULT_SETTINGS, language: 'en' });
    expect(t('nav.settings')).toBe('Settings');
  });

  it('interpolates parameters', () => {
    saveSettings({ ...DEFAULT_SETTINGS, language: 'en' });
    expect(t('sources.checkOk', { n: 12, g: 3 })).toBe('Found 12 items in 3 groups');
  });

  it('falls back to the key when a translation is missing', () => {
    expect(t('no.such.key')).toBe('no.such.key');
  });

  it('uses Russian plural rules', () => {
    expect(plural(1, 'канал', 'канала', 'каналов')).toBe('канал');
    expect(plural(2, 'канал', 'канала', 'каналов')).toBe('канала');
    expect(plural(5, 'канал', 'канала', 'каналов')).toBe('каналов');
    expect(plural(11, 'канал', 'канала', 'каналов')).toBe('каналов');
    expect(plural(21, 'канал', 'канала', 'каналов')).toBe('канал');
  });
});
