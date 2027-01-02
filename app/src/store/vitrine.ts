/**
 * Per-profile Home showcase ("витрина") configuration: visible rows and order.
 * Stored under the active profile namespace via profileStorageKey().
 */
import { t } from '../core/i18n';
import { activeProfileId, profileStorageKey } from './profiles';
import { markSyncDirty } from '../data/sync-dirty';

export const HOME_CATEGORIES_KEY = 'asp4.homeCategories.v1';
export const HOME_ROW_ORDER_KEY = 'asp4.homeRowOrder.v1';
export const HOME_VIEW_KEY = 'asp4.homeView';

export const LOCAL_ROW_IDS = ['local:favorites', 'local:watched'] as const;

export const DEFAULT_ROW_ORDER = [
  'movies',
  'series',
  'series_ru',
  'series_int',
  'cartoons',
  'anime',
  'tvshows',
  'humor',
  'top_rated',
  'watching',
  'uhd',
  ...LOCAL_ROW_IDS,
] as const;

export interface CustomHomeCategory {
  id: string;
  label: string;
  query?: string;
  kind?: 'movie' | 'series';
  ru?: boolean;
}

export const PRESET_CATEGORIES: (CustomHomeCategory & { labelKey: string })[] = [
  { id: 'preset:movies_ru', label: '', labelKey: 'home.preset.movies_ru', kind: 'movie', ru: true },
  { id: 'preset:movies_int', label: '', labelKey: 'home.preset.movies_int', kind: 'movie', ru: false },
  { id: 'preset:scifi', label: '', labelKey: 'home.preset.scifi', query: 'фантаст|фэнтези' },
  { id: 'preset:action', label: '', labelKey: 'home.preset.action', query: 'боевик|триллер' },
  { id: 'preset:comedy', label: '', labelKey: 'home.preset.comedy', query: 'комед' },
  { id: 'preset:drama', label: '', labelKey: 'home.preset.drama', query: 'драм|мелодрам' },
  { id: 'preset:crime', label: '', labelKey: 'home.preset.crime', query: 'детектив|криминал' },
  { id: 'preset:horror', label: '', labelKey: 'home.preset.horror', query: 'ужас' },
  { id: 'preset:family', label: '', labelKey: 'home.preset.family', query: 'мульт|семейн|анимац' },
];
const PRESET_MAP = new Map(PRESET_CATEGORIES.map((c) => [c.id, c]));

const ROW_LABEL_KEYS: Record<string, string> = {
  'local:watched': 'home.row.watched',
  'local:favorites': 'home.row.favorites',
  movies: 'home.row.movies',
  series: 'home.row.series',
  series_ru: 'home.row.series_ru',
  series_int: 'home.row.series_int',
  cartoons: 'home.row.cartoons',
  anime: 'home.row.anime',
  tvshows: 'home.row.tvshows',
  humor: 'home.row.humor',
  top_rated: 'home.row.top_rated',
  watching: 'home.row.watching',
  uhd: 'home.row.uhd',
};

export interface HomeCategoriesConfig {
  order: string[];
  hidden: string[];
  custom: CustomHomeCategory[];
  updatedAt?: number;
}

export function categoryLabel(cat: CustomHomeCategory & { labelKey?: string }): string {
  return cat.labelKey ? t(cat.labelKey) : cat.label;
}

export function rowLabel(id: string, fallback?: string): string {
  const key = ROW_LABEL_KEYS[id];
  if (key) return t(key);
  return fallback || id;
}

export function defaultCategoriesConfig(): HomeCategoriesConfig {
  return { order: [...DEFAULT_ROW_ORDER], hidden: [], custom: [] };
}

