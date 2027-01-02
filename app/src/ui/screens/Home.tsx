import type { JSX } from 'preact';
import { signal } from '@preact/signals';
import { memo } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  Folder,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-preact';
import type { MediaItem } from '../../data/models';
import { fetchText } from '../../data/fetch';
import { fetchProxiedText } from '../../core/phone-service';
import { LOW_QUALITY_RE, pickLowQualityTag, stripLowQualityFromBadge } from '../../core/text-patterns';
import { moduleRecords } from '../../modules/registry';
import { moduleSettingValue, moduleSettingsVersion } from '../../modules/host-api';
import { sources, getSource } from '../../store/sources';
import { hasDialog, openDialog, toast } from '../../store/ui';
import { player } from '../../media/player-state';
import { activeProfile, onProfileSwitch } from '../../store/profiles';
import { hasAdultPin } from '../../store/security';
import { requireAdultPin } from '../components/Dialogs';
import {
  isAllowedForKidsCatalogItem,
  isAllowedForKidsItem,
  isAllowedForKidsMeta,
  isAllowedForKidsRow,
  isKidsProfileActive,
} from '../../core/kids-filter';
import {
  DEFAULT_ROW_ORDER,
  PRESET_CATEGORIES,
  categoryLabel,
  defaultCategoriesConfig,
  readCategoriesConfig,
  readViewMode,
  rowLabel,
  writeCategoriesConfig as writeStoredCategoriesConfig,
  writeViewMode as writeStoredViewMode,
  type CustomHomeCategory,
  type HomeCategoriesConfig,
} from '../../store/vitrine';
import { markSyncDirty } from '../../data/sync-dirty';
import { beginBusy, endBusy } from '../../store/busy';
import {
  activeFavoriteEntries,
  favoriteItemIdSet,
  favoriteKey,
  favoriteNameKey,
  favoriteNameSet,
  favoriteSet,
  toggleFavorite,
} from '../../store/favorites';
import {
  normalizeSeriesKey,
  syncSeriesCatalogUpdates,
  watchedShowcaseEntries,
  type WatchedShowcaseItem,
} from '../../store/history';
import { parserForUrl } from '../../modules/registry';
import { modulePage } from '../../core/module-pages';
import { extractInfoHash, isLocalEphemeralStreamUrl } from '../../core/watch-identity';
import { portalViewKey, rememberPortalView } from './portal-memory';
import { playSingle } from '../navigation';
import { navigate, resetRoute } from '../../core/router';
import { focusElement, focusFirst, focusedElement, isHoverFocusing, recoverFocusInScope, setActiveScope } from '../../core/focus';
import { pushKeyHandler } from '../../core/input';
import { lang, t } from '../../core/i18n';
import { settings } from '../../core/settings';
import { EmptyState, ListRow, Spinner, Tile } from '../components/common';

const HOME_TILE_SCALE_KEY = 'asp4.homeTileScale';
const HOME_FONT_SCALE_KEY = 'asp4.homeFontScale';
const HOME_CACHE_KEY = 'asp4.homeCatalogCache.v1';
const CACHE_TTL_MS = 5 * 60 * 1000;
const AUTO_REFRESH_MS = 60 * 60 * 1000;
const VERTICAL_REPEAT_CADENCE_MS = 220;
const VERTICAL_REPEAT_INSTANT_MS = 120;
const VERTICAL_TAP_GUARD_MS = 0;

const TVSHOW_RE = /ток-?шоу|реалити|телешоу|тв-?шоу|передач|talk.?show|reality|game.?show/i;
const DOC_EXCLUDE_RE = /(?:^|[^a-zа-яё0-9])(?:док\.?(?=$|[^a-zа-яё0-9])|документальн|documentary|научпоп|военная\s+при[её]мка|код\s+доступа|следствие\s+вели|загадки\s+века|тайны\s+мира|история\s+оружия|bbc\s*:|national\s+geographic|nat\s*geo|discovery\s*:)/i;
const HUMOR_RE = /(?:^|[^a-zа-яё0-9])(?:юмор|stand\s*up|стендап|квн)(?=$|[^a-zа-яё0-9])|уральские\s+пельмени|камеди\s+клаб|comedy\s+club|женский\s+стендап|импровизаторы|однажды\s+в\s+россии|прожарка|что\s+было\s+дальше/i;

export interface CatalogItem {
  id: string;
  kind: 'movie' | 'series' | 'cartoon' | 'anime' | 'tvshow' | 'humor';
  ru?: boolean;
  title: string;
  origTitle?: string;
  year?: string;
  badge?: string;
  quality?: string;
  poster?: string;
  description?: string;
  ratingKp?: number;
  ratingImdb?: number;
  country?: string;
  genres?: string;
  duration?: number;
  age?: number;
  actors?: string[];
  actorProfiles?: { name: string; photo?: string; slug?: string; id?: string }[];
  directors?: string[];
  translation?: string;
  kpId?: string;
  imdbId?: string;
  lastSeason?: number;
  lastEpisode?: number;
  totalEpisodes?: number;
  bumpedAt?: number;
  sc?: string[];
  k?: string;
  /** Local showcase row extensions (`local:watched`, `local:favorites`). */
  localProgress?: number;
  localMark?: string;
  localBadge?: string;
  localSub?: string;
  favSourceId?: string;
  favItemId?: string;
  localOpen?: () => void;
}

interface CatalogRowFeed {
  id: string;
  label: string;
  file: string;
  total: number;
  items: CatalogItem[];
}

interface HomeCatalogPayload {
  generatedAt?: string;
  rows: CatalogRowFeed[];
}

const homeCache = new Map<string, { at: number; data: HomeCatalogPayload }>();
const topCache = new Map<string, { at: number; items: CatalogItem[] }>();

const PRESET_MAP = new Map<string, CustomHomeCategory & { labelKey: string }>(
  PRESET_CATEGORIES.map((c) => [c.id, c]),
);

function writeCategoriesConfig(cfg: HomeCategoriesConfig): void {
  writeStoredCategoriesConfig({ ...cfg, updatedAt: Date.now() }, undefined, { markDirty: true, notify: false });
}

function matchesCustomCategory(item: CatalogItem, cat: CustomHomeCategory): boolean {
  if (cat.kind && item.kind !== cat.kind) return false;
  if (typeof cat.ru === 'boolean' && Boolean(item.ru) !== cat.ru) return false;
  if (cat.query) {
    const terms = cat.query
      .split('|')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (terms.length) {
      const haystack = [
        item.title,
        item.origTitle,
        item.year,
        item.country,
        item.genres,
        ...(Array.isArray(item.actors) ? item.actors : []),
        ...(Array.isArray(item.directors) ? item.directors : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!terms.some((term) => haystack.includes(term))) return false;
    }
  }
  return true;
}

function buildCategoryPortalUrl(cat: CustomHomeCategory & { labelKey?: string }): string {
  const qs: string[] = [];
  if (cat.query) qs.push(`q=${encodeURIComponent(cat.query)}`);
  if (cat.kind) qs.push(`kind=${encodeURIComponent(cat.kind)}`);
  if (typeof cat.ru === 'boolean') qs.push(`filter=${cat.ru ? 'ru' : 'int'}`);
  qs.push(`title=${encodeURIComponent(categoryLabel(cat))}`);
  return `novinki://search?${qs.join('&')}`;
}

function writeViewMode(mode: 'grid' | 'list'): void {
  writeStoredViewMode(mode);
  markSyncDirty();
}

function readClampedScale(key: string, min: number, max: number, def = 100): number {
  try {
    const raw = Number(localStorage.getItem(key));
    if (!Number.isFinite(raw) || raw <= 0) return def;
    return Math.min(max, Math.max(min, Math.round(raw)));
  } catch {
    return def;
  }
}

function writeScale(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* ignore */
  }
}

