/**
 * F1b «Перенос и резервная копия»: единый zip-архив с модулями, настройками,
 * плейлистами, скинами, избранным и историей. Формат архива:
 *
 *   backup.json          {schema:1, app:'sergPlayer', appVersion, exportedAt, selection}
 *   settings.json        {settingsVersion:3, groups: Record<groupId, Partial<Settings>>}
 *   sources.json         SourceConfig[]
 *   favorites.json       string[]
 *   history.json         HistoryEntry[]
 *   custom-skins.json    SkinDefinition[]
 *   modules/<id>.json    ModuleRecord (без builtin-модулей)
 *
 * Все файлы — UTF-8, имена латиницей. Восстановление применяет всё, что
 * найдено в архиве (selection влияет только на сборку).
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { base64ToBytes, bytesToBase64 } from '../core/utils';
import { settings, updateSettings, type Settings } from '../core/settings';
import { sanitizeSkin, type SkinDefinition } from '../core/skins';
import { lang, localizeText, t } from '../core/i18n';
import { toast } from '../store/ui';
import { activeFavoriteEntries, favorites, sanitizeFavoriteEntry, setFavoriteEntries } from '../store/favorites';
import { deletePlaylistCache } from './cache';
import { flushHistoryPersist, history, sanitizeSeriesProgressList, seriesProgress } from '../store/history';
import { profileStorageKey } from '../store/profiles';
import { markSyncDirty } from './sync-dirty';
import { exportProfileSkipRanges, importProfileSkipRanges, type SeriesSkipPrefMap } from '../media/series-skip-prefs';
import { exportProfileTrackPrefs, importProfileTrackPrefs, type SeriesTrackPrefMap } from '../media/series-track-prefs';
import {
  applyAllProfilesSyncArchive,
  exportAllProfilesSyncArchive,
  isMultiProfileSyncArchive,
} from './profile-sync';
import { addSource, sources, updateSource } from '../store/sources';
import { forgetAllRuntimes } from '../store/data';
import { clearPortalCache } from './portal-service';
import { moduleRecords } from '../modules/registry';
import { installModuleRecord, type InstallResult } from '../modules/installer';
import { createHostDeps } from '../modules/deps';
import type { HostApiDeps } from '../modules/host-api';
import type { ModuleRecord } from '../modules/types';
import type { FavoriteEntry, HistoryEntry, SourceConfig, SourceType } from './models';

export type GroupSelection = 'all' | string[];

export interface BackupSelection {
  /** Ids of modules with kind plugin. */
  plugins: GroupSelection;
  /** Ids of modules with kind engine. */
  engines: GroupSelection;
  /** Ids of modules with kind parser. */
  parsers: GroupSelection;
  /** Ids of settings groups (SETTINGS_GROUPS). */
  settings: GroupSelection;
  /** Ids of sources (playlists). */
  sources: GroupSelection;
  /** Ids of user skins (settings.customSkins). */
  skins: GroupSelection;
  favorites: boolean;
  history: boolean;
}

export function defaultBackupSelection(): BackupSelection {
  return {
    plugins: 'all',
    engines: 'all',
    parsers: 'all',
    settings: 'all',
    sources: 'all',
    skins: 'all',
    favorites: true,
    history: true,
  };
}

/** True when the selection cannot produce anything (no group, no flags). */
export function isBackupSelectionEmpty(selection: BackupSelection): boolean {
  const groups: GroupSelection[] = [
    selection.plugins,
    selection.engines,
    selection.parsers,
    selection.settings,
    selection.sources,
    selection.skins,
  ];
  return groups.every((group) => Array.isArray(group) && group.length === 0) && !selection.favorites && !selection.history;
}

export interface SettingsGroup {
  id: string;
  labelKey: string;
  keys: (keyof Settings)[];
}