export function readCategoriesConfig(profileId?: string): HomeCategoriesConfig {
  const pid = profileId || activeProfileId.value;
  try {
    const raw = localStorage.getItem(profileStorageKey(HOME_CATEGORIES_KEY, pid));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<HomeCategoriesConfig>;
      const custom: CustomHomeCategory[] = Array.isArray(parsed.custom)
        ? parsed.custom.filter(
            (c): c is CustomHomeCategory =>
              Boolean(c && typeof c.id === 'string' && typeof c.label === 'string' && c.label.trim()),
          )
        : [];
      const customIds = new Set(custom.map((c) => c.id));
      const builtinIds = new Set<string>(DEFAULT_ROW_ORDER);
      const hidden = Array.isArray(parsed.hidden)
        ? parsed.hidden.filter((id): id is string => typeof id === 'string' && builtinIds.has(id))
        : [];
      const hiddenSet = new Set(hidden);
      const order: string[] = [];
      if (Array.isArray(parsed.order)) {
        for (const id of parsed.order) {
          if (typeof id !== 'string' || order.includes(id)) continue;
          if (hiddenSet.has(id)) continue;
          if (builtinIds.has(id) || PRESET_MAP.has(id) || customIds.has(id)) order.push(id);
        }
      }
      for (const id of DEFAULT_ROW_ORDER) {
        if (!hiddenSet.has(id) && !order.includes(id)) {
          const isLocal = (LOCAL_ROW_IDS as readonly string[]).includes(id);
          if (isLocal) order.push(id);
          else {
            const firstLocalIdx = order.findIndex((x) => (LOCAL_ROW_IDS as readonly string[]).includes(x));
            if (firstLocalIdx >= 0) order.splice(firstLocalIdx, 0, id);
            else order.push(id);
          }
        }
      }
      if (!(parsed as { v?: number }).v) {
        const rest = order.filter((id) => !(LOCAL_ROW_IDS as readonly string[]).includes(id));
        const locals = LOCAL_ROW_IDS.filter((id) => order.includes(id));
        order.splice(0, order.length, ...rest, ...locals);
      }
      return {
        order,
        hidden,
        custom,
        ...(typeof parsed.updatedAt === 'number' ? { updatedAt: parsed.updatedAt } : {}),
      };
    }
  } catch {
    /* ignore */
  }
  try {
    const legacy = localStorage.getItem(profileStorageKey(HOME_ROW_ORDER_KEY, pid));
    if (legacy) {
      const parsedLegacy = JSON.parse(legacy);
      const builtinIds = new Set<string>(DEFAULT_ROW_ORDER);
      const order: string[] = [];
      if (Array.isArray(parsedLegacy)) {
        for (const id of parsedLegacy) {
          if (typeof id === 'string' && builtinIds.has(id) && !order.includes(id)) order.push(id);
        }
      }
      for (const id of DEFAULT_ROW_ORDER) {
        if (!order.includes(id)) order.push(id);
      }
      const rest = order.filter((id) => !(LOCAL_ROW_IDS as readonly string[]).includes(id));
      return { order: [...rest, ...LOCAL_ROW_IDS], hidden: [], custom: [] };
    }
  } catch {
    /* ignore */
  }
  return defaultCategoriesConfig();
}

export function writeCategoriesConfig(cfg: HomeCategoriesConfig, profileId?: string, options?: { markDirty?: boolean; notify?: boolean }): void {
  const pid = profileId || activeProfileId.value;
  const updatedAt = typeof cfg.updatedAt === 'number' && Number.isFinite(cfg.updatedAt) ? cfg.updatedAt : Date.now();
  try {
    localStorage.setItem(
      profileStorageKey(HOME_CATEGORIES_KEY, pid),
      JSON.stringify({ ...cfg, v: 2, updatedAt }),
    );
  } catch {
    /* ignore */
  }
  if (options?.markDirty !== false) markSyncDirty();
  if (options?.notify !== false && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('asp4-vitrine-changed'));
  }
}

