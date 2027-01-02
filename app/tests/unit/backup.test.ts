/**
 * F1b backup/restore: archive contents follow the selection exactly and the
 * restore applies settings, sources, skins, favorites, history and modules
 * through the production code paths (installModuleRecord → registry/storage).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  base64ToBytes,
  buildBackup,
  bytesToBase64,
  defaultBackupSelection,
  describeBackup,
  isBackupSelectionEmpty,
  NOT_A_BACKUP,
  restoreBackup,
  SETTINGS_GROUPS,
  type BackupSelection,
} from '../../src/data/backup';
import { DEFAULT_SETTINGS, saveSettings, settings } from '../../src/core/settings';
import type { SkinDefinition } from '../../src/core/skins';
import { favoriteEntries, favorites, toggleFavorite } from '../../src/store/favorites';
import { history, seriesProgress } from '../../src/store/history';
import { createProfile, deleteProfile, DEFAULT_PROFILE_ID, reloadProfilesRegistry, switchProfile } from '../../src/store/profiles';
import { loadManualSkipRanges, saveManualSkipRanges } from '../../src/media/series-skip-prefs';
import { loadSeriesTrackPref, saveSeriesTrackPref } from '../../src/media/series-track-prefs';
import { addSource, sources } from '../../src/store/sources';
import { clearPortalCache, loadPortalPage } from '../../src/data/portal-service';
import { moduleRecords, parsers } from '../../src/modules/registry';
import type { HostApiDeps } from '../../src/modules/host-api';
import type { ModuleRecord } from '../../src/modules/types';

const stubDeps: HostApiDeps = {
  ui: { toast: () => {}, confirm: async () => false, select: async () => null, input: async () => null },
  openPlayer: () => {},
};

const customSkin: SkinDefinition = {
  schema: 1,
  id: 'my-skin',
  name: 'My Skin',
  radius: 'soft',
  font: 'sans',
  body: 'gradient',
  tokens: { accent: '#ff0000' },
};

const pluginRecord: ModuleRecord = {
  id: 'p.test',
  manifest: { schema: 1, kind: 'plugin', id: 'p.test', name: 'Plugin', version: '1.0.0', minApi: 1, entry: 'main.js' },
  files: { 'main.js': btoa('window.__spModuleRegister(function () { return {}; });') },
  enabled: true,
  builtin: false,
  installedAt: 1,
};

const engineRecord: ModuleRecord = {
  id: 'e.test',
  manifest: { schema: 1, kind: 'engine', id: 'e.test', name: 'Engine', version: '1.0.0', minApi: 1, entry: 'main.js' },
  files: { 'main.js': btoa('window.__spModuleRegister(function () { return {}; });') },
  enabled: true,
  builtin: false,
  installedAt: 1,
};

const parserRecord: ModuleRecord = {
  id: 'r.test',
  manifest: {
    schema: 1,
    kind: 'parser',
    id: 'r.test',
    name: 'Parser',
    version: '1.0.0',
    minApi: 1,
    engine: 'm3u',
    config: { match: { hosts: ['example.org'] } },
  },
  files: {},
  enabled: true,
  builtin: false,
  installedAt: 1,
};

/** A declarative parser record: restores without executing any code. */
const restorableParser: ModuleRecord = {
  id: 'test.parser',
  manifest: {
    schema: 1,
    kind: 'parser',
    id: 'test.parser',
    name: 'Test Parser',
    version: '1.0.0',
    minApi: 1,
    engine: 'm3u',
    config: { match: { hosts: ['example.org'] } },
  },
  files: {},
  enabled: true,
  builtin: false,
  installedAt: 1,
};

function allSelection(): BackupSelection {
  return defaultBackupSelection();
}

function unzipJson(bytes: Uint8Array): Record<string, unknown> {
  // fflate checks `instanceof Uint8Array`; copy into this realm's array so
  // the check passes in the jsdom environment (see tests/setup.ts).
  const files = unzipSync(new Uint8Array(bytes));
  const result: Record<string, unknown> = {};
  for (const [name, data] of Object.entries(files)) {
    result[name] = JSON.parse(strFromU8(data)) as unknown;
  }
  return result;
}

