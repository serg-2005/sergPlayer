import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/settings';
import { applyIdentityToUrl, applyProxyTemplate, identityParams } from '../../src/core/identity';

beforeEach(() => {
  localStorage.clear();
  saveSettings({ ...DEFAULT_SETTINGS });
});

describe('device identity', () => {
  it('adds MAC, device id and user agent to request params', () => {
    saveSettings({ ...DEFAULT_SETTINGS, deviceMac: 'AA:BB:CC:DD:EE:FF', userAgent: 'aSergTest/1.0' });
    const params = identityParams();
    expect(params.box_mac).toBe('AA:BB:CC:DD:EE:FF');
    expect(params.device_id).toBe('AA:BB:CC:DD:EE:FF');
    expect(params.ua).toBe('aSergTest/1.0');
    expect(params.box_client).toBe('lg');
    expect(params.initial).toContain('AA:BB:CC:DD:EE:FF');
  });

  it('appends params to playlist URLs and keeps existing query/hash', () => {
    saveSettings({ ...DEFAULT_SETTINGS, deviceMac: 'AA:BB:CC:DD:EE:FF', userAgent: 'UA' });
    const result = applyIdentityToUrl('http://host/list.m3u?x=1#frag');
    const parsed = new URL(result);
    expect(parsed.searchParams.get('x')).toBe('1');
    expect(parsed.searchParams.get('box_mac')).toBe('AA:BB:CC:DD:EE:FF');
    expect(parsed.hash).toBe('#frag');
  });

  it('does not append identity twice or to non-http URLs', () => {
    saveSettings({ ...DEFAULT_SETTINGS, deviceMac: 'AA:BB:CC:DD:EE:FF' });
    const once = applyIdentityToUrl('http://host/list.m3u');
    expect(applyIdentityToUrl(once)).toBe(once);
    expect(applyIdentityToUrl('magnet:?xt=urn:btih:x')).toBe('magnet:?xt=urn:btih:x');
  });

  it('can be disabled', () => {
    saveSettings({ ...DEFAULT_SETTINGS, sendIdentity: false, deviceMac: 'AA:BB:CC:DD:EE:FF' });
    expect(identityParams()).toEqual({});
    expect(applyIdentityToUrl('http://host/list.m3u')).toBe('http://host/list.m3u');
  });

  it('builds a proxy URL with an encoded target', () => {
    saveSettings({ ...DEFAULT_SETTINGS, proxyTemplate: 'http://proxy/?url={url}' });
    const result = applyProxyTemplate('http://host/list.m3u?x=1');
    expect(result).toBe(`http://proxy/?url=${encodeURIComponent('http://host/list.m3u?x=1')}`);
  });
});
