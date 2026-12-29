import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_TORRENT_ENGINE_PRIORITY, updateSettings } from '../../src/core/settings';
import {
  deregisterModule,
  engineForSource,
  engines,
  handlersForUrl,
  infoProviders,
  modulePosterForUrl,
  providerForUrl,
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
    deregisterModule('sp.seedpipe');
    updateSettings({ torrentEnginePriority: [...DEFAULT_TORRENT_ENGINE_PRIORITY] });
  });

  it('keeps sp.seedpipe > sp.torrent.local > sp.torrserve regardless of registration order', () => {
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

    // Register sp.seedpipe last — it should move ahead of both local and torrserve.
    registerEngine({
      id: 'seedpipe',
      moduleId: 'sp.seedpipe',
      name: 'Seedpipe',
      kind: 'api',
      builtin: false,
      parse: async () => ({ sourceId: '', type: 'torrserve', items: [], groups: [], warnings: [], fetchedAt: 0 }),
    });
    registerUrlHandler({
      id: 'seedpipe',
      moduleId: 'sp.seedpipe',
      test: () => true,
      open: async () => true,
    });
    registerInfoProvider({
      id: 'seedpipe',
      moduleId: 'sp.seedpipe',
      test: () => true,
      getInfo: async () => null,
    });

    expect(
      engines.value.filter((e) => !e.moduleId.startsWith('builtin:')).map((e) => e.moduleId),
    ).toEqual(['sp.seedpipe', 'sp.torrent.local', 'sp.torrserve']);
    expect(urlHandlers.value.map((h) => h.moduleId)).toEqual(['sp.seedpipe', 'sp.torrent.local', 'sp.torrserve']);
    expect(infoProviders.value.map((p) => p.moduleId)).toEqual(['sp.seedpipe', 'sp.torrent.local', 'sp.torrserve']);

    // Re-registering sp.torrent.local must NOT overtake sp.seedpipe.
    deregisterModule('sp.torrent.local');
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
    ).toEqual(['sp.seedpipe', 'sp.torrent.local', 'sp.torrserve']);
    expect(urlHandlers.value.map((h) => h.moduleId)).toEqual(['sp.seedpipe', 'sp.torrent.local', 'sp.torrserve']);
    expect(infoProviders.value.map((p) => p.moduleId)).toEqual(['sp.seedpipe', 'sp.torrent.local', 'sp.torrserve']);
  });

  it('reorders handlersForUrl, engineForSource, and providerForUrl dynamically when priority changes', () => {
    const reg = (moduleId: string, id: string) => {
      registerEngine({
        id,
        moduleId,
        name: id,
        kind: 'api',
        builtin: false,
        matchSource: ({ type }) => type === 'torrserve',
        parse: async () => ({ sourceId: '', type: 'torrserve', items: [], groups: [], warnings: [], fetchedAt: 0 }),
      });
      registerUrlHandler({ id, moduleId, test: () => true, open: async () => true });
      registerInfoProvider({ id, moduleId, test: () => true, getInfo: async () => null });
    };
    reg('sp.seedpipe', 'seedpipe');
    reg('sp.torrent.local', 'torrent-local');
    reg('sp.torrserve', 'torrserve');

    updateSettings({ torrentEnginePriority: ['sp.torrent.local', 'sp.seedpipe', 'sp.torrserve'] });
    expect(handlersForUrl('magnet:?xt=urn:btih:abc').map((h) => h.moduleId)).toEqual([
      'sp.torrent.local',
      'sp.seedpipe',
      'sp.torrserve',
    ]);
    expect(engineForSource({ type: 'torrserve', url: 'magnet:?xt=urn:btih:abc' })?.moduleId).toBe('sp.torrent.local');
    expect(providerForUrl('magnet:?xt=urn:btih:abc')?.moduleId).toBe('sp.torrent.local');

    updateSettings({ torrentEnginePriority: ['sp.torrserve', 'sp.seedpipe', 'sp.torrent.local'] });
    expect(handlersForUrl('magnet:?xt=urn:btih:abc').map((h) => h.moduleId)).toEqual([
      'sp.torrserve',
      'sp.seedpipe',
      'sp.torrent.local',
    ]);
    expect(engineForSource({ type: 'torrserve', url: 'magnet:?xt=urn:btih:abc' })?.moduleId).toBe('sp.torrserve');
    expect(providerForUrl('magnet:?xt=urn:btih:abc')?.moduleId).toBe('sp.torrserve');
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
