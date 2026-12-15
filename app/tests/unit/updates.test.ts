import { beforeEach, describe, expect, it } from 'vitest';
import { getSkippedUpdateVersion, parseReleasePayload, skipUpdateVersion } from '../../src/core/updates';
import { compareSemver } from '../../src/core/utils';

describe('updates & semver', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('compares semver strings accurately', () => {
    expect(compareSemver('4.6.40', '4.6.39')).toBe(1);
    expect(compareSemver('v4.7.0', '4.6.39')).toBe(1);
    expect(compareSemver('4.6.39', '4.6.39')).toBe(0);
    expect(compareSemver('4.6.38', '4.6.39')).toBe(-1);
  });

  it('parses GitHub release payload preferring clean_all.ipk or full_all.ipk by build flag', () => {
    const payload = {
      tag_name: 'v4.7.0',
      body: 'Bug fixes and snowfall',
      html_url: 'https://github.com/Webos-play/sergPlayer/releases/tag/v4.7.0',
      assets: [
        {
          name: 'com.serg4.player_4.7.0_all.ipk',
          browser_download_url: 'https://example.com/store.ipk',
        },
        {
          name: 'com.serg4.player_4.7.0_clean_all.ipk',
          browser_download_url: 'https://example.com/clean.ipk',
        },
        {
          name: 'com.serg4.player_4.7.0_full_all.ipk',
          browser_download_url: 'https://example.com/full.ipk',
        },
      ],
    };
    const cleanInfo = parseReleasePayload(payload, '4.6.39', false);
    expect(cleanInfo).not.toBeNull();
    expect(cleanInfo?.hasUpdate).toBe(true);
    expect(cleanInfo?.version).toBe('4.7.0');
    expect(cleanInfo?.ipkUrl).toBe('https://example.com/clean.ipk');
    expect(cleanInfo?.notes).toBe('Bug fixes and snowfall');

    const fullInfo = parseReleasePayload(payload, '4.6.39', true);
    expect(fullInfo?.ipkUrl).toBe('https://example.com/full.ipk');
  });

  it('persists skipped version', () => {
    skipUpdateVersion('4.7.0');
    expect(getSkippedUpdateVersion()).toBe('4.7.0');
  });
});
