import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addTestSource, ensureDefaultSources, sources } from '../../src/store/sources';

beforeEach(() => {
  localStorage.clear();
  sources.value = [];
  vi.stubEnv('VITE_TEST_SOURCE', 'http://192.168.1.82/test.xml');
  Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('default test playlist', () => {
  it('is added once on first start', () => {
    ensureDefaultSources();
    expect(sources.value).toHaveLength(1);
    expect(sources.value[0].url).toBe('http://192.168.1.82/test.xml');
    ensureDefaultSources();
    expect(sources.value).toHaveLength(1);
  });

  it('can be added manually without duplicates', () => {
    addTestSource();
    addTestSource();
    expect(sources.value.filter((source) => source.url === 'http://192.168.1.82/test.xml')).toHaveLength(1);
  });
});

describe('stored sources recovery', () => {
  it('drops malformed and duplicate records instead of crashing', async () => {
    localStorage.setItem(
      'asp4.sources.v1',
      JSON.stringify([
        { id: 'ok', name: 'Good', url: 'http://host/a.m3u', type: 'm3u' },
        { id: 'ok', name: 'Duplicate', url: 'http://host/b.m3u' },
        { id: 'noname', url: 'http://host/c.m3u' },
        { id: 'blank', name: '   ', url: 'http://host/d.m3u' },
        { id: 'nourl', name: 'No URL' },
        { name: 'No id', url: 'http://host/e.m3u' },
      ]),
    );
    vi.resetModules();
    const fresh = await import('../../src/store/sources');
    expect(fresh.sources.value.map((source) => source.id)).toEqual(['ok']);
    expect(fresh.sources.value[0].name).toBe('Good');
  });
});
