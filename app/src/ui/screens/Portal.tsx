import type { JSX } from 'preact';
import { memo } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowDownAZ, ArrowLeft, ArrowUpAZ, ArrowUpDown, ChevronDown, ChevronRight, CircleHelp, Folder, Globe, Info, LayoutGrid, List, ListFilter, Play, RefreshCw, Search, Star } from 'lucide-preact';
import type { EpgProgramme, MediaItem, PlaybackListContext, SeriesWatchRecord } from '../../data/models';
import type { PortalPage } from '../../data/portal-service';
import { loadPortalPage, peekPortalPage, withPageParam, withPageSort, withSearch } from '../../data/portal-service';
import { describeFetchError, fetchText } from '../../data/fetch';
import { nextProgrammes, nowNext } from '../../data/parsers/xmltv';
import { favoriteItemIdSet, favoriteKey, favoriteNameKey, favoriteNameSet, favoriteSet, toggleFavorite } from '../../store/favorites';
import { cleanHistoryTitle, history, seriesProgress } from '../../store/history';
import { episodeOrdinal, normalizeSeriesKey, parseEpisodeInfo } from '../../core/episode-parse';
import { getSource } from '../../store/sources';
import { hasDialog, openDialog, toast } from '../../store/ui';
import { beginBusy, endBusy } from '../../store/busy';
import { channelEpgId, ensureEpg, ensurePlaylist, epgChannelMap, epgProgrammeIndex, epgRuntimes, runtimes } from '../../store/data';
import { goBack, goToRoute, navigate, routeStack } from '../../core/router';
import { activeScopeId, focusElement, focusFirst, focusedElement, registerCustomNav, setActiveScope } from '../../core/focus';
import { pushKeyHandler } from '../../core/input';
import { lang, t } from '../../core/i18n';
import { isAllowedForKidsItem, isKidsProfileActive } from '../../core/kids-filter';
import { settings, updateSettings, updateSettingsDebounced } from '../../core/settings';
import { sanitizeDescriptionHtml, sanitizeNameHtml } from '../../core/html';
import { isAuthErrorMessage } from '../../core/text-patterns';
import { formatClock, resolveUrl } from '../../core/utils';
import { countryName, countryOf, flagOf } from '../../core/countries';
import {
  recallCardOrigin,
  recallPortalView,
  rememberCardOrigin,
  rememberPortalView,
  portalViewKey,
} from './portal-memory';
import { EmptyState, ScreenHeader, Spinner, Tile } from '../components/common';
import { DescriptionPanel } from '../components/DescriptionPanel';
import { isPortalSource, playItems } from '../navigation';
import { resolveCatalogBase, toMediaItem, type CatalogItem } from './Home';
import { findParser, parserForUrl } from '../../modules/registry';
import { dedupeCardItems, getCachedCardItems, runMissingResourceSearch, runSearchMore } from '../../data/card-search-service';
import { resolveCachedPoster } from '../../data/poster-cache';
import { player } from '../../media/player-state';
import { playerController } from '../../media/player';
import { resolveTrailersForCard } from '../../media/trailer-service';
import { LruMap } from '../../core/lru';

const BAD_QUALITY_RE = /^(?:cam|ts|tc|scr|camrip|tsrip|dvdscr|telesync)$/i;

function isBadQualityTag(q?: string): boolean {
  return Boolean(q && BAD_QUALITY_RE.test(q.trim()));
}

const openerViewByUrl = new Map<string, 'grid' | 'list'>();

interface PortalRowProps {
  item: MediaItem;
  index: number;
  isFav: boolean;
  isCardPage?: boolean;
  watchProgress: number;
  liveNow?: EpgProgramme;
  logo?: string;
  progressPct: number;
  tz: number;
  stepRow: (from: number, delta: number) => boolean;
  onFocusItem: (item: MediaItem, index: number) => void;
  onPlay: (item: MediaItem) => void;
}

/**
 * One catalog row. Memoised because moving the highlight only changes the
 * detail panel: without it every D-pad press re-rendered the whole catalog.
 */