export function readViewMode(profileId?: string): 'grid' | 'list' {
  const pid = profileId || activeProfileId.value;
  try {
    return localStorage.getItem(profileStorageKey(HOME_VIEW_KEY, pid)) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export function writeViewMode(
  mode: 'grid' | 'list',
  profileId?: string,
  options?: { markDirty?: boolean },
): void {
  const pid = profileId || activeProfileId.value;
  try {
    localStorage.setItem(profileStorageKey(HOME_VIEW_KEY, pid), mode);
  } catch {
    /* ignore */
  }
  if (options?.markDirty !== false) {
    writeCategoriesConfig({ ...readCategoriesConfig(pid), updatedAt: Date.now() }, pid, {
      markDirty: true,
      notify: false,
    });
  }
}

export interface VitrineRow {
  id: string;
  label: string;
  visible: boolean;
  custom: boolean;
}

/** All rows known for the profile in display order: active order first, then hidden ones. */
export function listVitrineRows(profileId?: string): VitrineRow[] {
  const cfg = readCategoriesConfig(profileId);
  const customById = new Map(cfg.custom.map((c) => [c.id, c]));
  const active = new Set(cfg.order);
  const rows: VitrineRow[] = [];
  const add = (id: string): void => {
    const preset = PRESET_MAP.get(id);
    const custom = customById.get(id);
    const label = preset ? categoryLabel(preset) : custom ? custom.label : rowLabel(id);
    rows.push({ id, label, visible: active.has(id), custom: Boolean(custom) });
  };
  for (const id of cfg.order) add(id);
  for (const id of DEFAULT_ROW_ORDER) {
    if (!active.has(id)) add(id);
  }
  for (const p of PRESET_CATEGORIES) {
    if (!active.has(p.id)) add(p.id);
  }
  for (const c of cfg.custom) {
    if (!active.has(c.id)) add(c.id);
  }
  return rows;
}

/** Toggles row visibility and returns the updated config. */
export function setVitrineRowVisible(id: string, visible: boolean, profileId?: string): HomeCategoriesConfig {
  const prev = readCategoriesConfig(profileId);
  const isBuiltin = (DEFAULT_ROW_ORDER as readonly string[]).includes(id);
  let next: HomeCategoriesConfig;
  if (visible) {
    let order = prev.order;
    if (!order.includes(id)) {
      const defIdx = (DEFAULT_ROW_ORDER as readonly string[]).indexOf(id);
      if (defIdx >= 0) {
        let insertAt = order.length;
        for (let i = defIdx + 1; i < DEFAULT_ROW_ORDER.length; i++) {
          const laterIdx = order.indexOf(DEFAULT_ROW_ORDER[i]);
          if (laterIdx >= 0) {
            insertAt = laterIdx;
            break;
          }
        }
        order = [...order.slice(0, insertAt), id, ...order.slice(insertAt)];
      } else {
        const firstLocal = order.findIndex((x) => (LOCAL_ROW_IDS as readonly string[]).includes(x));
        const insertAt = firstLocal >= 0 ? firstLocal : order.length;
        order = [...order.slice(0, insertAt), id, ...order.slice(insertAt)];
      }
    }
    next = {
      ...prev,
      order,
      hidden: prev.hidden.filter((x) => x !== id),
      updatedAt: Date.now(),
    };
  } else {
    next = {
      ...prev,
      order: prev.order.filter((x) => x !== id),
      hidden: isBuiltin && !prev.hidden.includes(id) ? [...prev.hidden, id] : prev.hidden,
      // Custom rows stay in `custom` so they can be re-enabled from the account editor.
      custom: prev.custom,
      updatedAt: Date.now(),
    };
  }
  writeCategoriesConfig(next, profileId);
  return next;
}

/** Moves a row inside the visible order (delta -1/+1). */
export function moveVitrineRow(id: string, delta: -1 | 1, profileId?: string): HomeCategoriesConfig {
  const prev = readCategoriesConfig(profileId);
  const idx = prev.order.indexOf(id);
  const nextIdx = idx + delta;
  if (idx < 0 || nextIdx < 0 || nextIdx >= prev.order.length) return prev;
  const order = prev.order.slice();
  const [moved] = order.splice(idx, 1);
  order.splice(nextIdx, 0, moved);
  const next = { ...prev, order, updatedAt: Date.now() };
  writeCategoriesConfig(next, profileId);
  return next;
}