function textResponse(body: string): Response {
  const bytes = new TextEncoder().encode(body);
  return {
    ok: true,
    status: 200,
    statusText: '',
    headers: { get: () => null },
    body: null,
    arrayBuffer: async () => bytes.buffer.slice(0),
    text: async () => body,
  } as unknown as Response;
}

beforeEach(() => {
  localStorage.clear();
  saveSettings({ ...DEFAULT_SETTINGS });
  sources.value = [];
  favorites.value = [];
  history.value = [];
  moduleRecords.value = [];
  parsers.value = [];
  clearPortalCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearPortalCache();
});

describe('defaultBackupSelection', () => {
  it('selects everything by default', () => {
    expect(defaultBackupSelection()).toEqual({
      plugins: 'all',
      engines: 'all',
      parsers: 'all',
      settings: 'all',
      sources: 'all',
      skins: 'all',
      favorites: true,
      history: true,
    });
  });

  it('is not empty, and the fully cleared one is', () => {
    expect(isBackupSelectionEmpty(defaultBackupSelection())).toBe(false);
    expect(
      isBackupSelectionEmpty({
        plugins: [], engines: [], parsers: [], settings: [], sources: [], skins: [],
        favorites: false, history: false,
      }),
    ).toBe(true);
    expect(
      isBackupSelectionEmpty({
        plugins: [], engines: [], parsers: [], settings: [], sources: [], skins: [],
        favorites: true, history: false,
      }),
    ).toBe(false);
  });
});

describe('SETTINGS_GROUPS', () => {
  it('covers every settings key except settingsVersion/customSkins', () => {
    const covered = new Set(SETTINGS_GROUPS.flatMap((group) => group.keys as string[]));
    const all = Object.keys(DEFAULT_SETTINGS);
    for (const key of all) {
      if (key === 'settingsVersion' || key === 'customSkins') continue;
      expect(covered.has(key), `settings key not covered by a group: ${key}`).toBe(true);
    }
  });
});