/**
 * Settings groups for the backup selection. `settingsVersion` is always part
 * of the archive and `customSkins` travels through the skins selection, so
 * neither of them belongs to a group.
 */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    id: 'general',
    labelKey: 'backup.settingsGroup.general',
    keys: ['language', 'startScreen', 'defaultSourceId', 'autoplay', 'checkUpdatesOnStart'],
  },
  {
    id: 'playback',
    labelKey: 'backup.settingsGroup.playback',
    keys: [
      'playerEngine',
      'torrentEnginePriority',
      'externalPlayerId',
      'externalPlayerName',
      'bufferSec',
      'timeoutSec',
      'quality',
      'includeVod',
      'skipIntroEnabled',
      'skipPreviewEnabled',
      'skipCountdownSec',
      'skipMinIntroSec',
      'skipSeasonPremiere3x',
      'udpxyUrl',
      'subtitleFontScale',
      'subtitleBottomPct',
      'subtitleDelaySec',
      'subtitleBgOpacity',
      'subtitleColor',
      'subtitleLineHeight',
    ],
  },
  {
    id: 'interface',
    labelKey: 'backup.settingsGroup.interface',
    keys: [
      'uiScale',
      'descriptionFontScale',
      'descriptionPosterScale',
      'descriptionFontControls',
      'nativeKeyboard',
      'tileScale',
      'sourcesTileScale',
      'catalogFontScale',
      'epgFontScale',
      'hiddenCountries',
      'skin',
      'accent',
      'animations',
      'hideCursor',
      'screensaverSec',
    ],
  },
  {
    id: 'data',
    labelKey: 'backup.settingsGroup.data',
    keys: ['epgUrl', 'refreshHours', 'timezoneOffset', 'autoReportErrors'],
  },
];

export interface BackupManifest {
  schema: 1;
  app: 'sergPlayer';
  appVersion: string;
  exportedAt: number;
  selection: BackupSelection;
}

/** What describeBackup reports about the archive contents. */
export interface BackupCounts {
  modules: number;
  settings: number;
  sources: number;
  skins: number;
  favorites: number;
  history: number;
}

/**
 * Confirm-dialog text for restoring an archive. Modules in a backup can carry
 * executable code (engines/plugins), so the restore confirmation must warn
 * about them explicitly.
 */
export function restoreConfirmText(counts: BackupCounts): string {
  const base = t('backup.restoreConfirm', {
    modules: counts.modules,
    sources: counts.sources,
    skins: counts.skins,
    settings: counts.settings,
  });
  if (counts.modules > 0) {
    return `${base}\n\n${t('backup.restoreCodeWarning', { modules: counts.modules })}`;
  }
  return base;
}

export const NOT_A_BACKUP = 'Не архив sergPlayer';

/** Zip-bomb guards: the archive is tiny, but its contents must not be. */
const BACKUP_MAX_ENTRIES = 2000;
const BACKUP_MAX_UNPACKED = 50 * 1024 * 1024;

function includes(sel: GroupSelection, id: string): boolean {
  return sel === 'all' || sel.includes(id);
}

function moduleName(record: ModuleRecord): string {
  return localizeText(record.manifest?.name, lang.value, record.id);
}

/** Unzips archive bytes; anything unreadable is «not a sergPlayer archive». */
function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  let files: Record<string, Uint8Array>;
  let entryCount = 0;
  let declaredTotal = 0;
  let limitError = '';
  try {
    files = unzipSync(bytes, {
      filter(file) {
        entryCount += 1;
        if (entryCount > BACKUP_MAX_ENTRIES) {
          limitError = t('data.backupTooManyFiles');
          throw new Error(limitError);
        }
        declaredTotal += file.originalSize || 0;
        if (declaredTotal > BACKUP_MAX_UNPACKED) {
          limitError = t('data.backupTooLarge');
          throw new Error(limitError);
        }
        return true;
      },
    });
  } catch {
    throw new Error(limitError || NOT_A_BACKUP);
  }
  const names = Object.keys(files);
  if (names.length > BACKUP_MAX_ENTRIES) {
    throw new Error(t('data.backupTooManyFiles'));
  }
  let total = 0;
  for (const name of names) {
    total += files[name].byteLength;
    if (total > BACKUP_MAX_UNPACKED) {
      throw new Error(t('data.backupTooLarge'));
    }
  }
  return files;
}

