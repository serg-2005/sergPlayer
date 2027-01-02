import type { MediaItem, PlaybackListContext } from '../data/models';
import { markSyncDirty } from '../data/sync-dirty';
import type { PlayerTrack } from './player-state';

import { profileStorageKey } from '../store/profiles';

export const SERIES_TRACK_PREFS_KEY = 'asp4.seriesTracks.v1';
export const SERIES_TRACK_PREFS_MAX_ENTRIES = 60;

export interface SavedAudioPref {
  index: number;
  name?: string;
  lang?: string;
}

export interface SavedSubtitlePref {
  off: boolean;
  index?: number;
  name?: string;
  lang?: string;
}

export interface SeriesTrackPref {
  audio?: SavedAudioPref;
  subtitle?: SavedSubtitlePref;
  updatedAt: number;
}

export type SeriesTrackPrefMap = Record<string, SeriesTrackPref>;

const GENERIC_TRACK_NAME_RE = /^(?:track|дорожка|audio|sub|subtitle|und|unk|unknown)\s*\d*$/i;

function normalizeText(value?: string): string {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Strips leading "1. " / "2. " numbering added by nativeAudioTracks(), trims and lowercases. */
export function stripTrackPrefix(name?: string): string {
  return normalizeText(String(name || '').replace(/^\s*\d+\s*\.\s*/, ''));
}

export function isGenericTrackName(name: string): boolean {
  const norm = normalizeText(name);
  return !norm || GENERIC_TRACK_NAME_RE.test(norm);
}

export function buildSeriesTrackKey(opts: {
  live: boolean;
  seriesContext?: PlaybackListContext | null;
  sourceId?: string;
  queueLength: number;
  item?: MediaItem | null;
}): string | null {
  if (opts.live) return null;
  const ctx = opts.seriesContext;
  if (ctx?.cardId) return `card:${ctx.cardId}`;
  if (ctx?.kpId) return `kp:${ctx.kpId}`;
  const seriesTitle = normalizeText(ctx?.seriesTitle);
  if (seriesTitle) return `title:${seriesTitle}`;
  if (opts.queueLength > 1) {
    if (ctx?.pageUrl) return `url:${ctx.pageUrl}`;
    const pageTitle = normalizeText(ctx?.pageTitle);
    if (pageTitle) return `ptitle:${pageTitle}`;
    const group = normalizeText(opts.item?.group);
    if (opts.sourceId && group) return `q:${opts.sourceId}:${group}`;
  }
  return null;
}

function matchByLang(tracks: PlayerTrack[], lang: string | undefined, preferredIndex?: number): number | null {
  const target = normalizeText(lang);
  if (!target) return null;
  const matches: number[] = [];
  for (let i = 0; i < tracks.length; i++) {
    if (normalizeText(tracks[i].lang) === target) matches.push(i);
  }
  if (!matches.length) return null;
  if (preferredIndex != null && matches.includes(preferredIndex)) return preferredIndex;
  return matches[0];
}

export function matchAudioTrackIndex(tracks: PlayerTrack[], pref?: SavedAudioPref): number | null {
  if (!pref || tracks.length <= 1) return null;
  const wantedName = stripTrackPrefix(pref.name);
  if (wantedName && !isGenericTrackName(wantedName)) {
    const byName = tracks.findIndex((track) => stripTrackPrefix(track.name) === wantedName);
    if (byName >= 0) return byName;
  }
  const byLang = matchByLang(tracks, pref.lang, pref.index);
  if (byLang != null) return byLang;
  if (pref.index >= 0 && pref.index < tracks.length) return pref.index;
  return null;
}

export function matchSubtitleTrackIndex(tracks: PlayerTrack[], pref?: SavedSubtitlePref): number | null {
  if (!pref) return null;
  if (pref.off) return -1;
  if (!tracks.length) return null;
  const wantedName = stripTrackPrefix(pref.name);
  if (wantedName && !isGenericTrackName(wantedName)) {
    const byName = tracks.findIndex((track) => stripTrackPrefix(track.name) === wantedName);
    if (byName >= 0) return byName;
  }
  const byLang = matchByLang(tracks, pref.lang, pref.index);
  if (byLang != null) return byLang;
  if (pref.index != null && pref.index >= 0 && pref.index < tracks.length) return pref.index;
  return null;
}

function readPrefMap(profileId?: string): SeriesTrackPrefMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(profileStorageKey(SERIES_TRACK_PREFS_KEY, profileId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as SeriesTrackPrefMap) : {};
  } catch {
    return {};
  }
}

function writePrefMap(map: SeriesTrackPrefMap, profileId?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(profileStorageKey(SERIES_TRACK_PREFS_KEY, profileId), JSON.stringify(map));
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
}

export function exportProfileTrackPrefs(profileId?: string): SeriesTrackPrefMap {
  return readPrefMap(profileId);
}

export function importProfileTrackPrefs(map: SeriesTrackPrefMap, profileId?: string): void {
  const clean: SeriesTrackPrefMap = {};
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    for (const [k, v] of Object.entries(map)) {
      if (!v || typeof v !== 'object') continue;
      clean[k] = {
        ...v,
        updatedAt: typeof v.updatedAt === 'number' && Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now(),
      };
    }
  }
  writePrefMap(clean, profileId);
}

export function loadSeriesTrackPref(key: string): SeriesTrackPref | null {
  if (!key) return null;
  const map = readPrefMap();
  const entry = map[key];
  return entry && typeof entry === 'object' ? entry : null;
}

export function saveSeriesTrackPref(
  key: string,
  patch: { audio?: SavedAudioPref; subtitle?: SavedSubtitlePref },
): void {
  markSyncDirty();
  if (!key) return;
  const map = readPrefMap();
  const prev = map[key];
  map[key] = {
    ...(prev && typeof prev === 'object' ? prev : {}),
    ...patch,
    updatedAt: Date.now(),
  };
  const keys = Object.keys(map);
  if (keys.length > SERIES_TRACK_PREFS_MAX_ENTRIES) {
    keys.sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0));
    const excess = keys.length - SERIES_TRACK_PREFS_MAX_ENTRIES;
    for (let i = 0; i < excess; i++) {
      delete map[keys[i]];
    }
  }
  writePrefMap(map);
}