const PortalRow = memo(function PortalRow({
  item,
  index,
  isFav,
  isCardPage = false,
  watchProgress,
  liveNow,
  logo,
  progressPct,
  tz,
  stepRow,
  onFocusItem,
  onPlay,
}: PortalRowProps): JSX.Element {
  const ref = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return registerCustomNav(el, (command) => {
      if (command === 'up') return stepRow(index, -1);
      if (command === 'down') return stepRow(index, 1);
      if (command === 'chup') return stepRow(index, -10);
      if (command === 'chdown') return stepRow(index, 10);
      return false;
    });
  }, [index, stepRow]);

  // A row can re-render when its EPG data arrives; Preact then rewrites the
  // class attribute and would drop the imperative "focused" class.
  const hasLiveNow = !!liveNow;
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement === el) el.classList.add('focused');
  }, [hasLiveNow]);

  const nameHtml = useMemo(
    () => (item.nameHtml ? sanitizeNameHtml(item.nameHtml) : ''),
    [item.id, item.nameHtml],
  );

  const isLive = item.kind === 'live';
  const rowPoster = !isLive && !isCardPage ? resolveCachedPoster(item.logo, true) : '';
  const showGroupPill = Boolean(
    !isLive && item.group && !item.name.toLowerCase().startsWith(item.group.toLowerCase()),
  );
  const metaTokens: string[] = [];
  if (!isLive) {
    if (item.year) metaTokens.push(String(item.year));
    if (item.size) metaTokens.push(item.size);
    if (item.translation) metaTokens.push(item.translation);
  }
  const hasSeeds = !isLive && item.seeds != null && Number.isFinite(item.seeds);
  const hasLeeches = !isLive && item.leeches != null && Number.isFinite(item.leeches);
  const hasMetaLine =
    !isLive &&
    Boolean(showGroupPill || item.rating || item.quality || metaTokens.length || hasSeeds || hasLeeches);

  return (
    <button
      ref={ref}
      class={`list-row portal-row ${liveNow ? 'live-row' : !isLive ? 'search-result-row' : ''}`}
      data-focusable
      data-autofocus={index === 0 ? '' : undefined}
      data-longpress-ok={item.searchOn ? undefined : ''}
      data-item-id={item.id}
      data-index={index}
      onFocus={() => onFocusItem(item, index)}
      onClick={() => onPlay(item)}
      aria-label={item.name}
    >
      {isLive ? (
        <span class="portal-logo" aria-hidden="true">
          {logo ? (
            <img
              src={logo}
              alt=""
              loading="lazy"
              onError={(event) => {
                (event.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          ) : (
            <span class="logo-initial">{item.name.slice(0, 2).toUpperCase()}</span>
          )}
        </span>
      ) : rowPoster ? (
        <span class="search-row-poster" aria-hidden="true">
          <img
            src={rowPoster}
            alt=""
            loading="lazy"
            decoding="async"
            onError={(event) => {
              const parent = (event.currentTarget as HTMLImageElement).parentElement;
              if (parent) parent.style.display = 'none';
            }}
          />
        </span>
      ) : null}
      <span class="list-main portal-main">
        {nameHtml ? (
          <span class="list-title" dangerouslySetInnerHTML={{ __html: nameHtml }} />
        ) : (
          <span class="list-title">{item.name}</span>
        )}
        {hasMetaLine ? (
          <span class="search-row-meta">
            {showGroupPill ? <span class="search-meta-source">{item.group}</span> : null}
            {item.rating ? <span class="search-meta-rating">{item.rating}</span> : null}
            {item.quality ? (
              <span class={`search-meta-qual ${isBadQualityTag(item.quality) ? 'is-bad' : ''}`}>
                {item.quality}
              </span>
            ) : null}
            {metaTokens.map((tok, i) => (
              <span key={i} class="search-meta-text">
                {showGroupPill || item.rating || item.quality || i > 0 ? `· ${tok}` : tok}
              </span>
            ))}
            {hasSeeds ? (
              <span class={`search-meta-seeds ${(item.seeds || 0) > 0 ? 'is-ok' : ''}`}>
                {showGroupPill || item.rating || item.quality || metaTokens.length ? `· ↑${item.seeds}` : `↑${item.seeds}`}
              </span>
            ) : null}
            {hasLeeches ? <span class="search-meta-text">↓{item.leeches}</span> : null}
          </span>
        ) : null}
      </span>
      {watchProgress > 0.01 ? (
        <span class={`row-watch-badge ${watchProgress >= 0.95 ? 'done' : ''}`}>
          {watchProgress >= 0.95 ? '✓' : `${Math.round(watchProgress * 100)}%`}
        </span>
      ) : null}
      {isFav ? (
        <span class="item-fav-star" aria-label={t('common.favorites')}>
          <Star size={16} fill="currentColor" />
        </span>
      ) : null}
      {liveNow ? (
        <span class="row-epg">
          <span class="row-epg-title">{liveNow.title}</span>
          <span class="row-epg-meta">
            <span>
              {formatClock(new Date(liveNow.start), tz)}–{formatClock(new Date(liveNow.stop), tz)}
            </span>
            <span class="row-epg-bar">
              <span style={{ width: `${progressPct}%` }} />
            </span>
          </span>
        </span>
      ) : item.kind === 'page' ? (
        <span class="list-chevron">
          <ChevronRight size={22} />
        </span>
      ) : null}
      {watchProgress > 0.01 ? (
        <span class="row-watch-progress" aria-hidden="true">
          <span style={{ width: `${Math.min(100, Math.round(watchProgress * 100))}%` }} />
        </span>
      ) : null}
    </button>
  );
});

interface PortalRowsProps {
  items: MediaItem[];
  sourceId: string;
  isCardPage?: boolean;
  favSet: Set<string>;
  favNameSet: Set<string>;
  favIdSet: Set<string>;
  rowProgress: Map<string, number>;
  rowEpg: Map<string, { now?: EpgProgramme; logo?: string; progressPct: number }>;
  tz: number;
  stepRow: (from: number, delta: number) => boolean;
  onFocusItem: (item: MediaItem, index: number) => void;
  onPlay: (item: MediaItem) => void;
}

/**
 * The list itself never depends on which row is highlighted. Keeping it in a
 * memoised component means a highlight move only re-renders the description
 * panel, not thousands of rows.
 */
const PortalRows = memo(function PortalRows({
  items,
  sourceId,
  isCardPage = false,
  favSet,
  favNameSet,
  favIdSet,
  rowProgress,
  rowEpg,
  tz,
  stepRow,
  onFocusItem,
  onPlay,
}: PortalRowsProps): JSX.Element {
  return (
    <div class="portal-list" data-view="list">
      {items.map((item, index) => {
        const info = rowEpg.get(item.id);
        return (
          <PortalRow
            key={item.id}
            item={item}
            index={index}
            isCardPage={isCardPage}
            isFav={
              favSet.has(favoriteKey(sourceId, item.id)) ||
              (item.kind !== 'live' &&
                (favIdSet.has(item.id) ||
                  favNameSet.has(favoriteNameKey(item.name)) ||
                  favNameSet.has(favoriteNameKey(item.origTitle))))
            }
            watchProgress={rowProgress.get(item.id) || 0}
            liveNow={info?.now}
            logo={info?.logo}
            progressPct={info?.progressPct ?? 0}
            tz={tz}
            stepRow={stepRow}
            onFocusItem={onFocusItem}
            onPlay={onPlay}
          />
        );
      })}
    </div>
  );
});

/** Posters and quality marks resolved in the background, keyed by the item's detail URL. */
const posterCache = new LruMap<string, { logo?: string; quality?: string }>(500);

interface SimilarEntry {
  id: string;
  media: MediaItem;
  sortTs: number;
  dateKey: number;
}

type ListSortMode = 'default' | 'name_asc' | 'name_desc' | 'seeds' | 'year';

interface PortalPageSnapshot {
  page: PortalPage;
  similarGroups: { year: number; items: SimilarEntry[] }[];
  similarNextYear: number;
  listSortMode: ListSortMode;
  groupKey: string;
}

/** In-memory page state snapshots so pressing Back from a similar/nested page keeps "Find more" & similar results intact. */
const portalPageCache = new LruMap<string, PortalPageSnapshot>(20);

function stripQuery(u?: string): string {
  if (!u) return '';
  const idx = u.indexOf('?');
  return idx >= 0 ? u.slice(0, idx) : u;
}

const CYR_TO_LAT: Record<string, string> = {
  '\u0430': 'a', '\u0431': 'b', '\u0432': 'v', '\u0433': 'g', '\u0434': 'd',
  '\u0435': 'e', '\u0451': 'e', '\u0436': 'zh', '\u0437': 'z', '\u0438': 'i',
  '\u0439': 'y', '\u043a': 'k', '\u043b': 'l', '\u043c': 'm', '\u043d': 'n',
  '\u043e': 'o', '\u043f': 'p', '\u0440': 'r', '\u0441': 's', '\u0442': 't',
  '\u0443': 'u', '\u0444': 'f', '\u0445': 'h', '\u0446': 'ts', '\u0447': 'ch',
  '\u0448': 'sh', '\u0449': 'shch', '\u044a': '', '\u044b': 'y', '\u044c': '',
  '\u044d': 'e', '\u044e': 'yu', '\u044f': 'ya',
};

/** Transliterated Latin fingerprint so `Zvezdy.05.12.2026.mkv` matches Cyrillic show titles. */
function translitKey(text?: string): string {
  const base = favoriteNameKey(text);
  if (!base) return '';
  let out = '';
  for (let i = 0; i < base.length; i++) {
    const ch = base[i];
    out += CYR_TO_LAT[ch] !== undefined ? CYR_TO_LAT[ch] : ch;
  }
  return out.length >= 3 ? out : '';
}

function extractMediaSortMeta(item: MediaItem): { sortTs: number; dateKey: number } {
  const idDate = parseDateKeyFromText(item.id) || parseDateKeyFromText(item.detailUrl);
  const badgeDate = parseDateKeyFromText(item.badge);
  const nameDate = parseDateKeyFromText(item.name);
  const dateKey = idDate || badgeDate || nameDate || 0;
  let bumpedMs = 0;
  if (typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 1_000_000_000) {
    bumpedMs = item.duration < 1e12 ? item.duration * 1000 : item.duration;
  }
  const sortTs = dateKeyToTs(dateKey) || bumpedMs || 0;
  return { sortTs, dateKey };
}

/** Tile badge: release size plus the swarm, seeds green and leechers red. */
function swarmBadge(item: MediaItem): JSX.Element | undefined {
  const hasSeeds = item.seeds != null;
  const hasLeech = item.leeches != null;
  if (!item.size && !hasSeeds && !hasLeech) return undefined;
  return (
    <span class="swarm">
      {item.size ? <span>{item.size}</span> : null}
      {item.size && (hasSeeds || hasLeech) ? ' · ' : null}
      {hasSeeds ? <span class="seed-count">↑{item.seeds}</span> : null}
      {hasSeeds && hasLeech ? ' ' : null}
      {hasLeech ? <span class="leech-count">↓{item.leeches}</span> : null}
    </span>
  );
}

/** Extracts a chronological YYYYMMDD key from `YYYY-MM-DD` or `DD.MM.YYYY` inside text (0 if none). */
function parseDateKeyFromText(text?: string): number {
  if (!text) return 0;
  const iso = /(?:^|[^\d])((?:19|20)\d{2})[-./](0?[1-9]|1[0-2])[-./](0?[1-9]|[12]\d|3[01])(?:$|[^\d])/.exec(text);
  if (iso) {
    return Number(iso[1]) * 10000 + Number(iso[2]) * 100 + Number(iso[3]);
  }
  const dmy = /(?:^|[^\d])(0?[1-9]|[12]\d|3[01])[.-](0?[1-9]|1[0-2])[.-]((?:19|20)\d{2})(?:$|[^\d])/.exec(text);
  if (dmy) {
    return Number(dmy[3]) * 10000 + Number(dmy[2]) * 100 + Number(dmy[1]);
  }
  return 0;
}

function dateKeyToTs(key: number): number {
  if (key <= 0) return 0;
  const y = Math.floor(key / 10000);
  const m = Math.floor((key % 10000) / 100);
  const d = key % 100;
  return Date.UTC(y, m - 1, d);
}

function formatDateDDMMYYYY(d: number, m: number, y: number): string {
  return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}

/** Extracts display date/episode label and chronological sort timestamp for a similar catalog item. */
function extractSimilarReleaseMeta(item: CatalogItem): { label: string; sortTs: number } {
  const badge = (item.badge || '').trim();
  const badgeDateKey = parseDateKeyFromText(badge);
  const idMatch = /:((?:19|20)\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?=$|[^0-9])/.exec(item.id || '');
  const idDateKey = idMatch ? Number(idMatch[1]) * 10000 + Number(idMatch[2]) * 100 + Number(idMatch[3]) : 0;
  const titleDateKey = parseDateKeyFromText(item.title);

  let bumpedMs = 0;
  if (typeof item.bumpedAt === 'number' && Number.isFinite(item.bumpedAt) && item.bumpedAt > 0) {
    bumpedMs = item.bumpedAt < 1e12 ? item.bumpedAt * 1000 : item.bumpedAt;
  }

  let label = badge;
  if (!label && idMatch) {
    label = formatDateDDMMYYYY(Number(idMatch[3]), Number(idMatch[2]), Number(idMatch[1]));
  }
  if (!label && bumpedMs > 0) {
    const dt = new Date(bumpedMs);
    if (!Number.isNaN(dt.getTime())) {
      label = formatDateDDMMYYYY(dt.getDate(), dt.getMonth() + 1, dt.getFullYear());
    }
  }

  const sortTs =
    dateKeyToTs(idDateKey) ||
    dateKeyToTs(badgeDateKey) ||
    dateKeyToTs(titleDateKey) ||
    bumpedMs ||
    0;

  return { label, sortTs };
}

function extractItemYear(item: MediaItem): number {
  const explicit = Number(item.year);
  if (Number.isFinite(explicit) && explicit > 1900 && explicit < 2100) return explicit;
  const m = /(?:^|[^\d])((?:19[5-9]\d|20[0-3]\d))(?:$|[^\d])/.exec(item.name || '');
  return m ? Number(m[1]) : 0;
}

/**
 * Stably sorts showcase card releases:
 *  - Tier 0: active torrents (`seeds > 0`), descending by seed count.
 *  - Tier 1: online/direct sources without a numeric seed count, original order.
 *  - Tier 2: dead torrents (`seeds <= 0`), original order.
 */
export function sortShowcaseReleases(items: MediaItem[]): MediaItem[] {
  if (items.length <= 1) return items;
  return items
    .map((item, idx) => {
      const hasSeeds = typeof item.seeds === 'number' && Number.isFinite(item.seeds);
      const tier = !hasSeeds ? 1 : item.seeds! > 0 ? 0 : 2;
      return { item, idx, tier, seeds: hasSeeds ? item.seeds! : -1 };
    })
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.tier === 0 && a.seeds !== b.seeds) return b.seeds - a.seeds;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

/** Natural ascending comparator for release/episode/file lists (chronological when both carry dates). */
function compareItemsNatural(a: MediaItem, b: MediaItem): number {
  if (typeof a.number === 'number' && typeof b.number === 'number' && a.number !== b.number) {
    return a.number - b.number;
  }
  const dateA = parseDateKeyFromText(a.name);
  const dateB = parseDateKeyFromText(b.name);
  if (dateA > 0 && dateB > 0 && dateA !== dateB) {
    return dateA - dateB;
  }
  const cmp = (a.name || '').localeCompare(b.name || '', undefined, {
    numeric: true,
    sensitivity: 'base',
  });
  if (cmp !== 0) return cmp;
  return (a.id || '').localeCompare(b.id || '', undefined, { numeric: true });
}

const FEED_LABEL_KEYS: Record<string, string> = {
  movies: 'home.row.movies',
  series: 'home.row.series',
  series_ru: 'home.row.series_ru',
  series_int: 'home.row.series_int',
  tvshows: 'home.row.tvshows',
  humor: 'home.row.humor',
  top_rated: 'home.row.top_rated',
  watching: 'home.row.watching',
  uhd: 'home.row.uhd',
};

function inferCategoryLabelFromUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const m = /^novinki:\/\/(?:item|feed)\/([^/?#]+)/i.exec(rawUrl);
  if (!m) return '';
  const feed = decodeURIComponent(m[1]).toLowerCase();
  const key = FEED_LABEL_KEYS[feed];
  return key ? t(key) : '';
}

export function PortalScreen({
  sourceId,
  url,
  title,
  categoryLabel,
}: {
  sourceId: string;
  url: string;
  title?: string;
  categoryLabel?: string;
}): JSX.Element {
  const source = getSource(sourceId);
  const favSet = favoriteSet.value;
  const favNameSet = favoriteNameSet.value;
  const favIdSet = favoriteItemIdSet.value;
  const historyList = history.value;
  const seriesList = seriesProgress.value;
  const catalogBase = resolveCatalogBase();
  const [page, setPage] = useState<PortalPage | null>(null);
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const [sourceMenuPos, setSourceMenuPos] = useState<{ top: number; left: number; minWidth: number } | null>(null);
  const sourceFilterBtnRef = useRef<HTMLButtonElement | null>(null);
  const [similarGroups, setSimilarGroups] = useState<{ year: number; items: SimilarEntry[] }[]>([]);
  const [similarNextYear, setSimilarNextYear] = useState<number>(() => new Date().getFullYear());
  const [similarLoadingYear, setSimilarLoadingYear] = useState<number | null>(null);
  const [similarPreview, setSimilarPreview] = useState<MediaItem | null>(null);
  const [listSortMode, setListSortMode] = useState<ListSortMode>('default');
  const similarAbortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [groupKey, setGroupKey] = useState('all');
  const [filter, setFilter] = useState('');
  const [detailId, setDetailId] = useState('');
  const [nextUrl, setNextUrl] = useState<string | undefined>();
  const [loadingNext, setLoadingNext] = useState(false);
  const [nextError, setNextError] = useState('');
  const [clock, setClock] = useState(Date.now());
  const [renderLimit, setRenderLimit] = useState(1000);
  const [bgStatus, setBgStatus] = useState('');
  const [searchingMore, setSearchingMore] = useState(false);
  const [moreStatus, setMoreStatus] = useState('');
  const [trailerLoading, setTrailerLoading] = useState(false);
  const autoFocused = useRef(false);
  const restoreView = useRef<ReturnType<typeof recallPortalView> | null>(null);
  const loadToken = useRef(0);
  const bgAbortRef = useRef<AbortController | null>(null);
  const moreAbortRef = useRef<AbortController | null>(null);
  const trailerAbortRef = useRef<AbortController | null>(null);
  const loadingNextRef = useRef(false);
  const loadedUrlsRef = useRef<Set<string>>(new Set());
  /** URL of the page currently on screen: an in-flight loadMore for another
   *  page must not append its items to this one (that mixed a catalog into a
   *  torrent's file list). */
  const pageUrlRef = useRef('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastFolderKey = useRef('all');
  const pendingFolderFocus = useRef<'row' | 'folder' | ''>('');
  const focusIndexRef = useRef(0);
  const posterGenRef = useRef(0);
  const posterActiveRef = useRef(0);
  const posterQueueRef = useRef<Array<{ item: MediaItem; index: number; target: string }>>([]);
  const posterAttemptedRef = useRef<Set<string>>(new Set());
  const [view, setView] = useState<'list' | 'grid'>(() => {
    try {
      return localStorage.getItem('asp4.portalView') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });

  const resolvedCategoryLabel = useMemo(() => {
    if (categoryLabel) return categoryLabel;
    for (const entry of routeStack.value) {
      if (entry.name === 'portal' && entry.sourceId === sourceId && entry.categoryLabel) {
        return entry.categoryLabel;
      }
    }
    return inferCategoryLabelFromUrl(url) || inferCategoryLabelFromUrl(page?.url);
  }, [categoryLabel, routeStack.value, sourceId, url, page?.url, lang.value]);

  // Small clickable path in the header: category/source > item > nested release.
  const breadcrumbs = useMemo(() => {
    const entries: { label?: string; index: number }[] = [];
    routeStack.value.forEach((entry, index) => {
      if (entry.name === 'portal' && entry.sourceId === sourceId) {
        entries.push({ label: entry.title, index });
      }
    });
    if (!entries.length) return [];
    const result: { label: string; onClick: () => void }[] = [];
    const add = (label: string | undefined, index: number): void => {
      const text = String(label || '').trim();
      if (!text) return;
      if (result.length && result[result.length - 1].label === text) return;
      result.push({ label: text, onClick: () => void goToRoute(index) });
    };
    const rootIndex = entries[0].index > 0 ? entries[0].index - 1 : entries[0].index;
    const rootCrumb = resolvedCategoryLabel || source?.name || entries[0].label;
    add(rootCrumb, rootIndex);
    for (const entry of entries) add(entry.label, entry.index);
    const current = title || page?.title;
    if (current) add(current, entries[entries.length - 1].index);
    return result;
  }, [sourceId, source?.name, resolvedCategoryLabel, routeStack.value, title, page?.title]);

  // The catalog also carries TV channels: like the original sergPlayer, the
  // guide is loaded for this source and each live row shows its current show.
  const epgRuntime = sourceId ? epgRuntimes.value[sourceId] : undefined;
  const epg = epgRuntime?.data;
  const tz = settings.value.timezoneOffset;
  const epgIndex = useMemo(() => (epg ? epgProgrammeIndex(epg) : undefined), [epg]);
  const epgChannels = useMemo(() => (epg ? epgChannelMap(epg) : null), [epg]);


  // Release and file-list pages are list-only: their value is the description
  // panel, so the tile view is not offered there.
  const listOnly = !!page?.forceList;
  const gridView = view === 'grid' && !listOnly;

  const switchView = (): void => {
    const next = view === 'list' ? 'grid' : 'list';
    setView(next);
    try {
      localStorage.setItem('asp4.portalView', next);
    } catch {
      /* storage unavailable */
    }
  };

  const nestedPage = !!source && resolveUrl(url) !== resolveUrl(source.url);
  const appendCardItems = (targetUrl: string, incoming: MediaItem[]): void => {
    if (!incoming.length) return;
    setPage((current) => {
      if (!current || current.url !== targetUrl) return current;
      const added = dedupeCardItems(current.items, incoming);
      if (!added.length) return current;
      const newGroups = added.map((item) => item.group || t('portal.noGroup'));
      return {
        ...current,
        items: [...current.items, ...added],
        groups: Array.from(new Set([...current.groups, ...newGroups])),
        warnings: [],
      };
    });
  };

  const load = (force = false): void => {
    const token = ++loadToken.current;
    try { bgAbortRef.current?.abort(); } catch { /* ignore */ }
    try { moreAbortRef.current?.abort(); } catch { /* ignore */ }
    bgAbortRef.current = null;
    moreAbortRef.current = null;
    setBgStatus('');
    setSearchingMore(false);
    setMoreStatus('');

    const cacheKey = portalViewKey(sourceId, url);
    if (force) {
      portalPageCache.delete(cacheKey);
      if (pageUrlRef.current && pageUrlRef.current !== url) {
        portalPageCache.delete(portalViewKey(sourceId, pageUrlRef.current));
      }
      setSimilarGroups([]);
      setSimilarNextYear(new Date().getFullYear());
      setListSortMode('default');
    } else {
      const snap = portalPageCache.get(cacheKey);
      if (snap) {
        const memory =
          recallPortalView(portalViewKey(sourceId, snap.page.url)) ??
          recallPortalView(cacheKey);
        restoreView.current = memory ?? null;
        setPage(snap.page);
        setSimilarGroups(snap.similarGroups);
        setSimilarNextYear(snap.similarNextYear);
        setListSortMode(snap.listSortMode || 'default');
        setGroupKey(memory?.groupKey ?? snap.groupKey ?? 'all');
        setFilter(memory?.filter ?? '');
        const remembered = memory && snap.page.items.some((item) => item.id === memory.itemId) ? memory.itemId : '';
        setDetailId(remembered || snap.page.items[0]?.id || snap.page.card?.meta.id || '');
        setNextUrl(snap.page.nextPageUrl);
        setLoading(false);
        setError('');
        setLoadingNext(false);
        setNextError('');
        loadingNextRef.current = false;
        pageUrlRef.current = snap.page.url;
        loadedUrlsRef.current = new Set([snap.page.url]);
        return;
      }
    }
    // A PHP/FXML parser can expose nested pages even when its source URL has
    // no .fxml/.json suffix. Only the source root uses the cached playlist;
    // every deeper URL is loaded as a portal page.
    const direct = !!source && !isPortalSource(source) && !nestedPage;
    const warmHit = !force && !direct ? peekPortalPage(url) : undefined;
    const busyTok = !warmHit ? beginBusy() : 0;
    if (!warmHit) setLoading(true);
    setError('');
    const task = direct
      ? ensurePlaylist(source, { force }).then((playlist): PortalPage => {
          if (!playlist) throw new Error(runtimes.value[source.id]?.error || t('tv.loadFailed'));
          return {
            url: source.url,
            title: playlist.title || source.name || title || t('portal.title'),
            items: isKidsProfileActive() ? playlist.items.filter((item) => isAllowedForKidsItem(item)) : playlist.items,
            groups: playlist.groups,
            warnings: playlist.warnings,
            fetchedAt: playlist.fetchedAt,
          };
        })
      : loadPortalPage(url, title, { force, source });
    void task
      .then((loaded) => {
        // A slow page must not overwrite a newer one (the user may press Back
        // before the nested page has finished loading).
        if (token !== loadToken.current) return;
        const cachedCard = loaded.card ? getCachedCardItems(loaded.url) : null;
        const mergedItems = cachedCard?.items.length
          ? [...loaded.items, ...dedupeCardItems(loaded.items, cachedCard.items)]
          : loaded.items;
        const mergedGroups = cachedCard?.items.length
          ? Array.from(new Set([...loaded.groups, ...mergedItems.map((i) => i.group || t('portal.noGroup'))]))
          : loaded.groups;
        const finalPage = mergedItems !== loaded.items
          ? { ...loaded, items: mergedItems, groups: mergedGroups, warnings: mergedItems.length ? [] : loaded.warnings }
          : loaded;
        setPage(finalPage);
        // Coming back from a nested page: restore the group, filter and row.
        const memory =
          recallPortalView(portalViewKey(sourceId, finalPage.url)) ??
          recallPortalView(portalViewKey(sourceId, url));
        restoreView.current = memory ?? null;
        setGroupKey(memory?.groupKey ?? 'all');
        setFilter(memory?.filter ?? '');
        const remembered = memory && finalPage.items.some((item) => item.id === memory.itemId) ? memory.itemId : '';
        setDetailId(remembered || finalPage.items[0]?.id || finalPage.card?.meta.id || '');
        setNextUrl(finalPage.nextPageUrl);
        setLoadingNext(false);
        setNextError('');
        loadingNextRef.current = false;
        pageUrlRef.current = finalPage.url;
        loadedUrlsRef.current = new Set([finalPage.url]);
        if (!memory && scrollRef.current) scrollRef.current.scrollTop = 0;

        if (finalPage.card?.missingResources?.length) {
          const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          bgAbortRef.current = ctrl;
          void runMissingResourceSearch(finalPage.url, finalPage.card, {
            existingItems: finalPage.items,
            signal: ctrl?.signal,
            onProgress: (names) => {
              if (token !== loadToken.current || pageUrlRef.current !== finalPage.url) return;
              setBgStatus(names.length ? t('portal.bgSearching', { names: names.join(', ') }) : '');
            },
            onItems: (items) => {
              if (token !== loadToken.current) return;
              appendCardItems(finalPage.url, items);
            },
          }).finally(() => {
            if (token === loadToken.current && pageUrlRef.current === finalPage.url) {
              setBgStatus('');
            }
          });
        }

        // A page whose only item is a playable file is never shown: that is a
        // prokladka ("Смотреть"). Play it at once and drop the page from the
        // history, so Back from the player lands on the catalog instead of the
        // one-row page that would auto-play again.
        const only = finalPage.items.length === 1 ? finalPage.items[0] : null;
        // The read-first page is for the tile catalog, where no description
        // panel exists. Coming from the list view (including forceList cards)
        // the panel already showed the text, so the release plays straight away.
        const openerView = openerViewByUrl.get(url) ?? view;
        const keepPage =
          !!only && only.directPlay === false && (openerView === 'grid' || only.keepInList === true);
        if (!finalPage.card && only && only.kind === 'movie' && !keepPage) {
          const origin = recallCardOrigin(finalPage.url);
          const autoPoster = origin?.poster || only.logo;
          const autoTitle = origin?.seriesTitle || cleanHistoryTitle(finalPage.title);
          const autoList: PlaybackListContext | undefined =
            autoPoster || origin?.cardId || autoTitle || origin?.imdbId
              ? {
                  pageTitle: autoTitle,
                  ...(origin?.cardId ? { cardId: origin.cardId } : {}),
                  ...(origin?.kpId ? { kpId: origin.kpId } : {}),
                  ...(origin?.imdbId ? { imdbId: origin.imdbId } : {}),
                  ...(autoTitle ? { seriesTitle: autoTitle } : {}),
                  ...(autoPoster ? { poster: autoPoster } : {}),
                  ...(origin?.catalogLatestNum ? { catalogLatestNum: origin.catalogLatestNum } : {}),
                }
              : undefined;
          const enrichedOnly = autoPoster && !only.logo ? { ...only, logo: autoPoster } : only;
          playItems([enrichedOnly], 0, sourceId, source?.name || title || t('portal.title'), 0, autoList);
          window.setTimeout(() => {
            const top = routeStack.value[routeStack.value.length - 1] as unknown as { url?: string } | undefined;
            if (top && top.url === finalPage.url) goBack();
          }, 0);
        }
      })
      .catch((caught) => {
        if (token !== loadToken.current) return;
        const msg = describeFetchError(caught);
        if (routeStack.value.length > 1 && isAuthErrorMessage(msg)) {
          toast(msg, 'error', 4500);
          goBack();
          return;
        }
        setError(msg);
      })
      .finally(() => {
        if (busyTok) endBusy(busyTok);
        if (token === loadToken.current) setLoading(false);
      });
  };

  const loadMore = (): void => {
    if (!nextUrl || loadingNextRef.current) return;
    const startedFor = pageUrlRef.current;
    loadingNextRef.current = true;
    setLoadingNext(true);
    setNextError('');
    void (async () => {
      try {
        let requestUrl: string | undefined = nextUrl;
        let appended: MediaItem[] = [];
        let nextGroups: string[] = [];
        let next: string | undefined;
        for (let step = 0; step < 3 && requestUrl; step++) {
          const extra = await loadPortalPage(requestUrl, title, { source });
          loadedUrlsRef.current.add(extra.url);
          nextGroups = [...nextGroups, ...extra.groups];
          const existing = new Set([...(page?.items || []), ...appended].map((item) => `${item.id}|${item.url}`));
          const added = extra.items.filter((item) => !existing.has(`${item.id}|${item.url}`));
          appended = [...appended, ...added];
          const candidate = extra.nextPageUrl;
          next = candidate && candidate !== extra.url && !loadedUrlsRef.current.has(candidate) ? candidate : undefined;
          requestUrl = next && !added.length ? next : undefined;
        }
        setPage((current) =>
          current && current.url === startedFor
            ? {
                ...current,
                items: [...current.items, ...appended],
                groups: Array.from(new Set([...current.groups, ...nextGroups])),
              }
            : current,
        );
        if (pageUrlRef.current === startedFor) setNextUrl(next);
      } catch (caught) {
        setNextError(describeFetchError(caught));
      } finally {
        loadingNextRef.current = false;
        setLoadingNext(false);
      }
    })();
  };

  useEffect(() => load(false), [url, sourceId]);

  useEffect(() => {
    return () => {
      try { bgAbortRef.current?.abort(); } catch { /* ignore */ }
      try { moreAbortRef.current?.abort(); } catch { /* ignore */ }
      try { similarAbortRef.current?.abort(); } catch { /* ignore */ }
    };
  }, []);

  useEffect(() => {
    try { similarAbortRef.current?.abort(); } catch { /* ignore */ }
    similarAbortRef.current = null;
    setSimilarLoadingYear(null);
    setSimilarPreview(null);
    setSourceMenuOpen(false);
    if (!portalPageCache.get(portalViewKey(sourceId, url))) {
      setSimilarGroups([]);
      setSimilarNextYear(new Date().getFullYear());
      setListSortMode('default');
    }
  }, [url, sourceId]);

  // Keep snapshot up to date whenever page items ("Find more"), similar results, sort or group change.
  useEffect(() => {
    if (loading || !page || pageUrlRef.current !== page.url) return;
    const snap: PortalPageSnapshot = {
      page,
      similarGroups,
      similarNextYear,
      listSortMode,
      groupKey,
    };
    portalPageCache.set(portalViewKey(sourceId, url), snap);
    if (page.url !== url) {
      portalPageCache.set(portalViewKey(sourceId, page.url), snap);
    }
  }, [loading, page, similarGroups, similarNextYear, listSortMode, groupKey, sourceId, url]);

  useEffect(() => {
    return () => {
      trailerAbortRef.current?.abort();
      trailerAbortRef.current = null;
      setTrailerLoading(false);
    };
  }, [url]);

  const handleWatchTrailer = useCallback((): void => {
    const q = page?.card?.query;
    if (trailerLoading || !q?.title) return;
    trailerAbortRef.current?.abort();
    const ctrl = new AbortController();
    trailerAbortRef.current = ctrl;
    setTrailerLoading(true);
    const poster = q.poster || page?.card?.meta?.logo;
    void resolveTrailersForCard(
      {
        title: q.title,
        origTitle: q.origTitle,
        year: q.year,
        kind: q.kind,
        ru: q.ru,
        country: q.country || page?.card?.meta?.country,
        poster,
      },
      ctrl.signal,
    )
      .then((trailers) => {
        if (ctrl.signal.aborted) return;
        if (!trailers.length) {
          toast(t('portal.trailerNotFound'), 'info', 2500);
          return;
        }
        const items: MediaItem[] = trailers.map((tr) => ({
          id: `trailer:${tr.id}`,
          name: tr.title,
          url: tr.url,
          kind: 'movie',
          logo: tr.poster || poster,
          group: t('portal.trailer'),
          duration: tr.durationSec,
          noHistory: true,
          forceNative: true,
        }));
        playerController.open(items, 0, 'trailer', t('portal.trailer'), 0);
        setActiveScope('overlay', { focus: false });
      })
      .finally(() => {
        if (trailerAbortRef.current === ctrl) {
          trailerAbortRef.current = null;
          setTrailerLoading(false);
        }
      });
  }, [page, trailerLoading]);

  const handleSearchMore = useCallback((): void => {
    if (!page?.card || searchingMore) return;
    const targetUrl = page.url;
    const card = page.card;
    const token = loadToken.current;
    try { moreAbortRef.current?.abort(); } catch { /* ignore */ }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    moreAbortRef.current = ctrl;
    setSearchingMore(true);
    setMoreStatus(t('portal.searchingMore'));
    void runSearchMore(targetUrl, card, {
      existingItems: page.items,
      signal: ctrl?.signal,
      onProgress: (names) => {
        if (token !== loadToken.current || pageUrlRef.current !== targetUrl) return;
        setMoreStatus(names.length ? t('portal.bgSearching', { names: names.join(', ') }) : t('portal.searchingMore'));
      },
      onItems: (items) => {
        if (token !== loadToken.current) return;
        appendCardItems(targetUrl, items);
      },
    })
      .then(({ added, totalSearchers }) => {
        if (token !== loadToken.current || pageUrlRef.current !== targetUrl) return;
        if (totalSearchers === 0) {
          toast(t('portal.noSearchersInstalled'), 'info');
        } else if (added > 0) {
          toast(t('portal.foundMore', { n: added }), 'success');
        } else {
          toast(t('portal.nothingMore'), 'info');
        }
      })
      .finally(() => {
        if (token === loadToken.current && pageUrlRef.current === targetUrl) {
          setSearchingMore(false);
          setMoreStatus('');
        }
      });
  }, [page, searchingMore]);

  useEffect(() => {
    autoFocused.current = false;
  }, [url, sourceId]);

  useEffect(() => {
    if (loading || error || !page?.items.length || autoFocused.current) return;
    const raf = requestAnimationFrame(() => {
      if (autoFocused.current || hasDialog()) return;
      const memory = restoreView.current;
      if (memory) {
        const target = Array.from(
          scrollRef.current?.querySelectorAll<HTMLElement>('.portal-row, .tile') ?? [],
        ).find((element) => element.dataset.itemId === memory.itemId);
        if (target) {
          restoreView.current = null;
          if (scrollRef.current) scrollRef.current.scrollTop = memory.scrollTop;
          if (hasDetailPanel) setDetailId(memory.itemId);
          focusElement(target);
          autoFocused.current = true;
          return;
        }
        const idx = visible.findIndex((entry) => entry.id === memory.itemId);
        if (idx >= renderLimit && visible.length > renderLimit) {
          setRenderLimit(idx + 50);
          return;
        }
        // The remembered row lives on a page that has not been appended yet.
        if (nextUrl && !loadingNextRef.current) {
          loadMore();
          return;
        }
        restoreView.current = null;
      }
      if (focusFirst('content')) autoFocused.current = true;
    });
    return () => cancelAnimationFrame(raf);
  }, [loading, error, page, nextUrl, renderLimit, gridView]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (!['info', 'menu', 'long-ok'].includes(command)) return false;
      const focused = focusedElement();
      const tile = focused?.closest<HTMLElement>('[data-item-id]');
      const itemId = tile?.getAttribute('data-item-id');
      const item = page?.items.find((entry) => entry.id === itemId);
      if (!item) return false;
      if (command === 'long-ok') {
        if (item.searchOn) return false;
        const list: PlaybackListContext | undefined =
          page && page.forceList && page.items.filter((entry) => entry.kind !== 'page').length > 1
            ? {
                pageUrl: page.url,
                pageTitle: page.title,
                itemId: item.id,
                index: Math.max(0, page.items.findIndex((entry) => entry.id === item.id)),
              }
            : undefined;
        const added = toggleFavorite(sourceId, item.id, {
          item,
          source,
          sourceName: source?.name || title || page?.title || '',
          list,
        });
        toast(added ? t('toast.favAdded') : t('toast.favRemoved'), added ? 'success' : 'info', 1800);
        return true;
      }
      openDialog({
        kind: 'info',
        title: item.name,
        text: [item.group, item.description, item.url].filter(Boolean).join('\n'),
      });
      return true;
    });
    return remove;
  }, [page, sourceId, source, title]);

  // Countries hidden in Settings drop their sections everywhere: folder tabs,
  // folder counts and the rows themselves.
  const hidden = settings.value.hiddenCountries;
  const isHiddenCountry = useCallback(
    (text: string | undefined): boolean => {
      const code = countryOf(text);
      return !!code && hidden.includes(code);
    },
    [hidden],
  );
  const pageItems = useMemo(
    () => (page?.items || []).filter((item) => !isHiddenCountry(item.name) && !isHiddenCountry(item.group)),
    [page, isHiddenCountry],
  );
  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const noGroup = t('portal.noGroup');
    for (const item of pageItems) {
      const group = item.group || noGroup;
      counts.set(group, (counts.get(group) || 0) + 1);
    }
    return counts;
  }, [pageItems, lang.value]);

  const groups = useMemo(() => {
    if (!page) return [];
    return [{ id: 'all', name: t('common.all'), count: pageItems.length }, ...page.groups
      .filter((group) => !isHiddenCountry(group))
      .map((group) => ({
      id: `g:${group}`,
      name: group,
      count: groupCounts.get(group) || 0,
    }))];
  }, [page, pageItems, groupCounts, isHiddenCountry, lang.value]);

  const directSource = !!source && !isPortalSource(source) && !nestedPage;
  const folderGroups = useMemo(
    () => (page?.groups || []).filter((group) => group !== t('portal.noGroup') && !isHiddenCountry(group)),
    [page, isHiddenCountry],
  );
  const rootItems = useMemo(
    () => pageItems.filter((item) => !item.group || item.group === t('portal.noGroup')),
    [pageItems],
  );
  // Folders are only useful for direct M3U/Xtream-style lists. A single group
  // with no root channels is clearer as a plain list.
  const hasFolders = directSource && (folderGroups.length > 1 || (folderGroups.length > 0 && rootItems.length > 0));
  const folderRoot = hasFolders && groupKey === 'all' && !filter;
  const folders = useMemo(() => {
    if (!hasFolders || !page) return [];
    const result = folderGroups.map((group) => ({
      key: `g:${group}`,
      name: group,
      count: groupCounts.get(group) || 0,
    }));
    if (rootItems.length) {
      result.unshift({ key: 'root', name: t('portal.rootFolder'), count: rootItems.length });
    }
    return result;
  }, [hasFolders, page, folderGroups, groupCounts, rootItems, lang.value]);

  useEffect(() => {
    // Only pages that actually list TV channels need the guide. Loading it for
    // the root menu (13 page links) made the first seconds of navigation lag.
    if (!source || !page?.items.some((item) => item.kind === 'live')) return;
    // For a flat >1500-channel list, wait until the first group is opened; the
    // folder screen itself has no channel rows. Pass the loaded playlist so an
    // M3U `url-tvg` address is used instead of the global fallback.
    const large = page.items.length > 1500;
    if (large && !directSource) return;
    if (hasFolders && groupKey === 'all' && !filter) return;
    const playlist = runtimes.value[source.id]?.playlist;
    const timer = window.setTimeout(() => void ensureEpg(source, playlist), large ? 2000 : 0);
    return () => clearTimeout(timer);
  }, [source?.id, source?.updatedAt, page, groupKey, filter, hasFolders, directSource]);

  const openFolder = (key: string): void => {
    lastFolderKey.current = key;
    pendingFolderFocus.current = 'row';
    setGroupKey(key);
    setFilter('');
  };

  const returnToFolders = (): void => {
    pendingFolderFocus.current = 'folder';
    setGroupKey('all');
    setFilter('');
  };

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (hasDialog() || player.value.open) return false;
      if (command === 'back' && hasFolders && groupKey !== 'all') {
        returnToFolders();
        return true;
      }
      return false;
    });
    return remove;
  }, [hasFolders, groupKey]);

  const filteredRaw = useMemo(() => {
    if (!page) return [];
    const needle = filter.trim().toLowerCase();
    return pageItems.filter((item) => {
      if (groupKey === 'root' && item.group && item.group !== t('portal.noGroup')) return false;
      if (groupKey.startsWith('g:') && (item.group || t('portal.noGroup')) !== groupKey.slice(2)) return false;
      if (needle && !item.name.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [pageItems, groupKey, filter]);

  const filtered = useMemo(() => {
    const hasServerSorts = (page?.sorts?.length ?? 0) > 0;
    if (folderRoot || hasServerSorts || filteredRaw.length <= 1) return filteredRaw;
    const hasStaticCard = Boolean(page?.card);
    const isDetailList = !hasStaticCard && Boolean(
      page?.forceList ||
        page?.items.some((item) => item.kind === 'live'),
    );
    if (listSortMode === 'name_asc') {
      return [...filteredRaw].sort((a, b) => compareItemsNatural(a, b));
    }
    if (listSortMode === 'name_desc') {
      return [...filteredRaw].sort((a, b) => compareItemsNatural(b, a));
    }
    if (listSortMode === 'seeds') {
      return filteredRaw
        .map((item, idx) => ({ item, idx, seeds: typeof item.seeds === 'number' && Number.isFinite(item.seeds) ? item.seeds : -1 }))
        .sort((a, b) => (b.seeds !== a.seeds ? b.seeds - a.seeds : a.idx - b.idx))
        .map((entry) => entry.item);
    }
    if (listSortMode === 'year') {
      return [...filteredRaw].sort((a, b) => extractItemYear(b) - extractItemYear(a));
    }
    if (hasStaticCard) {
      return sortShowcaseReleases(filteredRaw);
    }
    if (!gridView && isDetailList) {
      return [...filteredRaw].sort((a, b) => compareItemsNatural(a, b));
    }
    return filteredRaw;
  }, [filteredRaw, gridView, folderRoot, page, listSortMode]);

  const visible = folderRoot ? [] : filtered;

  useEffect(() => {
    setRenderLimit(1000);
  }, [page?.url, groupKey, filter]);

  const renderedItems = useMemo(() => visible.slice(0, renderLimit), [visible, renderLimit]);
  const displayItems = renderedItems;
  const displayLength = useRef(displayItems.length);
  displayLength.current = displayItems.length;

  const needsEpgClock = useMemo(
    () => !!epg && !folderRoot && !gridView && renderedItems.some((item) => item.kind === 'live'),
    [epg, folderRoot, gridView, renderedItems],
  );

  useEffect(() => {
    if (!needsEpgClock) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [needsEpgClock]);

  const epgClock = needsEpgClock ? clock : 0;

  useEffect(() => {
    const mode = pendingFolderFocus.current;
    if (!mode) return;
    pendingFolderFocus.current = '';
    const raf = requestAnimationFrame(() => {
      if (hasDialog() || player.value.open || activeScopeId() === 'overlay') return;
      const root = scrollRef.current;
      if (!root) return;
      const row = mode === 'folder'
        ? root.querySelector<HTMLElement>(`[data-folder-key="${lastFolderKey.current}"]`)
        : root.querySelector<HTMLElement>('.portal-row, .tile');
      if (row) focusElement(row);
    });
    return () => cancelAnimationFrame(raf);
  }, [groupKey, folderRoot, renderedItems.length, folders.length]);

  const cardShowKeys = useMemo(() => {
    const raw = page?.card?.query?.title || page?.title || title || '';
    const keys = new Set<string>();
    const nk = favoriteNameKey(raw);
    const tk = translitKey(raw);
    if (nk) keys.add(nk);
    if (tk) keys.add(tk);
    return keys;
  }, [page?.card?.query?.title, page?.title, title]);

  const isGenericRowItemId = (id?: string): boolean => {
    const s = String(id || '').trim();
    if (!s) return true;
    if (/^sp\.(?:torrent\.local|seedpipe|torrserve):file:\d+$/i.test(s)) return true;
    if (/^file:\d+$/i.test(s)) return true;
    if (/^\d+$/.test(s)) return true;
    return false;
  };

  const watchLookup = useMemo(() => {
    const byUrl = new Map<string, number>();
    const byKey = new Map<string, number>();
    const byTitleDate = new Map<string, number>();
    const byTitle = new Map<string, number>();
    const byDateForShow = new Map<number, number>();
    const byEpisodeForShow = new Map<string, number>();
    const pageKpId = page?.card?.query?.kpId ? String(page.card.query.kpId).trim() : '';
    const putMax = <K,>(map: Map<K, number>, key: K, val: number): void => {
      if (!key || val <= 0) return;
      const prev = map.get(key) || 0;
      if (val > prev) map.set(key, val);
    };

    for (const entry of historyList) {
      const pct =
        entry.duration > 0
          ? Math.min(1, Math.max(0, entry.position / entry.duration))
          : entry.position > 15
            ? 0.15
            : 0;
      if (pct <= 0) continue;
      if (entry.url) {
        putMax(byUrl, entry.url, pct);
        putMax(byUrl, stripQuery(entry.url), pct);
      }
      if (entry.list?.pageUrl && !/^module-items:\/\//i.test(entry.list.pageUrl)) {
        putMax(byUrl, entry.list.pageUrl, pct);
        putMax(byUrl, stripQuery(entry.list.pageUrl), pct);
      }
      if (entry.itemId && !isGenericRowItemId(entry.itemId)) {
        if (entry.sourceId) putMax(byKey, `${entry.sourceId}|${entry.itemId}`, pct);
        putMax(byKey, entry.itemId, pct);
      }
      if (entry.list?.itemId && !isGenericRowItemId(entry.list.itemId)) {
        putMax(byKey, entry.list.itemId, pct);
      }

      const dk =
        parseDateKeyFromText(entry.name) ||
        parseDateKeyFromText(entry.list?.pageTitle) ||
        parseDateKeyFromText(entry.list?.pageUrl) ||
        parseDateKeyFromText(entry.seriesTitle);
      const entryEp =
        entry.episode != null
          ? { season: entry.season, episode: entry.episode }
          : parseEpisodeInfo(entry.name);
      const hasEp = Boolean(entryEp && entryEp.episode != null);
      const titles = [entry.name, entry.list?.pageTitle, entry.seriesTitle].filter(Boolean) as string[];
      let matchesCurrentShow = Boolean(
        pageKpId && (String(entry.kpId || '') === pageKpId || String(entry.list?.kpId || '') === pageKpId),
      );
      for (const tStr of titles) {
        const nk = favoriteNameKey(tStr);
        const tk = translitKey(tStr);
        if (nk && cardShowKeys.has(nk)) matchesCurrentShow = true;
        if (tk && cardShowKeys.has(tk)) matchesCurrentShow = true;
        if (dk > 0) {
          if (nk) putMax(byTitleDate, `${nk}|${dk}`, pct);
          if (tk) putMax(byTitleDate, `${tk}|${dk}`, pct);
        } else if (!hasEp) {
          if (nk) putMax(byTitle, nk, pct);
          if (tk) putMax(byTitle, tk, pct);
        }
      }
      if (dk > 0 && matchesCurrentShow) {
        putMax(byDateForShow, dk, pct);
      }
      if (hasEp && matchesCurrentShow && entryEp && entryEp.episode != null) {
        if (entryEp.season != null) putMax(byEpisodeForShow, `s${entryEp.season}e${entryEp.episode}`, pct);
        putMax(byEpisodeForShow, `e${entryEp.episode}`, pct);
      }
    }

    const seriesByKey = new Map<string, SeriesWatchRecord>();
    for (const rec of seriesList) {
      if (rec.seriesKey) seriesByKey.set(rec.seriesKey, rec);
      const sk = normalizeSeriesKey(rec.title);
      if (sk && !seriesByKey.has(sk)) seriesByKey.set(sk, rec);
      const recPct =
        rec.lastDuration > 0
          ? Math.min(1, Math.max(0, rec.lastPosition / rec.lastDuration))
          : rec.watchedEpisodes.length > 0
            ? 0.5
            : 0;
      if (recPct > 0) {
        if (rec.pageUrl && !/^module-items:\/\//i.test(rec.pageUrl)) {
          putMax(byUrl, rec.pageUrl, recPct);
          putMax(byUrl, stripQuery(rec.pageUrl), recPct);
        }
        const recDk = parseDateKeyFromText(rec.lastItemName) || parseDateKeyFromText(rec.title);
        if (recDk > 0) {
          const nk = favoriteNameKey(rec.title);
          const tk = translitKey(rec.title);
          if (nk) putMax(byTitleDate, `${nk}|${recDk}`, recPct);
          if (tk) putMax(byTitleDate, `${tk}|${recDk}`, recPct);
          if ((nk && cardShowKeys.has(nk)) || (tk && cardShowKeys.has(tk))) {
            putMax(byDateForShow, recDk, recPct);
          }
        }
      }
    }
    return { byUrl, byKey, byTitleDate, byTitle, byDateForShow, byEpisodeForShow, seriesByKey };
  }, [historyList, seriesList, cardShowKeys, page?.card?.query?.kpId]);

  const pageSeriesRecord = useMemo(() => {
    const cardTitle = page?.card?.query?.title || page?.title || title || '';
    if (!cardTitle) return undefined;
    const sk = normalizeSeriesKey(cardTitle);
    return sk ? watchLookup.seriesByKey.get(sk) : undefined;
  }, [page?.card?.query?.title, page?.title, title, watchLookup]);

  const computeWatchProgress = useCallback(
    (item: MediaItem, releaseDateKey = 0): number => {
      if (item.kind === 'live') return 0;
      const directUrl =
        (item.url ? watchLookup.byUrl.get(item.url) || watchLookup.byUrl.get(stripQuery(item.url)) || 0 : 0) ||
        (item.detailUrl
          ? watchLookup.byUrl.get(item.detailUrl) || watchLookup.byUrl.get(stripQuery(item.detailUrl)) || 0
          : 0);
      if (directUrl > 0) return directUrl;
      if (!isGenericRowItemId(item.id)) {
        const directKey = watchLookup.byKey.get(`${sourceId}|${item.id}`) || watchLookup.byKey.get(item.id) || 0;
        if (directKey > 0) return directKey;
      }
      const epInfo = item.kind !== 'page' ? parseEpisodeInfo(item.name) : null;
      if (epInfo && epInfo.episode != null) {
        const epPct =
          (epInfo.season != null ? watchLookup.byEpisodeForShow.get(`s${epInfo.season}e${epInfo.episode}`) || 0 : 0) ||
          watchLookup.byEpisodeForShow.get(`e${epInfo.episode}`) ||
          0;
        if (epPct > 0) return epPct;
        if (pageSeriesRecord) {
          const epKey = epInfo.season != null ? `s${epInfo.season}e${epInfo.episode}` : `e${epInfo.episode}`;
          if (pageSeriesRecord.watchedEpisodes.includes(epKey)) return 1;
          if (
            (epInfo.season == null || pageSeriesRecord.lastSeason == null || pageSeriesRecord.lastSeason === epInfo.season) &&
            pageSeriesRecord.lastEpisode === epInfo.episode &&
            pageSeriesRecord.lastDuration > 0 &&
            pageSeriesRecord.lastPosition > 0
          ) {
            return Math.min(1, Math.max(0, pageSeriesRecord.lastPosition / pageSeriesRecord.lastDuration));
          }
        }
        // Specific episode rows must never fall through to series-level progress.
        return 0;
      }
      const nk = favoriteNameKey(item.name);
      const tk = translitKey(item.name);
      const dk = releaseDateKey || parseDateKeyFromText(item.name) || parseDateKeyFromText(item.badge);
      if (dk > 0) {
        const dated =
          (nk ? watchLookup.byTitleDate.get(`${nk}|${dk}`) || 0 : 0) ||
          (tk ? watchLookup.byTitleDate.get(`${tk}|${dk}`) || 0 : 0) ||
          watchLookup.byDateForShow.get(dk) ||
          0;
        if (dated > 0) return dated;
      } else {
        const titled =
          (nk ? watchLookup.byTitle.get(nk) || 0 : 0) ||
          (tk ? watchLookup.byTitle.get(tk) || 0 : 0);
        if (titled > 0) return titled;
      }
      if (item.kind !== 'page' && page?.forceList && renderedItems.length > 1) {
        return 0;
      }
      const sk = normalizeSeriesKey(item.name);
      const sRec = sk ? watchLookup.seriesByKey.get(sk) : undefined;
      if (sRec && dk === 0) {
        if (sRec.totalEpisodes && sRec.totalEpisodes > 0 && sRec.watchedEpisodes.length > 0) {
          return Math.min(1, sRec.watchedEpisodes.length / sRec.totalEpisodes);
        }
        if (sRec.lastDuration > 0 && sRec.lastPosition > 0) {
          return Math.min(1, sRec.lastPosition / sRec.lastDuration);
        }
      }
      return 0;
    },
    [watchLookup, sourceId, pageSeriesRecord, page?.forceList, renderedItems.length],
  );

  const rowProgress = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of renderedItems) {
      const p = computeWatchProgress(item);
      if (p > 0.01) map.set(item.id, p);
    }
    return map;
  }, [renderedItems, computeWatchProgress]);

  // One guide lookup per channel per clock tick. Recomputing this for every
  // row on every keypress made D-pad movement in EPG-heavy catalogs expensive.
  const rowEpg = useMemo(() => {
    const map = new Map<string, { now?: EpgProgramme; logo?: string; progressPct: number }>();
    if (!renderedItems.length) return map;
    for (const item of renderedItems) {
      if (item.kind !== 'live') continue;
      const id = epg ? channelEpgId(epg, item) : null;
      const now = id && epgClock ? nowNext(epgIndex?.get(id), epgClock).now : undefined;
      const progressPct =
        now && now.stop > now.start
          ? Math.round(Math.max(0, Math.min(1, (epgClock - now.start) / (now.stop - now.start))) * 100)
          : 0;
      map.set(item.id, {
        now,
        logo: item.logo || (id ? epgChannels?.get(id)?.icon : undefined),
        progressPct,
      });
    }
    return map;
  }, [renderedItems, epg, epgIndex, epgChannels, epgClock]);

  useEffect(() => {
    if (!visible.length) {
      if (detailId) setDetailId('');
      return;
    }
    if (!visible.some((item) => item.id === detailId)) setDetailId(visible[0].id);
  }, [page, groupKey, filter, detailId]);

  const focusedRow = visible.find((item) => item.id === detailId) || visible[0] || null;
  const detailItem = similarPreview || page?.card?.meta || focusedRow;
  const releaseInfo = !similarPreview && page?.card?.meta
    ? {
        totalCount: visible.length,
        sourceGroup: focusedRow?.group,
        quality: focusedRow?.quality,
        size: focusedRow?.size,
        seeds: focusedRow?.seeds,
        leeches: focusedRow?.leeches,
        translation: focusedRow?.translation,
      }
    : undefined;

  // Guide info for the detail panel: current programme with its description
  // and the shows coming next, like the original sergPlayer.
  const detailEpgId =
    epg && detailItem && detailItem.kind === 'live' ? channelEpgId(epg, detailItem) : null;
  const detailProgrammes = detailEpgId ? epgIndex?.get(detailEpgId) : undefined;
  const detailNow = useMemo(
    () => (detailProgrammes ? nowNext(detailProgrammes, epgClock || Date.now()).now : undefined),
    [detailProgrammes, epgClock],
  );
  const detailNext = useMemo(
    () => (detailProgrammes && detailNow ? nextProgrammes(detailProgrammes, detailNow.stop, 4) : []),
    [detailProgrammes, detailNow],
  );
  // The split/full-width decision belongs to the whole loaded catalog, not to
  // the currently focused row. Toggling it on every focus forced a full page
  // relayout (and made large channel catalogs feel slow). If at least one
  // loaded item has a description the list stays in split mode; otherwise it
  // uses the full width.
  const hasDetailPanel = useMemo(
    () => !gridView && !folderRoot && (!!page?.card?.meta || !!page?.items.some((item) => item.descriptionHtml || item.description)),
    [view, page?.items, page?.card, folderRoot],
  );

  // Parser warnings: built-in engines send i18n keys, modules send ready text.
  const warningText = (page?.warnings ?? []).map((code) => (code.includes('.') ? t(code) : code)).join(' ');
  const sorts = page?.sorts ?? [];
  const currentSort = sorts.find((entry) => entry.value === page?.sort) || sorts[0];
  const tileScale = settings.value.tileScale;
  const descScale = settings.value.descriptionFontScale;
  const stepDescFont = (delta: number): void => {
    updateSettingsDebounced({ descriptionFontScale: Math.min(175, Math.max(75, descScale + delta)) });
  };
  const descPosterScale = settings.value.descriptionPosterScale;
  const stepDescPoster = (delta: number): void => {
    updateSettingsDebounced({ descriptionPosterScale: Math.min(160, Math.max(60, descPosterScale + delta)) });
  };

  const stepTiles = (delta: number): void => {
    updateSettingsDebounced({ tileScale: Math.min(150, Math.max(25, tileScale + delta)) });
  };
  const fontScale = settings.value.catalogFontScale;
  const stepCatalogFont = (delta: number): void => {
    updateSettingsDebounced({ catalogFontScale: Math.min(175, Math.max(75, fontScale + delta)) });
  };
  const epgScale = settings.value.epgFontScale;
  const stepEpgFont = (delta: number): void => {
    updateSettingsDebounced({ epgFontScale: Math.min(175, Math.max(75, epgScale + delta)) });
  };
  // Flags found in the loaded page; toggling one hides/shows its sections.
  const countryCodes = useMemo(() => {
    const found = new Set<string>();
    for (const item of page?.items ?? []) {
      const code = countryOf(item.name) || countryOf(item.group);
      if (code) found.add(code);
    }
    return [...found].sort();
  }, [page]);

  const openCountryFilter = useCallback((): void => {
    if (!countryCodes.length) {
      toast(t('portal.countriesNone'), 'info');
      return;
    }
    const hiddenSet = new Set(settings.value.hiddenCountries);
    openDialog({
      kind: 'select',
      title: t('portal.countriesTitle'),
      options: countryCodes.map((code) => ({
        value: code,
        label: `${hiddenSet.has(code) ? '' : '✓ '}${flagOf(code)} ${countryName(code, lang.value)}`,
      })),
      onSelect: (code) => {
        const next = new Set(settings.value.hiddenCountries);
        if (next.has(code)) next.delete(code);
        else next.add(code);
        updateSettings({ hiddenCountries: [...next].sort() });
        // Keep the picker open: hiding several countries takes one visit.
        openCountryFilter();
      },
    });
  }, [countryCodes]);

  const controls = page?.controls ?? [];
  const reloadParam = (
    param: string,
    value: string,
    options: { replace?: boolean; title?: string } = {},
  ): void => {
    if (!page) return;
    navigate(
      {
        name: 'portal',
        sourceId,
        url: withPageParam(page.url, param, value),
        title: options.title || title || page.title,
      },
      { replace: options.replace !== false },
    );
  };
  const openControl = (control: (typeof controls)[number]): void => {
    if (control.type === 'search') {
      openDialog({
        kind: 'input',
        title: control.label,
        value: control.value || '',
        language: settings.value.language,
        placeholder: control.placeholder,
        onApply: (value) => {
          const query = value.trim();
          if (!query) return;
          reloadParam(control.param, query, {
            replace: false,
            title: `${control.label}: ${query}`,
          });
        },
      });
      return;
    }
    openDialog({
      kind: 'select',
      title: control.label,
      value: control.value,
      options: (control.values || []).map((entry) => ({ value: entry.value, label: entry.label })),
      onSelect: (value) => reloadParam(control.param, value),
    });
  };
  const controlText = (control: (typeof controls)[number]): string => {
    if (control.type === 'search') {
      return control.value ? `${control.label}: ${control.value}` : control.label;
    }
    const current = control.values?.find((entry) => entry.value === control.value);
    return `${control.label}: ${current?.label || control.value || ''}`;
  };

  const applySort = (value: string): void => {
    if (!page) return;
    const next = withPageSort(page.url, value, page.sortParam);
    navigate({ name: 'portal', sourceId, url: next, title: title || page.title }, { replace: true });
  };

  const openSort = (): void => {
    if (!page || !sorts.length) return;
    openDialog({
      kind: 'select',
      title: t('portal.sort'),
      value: currentSort?.value,
      options: sorts.map((entry) => ({ value: entry.value, label: entry.label })),
      onSelect: applySort,
    });
  };

  // Two-way alphabetical sort (module lists): one icon that flips direction.
  const sortIsToggle = !!page?.sortToggle && sorts.length === 2;
  const sortAscending = sortIsToggle ? currentSort?.value === sorts[0]?.value : true;
  const flipSort = (): void => {
    if (!sortIsToggle) return;
    applySort(sortAscending ? sorts[1].value : sorts[0].value);
  };

  const rememberCurrentView = (itemId: string): void => {
    const entry = {
      itemId,
      scrollTop: scrollRef.current?.scrollTop ?? 0,
      groupKey,
      filter,
    };
    rememberPortalView(portalViewKey(sourceId, url), entry);
    if (page?.url && page.url !== url) {
      rememberPortalView(portalViewKey(sourceId, page.url), entry);
    }
  };

  const play = (item: MediaItem): void => {
    if (item.kind === 'page' && item.searchOn) {
      openDialog({
        kind: 'input',
        title: item.searchOn,
        value: '',
        language: settings.value.language,
        placeholder: t('search.placeholder'),
        onApply: (value) => {
          if (!value.trim()) return;
          rememberCurrentView(item.id);
          navigate({
            name: 'portal',
            sourceId,
            url: withSearch(item.url, value),
            title: `${item.name}: ${value}`,
          });
        },
      });
      return;
    }
    if (item.kind === 'page') {
      const parentOrigin = page ? recallCardOrigin(page.url) : undefined;
      if (page?.url && /^novinki:\/\/item\//i.test(page.url)) {
        const parts = page.url.replace(/^novinki:\/\/item\/[^/]+\//i, '').split('?')[0];
        const cardId = decodeURIComponent(parts || '');
        const badgeInfo = parseEpisodeInfo(page.card?.meta?.badge || page.title || '');
        const catalogLatestNum = badgeInfo ? episodeOrdinal(badgeInfo) : undefined;
        if (cardId) {
          rememberCardOrigin(item.url, {
            cardId,
            ...(page.card?.query?.kpId ? { kpId: page.card.query.kpId } : {}),
            ...(page.card?.query?.imdbId ? { imdbId: page.card.query.imdbId } : {}),
            seriesTitle: page.card?.meta?.name || page.title,
            poster: page.card?.meta?.logo || item.logo,
            ...(catalogLatestNum ? { catalogLatestNum } : {}),
          });
        }
      } else if (parentOrigin || page?.card?.meta?.logo || item.logo || page?.card?.query?.imdbId) {
        const metaTitle = page?.card?.meta?.name || page?.title;
        rememberCardOrigin(item.url, {
          cardId: parentOrigin?.cardId,
          kpId: parentOrigin?.kpId || page?.card?.query?.kpId,
          imdbId: parentOrigin?.imdbId || page?.card?.query?.imdbId,
          seriesTitle: parentOrigin?.seriesTitle || cleanHistoryTitle(metaTitle),
          poster: parentOrigin?.poster || page?.card?.meta?.logo || item.logo,
          totalEpisodes: parentOrigin?.totalEpisodes,
          ...(parentOrigin?.catalogLatestNum ? { catalogLatestNum: parentOrigin.catalogLatestNum } : {}),
        });
      }
      rememberCurrentView(item.id);
      openerViewByUrl.set(item.url, gridView ? 'grid' : 'list');
      navigate({
        name: 'portal',
        sourceId,
        url: item.url,
        title: item.name,
        ...(resolvedCategoryLabel ? { categoryLabel: resolvedCategoryLabel } : {}),
      });
      return;
    }
    // `standalone` items (a torrent chosen from a list) play on their own:
    // no auto-advance through the rest of the catalog page.
    const queue = item.standalone
      ? [item]
      : filtered.filter((entry) => entry.kind !== 'page');
    const index = queue.findIndex((entry) => entry.id === item.id);
    // A file picked from a release page keeps that page in history: reopening
    // the entry returns to the file list (the list is not a playback queue).
    const playableCount = page ? page.items.filter((entry) => entry.kind !== 'page').length : 0;
    const origin = page ? recallCardOrigin(page.url) : undefined;
    const isMultiReleaseList = Boolean(page && page.forceList && playableCount > 1);
    const resolvedPoster = origin?.poster || page?.card?.meta?.logo || item.logo;
    const resolvedTitle = origin?.seriesTitle || cleanHistoryTitle(page?.title);
    const resolvedKpId = origin?.kpId || page?.card?.query?.kpId;
    const resolvedImdbId = origin?.imdbId || page?.card?.query?.imdbId;
    const list: PlaybackListContext | undefined =
      isMultiReleaseList
        ? {
            pageUrl: page!.url,
            pageTitle: resolvedTitle || page!.title,
            itemId: item.id,
            index: Math.max(0, page!.items.findIndex((entry) => entry.id === item.id)),
            ...(origin?.cardId ? { cardId: origin.cardId } : {}),
            ...(resolvedKpId ? { kpId: resolvedKpId } : {}),
            ...(resolvedImdbId ? { imdbId: resolvedImdbId } : {}),
            ...(resolvedTitle ? { seriesTitle: resolvedTitle } : {}),
            ...(resolvedPoster ? { poster: resolvedPoster } : {}),
            ...(origin?.catalogLatestNum ? { catalogLatestNum: origin.catalogLatestNum } : {}),
            totalEpisodes: Math.max(playableCount, origin?.totalEpisodes || 0),
          }
        : resolvedPoster || origin?.cardId || resolvedTitle || resolvedImdbId
          ? {
              ...(origin?.cardId ? { cardId: origin.cardId } : {}),
              ...(resolvedKpId ? { kpId: resolvedKpId } : {}),
              ...(resolvedImdbId ? { imdbId: resolvedImdbId } : {}),
              ...(resolvedTitle ? { seriesTitle: resolvedTitle, pageTitle: resolvedTitle } : {}),
              ...(resolvedPoster ? { poster: resolvedPoster } : {}),
              ...(origin?.catalogLatestNum ? { catalogLatestNum: origin.catalogLatestNum } : {}),
            }
          : undefined;
    const rawQueue = queue.length ? queue : [item];
    const enrichedQueue = resolvedPoster
      ? rawQueue.map((entry) => (entry.logo ? entry : { ...entry, logo: resolvedPoster }))
      : rawQueue;
    playItems(
      enrichedQueue,
      Math.max(0, index),
      sourceId,
      source?.name || title || t('portal.title'),
      0,
      list,
    );
  };

  // Grid tiles start without artwork: catalog parsers keep posters on the
  // detail page (rutor). Reset the queue only when leaving the page or view,
  // never when "load more" appends items while scrolling down.
  useEffect(() => {
    posterGenRef.current += 1;
    posterActiveRef.current = 0;
    posterQueueRef.current = [];
    posterAttemptedRef.current.clear();
    return () => {
      posterGenRef.current += 1;
      posterQueueRef.current = [];
      posterActiveRef.current = 0;
    };
  }, [page?.url, gridView]);

  useEffect(() => {
    if (!page || !gridView) return;
    const gen = posterGenRef.current;
    const pageUrl = page.url;
    const cachedBatch = new Map<string, { logo?: string; quality?: string }>();
    for (let index = 0; index < page.items.length; index++) {
      const item = page.items[index];
      if (item.logo && item.quality !== '') continue;
      const target = item.detailUrl || item.url;
      if (!target || posterAttemptedRef.current.has(target)) continue;
      posterAttemptedRef.current.add(target);
      const cached = posterCache.get(target);
      if (cached) {
        cachedBatch.set(target, cached);
      } else {
        posterQueueRef.current.push({ item, index, target });
      }
    }
    if (cachedBatch.size > 0) {
      setPage((current) =>
        current && current.url === pageUrl
          ? {
              ...current,
              items: current.items.map((item) => {
                const hit = cachedBatch.get(item.detailUrl || item.url);
                return hit
                  ? { ...item, logo: hit.logo || item.logo, quality: hit.quality ?? item.quality }
                  : item;
              }),
            }
          : current,
      );
    }

    const pendingPosters = new Map<string, { logo?: string; quality?: string }>();
    let batchTimer = 0;

    const flushPosters = (): void => {
      batchTimer = 0;
      if (posterGenRef.current !== gen || !pendingPosters.size) return;
      const snapshot = new Map(pendingPosters);
      pendingPosters.clear();
      setPage((current) =>
        current && current.url === pageUrl
          ? {
              ...current,
              items: current.items.map((item) => {
                const hit = snapshot.get(item.detailUrl || item.url);
                return hit
                  ? { ...item, logo: hit.logo || item.logo, quality: hit.quality ?? item.quality }
                  : item;
              }),
            }
          : current,
      );
    };

    const apply = (target: string, info: { logo?: string; quality?: string }): void => {
      pendingPosters.set(target, info);
      if (!batchTimer) {
        batchTimer = window.setTimeout(flushPosters, 150);
      }
    };

    const pickNext = (): { item: MediaItem; index: number; target: string } | undefined => {
      const q = posterQueueRef.current;
      if (!q.length) return undefined;
      const focus = focusIndexRef.current;
      let bestPos = -1;
      let bestDist = Infinity;
      for (let i = 0; i < q.length; i++) {
        if (q[i].index >= focus - 4) {
          const dist = Math.abs(q[i].index - focus);
          if (dist < bestDist) {
            bestDist = dist;
            bestPos = i;
          }
        }
      }
      if (bestPos < 0) {
        for (let i = 0; i < q.length; i++) {
          const dist = Math.abs(q[i].index - focus);
          if (dist < bestDist) {
            bestDist = dist;
            bestPos = i;
          }
        }
      }
      return q.splice(bestPos, 1)[0];
    };

    const pump = (): void => {
      if (posterGenRef.current !== gen) return;
      while (posterActiveRef.current < 3 && posterQueueRef.current.length) {
        const entry = pickNext();
        if (!entry) break;
        const { item, target } = entry;
        const parser =
          (item.parserId ? findParser(item.parserId) : undefined) ||
          parserForUrl(item.url) ||
          (item.detailUrl ? parserForUrl(item.detailUrl) : undefined);
        if (!parser || typeof parser.loadItemInfo !== 'function') continue;
        posterActiveRef.current += 1;
        Promise.resolve(parser.loadItemInfo(target))
          .then((info) => {
            if (!info) return;
            const patch = { logo: info.logo, quality: info.quality };
            if (patch.logo || patch.quality) posterCache.set(target, patch);
            if (posterGenRef.current === gen) apply(target, patch);
          })
          .catch(() => undefined)
          .finally(() => {
            if (posterGenRef.current !== gen) return;
            posterActiveRef.current = Math.max(0, posterActiveRef.current - 1);
            pump();
          });
      }
    };
    pump();
    return () => {
      if (batchTimer) window.clearTimeout(batchTimer);
      pendingPosters.clear();
    };
    // A new batch arrives with "load more": continue without aborting active requests.
  }, [page?.url, page?.items.length, gridView]);

  const openFilter = (): void => {
    openDialog({
      kind: 'input',
      title: t('portal.search'),
      value: filter,
      language: settings.value.language,
      onApply: (value) => {
        setFilter(value);
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
      },
    });
  };

  const focusItem = (item: MediaItem, index: number): void => {
    focusIndexRef.current = index;
    if (hasDetailPanel) setDetailId(item.id);
    if (index >= displayLength.current - 3) loadMore();
  };

  // D-pad navigation inside a long catalog is a direct index step. The generic
  // focus manager would otherwise measure and score every row in the DOM on
  // each press, which is what made Up/Down lag while the mouse wheel was fine.
  const visibleLength = useRef(renderedItems.length);
  visibleLength.current = renderedItems.length;
  const stepRow = useCallback((from: number, delta: number): boolean => {
    const total = visibleLength.current;
    const next = Math.max(0, Math.min(total - 1, from + delta));
    if (next === from) {
      if (delta > 0) {
        const nextTarget =
          scrollRef.current?.querySelector<HTMLElement>('.portal-more .btn') ||
          scrollRef.current?.querySelector<HTMLElement>('.portal-similar-row') ||
          scrollRef.current?.parentElement?.querySelector<HTMLElement>('.portal-actions-footer .btn:not([disabled])');
        if (nextTarget) {
          focusElement(nextTarget);
          return true;
        }
      }
      return false;
    }
    const row = scrollRef.current?.querySelector<HTMLElement>(`.portal-row[data-index="${next}"]`);
    if (!row) return false;
    focusElement(row);
    return true;
  }, []);

  // Stable callbacks keep every memoised row from re-rendering when only the
  // highlighted item changes.
  const playRef = useRef(play);
  playRef.current = play;
  const focusItemRef = useRef(focusItem);
  focusItemRef.current = focusItem;
  const onPlayRow = useCallback((item: MediaItem) => playRef.current(item), []);
  const onFocusRow = useCallback((item: MediaItem, index: number) => {
    setSimilarPreview(null);
    focusItemRef.current(item, index);
  }, []);

  const similarKind: 'humor' | null = useMemo(() => {
    if (!page?.card?.query) return null;
    if (page.card.query.catalogKind === 'humor') return 'humor';
    const m = /^novinki:\/\/item\/([^/]+)\//i.exec(page.url || '');
    const feed = m ? decodeURIComponent(m[1]).toLowerCase() : '';
    if (feed === 'humor') return 'humor';
    return null;
  }, [page?.card?.query, page?.url]);

  const similarFeedId = 'humor';

  const handleLoadSimilar = useCallback((): void => {
    if (!page?.card?.query || !similarKind || !catalogBase || similarLoadingYear != null) return;
    const year = similarNextYear;
    const token = loadToken.current;
    const targetUrl = page.url;
    try { similarAbortRef.current?.abort(); } catch { /* ignore */ }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    similarAbortRef.current = ctrl;
    setSimilarLoadingYear(year);
    const params = new URLSearchParams();
    params.set('title', page.card.query.title || page.title || '');
    params.set('kind', similarKind);
    params.set('year', String(year));
    if (page.card.query.id) params.set('exclude', page.card.query.id);

    const similarVirtualUrl = `novinki://similar?${params.toString()}`;
    const hasParserRoute = Boolean(parserForUrl(similarVirtualUrl));

    const loadViaFallback = async (): Promise<{ resYear: number; entries: SimilarEntry[] }> => {
      const reqUrl = `${catalogBase}similar.php?${params.toString()}`;
      const rawText = await fetchText(reqUrl, { signal: ctrl?.signal });
      let parsed: { year?: number; items?: CatalogItem[] } | null = null;
      try {
        parsed = JSON.parse(rawText) as { year?: number; items?: CatalogItem[] };
      } catch {
        parsed = null;
      }
      const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
      const resYear = typeof parsed?.year === 'number' && parsed.year > 1900 ? parsed.year : year;
      const entries: SimilarEntry[] = rawItems
        .filter((it) => it && typeof it.id === 'string')
        .map((simItem) => {
          const media = toMediaItem(similarFeedId, simItem, catalogBase);
          const { label, sortTs } = extractSimilarReleaseMeta(simItem);
          const hasLabel = Boolean(label && media.name.toLowerCase().includes(label.toLowerCase()));
          const displayName = label && !hasLabel ? `${media.name} · ${label}` : media.name;
          const compact: CatalogItem = {
            ...simItem,
            ...(simItem.description && simItem.description.length > 1200
              ? { description: simItem.description.slice(0, 1200) }
              : {}),
          };
          const itemUrl = `novinki://item/${encodeURIComponent(similarFeedId)}/${encodeURIComponent(simItem.id)}?data=${encodeURIComponent(JSON.stringify(compact))}`;
          return {
            id: `novinki:sim:${simItem.id}`,
            media: {
              ...media,
              name: displayName,
              url: itemUrl,
              detailUrl: `novinki://item/${encodeURIComponent(similarFeedId)}/${encodeURIComponent(simItem.id)}`,
            },
            sortTs,
            dateKey: parseDateKeyFromText(label) || parseDateKeyFromText(simItem.id),
          };
        });
      return { resYear, entries };
    };

    const task = hasParserRoute
      ? loadPortalPage(similarVirtualUrl, page.title, { force: true, source })
          .then((simPage) => {
            if (ctrl?.signal.aborted) return { resYear: year, entries: [] as SimilarEntry[] };
            // Older novinki module without `novinki://similar` returns rootPage (no forceList) — fall back cleanly.
            if (!simPage.forceList) return loadViaFallback();
            const entries: SimilarEntry[] = simPage.items.map((media) => {
              const { sortTs, dateKey } = extractMediaSortMeta(media);
              return { id: media.id, media, sortTs, dateKey };
            });
            return { resYear: year, entries };
          })
          .catch(() => loadViaFallback())
      : loadViaFallback();

    void task
      .then(({ resYear, entries }) => {
        if (ctrl?.signal.aborted) return;
        if (token !== loadToken.current || pageUrlRef.current !== targetUrl) return;
        setSimilarGroups((prev) => {
          const seen = new Set<string>();
          for (const g of prev) {
            for (const it of g.items) seen.add(it.id);
          }
          const fresh = entries.filter((it) => it && it.id && !seen.has(it.id));
          return [...prev, { year: resYear, items: fresh }];
        });
        setSimilarNextYear(resYear - 1);
      })
      .catch((caught) => {
        if (ctrl?.signal.aborted) return;
        if (token !== loadToken.current || pageUrlRef.current !== targetUrl) return;
        toast(`${t('portal.similarError')}: ${describeFetchError(caught)}`, 'error', 2600);
      })
      .finally(() => {
        if (token === loadToken.current && pageUrlRef.current === targetUrl) {
          setSimilarLoadingYear(null);
        }
      });
  }, [page, similarKind, similarFeedId, catalogBase, similarLoadingYear, similarNextYear, source]);

  const openSimilarEntry = useCallback(
    (entry: SimilarEntry): void => {
      if (page) {
        const snap: PortalPageSnapshot = {
          page,
          similarGroups,
          similarNextYear,
          listSortMode,
          groupKey,
        };
        portalPageCache.set(portalViewKey(sourceId, url), snap);
        if (page.url !== url) portalPageCache.set(portalViewKey(sourceId, page.url), snap);
      }
      navigate({
        name: 'portal',
        sourceId,
        url: entry.media.url,
        title: entry.media.name,
        ...(resolvedCategoryLabel ? { categoryLabel: resolvedCategoryLabel } : {}),
      });
    },
    [page, similarGroups, similarNextYear, listSortMode, groupKey, sourceId, url, resolvedCategoryLabel],
  );

  const openSourceMenu = useCallback((): void => {
    const btn = sourceFilterBtnRef.current;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      setSourceMenuPos({
        top: Math.round(rect.bottom + 6),
        left: Math.round(rect.left),
        minWidth: Math.max(240, Math.round(rect.width)),
      });
    } else {
      setSourceMenuPos(null);
    }
    setSourceMenuOpen(true);
  }, []);

  useEffect(() => {
    if (!sourceMenuOpen) return;
    setActiveScope('overlay', { focus: false });
    const raf = window.requestAnimationFrame(() => {
      if (hasDialog()) return;
      const activeItem = document.querySelector<HTMLElement>('.source-dropdown-menu .source-dropdown-item.active');
      if (activeItem) focusElement(activeItem);
      else focusFirst('overlay');
    });
    const removeKey = pushKeyHandler((command) => {
      if (command === 'back' && !hasDialog()) {
        setSourceMenuOpen(false);
        return true;
      }
      return false;
    });
    return () => {
      window.cancelAnimationFrame(raf);
      removeKey();
      if (!hasDialog()) {
        setActiveScope('content', { focus: false });
        const trigger = sourceFilterBtnRef.current;
        window.requestAnimationFrame(() => {
          if (trigger && document.contains(trigger)) focusElement(trigger);
          else focusFirst('content');
        });
      }
    };
  }, [sourceMenuOpen]);

  const epgProgress = epgRuntime?.progress;
  const epgPercent =
    epgProgress && epgProgress.total > 0
      ? Math.min(100, Math.round((epgProgress.loaded / epgProgress.total) * 100))
      : -1;

  const onListScroll = (): void => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 260) loadMore();
  };

  const goPortalBack = (): void => {
    if (hasFolders && groupKey !== 'all') returnToFolders();
    else goBack();
  };

  const useSourceDropdown = hasDetailPanel && !hasFolders && groups.length > 2;
  const activeGroupObj = groups.find((g) => g.id === groupKey);
  const split = !loading && !error && !!page?.items.length;
  return (
    <div class={`screen ${split ? 'portal-screen' : ''}`}>
      <ScreenHeader
        title={hasDetailPanel ? undefined : (title || page?.title || t('portal.title'))}
        subtitle={hasDetailPanel ? undefined : (source ? source.name : undefined)}
        breadcrumbs={breadcrumbs}
        actions={
          hasDetailPanel ? (
            epgRuntime?.state === 'loading' ? (
              <span class="chip">
                <Spinner label="" />
                <span style={{ marginLeft: '0.4rem' }}>{epgPercent >= 0 ? `EPG ${epgPercent}%` : 'EPG'}</span>
              </span>
            ) : epg ? (
              <span class="chip ok">EPG</span>
            ) : undefined
          ) : (
            <>
              <button class="btn" data-focusable onClick={goPortalBack} aria-label={t('common.back')}>
                <ArrowLeft size={19} /> {t('common.back')}
              </button>
              {epgRuntime?.state === 'loading' ? (
                <span class="chip">
                  <Spinner label="" />
                  <span style={{ marginLeft: '0.4rem' }}>{epgPercent >= 0 ? `EPG ${epgPercent}%` : 'EPG'}</span>
                </span>
              ) : epg ? (
                <span class="chip ok">EPG</span>
              ) : null}
              <button class="btn" data-focusable onClick={openFilter}>
                <ListFilter size={19} /> {t('portal.search')}
              </button>
              {!listOnly ? (
                <button
                  class="btn icon-only"
                  data-focusable
                  onClick={switchView}
                  aria-label={view === 'list' ? t('portal.viewGrid') : t('portal.viewList')}
                  title={view === 'list' ? t('portal.viewGrid') : t('portal.viewList')}
                >
                  {view === 'list' ? <LayoutGrid size={19} /> : <List size={19} />}
                </button>
              ) : null}
              <button
                class={`btn icon-only ${loading ? 'is-spinning' : ''}`}
                data-focusable
                onClick={() => load(true)}
                aria-label={t('common.refresh')}
              >
                <RefreshCw size={19} />
              </button>
            </>
          )
        }
      />

      {loading ? (
        <div class="empty-state">
          <Spinner label={t('portal.loading')} />
        </div>
      ) : error ? (
        <EmptyState icon={CircleHelp} title={t('portal.error')} text={error}>
          <button class="btn primary" data-focusable onClick={() => load(true)}>
            {t('common.retry')}
          </button>
        </EmptyState>
      ) : !page || (!page.items.length && !page.card) ? (
        <EmptyState icon={Info} title={t('portal.empty')} text={page?.url}>
          {warningText ? <span class="portal-warning" role="status">{warningText}</span> : null}
        </EmptyState>
      ) : (
        <>
          {warningText ? <div class="portal-warning" role="status">{warningText}</div> : null}
          <div class="catalog-toolbar">
            <div class="catalog-toolbar-left">
              {(useSourceDropdown ||
                Boolean(page.card?.query?.title) ||
                (hasDetailPanel && !folderRoot && !sorts.length && (filtered.length > 1 || similarGroups.length > 0)) ||
                bgStatus ||
                moreStatus ||
                sorts.length > 0 ||
                controls.length > 0) ? (
                <div class="toolbar-extra-group">
                  {useSourceDropdown ? (
                    <button
                      ref={sourceFilterBtnRef}
                      type="button"
                      class={`detail-font-btn toolbar-action-btn catalog-control source-filter-trigger ${groupKey !== 'all' ? 'active' : ''}`}
                      data-focusable
                      aria-haspopup="menu"
                      aria-expanded={sourceMenuOpen}
                      onClick={openSourceMenu}
                    >
                      <ListFilter size={16} />
                      <span>
                        {groupKey === 'all' || !activeGroupObj
                          ? t('portal.foundInSources')
                          : `${t('portal.foundInSources')}: ${activeGroupObj.name}`}
                      </span>
                      <ChevronDown size={15} />
                    </button>
                  ) : null}
                  {page.card?.query?.title ? (
                    <button
                      type="button"
                      class="detail-font-btn toolbar-action-btn catalog-control trailer-trigger-btn"
                      data-focusable
                      data-disabled={trailerLoading ? 'true' : undefined}
                      disabled={trailerLoading}
                      onClick={handleWatchTrailer}
                      aria-label={t('portal.trailer')}
                      title={t('portal.trailer')}
                    >
                      {trailerLoading ? (
                        <Spinner label={t('portal.trailerLoading')} />
                      ) : (
                        <>
                          <Play size={15} />
                          <span>{t('portal.trailer')}</span>
                        </>
                      )}
                    </button>
                  ) : null}
                  {hasDetailPanel && !folderRoot && !sorts.length && (filtered.length > 1 || similarGroups.length > 0) ? (
                    <button
                      type="button"
                      class={`detail-font-btn toolbar-action-btn catalog-control list-sort-btn ${listSortMode !== 'default' ? 'active' : ''}`}
                      data-focusable
                      onClick={() => {
                        openDialog({
                          kind: 'select',
                          title: t('portal.sort'),
                          options: [
                            { value: 'default', label: t('portal.sortDefault') },
                            { value: 'name_asc', label: t('portal.sortNameAsc') },
                            { value: 'name_desc', label: t('portal.sortNameDesc') },
                            { value: 'seeds', label: t('portal.sortSeeds') },
                            { value: 'year', label: t('portal.sortYear') },
                          ],
                          value: listSortMode,
                          onSelect: (value) => {
                            setListSortMode(value as ListSortMode);
                            if (scrollRef.current) scrollRef.current.scrollTop = 0;
                          },
                        });
                      }}
                      aria-label={t('portal.sort')}
                      title={t('portal.sort')}
                    >
                      <ArrowUpDown size={15} />
                      <span>
                        {listSortMode === 'name_asc'
                          ? t('portal.sortNameAsc')
                          : listSortMode === 'name_desc'
                            ? t('portal.sortNameDesc')
                            : listSortMode === 'seeds'
                              ? t('portal.sortSeeds')
                              : listSortMode === 'year'
                                ? t('portal.sortYear')
                                : t('portal.sort')}
                      </span>
                    </button>
                  ) : null}
                  {(bgStatus || moreStatus) ? (
                    <span class="chip" role="status">{moreStatus || bgStatus}</span>
                  ) : null}
                  {sorts.length ? (
                    sortIsToggle ? (
                      <button
                        class="detail-font-btn toolbar-action-btn"
                        data-focusable
                        onClick={flipSort}
                        aria-label={`${t('portal.sort')}: ${currentSort?.label || ''}`}
                        title={`${t('portal.sort')}: ${currentSort?.label || ''}`}
                      >
                        {sortAscending ? <ArrowDownAZ size={16} /> : <ArrowUpAZ size={16} />}
                      </button>
                    ) : (
                      <button
                        class="detail-font-btn toolbar-action-btn"
                        data-focusable
                        onClick={openSort}
                        aria-label={`${t('portal.sort')}: ${currentSort?.label || ''}`}
                        title={`${t('portal.sort')}: ${currentSort?.label || ''}`}
                      >
                        <ArrowUpDown size={16} /> {currentSort?.label || t('portal.sort')}
                      </button>
                    )
                  ) : null}
                  {controls.map((control) => (
                    <button
                      class="detail-font-btn toolbar-action-btn catalog-control"
                      key={control.id}
                      data-focusable
                      onClick={() => openControl(control)}
                      title={controlText(control)}
                    >
                      {control.type === 'search' ? <Search size={16} /> : <ChevronDown size={16} />}
                      {controlText(control)}
                    </button>
                  ))}
                </div>
              ) : null}
              <div class="toolbar-group font-size-group">
                <span class="tile-size-label">{t('portal.catalogFont')}</span>
                <button
                  class="detail-font-btn"
                  data-focusable
                  data-disabled={fontScale <= 75 ? 'true' : undefined}
                  disabled={fontScale <= 75}
                  onClick={() => stepCatalogFont(-10)}
                  aria-label={t('portal.catalogFontSmaller')}
                  title={t('portal.catalogFontSmaller')}
                >
                  A-
                </button>
                <span class="detail-font-value">{fontScale}%</span>
                <button
                  class="detail-font-btn"
                  data-focusable
                  data-disabled={fontScale >= 175 ? 'true' : undefined}
                  disabled={fontScale >= 175}
                  onClick={() => stepCatalogFont(10)}
                  aria-label={t('portal.catalogFontLarger')}
                  title={t('portal.catalogFontLarger')}
                >
                  A+
                </button>
              </div>
            </div>
            <div class="catalog-toolbar-right">
              {countryCodes.length ? (
                <div class="toolbar-group font-size-group">
                  <span class="tile-size-label">{t('portal.countries')}</span>
                  <button
                    class="detail-font-btn"
                    data-focusable
                    onClick={openCountryFilter}
                    aria-label={t('portal.countries')}
                    title={t('portal.countries')}
                  >
                    <Globe size={17} />
                  </button>
                </div>
              ) : null}
              {gridView ? (
                <div class="toolbar-group tile-size-group">
                  <span class="tile-size-label">{t('portal.tileSize')}</span>
                  <button
                    class="detail-font-btn"
                    data-focusable
                    data-disabled={tileScale <= 25 ? 'true' : undefined}
                    disabled={tileScale <= 25}
                    onClick={() => stepTiles(-10)}
                    aria-label={t('portal.tileSmaller')}
                    title={t('portal.tileSmaller')}
                  >
                    -
                  </button>
                  <span class="detail-font-value">{tileScale}%</span>
                  <button
                    class="detail-font-btn"
                    data-focusable
                    data-disabled={tileScale >= 150 ? 'true' : undefined}
                    disabled={tileScale >= 150}
                    onClick={() => stepTiles(10)}
                    aria-label={t('portal.tileLarger')}
                    title={t('portal.tileLarger')}
                  >
                    +
                  </button>
                </div>
              ) : null}
              {hasDetailPanel && settings.value.descriptionFontControls ? (
                <>
                  <div class="toolbar-group font-size-group">
                    <span class="tile-size-label">{t('portal.descriptionFont')}</span>
                    <button
                      class="detail-font-btn"
                      data-focusable
                      data-disabled={descScale <= 75 ? 'true' : undefined}
                      disabled={descScale <= 75}
                      onClick={() => stepDescFont(-10)}
                      aria-label={t('portal.fontSmaller')}
                      title={t('portal.fontSmaller')}
                    >
                      A-
                    </button>
                    <span class="detail-font-value">{descScale}%</span>
                    <button
                      class="detail-font-btn"
                      data-focusable
                      data-disabled={descScale >= 175 ? 'true' : undefined}
                      disabled={descScale >= 175}
                      onClick={() => stepDescFont(10)}
                      aria-label={t('portal.fontLarger')}
                      title={t('portal.fontLarger')}
                    >
                      A+
                    </button>
                  </div>
                  <div class="toolbar-group font-size-group">
                    <span class="tile-size-label">{t('portal.posterSize')}</span>
                    <button
                      class="detail-font-btn"
                      data-focusable
                      data-disabled={descPosterScale <= 60 ? 'true' : undefined}
                      disabled={descPosterScale <= 60}
                      onClick={() => stepDescPoster(-10)}
                      aria-label={t('portal.posterSmaller')}
                      title={t('portal.posterSmaller')}
                    >
                      -
                    </button>
                    <span class="detail-font-value">{descPosterScale}%</span>
                    <button
                      class="detail-font-btn"
                      data-focusable
                      data-disabled={descPosterScale >= 160 ? 'true' : undefined}
                      disabled={descPosterScale >= 160}
                      onClick={() => stepDescPoster(10)}
                      aria-label={t('portal.posterLarger')}
                      title={t('portal.posterLarger')}
                    >
                      +
                    </button>
                  </div>
                </>
              ) : null}
              {epg || page?.items.some((item) => item.kind === 'live') ? (
                <div class="toolbar-group font-size-group">
                  <span class="tile-size-label">{t('portal.epgFont')}</span>
                  <button
                    class="detail-font-btn"
                    data-focusable
                    data-disabled={epgScale <= 75 ? 'true' : undefined}
                    disabled={epgScale <= 75}
                    onClick={() => stepEpgFont(-10)}
                    aria-label={t('portal.epgFontSmaller')}
                    title={t('portal.epgFontSmaller')}
                  >
                    A-
                  </button>
                  <span class="detail-font-value">{epgScale}%</span>
                  <button
                    class="detail-font-btn"
                    data-focusable
                    data-disabled={epgScale >= 175 ? 'true' : undefined}
                    disabled={epgScale >= 175}
                    onClick={() => stepEpgFont(10)}
                    aria-label={t('portal.epgFontLarger')}
                    title={t('portal.epgFontLarger')}
                  >
                    A+
                  </button>
                </div>
              ) : null}
              {hasDetailPanel ? (
                <div class="toolbar-extra-group toolbar-extra-right">
                  <button
                    type="button"
                    class={`detail-font-btn toolbar-refresh-btn ${loading ? 'is-spinning' : ''}`}
                    data-focusable
                    onClick={() => load(true)}
                    aria-label={t('common.refresh')}
                    title={t('common.refresh')}
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {gridView && (page?.descriptionHtml || page?.description) ? (
            <button
              class="portal-page-desc"
              data-focusable
              onClick={() =>
                openDialog({
                  kind: 'info',
                  title: page?.title || '',
                  text: page?.description || page?.descriptionHtml?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || '',
                })
              }
            >
              <span
                class="portal-page-desc-text"
                dangerouslySetInnerHTML={{
                  __html: page?.descriptionHtml
                    ? sanitizeDescriptionHtml(page.descriptionHtml)
                    : (page?.description || '').replace(/</g, '&lt;'),
                }}
              />
              <span class="portal-page-desc-hint">{t('portal.description')} · OK</span>
            </button>
          ) : null}

          {!useSourceDropdown && !hasFolders && groups.length > 2 ? (
            <div class="tabs" style={{ marginBottom: '1rem' }}>
              {groups.map((group) => (
                <button
                  key={group.id}
                  class={`tab ${group.id === groupKey ? 'active' : ''}`}
                  data-focusable
                  onClick={() => {
                    setGroupKey(group.id);
                    if (scrollRef.current) scrollRef.current.scrollTop = 0;
                  }}
                >
                  {group.name} <span class="count">{group.count}</span>
                </button>
              ))}
            </div>
          ) : null}

          {filter ? <div class="chip warn" style={{ alignSelf: 'flex-start', marginBottom: '0.8rem' }}>{filter}</div> : null}

          {hasFolders && groupKey !== 'all' ? (
            <div class="portal-folder-bar">
              <button class="btn" data-focusable onClick={returnToFolders}>
                <ArrowLeft size={18} /> {t('portal.folders')}
              </button>
              <span class="chip">
                {groupKey === 'root' ? t('portal.rootFolder') : groupKey.slice(2)}
              </span>
            </div>
          ) : null}

          <div class={`portal-body ${hasDetailPanel ? 'with-detail' : 'no-detail'}`}>
            <div class="portal-results">
              <div class="portal-results-count">
                {filtered.length} {t('portal.items')}
              </div>
              <div
                ref={scrollRef}
                class={`portal-results-scroll ${gridView ? 'for-grid' : ''}`}
                onScroll={onListScroll}
              >
                {folderRoot ? (
                  <div class="portal-list portal-folders" data-view="folders">
                    {folders.map((folder, index) => (
                      <button
                        key={folder.key}
                        class="list-row portal-row folder-row"
                        data-focusable
                        data-autofocus={index === 0 ? '' : undefined}
                        data-folder-key={folder.key}
                        onClick={() => openFolder(folder.key)}
                      >
                        <span class="folder-icon">
                          <Folder size={24} />
                        </span>
                        <span class="list-main">
                          <span class="list-title">{folder.name}</span>
                        </span>
                        <span class="chip">{folder.count}</span>
                        <ChevronRight size={22} />
                      </button>
                    ))}
                  </div>
                ) : !gridView ? (
                  renderedItems.length ? (
                    <PortalRows
                      items={renderedItems}
                      sourceId={sourceId}
                      isCardPage={Boolean(page?.card)}
                      favSet={favSet}
                      favNameSet={favNameSet}
                      favIdSet={favIdSet}
                      rowProgress={rowProgress}
                      rowEpg={rowEpg}
                      tz={tz}
                      stepRow={stepRow}
                      onFocusItem={onFocusRow}
                      onPlay={onPlayRow}
                    />
                  ) : page.card ? (
                    <div class="portal-more">
                      {(bgStatus || moreStatus) ? (
                        <Spinner label={moreStatus || bgStatus} />
                      ) : (
                        <span>{t('portal.noSourcesYet')}</span>
                      )}
                    </div>
                  ) : null
                ) : (
                  <div class="grid cols-4" data-view="grid">
                    {renderedItems.map((item, index) => {
                      const isFav =
                        favSet.has(favoriteKey(sourceId, item.id)) ||
                        (item.kind !== 'live' &&
                          (favIdSet.has(item.id) ||
                            favNameSet.has(favoriteNameKey(item.name)) ||
                            favNameSet.has(favoriteNameKey(item.origTitle))));
                      const tileProgress = computeWatchProgress(item);
                      return (
                        <div key={item.id} data-item-id={item.id} onFocus={() => focusItem(item, index)}>
                          <Tile
                            item={item}
                            favorite={isFav}
                            progress={tileProgress > 0.01 ? tileProgress : undefined}
                            longPressOk={!item.searchOn}
                            dataItemId={item.id}
                            poster={item.kind !== 'live'}
                            mark={item.quality}
                            posterMeta={
                              [
                                item.year ? String(item.year) : '',
                                item.size || '',
                                item.seeds != null ? `↑${item.seeds}` : '',
                                item.group || '',
                              ]
                                .filter(Boolean)
                                .join(' · ') || undefined
                            }
                            subtitle={[item.group, item.translation].filter(Boolean).join(' · ') || undefined}
                            badge={
                              item.rating
                                ? item.rating
                                : item.searchOn
                                  ? t('portal.search')
                                  : swarmBadge(item)
                            }
                            autofocus={index === 0}
                            onClick={() => play(item)}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {visible.length > renderLimit ? (
                  <div class="portal-more">
                    <button
                      class="btn"
                      data-focusable
                      onClick={() => setRenderLimit((value) => value + 300)}
                    >
                      {t('portal.showMore', { n: Math.min(300, visible.length - renderLimit) })}
                    </button>
                  </div>
                ) : loadingNext ? (
                  <div class="portal-more">
                    <Spinner label={t('portal.loadingMore')} />
                  </div>
                ) : nextError ? (
                  <div class="portal-more error">
                    <span>{nextError}</span>
                    <button class="btn" data-focusable onClick={loadMore}>
                      {t('common.retry')}
                    </button>
                  </div>
                ) : nextUrl ? (
                  <div class="portal-more">
                    <button class="btn" data-focusable onClick={loadMore} onFocus={loadMore}>
                      {t('portal.loadMore')}
                    </button>
                    <span>{t('portal.moreHint')}</span>
                  </div>
                ) : null}
                {similarGroups.length > 0 ? (
                  <div class="portal-similar-section">
                    <div class="portal-similar-head">{t('portal.similarTitle')}</div>
                    {[...similarGroups]
                      .sort((a, b) => ((listSortMode === 'name_desc' || listSortMode === 'year') ? b.year - a.year : a.year - b.year))
                      .map((grp) => {
                        const simDesc = listSortMode === 'name_desc' || listSortMode === 'year';
                        const sortedItems = [...grp.items].sort((a, b) => {
                          if (a.sortTs !== b.sortTs) {
                            return simDesc ? b.sortTs - a.sortTs : a.sortTs - b.sortTs;
                          }
                          const cmp = compareItemsNatural(a.media, b.media);
                          return simDesc ? -cmp : cmp;
                        });
                        return (
                          <div class="portal-similar-group" key={grp.year}>
                            <div class="portal-similar-year">{t('portal.similarYearHeading', { year: grp.year })}</div>
                            {sortedItems.length === 0 ? (
                              <div class="portal-similar-empty">{t('portal.similarEmptyYear', { year: grp.year })}</div>
                            ) : (
                              <div class="portal-list portal-similar-list">
                                {sortedItems.map((entry) => {
                                  const media = entry.media;
                                  const simFav =
                                    favSet.has(favoriteKey(sourceId, media.id)) ||
                                    favIdSet.has(media.id) ||
                                    favNameSet.has(favoriteNameKey(media.name)) ||
                                    favNameSet.has(favoriteNameKey(media.origTitle));
                                  const simProgress = computeWatchProgress(media, entry.dateKey);
                                  const sub =
                                    media.group && !media.name.toLowerCase().includes(media.group.toLowerCase())
                                      ? media.group
                                      : '';
                                  return (
                                    <button
                                      key={`${grp.year}:${entry.id}`}
                                      type="button"
                                      class="list-row portal-row portal-similar-row"
                                      data-focusable
                                      onFocus={() => setSimilarPreview(media)}
                                      onClick={() => openSimilarEntry(entry)}
                                    >
                                      <span class="list-main">
                                        <span class="list-title">{media.name}</span>
                                        {sub ? <span class="list-sub">{sub}</span> : null}
                                      </span>
                                      {simProgress > 0.01 ? (
                                        <span class={`row-watch-badge ${simProgress >= 0.95 ? 'done' : ''}`}>
                                          {simProgress >= 0.95 ? '✓' : `${Math.round(simProgress * 100)}%`}
                                        </span>
                                      ) : null}
                                      {simFav ? (
                                        <span class="item-fav-star" aria-label={t('common.favorites')}>
                                          <Star size={16} fill="currentColor" />
                                        </span>
                                      ) : null}
                                      <ChevronRight size={20} class="list-chevron" />
                                      {simProgress > 0.01 ? (
                                        <span class="row-watch-progress" aria-hidden="true">
                                          <span style={{ width: `${Math.min(100, Math.round(simProgress * 100))}%` }} />
                                        </span>
                                      ) : null}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                ) : null}
              </div>
              {(page.card?.canSearchMore || (similarKind && catalogBase)) ? (
                <div class="portal-actions-footer">
                  {page.card?.canSearchMore ? (
                    <button
                      class="btn portal-footer-btn"
                      data-focusable
                      data-autofocus={renderedItems.length === 0 && !bgStatus && !moreStatus ? '' : undefined}
                      data-disabled={searchingMore ? 'true' : undefined}
                      disabled={searchingMore}
                      onClick={handleSearchMore}
                    >
                      {searchingMore ? (
                        <Spinner label={t('portal.searchingMore')} />
                      ) : (
                        <>
                          <Search size={18} /> {t('portal.findMore')}
                        </>
                      )}
                    </button>
                  ) : null}
                  {similarKind && catalogBase ? (
                    <button
                      class="btn portal-footer-btn"
                      data-focusable
                      data-disabled={similarLoadingYear != null ? 'true' : undefined}
                      disabled={similarLoadingYear != null}
                      onClick={handleLoadSimilar}
                    >
                      {similarLoadingYear != null ? (
                        <Spinner label={t('portal.similarLoading', { year: similarLoadingYear })} />
                      ) : (
                        <>
                          <Search size={18} />{' '}
                          {similarGroups.length === 0
                            ? t('portal.similarReleases')
                            : t('portal.similarReleasesYear', { year: similarNextYear })}
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {hasDetailPanel ? (
              <DescriptionPanel
                item={detailItem}
                epgNow={detailNow}
                epgNext={detailNext}
                tz={tz}
                staticMeta={Boolean(!similarPreview && page?.card?.meta)}
                releaseInfo={releaseInfo}
              />
            ) : null}
          </div>
          {sourceMenuOpen && useSourceDropdown ? (
            <div
              class="source-dropdown-backdrop"
              data-nav-scope="overlay"
              role="dialog"
              aria-modal="true"
              aria-label={t('portal.foundInSources')}
              onClick={(event) => {
                if (event.target === event.currentTarget) setSourceMenuOpen(false);
              }}
            >
              <div
                class="source-dropdown-menu"
                role="menu"
                style={
                  sourceMenuPos
                    ? {
                        top: `${sourceMenuPos.top}px`,
                        left: `${sourceMenuPos.left}px`,
                        minWidth: `${sourceMenuPos.minWidth}px`,
                      }
                    : undefined
                }
              >
                {groups.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={group.id === groupKey}
                    class={`btn source-dropdown-item ${group.id === groupKey ? 'active primary' : ''}`}
                    data-focusable
                    onClick={() => {
                      setGroupKey(group.id);
                      if (scrollRef.current) scrollRef.current.scrollTop = 0;
                      setSourceMenuOpen(false);
                    }}
                  >
                    <span class="source-dropdown-label">{group.name}</span>
                    <span class="source-dropdown-count">{group.count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