/**
 * JSON → UTF-8 bytes for the archive. The extra copy into a fresh Uint8Array
 * keeps fflate's `zipSync` happy across realms (vitest/jsdom, workers): its
 * instanceof check would otherwise treat the value as a folder tree.
 */
function encode(value: unknown): Uint8Array {
  return new Uint8Array(strToU8(JSON.stringify(value)));
}

function readManifest(files: Record<string, Uint8Array>): BackupManifest {
  const bytes = files['backup.json'];
  if (!bytes) throw new Error(NOT_A_BACKUP);
  let manifest: unknown;
  try {
    manifest = JSON.parse(strFromU8(bytes));
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  const value = manifest as BackupManifest | null;
  if (!value || value.schema !== 1 || value.app !== 'sergPlayer') throw new Error(NOT_A_BACKUP);
  return value;
}

function readJsonArray(bytes: Uint8Array | undefined): unknown[] {
  if (!bytes) return [];
  try {
    const parsed = JSON.parse(strFromU8(bytes)) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readSettingsGroups(files: Record<string, Uint8Array>): Record<string, Partial<Settings>> {
  const bytes = files['settings.json'];
  if (!bytes) return {};
  try {
    const parsed = JSON.parse(strFromU8(bytes)) as { groups?: unknown } | null;
    if (parsed && parsed.groups && typeof parsed.groups === 'object' && !Array.isArray(parsed.groups)) {
      return parsed.groups as Record<string, Partial<Settings>>;
    }
  } catch {
    /* broken group map — restore proceeds without settings */
  }
  return {};
}

const SOURCE_TYPES: SourceType[] = ['m3u', 'xtream', 'fxml', 'json', 'xmltv', 'torrserve', 'auto'];

/** Restore limits for the untrusted archive: a poster must be a bounded
 *  inline image (the form stores a 640×360 JPEG). */
const POSTER_MAX_CHARS = 512_000;
const POSTER_DATA_URL = /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i;

/** Only a bounded `data:image/...;base64,` URL is accepted as a cover. */
function normalisePoster(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const poster = raw.trim();
  if (!poster || poster.length > POSTER_MAX_CHARS || !POSTER_DATA_URL.test(poster)) return undefined;
  return poster;
}

/** Validates and trims one source from the archive; null drops it. */
function normaliseSource(raw: unknown): SourceConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === 'string' ? value.id.trim().slice(0, 80) : '';
  const name = typeof value.name === 'string' ? value.name.trim().slice(0, 120) : '';
  const url = typeof value.url === 'string' ? value.url.trim().slice(0, 4096) : '';
  if (!id || !name || !url) return null;
  const source: SourceConfig = {
    id,
    name,
    type: SOURCE_TYPES.includes(value.type as SourceType) ? (value.type as SourceType) : 'auto',
    url,
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : Date.now(),
    updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : Date.now(),
  };
  if (typeof value.epgUrl === 'string' && value.epgUrl.trim()) source.epgUrl = value.epgUrl.trim().slice(0, 2000);
  if (typeof value.username === 'string' && value.username.trim()) source.username = value.username.trim().slice(0, 120);
  if (typeof value.password === 'string' && value.password.trim()) source.password = value.password.trim().slice(0, 120);
  if (typeof value.engine === 'string' && value.engine.trim()) source.engine = value.engine.trim().slice(0, 64);
  const poster = normalisePoster(value.poster);
  if (poster) source.poster = poster;
  return source;
}

/* ── build ──────────────────────────────────────────────────────────────── */

/** Builds the backup zip for the given selection. */
export async function buildBackup(selection: BackupSelection): Promise<Uint8Array> {
  // Persist pending watch timecodes before taking the snapshot.
  flushHistoryPersist();
  const manifest: BackupManifest = {
    schema: 1,
    app: 'sergPlayer',
    appVersion: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '4.0.0',
    exportedAt: Date.now(),
    selection,
  };
  const files: Record<string, Uint8Array> = {
    'backup.json': encode(manifest),
  };

  // Settings groups (settingsVersion is always part of the archive).
  const groups: Record<string, Partial<Settings>> = {};
  for (const group of SETTINGS_GROUPS) {
    if (!includes(selection.settings, group.id)) continue;
    const patch: Partial<Settings> = {};
    for (const key of group.keys) {
      (patch as Record<string, unknown>)[key] = settings.value[key];
    }
    groups[group.id] = patch;
  }
  files['settings.json'] = encode({ settingsVersion: settings.value.settingsVersion, groups });

  // External modules by kind. Built-in modules ship with the app and are
  // never exported (they cannot be installed anyway).
  for (const record of moduleRecords.value) {
    if (record.builtin) continue;
    const wanted =
      (record.manifest.kind === 'plugin' && includes(selection.plugins, record.id)) ||
      (record.manifest.kind === 'engine' && includes(selection.engines, record.id)) ||
      (record.manifest.kind === 'parser' && includes(selection.parsers, record.id));
    if (!wanted) continue;
    files[`modules/${record.id}.json`] = encode(record);
  }

  files['sources.json'] = encode(sources.value.filter((source) => includes(selection.sources, source.id)));
  files['custom-skins.json'] = encode(settings.value.customSkins.filter((skin) => includes(selection.skins, skin.id)));

  if (selection.favorites) {
    files['favorites.json'] = encode(favorites.value);
    if (activeFavoriteEntries.value.length) {
      files['favorite-items.json'] = encode(activeFavoriteEntries.value);
    }
  }
  if (selection.history) {
    files['history.json'] = encode(history.value);
    if (seriesProgress.value.length) {
      files['series-progress.json'] = encode(seriesProgress.value);
    }
    const skipSnap = exportProfileSkipRanges();
    if (Object.keys(skipSnap.entries).length) {
      files['series-skip-ranges.json'] = encode(skipSnap.entries);
    }
    const trackSnap = exportProfileTrackPrefs();
    if (Object.keys(trackSnap).length) {
      files['series-tracks.json'] = encode(trackSnap);
    }
  }
  if (selection.favorites || selection.history) {
    files['profiles-sync.json'] = encode(
      exportAllProfilesSyncArchive({
        stripPin: true,
        includeFavorites: selection.favorites,
        includeHistory: selection.history,
      }),
    );
  }

  return zipSync(files, { level: 6 });
}

/* ── describe ────────────────────────────────────────────────────────────── */

/** Reads the archive header and counts its contents; throws on foreign data. */
export async function describeBackup(
  bytes: Uint8Array,
): Promise<{ version: string; exportedAt: number; counts: BackupCounts }> {
  const files = unzip(bytes);
  const manifest = readManifest(files);
  const counts: BackupCounts = {
    modules: Object.keys(files).filter((name) => name.startsWith('modules/') && name.endsWith('.json')).length,
    settings: Object.keys(readSettingsGroups(files)).length,
    sources: readJsonArray(files['sources.json']).length,
    skins: readJsonArray(files['custom-skins.json']).length,
    favorites: files['favorites.json'] ? readJsonArray(files['favorites.json']).length : 0,
    history: files['history.json'] ? readJsonArray(files['history.json']).length : 0,
  };
  return { version: String(manifest.appVersion || ''), exportedAt: Number(manifest.exportedAt) || 0, counts };
}

/* ── restore ─────────────────────────────────────────────────────────────── */

export interface BackupModuleResult {
  id: string;
  name: string;
  ok: boolean;
  /** Built-in modules ship with the app: nothing was installed. */
  skipped?: boolean;
  error?: string;
}

export interface BackupApplyResult {
  modules: BackupModuleResult[];
  settings: boolean;
  sources: number;
  skins: number;
  favorites: boolean;
  history: boolean;
}

/**
 * Applies the archive: modules are installed, settings/sources/skins merged
 * and favorites/history replaced. Throws Error('Не архив sergPlayer') when
 * backup.json is missing or invalid.
 */
export async function restoreBackup(bytes: Uint8Array, deps?: HostApiDeps): Promise<BackupApplyResult> {
  const files = unzip(bytes);
  readManifest(files); // validates and throws NOT_A_BACKUP

  const result: BackupApplyResult = {
    modules: [],
    settings: false,
    sources: 0,
    skins: 0,
    favorites: false,
    history: false,
  };

  // 1. Skins BEFORE settings: otherwise updateSettings(patch) resets a restored
  //    custom skin to 'default' because customSkins does not contain it yet.
  const restoredSkins: SkinDefinition[] = [];
  for (const raw of readJsonArray(files['custom-skins.json'])) {
    const skin = sanitizeSkin(raw);
    if (skin) restoredSkins.push(skin);
  }
  if (restoredSkins.length) {
    const merged = [...(settings.value.customSkins ?? [])];
    for (const skin of restoredSkins) {
      const index = merged.findIndex((existing) => existing.id === skin.id);
      if (index >= 0) merged[index] = skin;
      else merged.push(skin);
    }
    updateSettings({ customSkins: merged });
    result.skins = restoredSkins.length;
  }

  // 2. Settings: only known groups and their declared keys are applied.
  const groups = readSettingsGroups(files);
  const patch: Partial<Settings> = {};
  for (const group of SETTINGS_GROUPS) {
    const raw = groups[group.id];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    for (const key of group.keys) {
      if (raw[key] !== undefined) (patch as Record<string, unknown>)[key] = raw[key];
    }
  }
  if (Object.keys(patch).length) {
    updateSettings(patch);
    result.settings = true;
  }

  // 3. Sources: update by id, add when unknown, and drop stale IndexedDB cache.
  const restoredSourceIds: string[] = [];
  for (const raw of readJsonArray(files['sources.json'])) {
    const source = normaliseSource(raw);
    if (!source) continue;
    const existing = sources.value.find((item) => item.id === source.id);
    if (existing) {
      const next: Partial<SourceConfig> = { ...source };
      delete next.id;
      delete next.createdAt;
      delete next.updatedAt;
      updateSource(existing.id, next);
    } else {
      addSource(source);
    }
    restoredSourceIds.push(source.id);
    result.sources += 1;
  }
  // Invalidate in-flight playlist/runtime loads BEFORE awaiting IndexedDB
  // cache deletes so no stale fetch can write old data back into cache.
  clearPortalCache();
  forgetAllRuntimes();

  if (restoredSourceIds.length) {
    await Promise.all(restoredSourceIds.map((id) => deletePlaylistCache(id).catch(() => undefined)));
  }

  // 4. Favorites / history: prefer the multi-profile archive so data is
  //    merged into each owning profile instead of leaking into the active one.
  let multiProfileApplied = false;
  if (files['profiles-sync.json']) {
    try {
      const parsed = JSON.parse(strFromU8(files['profiles-sync.json'])) as unknown;
      if (isMultiProfileSyncArchive(parsed)) {
        applyAllProfilesSyncArchive(parsed, 'merge', {
          forceMetadata: true,
          preserveExistingPin: true,
          markDirty: true,
        });
        multiProfileApplied = true;
        result.favorites = Boolean(files['favorites.json']);
        result.history = Boolean(files['history.json']);
      }
    } catch {
      /* fall back to legacy root single-profile files */
    }
  }
  if (!multiProfileApplied) {
    if (files['favorites.json']) {
      const list = readJsonArray(files['favorites.json']).filter((value): value is string => typeof value === 'string');
      favorites.value = list;
      try {
        localStorage.setItem(profileStorageKey('asp4.favorites.v1'), JSON.stringify(list));
        // Clear stale tombstones so restored items are not filtered out by a later sync/merge.
        localStorage.removeItem(profileStorageKey('asp4.favorites.tombstones.v1'));
      } catch {
        /* quota — the in-memory signal is still updated */
      }
      const keySet = new Set(list);
      if (files['favorite-items.json']) {
        const entries = readJsonArray(files['favorite-items.json'])
          .map((raw) => sanitizeFavoriteEntry(raw))
          .filter((entry): entry is FavoriteEntry => !!entry && keySet.has(entry.key));
        setFavoriteEntries(entries);
      } else {
        setFavoriteEntries(activeFavoriteEntries.value.filter((entry) => keySet.has(entry.key)));
      }
      result.favorites = true;
    }
    if (files['history.json']) {
      const list = readJsonArray(files['history.json'])
        .filter(
          (entry): entry is HistoryEntry =>
            !!entry && typeof entry === 'object' && typeof (entry as HistoryEntry).key === 'string',
        )
        .slice(0, 100);
      history.value = list;
      try {
        localStorage.setItem(profileStorageKey('asp4.history.v1'), JSON.stringify(list));
        localStorage.removeItem(profileStorageKey('asp4.watch.tombstones.v1'));
      } catch {
        /* quota — the in-memory signal is still updated */
      }
      result.history = true;
    }
    if (files['series-progress.json']) {
      const spList = sanitizeSeriesProgressList(readJsonArray(files['series-progress.json']));
      seriesProgress.value = spList;
      try {
        localStorage.setItem(profileStorageKey('asp4.seriesProgress.v1'), JSON.stringify(spList));
      } catch {
        /* quota — the in-memory signal is still updated */
      }
    } else if (files['history.json']) {
      seriesProgress.value = [];
      try {
        localStorage.setItem(profileStorageKey('asp4.seriesProgress.v1'), '[]');
      } catch {
        /* quota — the in-memory signal is still updated */
      }
    }
    if (files['series-skip-ranges.json']) {
      try {
        const parsed = JSON.parse(strFromU8(files['series-skip-ranges.json'])) as SeriesSkipPrefMap;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          importProfileSkipRanges(parsed, {});
        }
      } catch {
        /* ignore broken skip-ranges entry */
      }
    }
    if (files['series-tracks.json']) {
      try {
        const parsed = JSON.parse(strFromU8(files['series-tracks.json'])) as SeriesTrackPrefMap;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          importProfileTrackPrefs(parsed);
        }
      } catch {
        /* ignore broken tracks entry */
      }
    }
  }
  if (result.favorites || result.history) markSyncDirty();

  // 5. Modules: built-ins are skipped, the rest installed via installModuleRecord.
  const moduleNames = Object.keys(files)
    .filter((name) => name.startsWith('modules/') && name.endsWith('.json'))
    .sort();
  if (moduleNames.length) {
    const hostDeps: HostApiDeps = deps || createHostDeps();
    for (const name of moduleNames) {
      const fallbackId = name.slice('modules/'.length, -'.json'.length);
      let record: ModuleRecord | null = null;
      try {
        record = JSON.parse(strFromU8(files[name])) as ModuleRecord;
      } catch {
        /* broken entry */
      }
      if (!record || typeof record !== 'object' || !record.manifest || typeof record.id !== 'string') {
        result.modules.push({ id: fallbackId, name: fallbackId, ok: false, error: t('data.backupBrokenModule') });
        continue;
      }
      if (record.builtin) {
        result.modules.push({ id: record.id, name: moduleName(record), ok: false, skipped: true });
        continue;
      }
      let applied: InstallResult;
      try {
        applied = await installModuleRecord(record, hostDeps);
      } catch (error) {
        applied = { ok: false, error: error instanceof Error ? error.message : t('data.backupInstallFailed') };
      }
      result.modules.push({
        id: record.id,
        name: moduleName(record),
        ok: applied.ok,
        error: applied.ok ? undefined : applied.error,
      });
    }
  }

  const installed = result.modules.filter((entry) => entry.ok).length;
  const failed = result.modules.filter((entry) => !entry.ok && !entry.skipped).length;
  toast(
    failed ? t('backup.restoredPartial', { modules: installed, failed }) : t('backup.restored', { modules: installed }),
    failed ? 'info' : 'success',
    3500,
  );
  return result;
}

/* ── binary helpers (phone service / E2E hooks) ──────────────────────────── */

/** Chunked btoa moved to core/utils: 32 KB chunks survive files ≳ 64 KB.
 *  Re-exported so existing importers (BackupPanel, main.tsx) keep working. */
export { base64ToBytes, bytesToBase64 };