describe('buildBackup', () => {
  it('starts with the zip magic and round-trips base64', async () => {
    const bytes = await buildBackup(allSelection());
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it('writes a valid backup.json and all files when everything is selected', async () => {
    moduleRecords.value = [pluginRecord, engineRecord, parserRecord];
    saveSettings({ ...DEFAULT_SETTINGS, customSkins: [customSkin], epgUrl: 'http://epg/x.xml' });
    addSource({ id: 'src-a', name: 'A', type: 'm3u', url: 'http://a/x.m3u' });
    favorites.value = ['src-a|one'];
    history.value = [{ key: 'src-a|one', sourceId: 'src-a', itemId: 'one', name: 'One', url: 'http://x', kind: 'movie', position: 1, duration: 2, updatedAt: 3 }];

    const bytes = await buildBackup(allSelection());
    const json = unzipJson(bytes);

    const manifest = json['backup.json'] as { schema: number; app: string; selection: BackupSelection };
    expect(manifest.schema).toBe(1);
    expect(manifest.app).toBe('sergPlayer');
    expect(manifest.selection.plugins).toBe('all');
    expect(Object.keys(json).sort()).toEqual([
      'backup.json',
      'custom-skins.json',
      'favorites.json',
      'history.json',
      'modules/e.test.json',
      'modules/p.test.json',
      'modules/r.test.json',
      'profiles-sync.json',
      'settings.json',
      'sources.json',
    ]);

    const settingsFile = json['settings.json'] as { settingsVersion: number; groups: Record<string, unknown> };
    expect(settingsFile.settingsVersion).toBe(3);
    expect(Object.keys(settingsFile.groups).sort()).toEqual(['data', 'general', 'interface', 'playback']);
    expect(settingsFile.groups.data).toMatchObject({ epgUrl: 'http://epg/x.xml' });
    // customSkins never leaks into a group — it travels via custom-skins.json.
    for (const group of Object.values(settingsFile.groups)) {
      expect(group as Record<string, unknown>).not.toHaveProperty('customSkins');
    }
    expect(json['sources.json']).toHaveLength(1);
    expect(json['custom-skins.json']).toEqual([customSkin]);
    expect(json['favorites.json']).toEqual(['src-a|one']);
    expect(json['history.json']).toHaveLength(1);
  });

  it('filters by concrete ids and keeps only the chosen settings groups', async () => {
    moduleRecords.value = [pluginRecord, engineRecord, parserRecord];
    addSource({ id: 'src-a', name: 'A', type: 'm3u', url: 'http://a/x.m3u' });
    addSource({ id: 'src-b', name: 'B', type: 'm3u', url: 'http://b/x.m3u' });
    saveSettings({ ...DEFAULT_SETTINGS, customSkins: [customSkin] });

    const selection: BackupSelection = {
      plugins: ['p.test'],
      engines: [],
      parsers: [],
      settings: ['general'],
      sources: ['src-a'],
      skins: [],
      favorites: false,
      history: false,
    };
    const json = unzipJson(await buildBackup(selection));

    expect(Object.keys(json).sort()).toEqual([
      'backup.json',
      'custom-skins.json',
      'modules/p.test.json',
      'settings.json',
      'sources.json',
    ]);
    expect(json['sources.json']).toEqual([expect.objectContaining({ id: 'src-a' })]);
    expect(json['custom-skins.json']).toEqual([]);
    const settingsFile = json['settings.json'] as { groups: Record<string, unknown> };
    expect(Object.keys(settingsFile.groups)).toEqual(['general']);
    expect(settingsFile.groups.general).not.toHaveProperty('epgUrl');
  });

  it('writes an empty archive when nothing is selected', async () => {
    moduleRecords.value = [pluginRecord];
    const selection: BackupSelection = {
      plugins: [], engines: [], parsers: [], settings: [], sources: [], skins: [],
      favorites: false, history: false,
    };
    const json = unzipJson(await buildBackup(selection));
    expect(Object.keys(json).sort()).toEqual(['backup.json', 'custom-skins.json', 'settings.json', 'sources.json']);
    expect((json['settings.json'] as { groups: Record<string, unknown> }).groups).toEqual({});
  });

  it('never exports built-in modules', async () => {
    moduleRecords.value = [{ ...pluginRecord, id: 'builtin.one', builtin: true }];
    const json = unzipJson(await buildBackup(allSelection()));
    expect(Object.keys(json).some((name) => name.startsWith('modules/'))).toBe(false);
  });
});

describe('describeBackup', () => {
  it('reports counts of a valid archive', async () => {
    moduleRecords.value = [pluginRecord];
    addSource({ id: 'src-a', name: 'A', type: 'm3u', url: 'http://a/x.m3u' });
    const bytes = await buildBackup(allSelection());
    const description = await describeBackup(bytes);
    expect(description.version).toBeTruthy();
    expect(description.exportedAt).toBeGreaterThan(0);
    expect(description.counts).toMatchObject({ modules: 1, sources: 1, settings: 4, skins: 0, favorites: 0, history: 0 });
  });

  it('throws NOT_A_BACKUP on garbage and on a zip without backup.json', async () => {
    await expect(describeBackup(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow(NOT_A_BACKUP);
    const plainZip = zipSync({ 'readme.txt': new Uint8Array(strToU8('hi')) });
    await expect(describeBackup(plainZip)).rejects.toThrow(NOT_A_BACKUP);
    const wrongApp = zipSync({ 'backup.json': new Uint8Array(strToU8(JSON.stringify({ schema: 1, app: 'other' }))) });
    await expect(describeBackup(wrongApp)).rejects.toThrow(NOT_A_BACKUP);
  });
});

describe('restoreBackup', () => {
  function archive(files: Record<string, string>): Uint8Array {
    const manifest = {
      schema: 1,
      app: 'sergPlayer',
      appVersion: '4.0.0',
      exportedAt: Date.now(),
      selection: defaultBackupSelection(),
    };
    const encoded: Record<string, Uint8Array> = { 'backup.json': new Uint8Array(strToU8(JSON.stringify(manifest))) };
    for (const [name, text] of Object.entries(files)) encoded[name] = new Uint8Array(strToU8(text));
    return zipSync(encoded, { level: 6 });
  }

  it('applies settings groups and ignores unknown keys/groups', async () => {
    const bytes = archive({
      'settings.json': JSON.stringify({
        settingsVersion: 3,
        groups: {
          general: { language: 'en', epgUrl: 'http://should-not-apply' },
          data: { epgUrl: 'http://guide/x.xml' },
          unknown: { language: 'ru' },
        },
      }),
    });
    const result = await restoreBackup(bytes, stubDeps);
    expect(result.settings).toBe(true);
    expect(settings.value.language).toBe('en');
    // epgUrl is a data-group key: the general copy is ignored.
    expect(settings.value.epgUrl).toBe('http://guide/x.xml');
    // The unknown group never touches settings.
    expect(settings.value.language).toBe('en');
  });

  it('updates existing sources and adds new ones', async () => {
    addSource({ id: 'src-a', name: 'Old', type: 'm3u', url: 'http://a/old.m3u' });
    const bytes = archive({
      'sources.json': JSON.stringify([
        { id: 'src-a', name: 'New A', type: 'm3u', url: 'http://a/new.m3u', epgUrl: 'http://a/epg.xml' },
        { id: 'src-b', name: 'B', type: 'xtream', url: 'http://b/x.php', username: 'u', password: 'p' },
        { id: 'bad', name: '', type: 'm3u', url: '' },
      ]),
    });
    const result = await restoreBackup(bytes, stubDeps);
    expect(result.sources).toBe(2);
    const a = sources.value.find((source) => source.id === 'src-a');
    expect(a).toMatchObject({ name: 'New A', url: 'http://a/new.m3u', epgUrl: 'http://a/epg.xml' });
    const b = sources.value.find((source) => source.id === 'src-b');
    expect(b).toMatchObject({ type: 'xtream', username: 'u', password: 'p' });
    expect(sources.value).toHaveLength(2);
  });

  it('restores an inline poster and strips legacy provider identity', async () => {
    const poster = `data:image/jpeg;base64,${'A'.repeat(64)}`;
    const bytes = archive({
      'sources.json': JSON.stringify([
        {
          id: 'src-p',
          name: 'P',
          type: 'm3u',
          url: 'http://a/x.m3u',
          provider: {
            proxyTemplate: 'http://proxy.local/?url={url}',
            deviceMac: 'AA:BB:CC:DD:EE:FF',
            deviceId: 'device-1',
            userAgent: 'TV-UA',
            sendIdentity: false,
          },
          poster,
        },
      ]),
    });

    const result = await restoreBackup(bytes, stubDeps);

    expect(result.sources).toBe(1);
    const restored = sources.value.find((source) => source.id === 'src-p');
    expect((restored as unknown as Record<string, unknown>)?.provider).toBeUndefined();
    expect(restored?.poster).toBe(poster);
  });

  it('drops non-image/oversized posters on restore', async () => {
    const bytes = archive({
      'sources.json': JSON.stringify([
        {
          id: 'src-q',
          name: 'Q',
          type: 'm3u',
          url: 'http://a/y.m3u',
          poster: 'http://evil.example/cover.png',
        },
        {
          id: 'src-r',
          name: 'R',
          type: 'm3u',
          url: 'http://a/z.m3u',
          poster: `data:image/png;base64,${'A'.repeat(512_000)}`,
        },
      ]),
    });

    await restoreBackup(bytes, stubDeps);

    const q = sources.value.find((source) => source.id === 'src-q');
    expect(q?.poster).toBeUndefined();
    const r = sources.value.find((source) => source.id === 'src-r');
    expect(r?.poster).toBeUndefined();
  });

  it('drops memoised catalog pages after the restore', async () => {
    const fetchMock = vi.fn(async () =>
      textResponse('<items><channel><title>A</title><stream_url>http://cdn/a.m3u8</stream_url></channel></items>'),
    );
    vi.stubGlobal('fetch', fetchMock);

    await loadPortalPage('http://host/catalog.fxml');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await restoreBackup(archive({ 'sources.json': '[]' }), stubDeps);
    await loadPortalPage('http://host/catalog.fxml');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('merges skins and deduplicates by id', async () => {
    saveSettings({ ...DEFAULT_SETTINGS, customSkins: [customSkin, { ...customSkin, id: 'other', tokens: { accent: '#00ff00' } }] });
    const updated: SkinDefinition = { ...customSkin, name: 'My Skin v2' };
    const bytes = archive({ 'custom-skins.json': JSON.stringify([updated, { ...customSkin, id: 'fresh' }]) });
    const result = await restoreBackup(bytes, stubDeps);
    expect(result.skins).toBe(2);
    const ids = settings.value.customSkins.map((skin) => skin.id).sort();
    expect(ids).toEqual(['fresh', 'my-skin', 'other']);
    expect(settings.value.customSkins.find((skin) => skin.id === 'my-skin')?.name).toBe('My Skin v2');
  });

  it('replaces favorites and history and persists them', async () => {
    favorites.value = ['old|one'];
    history.value = [{ key: 'old|one', sourceId: 'old', itemId: 'one', name: 'Old', url: 'http://x', kind: 'movie', position: 0, duration: 0, updatedAt: 1 }];
    const bytes = archive({
      'favorites.json': JSON.stringify(['src-a|two', 'src-b|three']),
      'history.json': JSON.stringify([
        { key: 'src-a|two', sourceId: 'src-a', itemId: 'two', name: 'Two', url: 'http://x', kind: 'movie', position: 5, duration: 10, updatedAt: 2 },
        'not-an-object',
      ]),
    });
    const result = await restoreBackup(bytes, stubDeps);
    expect(result.favorites).toBe(true);
    expect(result.history).toBe(true);
    expect(favorites.value).toEqual(['src-a|two', 'src-b|three']);
    expect(JSON.parse(localStorage.getItem('asp4.favorites.v1') || '[]')).toEqual(['src-a|two', 'src-b|three']);
    expect(history.value).toHaveLength(1);
    expect(history.value[0]).toMatchObject({ key: 'src-a|two', position: 5 });
    expect(JSON.parse(localStorage.getItem('asp4.history.v1') || '[]')).toHaveLength(1);
  });

  it('restores favorites and history into the active profile keys', async () => {
    const kids = createProfile({ name: 'Kids' });
    switchProfile(kids.id);
    favorites.value = [];
    history.value = [];
    const bytes = archive({
      'favorites.json': JSON.stringify(['src-a|two']),
      'history.json': JSON.stringify([
        { key: 'src-a|two', sourceId: 'src-a', itemId: 'two', name: 'Two', url: 'http://x', kind: 'movie', position: 5, duration: 10, updatedAt: 2 },
      ]),
    });
    await restoreBackup(bytes, stubDeps);
    expect(JSON.parse(localStorage.getItem(`asp4.p.${kids.id}.favorites.v1`) || '[]')).toEqual(['src-a|two']);
    expect(JSON.parse(localStorage.getItem(`asp4.p.${kids.id}.history.v1`) || '[]')).toHaveLength(1);
    expect(localStorage.getItem('asp4.favorites.v1')).toBeNull();
    switchProfile(DEFAULT_PROFILE_ID);
    deleteProfile(kids.id);
  });

  it('round-trips favorite-items.json across buildBackup and restoreBackup', async () => {
    favorites.value = [];
    favoriteEntries.value = [];
    toggleFavorite('src-x', 'item-1', {
      item: { id: 'item-1', name: 'Canal 1', url: 'http://tv/1.m3u8', kind: 'live' },
      sourceName: 'TV List',
      category: 'playlists',
    });

    const bytes = await buildBackup({ ...defaultBackupSelection(), sources: [], settings: [], plugins: [], engines: [], parsers: [], skins: [], history: false });
    const files = unzipSync(bytes);
    expect(files['favorite-items.json']).toBeDefined();

    favorites.value = [];
    favoriteEntries.value = [];
    const result = await restoreBackup(bytes, stubDeps);
    expect(result.favorites).toBe(true);
    expect(favorites.value).toEqual(['src-x|item-1']);
    expect(favoriteEntries.value).toHaveLength(1);
    expect(favoriteEntries.value[0]).toMatchObject({
      key: 'src-x|item-1',
      category: 'playlists',
      sourceName: 'TV List',
    });
  });

  it('installs modules through installModuleRecord and skips built-ins', async () => {
    const bytes = archive({
      'modules/test.parser.json': JSON.stringify(restorableParser),
      'modules/builtin.one.json': JSON.stringify({ ...restorableParser, id: 'builtin.one', builtin: true }),
      'modules/broken.json': 'not json',
    });
    const result = await restoreBackup(bytes, stubDeps);
    const installed = result.modules.find((entry) => entry.id === 'test.parser');
    expect(installed).toMatchObject({ ok: true });
    expect(moduleRecords.value.some((record) => record.id === 'test.parser')).toBe(true);
    expect(parsers.value.some((parser) => parser.id === 'test.parser')).toBe(true);
    const builtin = result.modules.find((entry) => entry.id === 'builtin.one');
    expect(builtin).toMatchObject({ ok: false, skipped: true });
    const broken = result.modules.find((entry) => entry.id === 'broken');
    expect(broken).toMatchObject({ ok: false });
    expect(broken?.error).toBeTruthy();
  });

  it('throws NOT_A_BACKUP for foreign bytes', async () => {
    await expect(restoreBackup(new Uint8Array([9, 9, 9]), stubDeps)).rejects.toThrow(NOT_A_BACKUP);
  });

  it('clears pre-existing seriesProgress when restoring history.json without series-progress.json', async () => {
    seriesProgress.value = [
      {
        seriesKey: 'old-show',
        sourceId: 'src-old',
        title: 'Old Show',
        watchedEpisodes: ['ep1'],
        lastPosition: 0,
        lastDuration: 0,
        knownLatestNum: 1,
        updatedAt: 10,
      },
    ];
    localStorage.setItem('asp4.seriesProgress.v1', JSON.stringify(seriesProgress.value));

    const bytes = archive({
      'history.json': JSON.stringify([
        { key: 'src-a|one', sourceId: 'src-a', itemId: 'one', name: 'One', url: 'http://x', kind: 'movie', position: 1, duration: 10, updatedAt: 2 },
      ]),
    });
    const result = await restoreBackup(bytes, stubDeps);
    expect(result.history).toBe(true);
    expect(seriesProgress.value).toEqual([]);
    expect(JSON.parse(localStorage.getItem('asp4.seriesProgress.v1') || 'null')).toEqual([]);
  });

  it('preserves a restored custom skin id as active skin on restore', async () => {
    const bytes = archive({
      'custom-skins.json': JSON.stringify([customSkin]),
      'settings.json': JSON.stringify({
        settingsVersion: 3,
        groups: { interface: { skin: customSkin.id } },
      }),
    });
    saveSettings({ ...DEFAULT_SETTINGS, skin: 'default', customSkins: [] });
    const result = await restoreBackup(bytes, stubDeps);
    expect(result.skins).toBe(1);
    expect(result.settings).toBe(true);
    expect(settings.value.customSkins.some((s) => s.id === customSkin.id)).toBe(true);
    expect(settings.value.skin).toBe(customSkin.id);
  });

  it('round-trips series-skip-ranges.json, series-tracks.json and profiles-sync.json', async () => {
    reloadProfilesRegistry();
    saveManualSkipRanges('card:demo', { intro: { startSec: 12, endSec: 72 } });
    saveSeriesTrackPref('card:demo', { audio: { name: 'Studio', lang: 'ru', index: 0 } });
    const extra = createProfile({ name: 'Семья' });

    const bytes = await buildBackup(allSelection());
    const json = unzipJson(bytes);
    expect(json['series-skip-ranges.json']).toBeDefined();
    expect(json['series-tracks.json']).toBeDefined();
    expect(json['profiles-sync.json']).toBeDefined();

    deleteProfile(extra.id);
    localStorage.clear();
    reloadProfilesRegistry();
    expect(loadManualSkipRanges('card:demo')).toEqual({});
    expect(loadSeriesTrackPref('card:demo')).toBeNull();

    await restoreBackup(bytes, stubDeps);
    expect(loadManualSkipRanges('card:demo').intro).toEqual({ startSec: 12, endSec: 72 });
    expect(loadSeriesTrackPref('card:demo')?.audio?.name).toBe('Studio');
  });
});