function readPersistedHome(base: string): HomeCatalogPayload | undefined {
  if (!base) return undefined;
  try {
    const raw = localStorage.getItem(HOME_CACHE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { base?: string; data?: HomeCatalogPayload };
    if (parsed && parsed.base === base && parsed.data && Array.isArray(parsed.data.rows)) {
      return parsed.data;
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

function writePersistedHome(base: string, data: HomeCatalogPayload): void {
  try {
    localStorage.setItem(HOME_CACHE_KEY, JSON.stringify({ base, data }));
  } catch {
    /* localStorage quota full — RAM cache still holds it */
  }
}

export function computeSnappedTopRow(
  curTopRow: number,
  targetIdx: number,
  sectionTops: readonly number[],
  sectionBottoms: readonly number[],
  viewHeight: number,
): number {
  const count = sectionTops.length;
  if (count <= 0) return 0;
  const top = Math.max(0, Math.min(count - 1, Math.floor(curTopRow)));
  const idx = Math.max(0, Math.min(count - 1, Math.floor(targetIdx)));
  if (idx < top) return idx;
  if (viewHeight <= 0) return idx;
  if (idx === top || sectionBottoms[idx] - sectionTops[top] <= viewHeight) {
    return top;
  }
  for (let k = top + 1; k <= idx; k++) {
    if (sectionBottoms[idx] - sectionTops[k] <= viewHeight) {
      return k;
    }
  }
  return idx;
}

export function resolveCatalogBase(): string {
  // Re-evaluate whenever module settings change or modules install.
  void moduleSettingsVersion.value;
  const rec = moduleRecords.value.find(
    (entry) => entry.enabled && entry.manifest.settings?.some((s) => s.key === 'catalogUrl'),
  );
  const def = rec?.manifest.settings?.find((s) => s.key === 'catalogUrl');
  let url = String((rec && def ? moduleSettingValue(rec.id, def) : '') || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  if (url.endsWith('/index.json')) url = url.slice(0, -'index.json'.length);
  if (url.endsWith('/home.json')) url = url.slice(0, -'home.json'.length);
  if (!url.endsWith('/')) url += '/';
  return url;
}

const GITHUB_CATALOG_MIRROR = 'https://raw.githubusercontent.com/serg-2005/sergPlayer/catalog-mirror/';
const MIRROR_STICKY_MS = 30 * 60 * 1000;
let activeCatalogMirrorUntil = 0;
const catalogMirrorVersion = signal(0);

function isOfficialWorkersCatalog(base: string): boolean {
  return /sergplayer-catalog\.alconet\.workers\.dev/i.test(base);
}

function effectiveCatalogAssetBase(base: string): string {
  void catalogMirrorVersion.value;
  if (isOfficialWorkersCatalog(base) && Date.now() < activeCatalogMirrorUntil) {
    return GITHUB_CATALOG_MIRROR;
  }
  return base;
}

function resolveCatalogAsset(base: string, raw?: string): string | undefined {
  const val = String(raw || '').trim();
  if (!val) return undefined;
  const assetBase = effectiveCatalogAssetBase(base);
  if (/^(?:https?:|blob:|data:|file:)/i.test(val)) {
    if (assetBase === GITHUB_CATALOG_MIRROR && /^https?:\/\/sergplayer-catalog\.alconet\.workers\.dev\//i.test(val)) {
      return val.replace(/^https?:\/\/sergplayer-catalog\.alconet\.workers\.dev\//i, GITHUB_CATALOG_MIRROR);
    }
    return val;
  }
  if (!assetBase) return val;
  try {
    return new URL(val.replace(/^\/+/, ''), assetBase).href;
  } catch {
    return val;
  }
}

function formatRatingChip(item: CatalogItem): string | undefined {
  if (item.ratingKp) return t('home.kp', { score: Number(item.ratingKp).toFixed(1) });
  if (item.ratingImdb) return `IMDb ${Number(item.ratingImdb).toFixed(1)}`;
  return undefined;
}

const REF_CODEC_KEY = 'sP4#n0v1nkI!r3fK3y_2026';
const probedCatalogQuality = new Map<string, string>();

function decodeCatalogToken(token?: string): Record<string, unknown> | null {
  const raw = String(token || '').trim();
  if (!raw.startsWith('sp1.')) return null;
  const payload = raw.slice(4);
  if (!payload) return null;
  try {
    let b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4;
    if (pad > 0) b64 += '===='.slice(pad);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    const kLen = REF_CODEC_KEY.length;
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i) ^ REF_CODEC_KEY.charCodeAt(i % kLen) ^ ((i * 31 + 17) & 0xff);
    }
    const parsed = JSON.parse(new TextDecoder('utf-8').decode(out));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function inferLowQualityFromCatalogItem(item: CatalogItem): string {
  const q = String(item.quality || '');
  const refs = decodeCatalogToken(item.k);
  if (!refs) return q && LOW_QUALITY_RE.test(q) ? pickLowQualityTag(q) : '';
  const rows: { q: string; raw: string }[] = [];
  const specs: Array<[string, number, number]> = [
    ['rt', 1, 5],
    ['nnm', 1, 4],
    ['rtr', 2, 6],
    ['jr', 1, 5],
  ];
  for (const [code, qIdx, rawIdx] of specs) {
    const list = refs[code];
    if (!Array.isArray(list)) continue;
    for (const r of list) {
      if (Array.isArray(r)) rows.push({ q: String(r[qIdx] || ''), raw: String(r[rawIdx] || '') });
      else if (r && typeof r === 'object') {
        const obj = r as Record<string, unknown>;
        rows.push({ q: String(obj.quality || ''), raw: String(obj.rawTitle || '') });
      }
    }
  }
  if (!rows.length) return q && LOW_QUALITY_RE.test(q) ? pickLowQualityTag(q) : '';
  let label = '';
  for (const r of rows) {
    const combined = `${r.q} ${r.raw}`;
    if (!LOW_QUALITY_RE.test(combined)) return '';
    if (!label) label = pickLowQualityTag(combined);
  }
  return label;
}

function needsExternalQualityProbe(item: CatalogItem): boolean {
  if (item.kind !== 'movie' && !(item.kind === 'cartoon' && !/^S\d/i.test(item.badge || ''))) return false;
  if (item.quality && LOW_QUALITY_RE.test(item.quality)) return false;
  const refs = decodeCatalogToken(item.k);
  if (!refs) return false;
  for (const code of ['rt', 'nnm', 'rtr', 'jr']) {
    const list = refs[code];
    if (Array.isArray(list) && list.length > 0) return false;
  }
  return Object.keys(refs).length > 0;
}

export function toMediaItem(feedId: string, item: CatalogItem, catalogBase = ''): MediaItem {
  const rating = formatRatingChip(item);
  const ratingImdb = (item.ratingKp && item.ratingImdb)
    ? `IMDb ${Number(item.ratingImdb).toFixed(1)}`
    : undefined;
  const poster = resolveCatalogAsset(catalogBase, item.poster);
  const actorProfiles = Array.isArray(item.actorProfiles) && item.actorProfiles.length
    ? item.actorProfiles.map((a) => ({
        ...a,
        ...(a.photo ? { photo: resolveCatalogAsset(catalogBase, a.photo) } : {}),
      }))
    : undefined;
  return {
    id: `home:${feedId}:${item.id}`,
    name: item.title || t('home.untitled'),
    origTitle: item.origTitle || undefined,
    url: `novinki://item/${encodeURIComponent(feedId)}/${encodeURIComponent(item.id)}`,
    kind: 'page',
    logo: poster,
    rating,
    ratingImdb,
    quality: inferLowQualityFromCatalogItem(item) || item.quality || undefined,
    year: item.year || undefined,
    country: item.country || undefined,
    genres: item.genres || undefined,
    durationMin: item.duration ? Number(item.duration) : undefined,
    age: typeof item.age === 'number' && Number.isFinite(item.age) ? item.age : undefined,
    actors: Array.isArray(item.actors) && item.actors.length ? item.actors : undefined,
    actorProfiles,
    directors: Array.isArray(item.directors) && item.directors.length ? item.directors : undefined,
    badge: stripLowQualityFromBadge(item.badge),
    translation: item.translation || undefined,
    description: item.description || undefined,
  };
}

async function fetchCatalogFileText(base: string, file: string): Promise<string> {
  const hasMirror = isOfficialWorkersCatalog(base);
  const preferMirror = hasMirror && Date.now() < activeCatalogMirrorUntil;
  const candidates = hasMirror
    ? (preferMirror ? [GITHUB_CATALOG_MIRROR, base] : [base, GITHUB_CATALOG_MIRROR])
    : [base];

  let firstErr: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const candidateBase = candidates[i];
    const targetUrl = `${candidateBase}${file}`;
    const timeoutMs = candidates.length > 1 && i === 0 ? 5_500 : 10_000;
    try {
      const text = await fetchText(targetUrl, { timeoutMs, identity: false });
      if (candidateBase === GITHUB_CATALOG_MIRROR && hasMirror) {
        const wasActive = Date.now() < activeCatalogMirrorUntil;
        activeCatalogMirrorUntil = Date.now() + MIRROR_STICKY_MS;
        if (!wasActive) catalogMirrorVersion.value += 1;
      } else if (candidateBase === base && activeCatalogMirrorUntil > 0) {
        activeCatalogMirrorUntil = 0;
        catalogMirrorVersion.value += 1;
      }
      return text;
    } catch (err) {
      if (!firstErr) firstErr = err;
    }
  }

  for (const candidateBase of candidates) {
    try {
      const text = await fetchProxiedText(`${candidateBase}${file}`);
      if (candidateBase === GITHUB_CATALOG_MIRROR && hasMirror) {
        activeCatalogMirrorUntil = Date.now() + MIRROR_STICKY_MS;
        catalogMirrorVersion.value += 1;
      }
      return text;
    } catch {
      /* try next candidate */
    }
  }

  throw firstErr instanceof Error ? firstErr : new Error(t('home.loadFailed'));
}

async function fetchHomePayload(base: string, force = false): Promise<HomeCatalogPayload> {
  const url = `${base}home.json`;
  const cached = homeCache.get(url);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.data;
  }

  const raw = await fetchCatalogFileText(base, 'home.json');

  const parsed = JSON.parse(raw) as HomeCatalogPayload;
  if (!parsed || !Array.isArray(parsed.rows)) {
    throw new Error(t('home.badFormat'));
  }
  homeCache.set(url, { at: Date.now(), data: parsed });
  writePersistedHome(base, parsed);
  return parsed;
}

function readMemoryHome(base: string): HomeCatalogPayload | undefined {
  if (!base) return undefined;
  return homeCache.get(`${base}home.json`)?.data;
}

async function fetchTopItems(base: string, force = false): Promise<CatalogItem[]> {
  const url = `${base}top.json`;
  const cached = topCache.get(url);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.items;
  }

  const raw = await fetchCatalogFileText(base, 'top.json');

  const parsed = JSON.parse(raw) as { items?: CatalogItem[] };
  const items = Array.isArray(parsed?.items) ? parsed.items : [];
  topCache.set(url, { at: Date.now(), items });
  return items;
}

type OrderedHomeRow = CatalogRowFeed & { customDef?: CustomHomeCategory & { labelKey?: string } };

const HomeSwimlaneRow = memo(function HomeSwimlaneRow({
  row,
  rowIndex,
  catalogBase,
  tileScale,
  favKeys,
  favNames,
  favIds,
  onOpenItem,
  onOpenFeed,
}: {
  row: OrderedHomeRow;
  rowIndex: number;
  catalogBase: string;
  tileScale: number;
  favKeys: Set<string>;
  favNames: Set<string>;
  favIds: Set<string>;
  onOpenItem: (feedId: string, item: CatalogItem) => void;
  onOpenFeed: (row: OrderedHomeRow) => void;
}): JSX.Element {
  const hasMore = row.total > row.items.length;
  const totalTiles = row.items.length + (hasMore ? 1 : 0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const leftArrowRef = useRef<HTMLButtonElement | null>(null);
  const rightArrowRef = useRef<HTMLButtonElement | null>(null);
  const rafRef = useRef<number>(0);
  const metricsRef = useRef<{ clientWidth: number; scrollWidth: number }>({
    clientWidth: 1600,
    scrollWidth: 4680,
  });

  const measureRowMetrics = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    metricsRef.current = {
      clientWidth: el.clientWidth || 1600,
      scrollWidth: el.scrollWidth || totalTiles * 195,
    };
  }, [totalTiles]);

  const applyEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const { clientWidth, scrollWidth } = metricsRef.current;
    const sl = el.scrollLeft;
    const canLeft = sl > 6;
    const canRight = sl + clientWidth < scrollWidth - 6;
    leftArrowRef.current?.classList.toggle('is-active', canLeft);
    rightArrowRef.current?.classList.toggle('is-active', canRight);
  }, []);

  const scheduleUpdateEdges = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = 0;
      applyEdges();
    });
  }, [applyEdges]);

  useEffect(() => {
    measureRowMetrics();
    applyEdges();
    const onResize = () => {
      measureRowMetrics();
      scheduleUpdateEdges();
    };
    window.addEventListener('resize', onResize);
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      window.removeEventListener('resize', onResize);
    };
  }, [totalTiles, tileScale, measureRowMetrics, applyEdges, scheduleUpdateEdges]);

  const preparedItems = useMemo(
    () =>
      row.items.map((item) => {
        const media = toMediaItem(row.id, item, catalogBase);
        const chip = item.localBadge
          ? item.localBadge
          : item.badge
            ? (media.rating ? `${item.badge} · ${media.rating}` : item.badge)
            : media.rating;
        const sub = item.localSub || [item.year, item.country].filter(Boolean).join(' · ');
        const fKey = item.favSourceId && item.favItemId ? favoriteKey(item.favSourceId, item.favItemId) : '';
        const nameKey = favoriteNameKey(item.title);
        const origNameKey = favoriteNameKey(item.origTitle);
        const onClick = () => (item.localOpen ? item.localOpen() : onOpenItem(row.id, item));
        return {
          key: `${row.id}:${item.id}`,
          item,
          media,
          chip,
          sub,
          fKey,
          nameKey,
          origNameKey,
          onClick,
        };
      }),
    [row.id, row.items, catalogBase, onOpenItem],
  );

  const scrollByStep = (dir: -1 | 1): void => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(metricsRef.current.clientWidth * 0.75));
    el.scrollLeft += dir * step;
    applyEdges();
  };

  return (
    <section class="home-row-section" data-home-row-index={rowIndex}>
      <div class="home-row-head">
        <div class="home-row-title-wrap" onClick={() => onOpenFeed(row)}>
          <h2 class="home-row-title">{row.label}</h2>
          <span class="home-row-count">{row.total}</span>
        </div>
      </div>
      <div class="home-row-stage">
        <button
          ref={leftArrowRef}
          type="button"
          tabIndex={-1}
          class="home-row-arrow left"
          aria-hidden="true"
          onClick={() => scrollByStep(-1)}
        >
          <svg class="home-row-arrow-svg" viewBox="0 0 18 64" fill="none" aria-hidden="true">
            <path d="M14 4 L4 32 L14 60" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div
          ref={scrollerRef}
          class="row-scroll home-row-scroll"
          onScroll={scheduleUpdateEdges}
        >
          {preparedItems.map((entry, entryIdx) => {
            const isFav =
              row.id !== 'local:favorites' &&
              ((entry.fKey ? favKeys.has(entry.fKey) : false) ||
                (entry.item.favItemId ? favIds.has(entry.item.favItemId) : false) ||
                (entry.nameKey ? favNames.has(entry.nameKey) : false) ||
                (entry.origNameKey ? favNames.has(entry.origNameKey) : false));
            return (
              <Tile
                key={entry.key}
                item={entry.media}
                poster
                badge={entry.chip}
                mark={entry.item.localMark || entry.media.quality || entry.item.quality}
                progress={entry.item.localProgress}
                favorite={isFav}
                autofocus={rowIndex === 0 && entryIdx === 0}
                longPressOk={Boolean(entry.fKey)}
                dataItemId={entry.fKey ? `${row.id}::${entry.item.id}` : undefined}
                posterMeta={entry.sub || undefined}
                eager
                onClick={entry.onClick}
              />
            );
          })}
          {hasMore ? (
            <button
              type="button"
              class="tile home-more-tile"
              data-focusable
              onClick={() => onOpenFeed(row)}
              aria-label={`${row.label} (${row.total})`}
            >
              <span class="home-more-icon" aria-hidden="true">
                <ChevronRight size={36} />
              </span>
              <span class="home-more-title">{row.label}</span>
              <span class="home-more-count">({row.total})</span>
            </button>
          ) : null}
        </div>
        <button
          ref={rightArrowRef}
          type="button"
          tabIndex={-1}
          class={`home-row-arrow right ${totalTiles > 1 ? 'is-active' : ''}`}
          aria-hidden="true"
          onClick={() => scrollByStep(1)}
        >
          <svg class="home-row-arrow-svg" viewBox="0 0 18 64" fill="none" aria-hidden="true">
            <path d="M4 4 L14 32 L4 60" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </section>
  );
});

