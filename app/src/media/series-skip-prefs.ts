import type { MediaItem, PlaybackListContext } from '../data/models';
import { markSyncDirty } from '../data/sync-dirty';
import { profileStorageKey } from '../store/profiles';
import { buildSeriesTrackKey } from './series-track-prefs';

export const SERIES_SKIP_PREFS_KEY = 'asp4.seriesSkipRanges.v1';
export const SERIES_SKIP_TOMBSTONES_KEY = 'asp4.seriesSkipRanges.tombstones.v1';
export const SERIES_SKIP_PREFS_MAX_ENTRIES = 300;
export const MANUAL_SKIP_MIN_SEC = 5;
export const MANUAL_SKIP_MAX_SEC = 300;

export interface ManualSkipRange {
  startSec: number;
  endSec: number;
}

export interface ManualSeriesSkipRanges {
  intro?: ManualSkipRange;
  preview?: ManualSkipRange;
}

export interface StoredSeriesSkipEntry extends ManualSeriesSkipRanges {
  updatedAt: number;
}

export type SeriesSkipPrefMap = Record<string, StoredSeriesSkipEntry>;

const IMDB_ID_RE = /^tt\d{5,}$/i;
const EP_SUFFIX_SE_RE = /[\s._([\-]*(?:s\d{1,3}\s*[._x-]?\s*e\d{1,4}|\d{1,2}x\d{1,4}).*$/i;
const EP_SUFFIX_RU_RE = /[\s._([\-]*(?:\d{1,3}\s*сез(?:он)?[^\d]{0,12}\d{1,4}\s*сер|\d{1,4}\s*(?:серия|сер\.?|ep|episode)\b|(?:ep|episode)\s*\.?\s*\d{1,4}\b).*$/i;
const FILE_EXT_RE = /\.(?:mkv|mp4|avi|mov|wmv|ts|m2ts|webm|flv|mpg|mpeg)$/i;
const YEAR_TAIL_RE = /[\s._([\-]+(?:19[5-9]\d|20[0-3]\d)(?:\D.*)?$/;

function normalizeKeyText(value?: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function isValidManualSkipRange(range?: ManualSkipRange | null): range is ManualSkipRange {
  if (!range || typeof range.startSec !== 'number' || typeof range.endSec !== 'number') return false;
  if (!Number.isFinite(range.startSec) || !Number.isFinite(range.endSec)) return false;
  if (range.startSec < 0 || range.endSec <= range.startSec) return false;
  const len = range.endSec - range.startSec;
  return len >= MANUAL_SKIP_MIN_SEC && len <= MANUAL_SKIP_MAX_SEC;
}

export function stripEpisodeSuffix(raw?: string): string {
  let text = String(raw || '').trim();
  if (!text) return '';
  text = text.replace(FILE_EXT_RE, '');
  text = text.replace(/\[[^\]]*\]/g, ' ');
  text = text.replace(EP_SUFFIX_SE_RE, '');
  text = text.replace(EP_SUFFIX_RU_RE, '');
  text = text.replace(/[._]+/g, ' ');
  text = text.replace(/\([^)]*\)/g, ' ');
  text = text.replace(YEAR_TAIL_RE, '');
  text = text.replace(/[-–—:|]+$/g, '');
  return normalizeKeyText(text);
}

/**
 * Resolves a stable per-series key shared across all episodes and releases:
 *  1) `imdb:<tt...>` when IMDb ID is known
 *  2) `buildSeriesTrackKey(...)` (cardId / kpId / seriesTitle / queue context)
 *  3) normalized title stripped of episode suffix
 */
export function buildSeriesSkipKey(opts: {
  live: boolean;
  imdbId?: string;
  seriesContext?: PlaybackListContext | null;
  sourceId?: string;
  queueLength: number;
  item?: MediaItem | null;
}): string | null {
  if (opts.live || opts.item?.noHistory) return null;
  const imdb = String(opts.imdbId || opts.seriesContext?.imdbId || '').trim().toLowerCase();
  if (IMDB_ID_RE.test(imdb)) return `imdb:${imdb}`;

  const trackKey = buildSeriesTrackKey({
    live: opts.live,
    seriesContext: opts.seriesContext,
    sourceId: opts.sourceId,
    queueLength: opts.queueLength,
    item: opts.item,
  });
  if (trackKey) return trackKey;

  const fallback = stripEpisodeSuffix(
    opts.seriesContext?.seriesTitle || opts.item?.group || opts.item?.name,
  );
  return fallback.length >= 2 ? `name:${fallback}` : null;
}

/** Formats seconds into `MM:SS` (or `H:MM:SS` when >= 1 hour). */
export function formatSecMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number): string => (n < 10 ? `0${n}` : String(n));
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Parses manual time input into seconds.
 * Accepts `MM:SS`, `H:MM:SS`, or plain integer/decimal seconds (`"90"`).
 */
export function parseTimeInputToSec(raw: string): number | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  if (/^\d+(?:[.,]\d+)?$/.test(text)) {
    const val = Number(text.replace(',', '.'));
    return Number.isFinite(val) && val >= 0 ? Math.floor(val) : null;
  }
  const parts = text.split(':');
  if (parts.length === 2) {
    if (!/^\d{1,3}$/.test(parts[0]) || !/^\d{1,2}$/.test(parts[1])) return null;
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if (s >= 60) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    if (!/^\d{1,2}$/.test(parts[0]) || !/^\d{1,2}$/.test(parts[1]) || !/^\d{1,2}$/.test(parts[2])) return null;
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

function readSkipPrefMap(profileId?: string): SeriesSkipPrefMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(profileStorageKey(SERIES_SKIP_PREFS_KEY, profileId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as SeriesSkipPrefMap) : {};
  } catch {
    return {};
  }
}

function writeSkipPrefMap(map: SeriesSkipPrefMap, profileId?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(profileStorageKey(SERIES_SKIP_PREFS_KEY, profileId), JSON.stringify(map));
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
}

function readSkipTombstones(profileId?: string): Record<string, number> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(profileStorageKey(SERIES_SKIP_TOMBSTONES_KEY, profileId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeSkipTombstones(map: Record<string, number>, profileId?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(profileStorageKey(SERIES_SKIP_TOMBSTONES_KEY, profileId), JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function exportProfileSkipRanges(profileId?: string): {
  entries: SeriesSkipPrefMap;
  tombstones: Record<string, number>;
} {
  return {
    entries: readSkipPrefMap(profileId),
    tombstones: readSkipTombstones(profileId),
  };
}

export function importProfileSkipRanges(
  entries: SeriesSkipPrefMap,
  tombstones: Record<string, number> = {},
  profileId?: string,
): void {
  const clean: SeriesSkipPrefMap = {};
  if (entries && typeof entries === 'object' && !Array.isArray(entries)) {
    for (const [key, val] of Object.entries(entries)) {
      if (!val || typeof val !== 'object') continue;
      const item: StoredSeriesSkipEntry = {
        updatedAt: typeof val.updatedAt === 'number' && Number.isFinite(val.updatedAt) ? val.updatedAt : Date.now(),
      };
      if (isValidManualSkipRange(val.intro)) {
        item.intro = { startSec: Math.round(val.intro.startSec), endSec: Math.round(val.intro.endSec) };
      }
      if (isValidManualSkipRange(val.preview)) {
        item.preview = { startSec: Math.round(val.preview.startSec), endSec: Math.round(val.preview.endSec) };
      }
      if (item.intro || item.preview) clean[key] = item;
    }
  }
  const cleanTombs: Record<string, number> = {};
  for (const [k, v] of Object.entries(tombstones || {})) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) cleanTombs[k] = v;
  }
  writeSkipPrefMap(clean, profileId);
  writeSkipTombstones(cleanTombs, profileId);
}

export function loadManualSkipRanges(seriesKey: string | null | undefined): ManualSeriesSkipRanges {
  if (!seriesKey) return {};
  const map = readSkipPrefMap();
  const entry = map[seriesKey];
  if (!entry || typeof entry !== 'object') return {};
  const out: ManualSeriesSkipRanges = {};
  if (isValidManualSkipRange(entry.intro)) {
    out.intro = { startSec: Math.round(entry.intro.startSec), endSec: Math.round(entry.intro.endSec) };
  }
  if (isValidManualSkipRange(entry.preview)) {
    out.preview = { startSec: Math.round(entry.preview.startSec), endSec: Math.round(entry.preview.endSec) };
  }
  return out;
}

export function saveManualSkipRanges(seriesKey: string | null | undefined, ranges: ManualSeriesSkipRanges): void {
  markSyncDirty();
  if (!seriesKey) return;
  const map = readSkipPrefMap();
  const tombs = readSkipTombstones();
  const prev = map[seriesKey];
  const nextIntro = 'intro' in ranges ? (isValidManualSkipRange(ranges.intro) ? { startSec: Math.round(ranges.intro.startSec), endSec: Math.round(ranges.intro.endSec) } : undefined) : prev?.intro;
  const nextPreview = 'preview' in ranges ? (isValidManualSkipRange(ranges.preview) ? { startSec: Math.round(ranges.preview.startSec), endSec: Math.round(ranges.preview.endSec) } : undefined) : prev?.preview;
  const now = Date.now();

  if (!nextIntro && !nextPreview) {
    delete map[seriesKey];
    tombs[seriesKey] = now;
    writeSkipPrefMap(map);
    writeSkipTombstones(tombs);
    return;
  }

  if (seriesKey in tombs) {
    delete tombs[seriesKey];
    writeSkipTombstones(tombs);
  }
  const entry: StoredSeriesSkipEntry = { updatedAt: now };
  if (nextIntro) entry.intro = nextIntro;
  if (nextPreview) entry.preview = nextPreview;
  map[seriesKey] = entry;

  const keys = Object.keys(map);
  if (keys.length > SERIES_SKIP_PREFS_MAX_ENTRIES) {
    keys.sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0));
    const excess = keys.length - SERIES_SKIP_PREFS_MAX_ENTRIES;
    for (let i = 0; i < excess; i++) {
      delete map[keys[i]];
    }
  }
  writeSkipPrefMap(map);
}

export function clearManualSkipRange(seriesKey: string | null | undefined, kind: 'intro' | 'preview'): void {
  if (!seriesKey) return;
  const map = readSkipPrefMap();
  const prev = map[seriesKey];
  if (!prev) return;
  const next: ManualSeriesSkipRanges = {
    intro: kind === 'intro' ? undefined : prev.intro,
    preview: kind === 'preview' ? undefined : prev.preview,
  };
  saveManualSkipRanges(seriesKey, next);
}
