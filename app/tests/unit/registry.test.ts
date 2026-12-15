import { afterEach, describe, expect, it } from 'vitest';
import {
  deregisterModule,
  engines,
  infoProviders,
  modulePosterForUrl,
  registerEngine,
  registerInfoProvider,
  registerUrlHandler,
  upsertModuleRecord,
  urlHandlers,
} from '../../src/modules/registry';

describe('module registry priority', () => {
  afterEach(() => {
    deregisterModule('sp.torrserve');
    deregisterModule('sp.torrent.local');
  });

  it('keeps sp.torrent.local ahead of sp.torrserve after an in-place upgrade', () => {
    registerEngine({
      id: 'torrserve',
      moduleId: 'sp.torrserve',
      name: 'TorrServe',
      kind: 'api',
      builtin: false,
      parse: async () => ({ sourceId: '', type: 'torrserve', items: [], groups: [], warnings: [], fetchedAt: 0 }),
    });
    registerUrlHandler({
      id: 'torrent',
      moduleId: 'sp.torrserve',
      test: () => true,
      open: async () => true,
    });
    registerInfoProvider({
      id: 'torrserve',
      moduleId: 'sp.torrserve',
      test: () => true,
      getInfo: async () => null,
    });

    // Simulate an upgrade removing and re-registering sp.torrent.local after sp.torrserve.
    registerEngine({
      id: 'torrent-local',
      moduleId: 'sp.torrent.local',
      name: 'Torrent (local)',
      kind: 'api',
      builtin: false,
      parse: async () => ({ sourceId: '', type: 'torrserve', items: [], groups: [], warnings: [], fetchedAt: 0 }),
    });
    registerUrlHandler({
      id: 'torrent-local',
      moduleId: 'sp.torrent.local',
      test: () => true,
      open: async () => true,
    });
    registerInfoProvider({
      id: 'torrent-local',
      moduleId: 'sp.torrent.local',
      test: () => true,
      getInfo: async () => null,
    });

    expect(
      engines.value.filter((e) => !e.moduleId.startsWith('builtin:')).map((e) => e.moduleId),
    ).toEqual(['sp.torrent.local', 'sp.torrserve']);
    expect(urlHandlers.value.map((h) => h.moduleId)).toEqual(['sp.torrent.local', 'sp.torrserve']);
    expect(infoProviders.value.map((p) => p.moduleId)).toEqual(['sp.torrent.local', 'sp.torrserve']);
  });
});

describe('modulePosterForUrl', () => {
  afterEach(() => {
    deregisterModule('sp.parser.testlogo');
  });

  it('resolves data URI poster from enabled module autoSource.logo and ignores disabled ones', () => {
    upsertModuleRecord({
      id: 'sp.parser.testlogo',
      manifest: {
        schema: 1,
        kind: 'parser',
        id: 'sp.parser.testlogo',
        name: 'TestLogo',
        version: '1.0.0',
        minApi: 1,
        engine: 'page',
        autoSource: { name: 'TestLogo', url: 'https://example.org', logo: 'logo.png' },
      },
      files: { 'logo.png': 'AQID' },
      enabled: true,
      builtin: false,
      installedAt: 0,
    });

    expect(modulePosterForUrl('https://www.example.org/catalog')).toBe('data:image/png;base64,AQID');
    expect(modulePosterForUrl('https://other.org')).toBeUndefined();

    upsertModuleRecord({
      id: 'sp.parser.testlogo',
      manifest: {
        schema: 1,
        kind: 'parser',
        id: 'sp.parser.testlogo',
        name: 'TestLogo',
        version: '1.0.0',
        minApi: 1,
        engine: 'page',
        autoSource: { name: 'TestLogo', url: 'https://example.org', logo: 'logo.png' },
      },
      files: { 'logo.png': 'AQID' },
      enabled: false,
      builtin: false,
      installedAt: 0,
    });
    expect(modulePosterForUrl('https://example.org')).toBeUndefined();
  });
});