export const HomeScreen = memo(function HomeScreen({ active = true }: { active?: boolean } = {}): JSX.Element {
  // Initial render uses cached posters immediately; avoid re-rendering 240 tiles on route switches.
  const catalogBase = resolveCatalogBase();
  const [view, setView] = useState<'grid' | 'list'>(readViewMode);
  const [categories, setCategories] = useState<HomeCategoriesConfig>(readCategoriesConfig);
  useEffect(() => {
    const reload = (): void => {
      setCategories(readCategoriesConfig());
      setView(readViewMode());
    };
    const off = onProfileSwitch(reload);
    window.addEventListener('asp4-vitrine-changed', reload);
    return () => {
      off();
      window.removeEventListener('asp4-vitrine-changed', reload);
    };
  }, []);
  const [homeTileScale, setHomeTileScale] = useState<number>(() => readClampedScale(HOME_TILE_SCALE_KEY, 60, 150, 100));
  const [homeFontScale, setHomeFontScale] = useState<number>(() => readClampedScale(HOME_FONT_SCALE_KEY, 75, 175, 100));
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [probedQualityTick, setProbedQualityTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [topItems, setTopItems] = useState<CatalogItem[] | null>(null);
  const [state, setState] = useState<{
    status: 'loading' | 'ready' | 'error';
    payload?: HomeCatalogPayload;
    error?: string;
  }>(() => {
    const cached = readMemoryHome(catalogBase) || readPersistedHome(catalogBase);
    return cached ? { status: 'ready', payload: cached } : { status: 'loading' };
  });

  const novinkiSourceId = useMemo(() => {
    const match = sources.value.find((s) => /^novinki:\/\//i.test(s.url));
    return match?.id || 'novinki-home';
  }, [sources.value]);

  const stepHomeTiles = (delta: number): void => {
    setHomeTileScale((prev) => {
      const next = Math.min(150, Math.max(60, prev + delta));
      writeScale(HOME_TILE_SCALE_KEY, next);
      return next;
    });
  };

  const stepHomeFont = (delta: number): void => {
    setHomeFontScale((prev) => {
      const next = Math.min(175, Math.max(75, prev + delta));
      writeScale(HOME_FONT_SCALE_KEY, next);
      return next;
    });
  };

  useEffect(() => {
    if (!catalogBase) {
      setState({ status: 'error', error: t('home.notConfigured') });
      return;
    }
    let cancelled = false;
    const force = reloadTick > 0;
    const warm = readMemoryHome(catalogBase) || state.payload || readPersistedHome(catalogBase);
    let busyTok = 0;
    if (warm) {
      setState((prev) => ({ status: 'ready', payload: prev.payload || warm }));
      syncSeriesCatalogUpdates(warm.rows.flatMap((r) => r.items));
    } else {
      busyTok = beginBusy();
      setState((prev) => ({ status: 'loading', payload: prev.payload }));
    }
    setRefreshing(true);
    fetchHomePayload(catalogBase, force)
      .then((payload) => {
        if (!cancelled) {
          setState({ status: 'ready', payload });
          syncSeriesCatalogUpdates(payload.rows.flatMap((r) => r.items));
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const msg = error instanceof Error ? error.message : String(error || t('home.loadFailed'));
        // Keep persisted cache visible if the server is temporarily unreachable.
        setState((prev) => (prev.payload ? { status: 'ready', payload: prev.payload } : { status: 'error', error: msg }));
      })
      .finally(() => {
        if (!cancelled) setRefreshing(false);
        if (busyTok) endBusy(busyTok);
      });
    return () => {
      cancelled = true;
      if (busyTok) endBusy(busyTok);
    };
  }, [catalogBase, reloadTick]);

  // Автоматическое ежечасное обновление каталога, пока приложение открыто на Главной.
  useEffect(() => {
    if (!catalogBase) return;
    const timer = setInterval(() => {
      setReloadTick((n) => n + 1);
    }, AUTO_REFRESH_MS);
    return () => clearInterval(timer);
  }, [catalogBase]);

  const needsTopPool = useMemo(
    () =>
      reorderOpen ||
      categories.order.some(
        (id) => id === 'tvshows' || id === 'humor' || PRESET_MAP.has(id) || categories.custom.some((c) => c.id === id),
      ),
    [reorderOpen, categories],
  );

  useEffect(() => {
    if (!catalogBase || !needsTopPool) return;
    let cancelled = false;
    fetchTopItems(catalogBase, reloadTick > 0)
      .then((items) => {
        if (!cancelled) {
          setTopItems(items);
          syncSeriesCatalogUpdates(items);
        }
      })
      .catch(() => {
        /* fallback to home.json rows */
      });
    return () => {
      cancelled = true;
    };
  }, [catalogBase, needsTopPool, reloadTick]);

  const isHomeRoute = active;
  const reorderReturnFocus = useRef<HTMLElement | null>(null);
  const initialCardFocusedRef = useRef(false);
  const lastHomeFocusRef = useRef<HTMLElement | null>(null);
  const lastHomeItemIdRef = useRef<string>('');
  const wasHomeRouteRef = useRef(isHomeRoute);

  useEffect(() => {
    if (!isHomeRoute && reorderOpen) setReorderOpen(false);
  }, [isHomeRoute, reorderOpen]);

  useEffect(() => {
    if (!reorderOpen || !isHomeRoute) return;
    const prev = focusedElement();
    if (prev && prev.closest('.home-showcase') && !prev.closest('.row-order-backdrop')) {
      reorderReturnFocus.current = prev;
    }
    setActiveScope('overlay', { focus: false });
    const raf = window.requestAnimationFrame(() => {
      if (!hasDialog()) focusFirst('overlay');
    });
    const removeKey = pushKeyHandler((command) => {
      if (command === 'back' && !hasDialog()) {
        setReorderOpen(false);
        return true;
      }
      return false;
    });
    return () => {
      window.cancelAnimationFrame(raf);
      removeKey();
      if (!hasDialog()) {
        setActiveScope('content', { focus: false });
        const target = reorderReturnFocus.current;
        reorderReturnFocus.current = null;
        window.requestAnimationFrame(() => {
          if (target && document.contains(target) && !target.closest('[aria-hidden="true"]')) {
            focusElement(target);
          } else {
            focusFirst('content');
          }
        });
      }
    };
  }, [reorderOpen, isHomeRoute]);

  const poolItems = useMemo(() => {
    if (topItems && topItems.length) return topItems;
    const seen = new Set<string>();
    const list: CatalogItem[] = [];
    for (const row of state.payload?.rows || []) {
      for (const item of row.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        list.push(item);
      }
    }
    return list;
  }, [topItems, state.payload]);

  useEffect(() => {
    const candidates = poolItems.filter((it) => !probedCatalogQuality.has(it.id) && needsExternalQualityProbe(it));
    if (!candidates.length) return;
    let cancelled = false;
    for (const it of candidates.slice(0, 6)) {
      const probeUrl = `novinki://item/top/${encodeURIComponent(it.id)}`;
      const parser = parserForUrl(probeUrl);
      if (!parser || typeof parser.loadItemInfo !== 'function') continue;
      probedCatalogQuality.set(it.id, '');
      Promise.resolve(parser.loadItemInfo(probeUrl))
        .then((info) => {
          const q = String(info?.quality || '').trim();
          const low = q && LOW_QUALITY_RE.test(q) ? pickLowQualityTag(q) : '';
          probedCatalogQuality.set(it.id, low);
          if (low && !cancelled) setProbedQualityTick((n) => n + 1);
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [poolItems, moduleRecords.value]);

  const customMap = useMemo(
    () => new Map<string, CustomHomeCategory>(categories.custom.map((c) => [c.id, c])),
    [categories.custom],
  );

  const poolPosterMaps = useMemo(() => {
    const byId = new Map<string, { id: string; poster: string; titleKey: string }>();
    const byKpId = new Map<string, { id: string; poster: string; titleKey: string }>();
    const byTitle = new Map<string, { id: string; poster: string }>();
    for (const item of poolItems) {
      const resolved = resolveCatalogAsset(catalogBase, item.poster);
      const titleKey = normalizeSeriesKey(item.title);
      if (resolved) {
        byId.set(item.id, { id: item.id, poster: resolved, titleKey });
        if (item.kpId) byKpId.set(String(item.kpId), { id: item.id, poster: resolved, titleKey });
        if (titleKey && !byTitle.has(titleKey)) byTitle.set(titleKey, { id: item.id, poster: resolved });
      } else {
        // Still index cardId even when poster is missing so cross-TV watched items open the card.
        if (item.kpId && !byKpId.has(String(item.kpId))) {
          byKpId.set(String(item.kpId), { id: item.id, poster: '', titleKey });
        }
        if (titleKey && !byTitle.has(titleKey)) byTitle.set(titleKey, { id: item.id, poster: '' });
      }
    }
    return { byId, byKpId, byTitle };
  }, [poolItems, catalogBase]);

  const openWatchedItem = useCallback(
    (w: WatchedShowcaseItem) => {
      const cur = focusedElement();
      if (cur && cur.closest('.home-showcase') && !cur.closest('.row-order-backdrop')) {
        lastHomeFocusRef.current = cur;
        lastHomeItemIdRef.current =
          cur.closest<HTMLElement>('[data-item-id]')?.getAttribute('data-item-id') || '';
      }
      const entry = w.entry;
      const normTitle = normalizeSeriesKey(w.title);
      const kpCandidates = [w.kpId, w.series?.kpId, entry?.kpId].filter(Boolean).map(String);
      let resolvedCardId = w.cardId;
      if (!resolvedCardId) {
        for (const kp of kpCandidates) {
          const hit = poolPosterMaps.byKpId.get(kp);
          if (hit?.id) {
            resolvedCardId = hit.id;
            break;
          }
        }
      }
      if (!resolvedCardId && normTitle) {
        const hit = poolPosterMaps.byTitle.get(normTitle);
        if (hit?.id) resolvedCardId = hit.id;
      }
      if (resolvedCardId) {
        navigate({
          name: 'portal',
          sourceId: novinkiSourceId,
          url: `novinki://item/top/${encodeURIComponent(resolvedCardId)}`,
          title: w.title,
          categoryLabel: rowLabel('local:watched'),
        });
        return;
      }
      const pageUrl = w.pageUrl || entry?.list?.pageUrl;
      const resolveLocalSourceId = (): string => {
        const direct = getSource(w.sourceId)?.id || (entry?.sourceId ? getSource(entry.sourceId)?.id : undefined);
        if (direct) return direct;
        if (pageUrl) {
          const schemeMatch = /^([a-z][a-z0-9+.-]*):\/\//i.exec(pageUrl);
          if (schemeMatch) {
            const scheme = `${schemeMatch[1].toLowerCase()}://`;
            const byScheme = sources.value.find((s) => s.url.trim().toLowerCase().startsWith(scheme));
            if (byScheme) return byScheme.id;
          }
          const byPrefix = sources.value.find((s) => s.url.trim() && pageUrl.startsWith(s.url.trim()));
          if (byPrefix) return byPrefix.id;
        }
        return novinkiSourceId || sources.value[0]?.id || w.sourceId;
      };
      const resolvedSourceId = resolveLocalSourceId();
      const resolvedSource = getSource(resolvedSourceId);
      if (pageUrl) {
        const isPersistentParser = Boolean(parserForUrl(pageUrl));
        const isLiveModulePage = Boolean(modulePage(pageUrl));
        if (isPersistentParser || isLiveModulePage) {
          rememberPortalView(portalViewKey(resolvedSourceId, pageUrl), {
            itemId: entry?.list?.itemId || '',
            scrollTop: 0,
            groupKey: '',
            filter: '',
          });
          navigate({
            name: 'portal',
            sourceId: resolvedSourceId,
            url: pageUrl,
            title: entry?.list?.pageTitle || w.title,
            categoryLabel: rowLabel('local:watched'),
          });
          return;
        }
      }
      const btih =
        w.btih ||
        w.series?.btih ||
        entry?.btih ||
        extractInfoHash(entry?.url) ||
        extractInfoHash(pageUrl);
      const isEphemeralEntry =
        isLocalEphemeralStreamUrl(entry?.url) || Boolean(pageUrl && pageUrl.startsWith('module-items://'));
      if (btih && (w.kind === 'series' || isEphemeralEntry)) {
        playSingle(
          {
            id: entry?.itemId || `btih:${btih}`,
            name: w.title,
            url: `magnet:?xt=urn:btih:${btih}`,
            logo: w.logo || entry?.logo,
            group: entry?.group,
            kind: 'movie',
          },
          resolvedSourceId,
          resolvedSource?.name || t('history.title'),
          0,
          entry?.list,
        );
        return;
      }
      if (entry && isLocalEphemeralStreamUrl(entry.url)) {
        navigate({ name: 'search', query: w.title });
        return;
      }
      if (entry) {
        playSingle(
          {
            id: entry.itemId,
            name: entry.name,
            url: entry.url,
            logo: entry.logo,
            group: entry.group,
            kind: entry.kind,
          },
          resolvedSourceId,
          resolvedSource?.name || t('history.title'),
          entry.position,
          entry.list,
        );
      }
    },
    [novinkiSourceId, poolPosterMaps],
  );

  const watchedList = watchedShowcaseEntries.value;
  const favEntries = activeFavoriteEntries.value;
  const kidsMode = Boolean(activeProfile.value?.kids);
  const favKeySet = favoriteSet.value;
  const favNameSet = favoriteNameSet.value;
  const favIdSet = favoriteItemIdSet.value;

  const watchedCatalogItems = useMemo<CatalogItem[]>(() => {
    const posterCompatible = (
      entry?: { id: string; poster: string; titleKey: string },
      normTitle?: string,
    ): string | undefined => {
      if (!entry || !entry.poster) return undefined;
      if (!normTitle || !entry.titleKey) return entry.poster;
      if (entry.titleKey === normTitle || entry.titleKey.includes(normTitle) || normTitle.includes(entry.titleKey)) {
        return entry.poster;
      }
      return undefined;
    };
    return watchedList
      .filter((w) => {
        if (!kidsMode) return true;
        return isAllowedForKidsMeta({
          title: w.title,
          name: w.entry?.name,
          group: w.entry?.group,
          kind: w.kind,
        });
      })
      .map((w) => {
      const normTitle = normalizeSeriesKey(w.title);
      const catalogPoster =
        posterCompatible(w.cardId ? poolPosterMaps.byId.get(w.cardId) : undefined, normTitle) ||
        posterCompatible(w.series?.kpId ? poolPosterMaps.byKpId.get(String(w.series.kpId)) : undefined, normTitle) ||
        posterCompatible(w.entry?.kpId ? poolPosterMaps.byKpId.get(String(w.entry.kpId)) : undefined, normTitle) ||
        (normTitle ? poolPosterMaps.byTitle.get(normTitle)?.poster || undefined : undefined);
      const fallbackPoster = catalogPoster || resolveCatalogAsset(catalogBase, w.logo);
      return {
        id: w.id,
        kind: w.kind === 'series' ? 'series' : 'movie',
        title: w.title,
        poster: fallbackPoster,
        localProgress: w.progress,
        localMark: w.newEpisodeLabel ? t('home.newEpisode', { ep: w.newEpisodeLabel }) : undefined,
        localBadge:
          w.kind === 'series' && w.series?.totalEpisodes
            ? t('home.episodesProgress', {
                watched: w.series.watchedEpisodes.length,
                total: w.series.totalEpisodes,
              })
            : undefined,
        localSub: w.entry?.group || undefined,
        localOpen: () => openWatchedItem(w),
      };
    });
  }, [watchedList, poolPosterMaps, openWatchedItem, lang.value, kidsMode]);

  const favoriteCatalogAll = useMemo<CatalogItem[]>(() => {
    const parserFavs = favEntries.filter((f) => f.category === 'parsers');
    const list = parserFavs.length ? parserFavs : favEntries;
    return list
      .filter((fav) => (!kidsMode ? true : isAllowedForKidsItem(fav.item)))
      .slice()
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((fav) => ({
        id: fav.key,
        kind: 'movie' as const,
        title: fav.item.name,
        poster: fav.item.logo,
        year: fav.item.year,
        country: fav.item.country,
        quality: fav.item.quality,
        badge: fav.item.badge || fav.item.rating,
        favSourceId: fav.sourceId,
        favItemId: fav.item.id,
        localSub: [fav.item.year, fav.item.country].filter(Boolean).join(' · ') || fav.sourceName,
        localOpen: () => {
          if (fav.item.kind === 'page') {
            navigate({
              name: 'portal',
              sourceId: fav.sourceId,
              url: fav.item.url,
              title: fav.item.name,
              categoryLabel: rowLabel('local:favorites'),
            });
          } else {
            playSingle(fav.item, fav.sourceId, fav.sourceName, 0, fav.list);
          }
        },
      }));
  }, [favEntries, kidsMode]);

  const orderedRows = useMemo(() => {
    const rows = state.payload?.rows || [];
    const byId = new Map<string, CatalogRowFeed>();
    for (const r of rows) byId.set(r.id, r);
    const hiddenSet = new Set(categories.hidden);
    const ordered: OrderedHomeRow[] = [];

    const resolveBadQuality = (item: CatalogItem): string =>
      inferLowQualityFromCatalogItem(item) || probedCatalogQuality.get(item.id) || '';

    const decorateCatalogRow = (_feedId: string, list: CatalogItem[]): CatalogItem[] =>
      (kidsMode ? list.filter((it) => isAllowedForKidsCatalogItem(it)) : list).map((item) => {
        const badQ = resolveBadQuality(item);
        const cleanBadge = stripLowQualityFromBadge(item.badge);
        return {
          ...item,
          badge: cleanBadge,
          ...(badQ ? { quality: badQ } : {}),
          favSourceId: item.favSourceId || novinkiSourceId,
          favItemId: item.favItemId || `novinki:${item.id}`,
        };
      });

    for (const id of categories.order) {
      if (hiddenSet.has(id)) continue;
      if (kidsMode && !isAllowedForKidsRow(id, customMap.get(id))) continue;
      if (id === 'local:watched') {
        ordered.push({
          id: 'local:watched',
          label: rowLabel('local:watched'),
          file: '',
          total: watchedCatalogItems.length,
          items: watchedCatalogItems,
        });
        continue;
      }
      if (id === 'local:favorites') {
        ordered.push({
          id: 'local:favorites',
          label: rowLabel('local:favorites'),
          file: '',
          total: favoriteCatalogAll.length,
          items: favoriteCatalogAll.slice(0, 24),
        });
        continue;
      }
      const customDef = PRESET_MAP.get(id) || customMap.get(id);
      if (customDef) {
        const matched = poolItems.filter(
          (item) => matchesCustomCategory(item, customDef) && (!kidsMode || isAllowedForKidsCatalogItem(item)),
        );
        ordered.push({
          id: customDef.id,
          label: categoryLabel(customDef),
          file: 'top.json',
          total: matched.length,
          items: decorateCatalogRow('top', matched.slice(0, 24)),
          customDef,
        });
        continue;
      }
      const found = byId.get(id);
      if (found) {
        let items = found.items;
        let total = found.total;
        if (found.id === 'tvshows') {
          items = items.filter((it) => {
            const text = [it.title, it.genres].filter(Boolean).join(' ');
            return it.kind !== 'humor' && !DOC_EXCLUDE_RE.test(text) && !HUMOR_RE.test(text);
          });
          const dropped = found.items.length - items.length;
          total = dropped > 0 ? Math.max(items.length, found.total - dropped) : found.total;
        } else if (found.id === 'top_rated' || found.id === 'watching') {
          items = items.filter((it) => !resolveBadQuality(it));
          const dropped = found.items.length - items.length;
          total = dropped > 0 ? Math.max(items.length, found.total - dropped) : found.total;
        }
        if (kidsMode) {
          items = items.filter((it) => isAllowedForKidsCatalogItem(it));
          total = items.length;
        }
        ordered.push({
          ...found,
          total,
          label: rowLabel(found.id, found.label),
          items: decorateCatalogRow(found.id, items),
        });
        byId.delete(id);
        continue;
      }
      if (id === 'tvshows') {
        const matched = poolItems.filter((item) => {
          const text = [item.title, item.genres].filter(Boolean).join(' ');
          if (item.kind === 'humor' || DOC_EXCLUDE_RE.test(text) || HUMOR_RE.test(text)) return false;
          if (kidsMode && !isAllowedForKidsCatalogItem(item)) return false;
          return item.kind === 'tvshow' || (item.genres && TVSHOW_RE.test(item.genres));
        });
        ordered.push({
          id: 'tvshows',
          label: rowLabel('tvshows'),
          file: 'tvshows.json',
          total: matched.length,
          items: decorateCatalogRow('tvshows', matched.slice(0, 24)),
        });
        continue;
      }
      if (id === 'humor') {
        const matched = poolItems.filter(
          (item) =>
            (item.kind === 'humor' || HUMOR_RE.test([item.title, item.genres].filter(Boolean).join(' '))) &&
            (!kidsMode || isAllowedForKidsCatalogItem(item)),
        );
        ordered.push({
          id: 'humor',
          label: rowLabel('humor'),
          file: 'humor.json',
          total: matched.length,
          items: decorateCatalogRow('humor', matched.slice(0, 24)),
        });
      }
    }
    for (const rest of byId.values()) {
      if (!hiddenSet.has(rest.id) && !categories.order.includes(rest.id)) {
        if (kidsMode && !isAllowedForKidsRow(rest.id)) continue;
        const restItems = decorateCatalogRow(rest.id, rest.items);
        ordered.push({
          ...rest,
          total: kidsMode ? restItems.length : rest.total,
          label: rowLabel(rest.id, rest.label),
          items: restItems,
        });
      }
    }
    return ordered;
  }, [
    state.payload,
    categories,
    customMap,
    poolItems,
    watchedCatalogItems,
    favoriteCatalogAll,
    novinkiSourceId,
    probedQualityTick,
    lang.value,
    kidsMode,
  ]);

  const availableToAdd = useMemo(() => {
    const active = new Set(categories.order);
    const hiddenBuiltins = categories.hidden
      .filter((id) => !active.has(id) && (!kidsMode || isAllowedForKidsRow(id)))
      .map((id) => ({
        id,
        label: rowLabel(id, state.payload?.rows.find((r) => r.id === id)?.label),
      }));
    const inactivePresets = PRESET_CATEGORIES.filter(
      (p) => !active.has(p.id) && (!kidsMode || isAllowedForKidsRow(p.id)),
    ).map((p) => ({
      id: p.id,
      label: categoryLabel(p),
    }));
    return [...hiddenBuiltins, ...inactivePresets];
  }, [categories, state.payload, lang.value, kidsMode]);

  const openReorder = useCallback(() => {
    if (isKidsProfileActive()) {
      if (hasAdultPin()) {
        requireAdultPin(() => setReorderOpen(true), { alwaysPrompt: true });
      } else {
        toast(t('profiles.kidsRestricted'), 'info', 2500);
      }
      return;
    }
    setReorderOpen(true);
  }, []);

  const openRestrictedRoute = useCallback((name: 'modules' | 'sources') => {
    if (isKidsProfileActive()) {
      if (hasAdultPin()) {
        requireAdultPin(() => resetRoute({ name }), { alwaysPrompt: true });
      } else {
        toast(t('profiles.kidsRestricted'), 'info', 2500);
      }
      return;
    }
    resetRoute({ name });
  }, []);

  const recoverModalFocus = useCallback((preferredRow?: HTMLElement | null) => {
    window.requestAnimationFrame(() => {
      const el = focusedElement();
      if (el && document.contains(el) && !el.hasAttribute('data-disabled') && !(el as HTMLButtonElement).disabled) {
        return;
      }
      if (preferredRow && document.contains(preferredRow)) {
        const sibling = preferredRow.querySelector<HTMLElement>(
          '[data-focusable]:not([data-disabled]):not([disabled])',
        );
        if (sibling) {
          focusElement(sibling);
          return;
        }
      }
      recoverFocusInScope('overlay');
    });
  }, []);

  const toggleView = useCallback(() => {
    setView((prev) => {
      const next = prev === 'grid' ? 'list' : 'grid';
      writeViewMode(next);
      return next;
    });
  }, []);

  const moveRow = useCallback(
    (id: string, delta: -1 | 1) => {
      const rowEl = focusedElement()?.closest<HTMLElement>('.row-order-item') ?? null;
      setCategories((prev) => {
        const idx = prev.order.indexOf(id);
        const nextIdx = idx + delta;
        if (idx < 0 || nextIdx < 0 || nextIdx >= prev.order.length) return prev;
        const order = prev.order.slice();
        const [moved] = order.splice(idx, 1);
        order.splice(nextIdx, 0, moved);
        const next = { ...prev, order };
        writeCategoriesConfig(next);
        return next;
      });
      recoverModalFocus(rowEl);
    },
    [recoverModalFocus],
  );

  const removeCategory = useCallback(
    (id: string) => {
      setCategories((prev) => {
        const order = prev.order.filter((x) => x !== id);
        const isBuiltin = (DEFAULT_ROW_ORDER as readonly string[]).includes(id);
        const hidden = isBuiltin && !prev.hidden.includes(id) ? [...prev.hidden, id] : prev.hidden;
        const custom = prev.custom.filter((c) => c.id !== id);
        const next = { order, hidden, custom };
        writeCategoriesConfig(next);
        return next;
      });
      recoverModalFocus();
    },
    [recoverModalFocus],
  );

  const addCategory = useCallback(
    (id: string) => {
      setCategories((prev) => {
        const order = prev.order.includes(id) ? prev.order : [...prev.order, id];
        const hidden = prev.hidden.filter((x) => x !== id);
        const next = { ...prev, order, hidden };
        writeCategoriesConfig(next);
        return next;
      });
      recoverModalFocus();
    },
    [recoverModalFocus],
  );

  const openAddCustomCategory = useCallback(() => {
    openDialog({
      kind: 'input',
      title: t('home.customPrompt'),
      value: '',
      language: settings.value.language,
      onApply: (value) => {
        const label = value.trim();
        if (!label) return;
        const cat: CustomHomeCategory = {
          id: `custom:${Date.now().toString(36)}`,
          label,
          query: label.toLowerCase(),
        };
        setCategories((prev) => {
          const next = {
            order: [...prev.order, cat.id],
            hidden: prev.hidden,
            custom: [...prev.custom, cat],
          };
          writeCategoriesConfig(next);
          return next;
        });
      },
    });
  }, []);

  const resetRowOrder = useCallback(() => {
    const def = defaultCategoriesConfig();
    writeCategoriesConfig(def);
    setCategories(def);
    recoverModalFocus();
  }, [recoverModalFocus]);

  const openFeed = useCallback(
    (row: OrderedHomeRow) => {
      if (row.id === 'local:watched') {
        navigate({ name: 'history' });
        return;
      }
      if (row.id === 'local:favorites') {
        navigate({ name: 'favorites', category: 'parsers' });
        return;
      }
      navigate({
        name: 'portal',
        sourceId: novinkiSourceId,
        url: row.customDef ? buildCategoryPortalUrl(row.customDef) : `novinki://feed/${encodeURIComponent(row.id)}`,
        title: row.label,
        categoryLabel: row.label,
      });
    },
    [novinkiSourceId],
  );

  const openItem = useCallback(
    (feedId: string, item: CatalogItem) => {
      const cur = focusedElement();
      if (cur && cur.closest('.home-showcase') && !cur.closest('.row-order-backdrop')) {
        lastHomeFocusRef.current = cur;
        lastHomeItemIdRef.current =
          cur.closest<HTMLElement>('[data-item-id]')?.getAttribute('data-item-id') || '';
      }
      const resolvedFeed = feedId.startsWith('preset:') || feedId.startsWith('custom:') ? 'top' : feedId;
      const customDef = PRESET_MAP.get(feedId) || customMap.get(feedId);
      const catLabel = customDef ? categoryLabel(customDef) : rowLabel(feedId);
      navigate({
        name: 'portal',
        sourceId: novinkiSourceId,
        url: `novinki://item/${encodeURIComponent(resolvedFeed)}/${encodeURIComponent(item.id)}`,
        title: item.badge ? `${item.title} · ${item.badge}` : item.title,
        categoryLabel: catLabel,
      });
    },
    [novinkiSourceId, customMap],
  );

  useEffect(() => {
    if (!isHomeRoute || reorderOpen) return;
    return pushKeyHandler((command) => {
      if (command !== 'long-ok' || hasDialog()) return false;
      const focused = focusedElement();
      const tile = focused?.closest<HTMLElement>('[data-item-id]');
      const rawId = tile?.getAttribute('data-item-id') || '';
      const sep = rawId.indexOf('::');
      if (sep <= 0) return false;
      const rowId = rawId.slice(0, sep);
      const itemId = rawId.slice(sep + 2);
      const row = orderedRows.find((r) => r.id === rowId);
      const item = row?.items.find((x) => x.id === itemId);
      if (!item || !item.favSourceId || !item.favItemId) return false;
      const src = getSource(item.favSourceId);
      const resolvedFeed = rowId.startsWith('preset:') || rowId.startsWith('custom:') ? 'top' : rowId;
      const media = toMediaItem(resolvedFeed, item);
      const added = toggleFavorite(item.favSourceId, item.favItemId, {
        item: { ...media, id: item.favItemId },
        source: src,
        sourceName: src?.name || t('home.row.movies'),
      });
      toast(added ? t('toast.favAdded') : t('toast.favRemoved'), added ? 'success' : 'info', 1800);
      return true;
    });
  }, [isHomeRoute, reorderOpen, orderedRows]);

  const visibleRows = useMemo(() => orderedRows.filter((r) => r.items.length > 0), [orderedRows]);
  const isPagedGrid = Boolean(catalogBase && state.payload && visibleRows.length > 0 && view === 'grid');
  const rowSignature = useMemo(() => visibleRows.map((r) => r.id).join('|'), [visibleRows]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const activeRowIndexRef = useRef<number>(0);
  const topRowIndexRef = useRef<number>(0);
  const trackYRef = useRef<number>(0);
  const layoutMetricsRef = useRef<{ sectionTops: number[]; sectionBottoms: number[]; viewHeight: number }>({
    sectionTops: [],
    sectionBottoms: [],
    viewHeight: 0,
  });
  const preloadedSigRef = useRef<string>('');
  const lastVerticalMoveAtRef = useRef<number>(0);

  const measureLayoutMetrics = useCallback(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) {
      layoutMetricsRef.current = { sectionTops: [], sectionBottoms: [], viewHeight: 0 };
      return layoutMetricsRef.current;
    }
    const sections = track.querySelectorAll<HTMLElement>('.home-row-section');
    const sectionTops = Array.from(sections, (sec, i) => (i === 0 ? 0 : Math.max(0, sec.offsetTop - 4)));
    const sectionBottoms = Array.from(sections, (sec) => {
      const scroller = sec.querySelector<HTMLElement>('.home-row-scroll');
      const padBottom = scroller ? parseFloat(getComputedStyle(scroller).paddingBottom) || 0 : 0;
      // Exclude empty bottom padding inside `.home-row-scroll` (keeping 4px for the focus ring)
      // so two fully visible tile rows are not treated as overflowing by a few pixels.
      const trim = Math.max(0, padBottom - 4);
      return sec.offsetTop + sec.offsetHeight - trim;
    });
    const viewHeight = viewport.clientHeight;
    layoutMetricsRef.current = { sectionTops, sectionBottoms, viewHeight };
    return layoutMetricsRef.current;
  }, []);

  const applyTrackPosition = useCallback((rowIndex: number, instant = false) => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    const cached = layoutMetricsRef.current;
    const liveHeight = viewport.clientHeight;
    const metrics = (
      instant ||
      cached.sectionTops.length === 0 ||
      (liveHeight > 0 && Math.abs(liveHeight - cached.viewHeight) > 1)
    )
      ? measureLayoutMetrics()
      : cached;
    if (!metrics.sectionTops.length) {
      activeRowIndexRef.current = 0;
      topRowIndexRef.current = 0;
      trackYRef.current = 0;
      track.classList.remove('is-instant');
      track.style.transform = 'translate3d(0, 0px, 0)';
      (track.style as unknown as Record<string, string>).webkitTransform = 'translate3d(0, 0px, 0)';
      return;
    }
    const idx = Math.max(0, Math.min(metrics.sectionTops.length - 1, rowIndex));
    const nextTop = computeSnappedTopRow(
      topRowIndexRef.current,
      idx,
      metrics.sectionTops,
      metrics.sectionBottoms,
      metrics.viewHeight,
    );
    const targetY = Math.round(metrics.sectionTops[nextTop]);
    if (viewport.scrollTop !== 0) viewport.scrollTop = 0;
    const unchanged = !instant && nextTop === topRowIndexRef.current && targetY === trackYRef.current;
    activeRowIndexRef.current = idx;
    topRowIndexRef.current = nextTop;
    trackYRef.current = targetY;
    if (unchanged) return;
    const tf = `translate3d(0, ${-targetY}px, 0)`;
    const noAnim = instant || !settings.value.animations;
    if (noAnim) {
      const wasInstant = track.classList.contains('is-instant');
      if (!wasInstant) track.classList.add('is-instant');
      track.style.transform = tf;
      (track.style as unknown as Record<string, string>).webkitTransform = tf;
      if (!wasInstant) {
        void track.offsetHeight;
        track.classList.remove('is-instant');
      }
      return;
    }
    track.classList.remove('is-instant');
    track.style.transform = tf;
    (track.style as unknown as Record<string, string>).webkitTransform = tf;
  }, [measureLayoutMetrics]);

  const focusRowTile = useCallback(
    (rowIndex: number, alignTo?: HTMLElement | null): boolean => {
      void alignTo;
      const track = trackRef.current;
      if (!track) return false;
      const sections = track.querySelectorAll<HTMLElement>('.home-row-section');
      if (!sections.length) return false;
      const idx = Math.max(0, Math.min(sections.length - 1, rowIndex));
      const rowScroll = sections[idx].querySelector<HTMLElement>('.row-scroll');
      if (!rowScroll) return false;
      const tiles = Array.from(rowScroll.querySelectorAll<HTMLElement>('[data-focusable]')).filter(
        (el) => !el.hasAttribute('data-disabled') && !el.hasAttribute('disabled') && !el.hidden,
      );
      if (!tiles.length) return false;
      const sl = rowScroll.scrollLeft;
      const target = tiles.find((el) => el.offsetLeft >= sl - 4) || tiles[0];
      focusElement(target);
      if (activeRowIndexRef.current !== idx) applyTrackPosition(idx, false);
      return true;
    },
    [applyTrackPosition],
  );

  const handleViewportFocus = useCallback(
    (event: FocusEvent) => {
      if (isHoverFocusing()) return;
      const target = event.target as HTMLElement | null;
      const section = target?.closest<HTMLElement>('.home-row-section');
      if (!section) return;
      const idx = Number(section.dataset.homeRowIndex);
      if (!Number.isFinite(idx)) return;
      if (idx !== activeRowIndexRef.current) {
        lastVerticalMoveAtRef.current = performance.now();
        applyTrackPosition(idx, false);
      }
    },
    [applyTrackPosition],
  );

  const handleViewportWheel = useCallback(
    (event: WheelEvent) => {
      if (!isPagedGrid) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || event.deltaY === 0) return;
      event.preventDefault();
      const now = performance.now();
      const cadence = settings.value.animations ? VERTICAL_REPEAT_CADENCE_MS : VERTICAL_REPEAT_INSTANT_MS;
      if (now - lastVerticalMoveAtRef.current < cadence) return;
      const delta = event.deltaY > 0 ? 1 : -1;
      const nextIdx = Math.max(0, Math.min(visibleRows.length - 1, activeRowIndexRef.current + delta));
      if (nextIdx === activeRowIndexRef.current) return;
      lastVerticalMoveAtRef.current = now;
      focusRowTile(nextIdx, focusedElement());
    },
    [isPagedGrid, visibleRows.length, focusRowTile],
  );

  useEffect(() => {
    if (!isPagedGrid || !isHomeRoute || reorderOpen) return;
    return pushKeyHandler((command, event) => {
      if (!isHomeRoute || hasDialog()) return false;
      if (command !== 'up' && command !== 'down') return false;
      const active = focusedElement();
      if (!active) return false;
      if (topBarRef.current?.contains(active)) {
        if (command === 'up') {
          setActiveScope('rail');
          return true;
        }
        lastVerticalMoveAtRef.current = performance.now();
        return focusRowTile(activeRowIndexRef.current, active);
      }
      if (!viewportRef.current?.contains(active)) return false;
      if (command === 'up' && activeRowIndexRef.current === 0 && topBarRef.current) {
        const barBtn = topBarRef.current.querySelector<HTMLElement>('[data-focusable]:not([data-disabled]):not([disabled])');
        if (barBtn) {
          focusElement(barBtn);
          return true;
        }
      }
      const cadence = settings.value.animations
        ? (event.repeat ? VERTICAL_REPEAT_CADENCE_MS : VERTICAL_TAP_GUARD_MS)
        : (event.repeat ? VERTICAL_REPEAT_INSTANT_MS : 0);
      if (cadence > 0 && performance.now() - lastVerticalMoveAtRef.current < cadence) {
        return true;
      }
      return false;
    });
  }, [isPagedGrid, isHomeRoute, reorderOpen, focusRowTile]);

  useEffect(() => {
    if (
      !isHomeRoute ||
      reorderOpen ||
      hasDialog() ||
      !orderedRows.length ||
      initialCardFocusedRef.current
    ) {
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      if (!isHomeRoute || reorderOpen || hasDialog() || initialCardFocusedRef.current) return;
      const cur = focusedElement();
      if (cur && (cur.closest('.home-rows-viewport') || cur.closest('.home-folders-list'))) {
        initialCardFocusedRef.current = true;
        return;
      }
      if (view === 'grid') {
        if (focusRowTile(0)) initialCardFocusedRef.current = true;
      } else {
        const firstRow = document.querySelector<HTMLElement>('.home-folders-list [data-focusable]:not([disabled])');
        if (firstRow) {
          focusElement(firstRow);
          initialCardFocusedRef.current = true;
        }
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isHomeRoute, reorderOpen, orderedRows.length, view, focusRowTile]);

  useEffect(() => {
    const wasHome = wasHomeRouteRef.current;
    wasHomeRouteRef.current = isHomeRoute;
    if (!isHomeRoute || wasHome) return;
    if (reorderOpen || hasDialog() || player.value.open) return;

    const restore = (): boolean => {
      if (hasDialog() || player.value.open || reorderOpen) return true;
      if (isPagedGrid) applyTrackPosition(activeRowIndexRef.current, true);
      const savedEl = lastHomeFocusRef.current;
      if (savedEl && document.contains(savedEl) && !savedEl.closest('[aria-hidden="true"]')) {
        focusElement(savedEl);
        return true;
      }
      const savedId = lastHomeItemIdRef.current;
      if (savedId) {
        const nodes = document.querySelectorAll<HTMLElement>('.home-showcase [data-item-id]');
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i].getAttribute('data-item-id') === savedId) {
            const target = nodes[i].matches('[data-focusable]')
              ? nodes[i]
              : nodes[i].querySelector<HTMLElement>('[data-focusable]');
            if (target) {
              focusElement(target);
              return true;
            }
          }
        }
      }
      if (isPagedGrid) return focusRowTile(activeRowIndexRef.current);
      return false;
    };

    restore();
    const raf = window.requestAnimationFrame(() => {
      const cur = focusedElement();
      if (!cur || !cur.closest('.home-showcase')) restore();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isHomeRoute, reorderOpen, isPagedGrid, applyTrackPosition, focusRowTile]);

  useEffect(() => {
    if (!isPagedGrid || !rowSignature) return;
    const sig = `${rowSignature}#${reloadTick}`;
    if (preloadedSigRef.current === sig) return;
    preloadedSigRef.current = sig;

    const track = trackRef.current;
    if (!track) return;
    const pending = Array.from(track.querySelectorAll<HTMLImageElement>('img')).filter((img) => !img.complete);
    if (!pending.length) return;

    const tok = beginBusy();
    let settled = false;
    let remaining = pending.length;
    const cleanups: Array<() => void> = [];
    let capTimer: number | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (capTimer !== null) {
        window.clearTimeout(capTimer);
        capTimer = null;
      }
      for (const fn of cleanups) fn();
      endBusy(tok);
    };

    const onOne = () => {
      remaining--;
      if (remaining <= 0) finish();
    };

    for (const img of pending) {
      img.addEventListener('load', onOne, { once: true });
      img.addEventListener('error', onOne, { once: true });
      cleanups.push(() => {
        img.removeEventListener('load', onOne);
        img.removeEventListener('error', onOne);
      });
    }
    capTimer = window.setTimeout(finish, 2500);
    return finish;
  }, [isPagedGrid, rowSignature, reloadTick]);

  useEffect(() => {
    if (!isPagedGrid) return;
    const sync = () => {
      measureLayoutMetrics();
      applyTrackPosition(activeRowIndexRef.current, true);
    };
    sync();
    const raf = window.requestAnimationFrame(sync);
    window.addEventListener('resize', sync);
    const vp = viewportRef.current;
    const ro = typeof ResizeObserver !== 'undefined' && vp ? new ResizeObserver(sync) : null;
    if (ro && vp) ro.observe(vp);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', sync);
      ro?.disconnect();
    };
  }, [isPagedGrid, isHomeRoute, homeTileScale, homeFontScale, rowSignature, applyTrackPosition, measureLayoutMetrics]);

  const showcaseStyle = useMemo(
    () =>
      ({
        '--home-tile-scale': String(homeTileScale / 100),
        '--home-font-scale': String(homeFontScale / 100),
      }) as unknown as JSX.CSSProperties,
    [homeTileScale, homeFontScale],
  );

  return (
    <div class={`screen home-showcase${isPagedGrid ? ' home-showcase-paged' : ''}`} style={showcaseStyle}>
      <div ref={topBarRef} class="home-top-bar">
        <div class="home-toolbar-group">
          <button
            class="btn portal-footer-btn"
            data-focusable
            onClick={toggleView}
            title={view === 'grid' ? t('home.listTooltip') : t('home.gridTooltip')}
          >
            {view === 'grid' ? <List size={18} /> : <LayoutGrid size={18} />}
            {view === 'grid' ? t('home.list') : t('home.grid')}
          </button>
          <button class="btn portal-footer-btn" data-focusable onClick={openReorder}>
            <ArrowUpDown size={18} /> {t('home.categories')}
          </button>
          <button
            class={`btn portal-footer-btn ${refreshing || state.status === 'loading' ? 'is-spinning' : ''}`}
            data-focusable
            onClick={() => setReloadTick((n) => n + 1)}
          >
            <RefreshCw size={18} /> {t('home.refresh')}
          </button>
        </div>

        {catalogBase && state.payload ? (
          <div class="home-scale-controls">
            {view === 'grid' ? (
              <div class="toolbar-group font-size-group">
                <span class="tile-size-label">{t('home.posters')}</span>
                <button
                  class="detail-font-btn"
                  data-focusable
                  data-disabled={homeTileScale <= 60 ? 'true' : undefined}
                  disabled={homeTileScale <= 60}
                  onClick={() => stepHomeTiles(-10)}
                >
                  -
                </button>
                <span class="detail-font-value">{homeTileScale}%</span>
                <button
                  class="detail-font-btn"
                  data-focusable
                  data-disabled={homeTileScale >= 150 ? 'true' : undefined}
                  disabled={homeTileScale >= 150}
                  onClick={() => stepHomeTiles(10)}
                >
                  +
                </button>
              </div>
            ) : null}
            <div class="toolbar-group font-size-group">
              <span class="tile-size-label">{t('home.text')}</span>
              <button
                class="detail-font-btn"
                data-focusable
                data-disabled={homeFontScale <= 75 ? 'true' : undefined}
                disabled={homeFontScale <= 75}
                onClick={() => stepHomeFont(-10)}
              >
                A-
              </button>
              <span class="detail-font-value">{homeFontScale}%</span>
              <button
                class="detail-font-btn"
                data-focusable
                data-disabled={homeFontScale >= 175 ? 'true' : undefined}
                disabled={homeFontScale >= 175}
                onClick={() => stepHomeFont(10)}
              >
                A+
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {!catalogBase ? (
        <EmptyState
          icon={Sparkles}
          title={t('home.noCatalogTitle')}
          text={t('home.noCatalogText')}
        >
          <div class="home-toolbar-group" style={{ justifyContent: 'center' }}>
            <button class="btn primary" data-focusable data-autofocus onClick={() => openRestrictedRoute('modules')}>
              {t('nav.modules')}
            </button>
            <button class="btn" data-focusable onClick={() => openRestrictedRoute('sources')}>
              {t('nav.sources')}
            </button>
          </div>
        </EmptyState>
      ) : state.status === 'loading' && !state.payload ? (
        <div class="empty-state">
          <Spinner label={t('home.loading')} />
        </div>
      ) : state.status === 'error' && !state.payload ? (
        <EmptyState
          icon={Sparkles}
          title={t('home.loadErrorTitle')}
          text={t('home.loadErrorText', { url: `${catalogBase}home.json`, error: state.error || t('home.noResponse') })}
        >
          <div class="home-toolbar-group" style={{ justifyContent: 'center' }}>
            <button
              class="btn primary"
              data-focusable
              data-autofocus
              onClick={() => setReloadTick((n) => n + 1)}
            >
              <RefreshCw size={18} /> {t('home.retry')}
            </button>
            <button class="btn" data-focusable onClick={() => openRestrictedRoute('modules')}>
              {t('nav.modules')}
            </button>
            <button class="btn" data-focusable onClick={() => openRestrictedRoute('sources')}>
              {t('nav.sources')}
            </button>
          </div>
        </EmptyState>
      ) : !orderedRows.length ? (
        <EmptyState
          icon={Folder}
          title={t('home.hiddenTitle')}
          text={t('home.hiddenText')}
        >
          <div class="home-toolbar-group" style={{ justifyContent: 'center' }}>
            <button class="btn primary" data-focusable data-autofocus onClick={openReorder}>
              <Plus size={18} /> {t('home.setupCategories')}
            </button>
            <button class="btn" data-focusable onClick={resetRowOrder}>
              <RotateCcw size={18} /> {t('home.restore')}
            </button>
          </div>
        </EmptyState>
      ) : view === 'list' ? (
        <div class="home-folders-list">
          {orderedRows.map((row, idx) => (
            <ListRow
              key={row.id}
              icon={Folder}
              title={row.label}
              subtitle={row.items.slice(0, 3).map((x) => x.title).join(', ')}
              value={`${row.total}`}
              chevron
              autofocus={idx === 0}
              onClick={() => openFeed(row)}
            />
          ))}
        </div>
      ) : (
        <div
          ref={viewportRef}
          class="home-rows-viewport"
          data-custom-vscroll
          onFocusCapture={handleViewportFocus}
          onWheel={handleViewportWheel}
        >
          <div ref={trackRef} class="home-rows-track">
            {visibleRows.map((row, idx) => (
              <HomeSwimlaneRow
                key={row.id}
                row={row}
                rowIndex={idx}
                catalogBase={catalogBase}
                tileScale={homeTileScale}
                favKeys={favKeySet}
                favNames={favNameSet}
                favIds={favIdSet}
                onOpenItem={openItem}
                onOpenFeed={openFeed}
              />
            ))}
          </div>
        </div>
      )}

      {reorderOpen && isHomeRoute ? (
        <div class="row-order-backdrop" data-nav-scope="overlay" role="dialog" aria-modal="true" aria-label={t('home.modalTitle')}>
          <div class="row-order-panel">
            <div class="row-order-head">
              <h2 class="row-order-title">{t('home.modalTitle')}</h2>
              <div class="home-toolbar-group">
                <button class="btn" data-focusable onClick={openAddCustomCategory}>
                  <Plus size={16} /> {t('home.customCategory')}
                </button>
                <button class="btn" data-focusable onClick={resetRowOrder}>
                  <RotateCcw size={16} /> {t('home.reset')}
                </button>
              </div>
            </div>
            <div class="row-order-list">
              <div class="row-order-section-title">{t('home.activeCategories')}</div>
              {categories.order.length ? (
                categories.order.map((id, index) => {
                  const preset = PRESET_MAP.get(id);
                  const custom = customMap.get(id);
                  const label =
                    preset
                      ? categoryLabel(preset)
                      : custom
                        ? custom.label
                        : rowLabel(id, state.payload?.rows.find((r) => r.id === id)?.label);
                  return (
                    <div class="row-order-item" key={id}>
                      <span class="row-order-num">{index + 1}</span>
                      <span class="row-order-label">{label}</span>
                      <div class="row-order-actions">
                        <button
                          class="btn"
                          data-focusable
                          data-autofocus={index === 0 ? '' : undefined}
                          data-disabled={index === 0 ? 'true' : undefined}
                          disabled={index === 0}
                          onClick={() => moveRow(id, -1)}
                          aria-label={t('home.moveUp', { label })}
                        >
                          <ArrowUp size={16} />
                        </button>
                        <button
                          class="btn"
                          data-focusable
                          data-disabled={index === categories.order.length - 1 ? 'true' : undefined}
                          disabled={index === categories.order.length - 1}
                          onClick={() => moveRow(id, 1)}
                          aria-label={t('home.moveDown', { label })}
                        >
                          <ArrowDown size={16} />
                        </button>
                        <button
                          class="btn danger"
                          data-focusable
                          onClick={() => removeCategory(id)}
                          aria-label={t('home.remove', { label })}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div class="row-order-item">
                  <span class="row-order-label">{t('home.noActive')}</span>
                </div>
              )}

              {availableToAdd.length ? (
                <>
                  <div class="row-order-section-title">{t('home.addCategory')}</div>
                  {availableToAdd.map((item, idx) => (
                    <div class="row-order-item" key={item.id}>
                      <span class="row-order-label">{item.label}</span>
                      <div class="row-order-actions">
                        <button
                          class="btn"
                          data-focusable
                          data-autofocus={!categories.order.length && idx === 0 ? '' : undefined}
                          onClick={() => addCategory(item.id)}
                          aria-label={t('home.addLabel', { label: item.label })}
                        >
                          <Plus size={16} /> {t('home.add')}
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              ) : null}
            </div>
            <div class="row-order-foot">
              <button class="btn primary" data-focusable onClick={() => setReorderOpen(false)}>
                {t('home.done')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
});
