import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_EPG_URL,
  DEFAULT_SETTINGS,
  flushSettingsWrite,
  loadSettings,
  resetSettings,
  saveSettings,
  settings,
  updateSettings,
  updateSettingsDebounced,
} from '../../src/core/settings';

describe('settings store', () => {
  beforeEach(() => {
    localStorage.clear();
    saveSettings({ ...DEFAULT_SETTINGS });
  });

  it('returns defaults for an empty storage', () => {
    localStorage.clear();
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists and updates values', () => {
    updateSettings({ language: 'en', bufferSec: 45 });
    expect(settings.value.language).toBe('en');
    expect(settings.value.bufferSec).toBe(45);
    expect(loadSettings().language).toBe('en');
    expect(JSON.parse(localStorage.getItem('asp4.settings.v1') || '{}').bufferSec).toBe(45);
  });

  it('sanitises invalid values', () => {
    saveSettings({
      ...DEFAULT_SETTINGS,
      language: 'xx' as never,
      timezoneOffset: 99,
      bufferSec: 1,
      timeoutSec: 999,
      uiScale: 500 as never,
      tileScale: 999,
      accent: 'pink' as never,
    });
    expect(settings.value.language).toBe('ru');
    expect(settings.value.timezoneOffset).toBe(14);
    expect(settings.value.bufferSec).toBe(5);
    expect(settings.value.timeoutSec).toBe(120);
    expect(settings.value.uiScale).toBe(100);
    expect(settings.value.tileScale).toBe(150);
    expect(settings.value.accent).toBe('blue');
  });

  it('resets to defaults', () => {
    updateSettings({ language: 'en', autoplay: false });
    resetSettings();
    expect(settings.value).toEqual(DEFAULT_SETTINGS);
  });

  it('defaults the input keyboard to webOS and keeps an explicit choice', () => {
    localStorage.setItem('asp4.settings.v1', JSON.stringify({ settingsVersion: 2 }));
    expect(loadSettings().nativeKeyboard).toBe(true);
    saveSettings({ ...DEFAULT_SETTINGS, nativeKeyboard: false });
    expect(loadSettings().nativeKeyboard).toBe(false);
  });

  it('migrates the old home start screen to the playlist', () => {
    localStorage.setItem('asp4.settings.v1', JSON.stringify({ startScreen: 'home' }));
    expect(loadSettings().startScreen).toBe('playlist');
  });

  it('enables the shared guide for settings saved before 3.1.8', () => {
    localStorage.setItem('asp4.settings.v1', JSON.stringify({ language: 'ru' }));
    const loaded = loadSettings();
    expect(loaded.epgUrl).toBe(DEFAULT_EPG_URL);
    expect(loaded.settingsVersion).toBe(3);
  });

  it('swaps the truncated 3.1.8 feed for the light + full pair', () => {
    localStorage.setItem(
      'asp4.settings.v1',
      JSON.stringify({ settingsVersion: 2, epgUrl: 'http://epg.one/epg2.xml' }),
    );
    expect(loadSettings().epgUrl).toBe(DEFAULT_EPG_URL);
  });

  it('keeps a custom or deliberately cleared EPG list', () => {
    localStorage.setItem('asp4.settings.v1', JSON.stringify({ settingsVersion: 2, epgUrl: '' }));
    expect(loadSettings().epgUrl).toBe('');
    localStorage.setItem('asp4.settings.v1', JSON.stringify({ epgUrl: 'https://my.test/guide.xml.gz' }));
    expect(loadSettings().epgUrl).toBe('https://my.test/guide.xml.gz');
  });

  it('lists the light feed before the full archive', () => {
    expect(DEFAULT_EPG_URL.split(', ')).toEqual([
      'http://epg.one/epg2.xml',
      'http://epg.one/edem.xml.gz',
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('recovers from broken JSON', () => {
    localStorage.setItem('asp4.settings.v1', '{broken');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('coalesces rapid debounced updates into a single localStorage write', () => {
    vi.useFakeTimers();
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    updateSettingsDebounced({ catalogFontScale: 110 }, 400);
    updateSettingsDebounced({ catalogFontScale: 120 }, 400);
    updateSettingsDebounced({ catalogFontScale: 130 }, 400);

    expect(settings.value.catalogFontScale).toBe(130);
    expect(setItemSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(setItemSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('asp4.settings.v1') || '{}').catalogFontScale).toBe(130);

    updateSettingsDebounced({ tileScale: 90 }, 400);
    flushSettingsWrite();
    expect(setItemSpy).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem('asp4.settings.v1') || '{}').tileScale).toBe(90);
    setItemSpy.mockRestore();
  });
});
