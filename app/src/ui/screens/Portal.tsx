import type { JSX } from 'preact';
import { memo } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowDownAZ, ArrowLeft, ArrowUpAZ, ArrowUpDown, ChevronDown, ChevronRight, CircleHelp, Folder, Globe, Info, LayoutGrid, List, ListFilter, RefreshCw, Search } from 'lucide-preact';
import type { EpgProgramme, MediaItem } from '../../data/models';
import type { PortalPage } from '../../data/portal-service';
import { loadPortalPage, withPageParam, withPageSort, withSearch } from '../../data/portal-service';
import { describeFetchError } from '../../data/fetch';
import { nowNext } from '../../data/parsers/xmltv';
import { getSource } from '../../store/sources';
import { adsFeed } from '../../store/ads';
import { activeAds, adVideoItem, insertAds, type AdDef } from '../../data/ads';
import { hasDialog, openDialog, toast } from '../../store/ui';
import { playerController } from '../../media/player';
import { openExternalUrl } from '../../core/external';
import { channelEpgId, ensureEpg, ensurePlaylist, epgProgrammeIndex, epgRuntimes, runtimes } from '../../store/data';
import { goBack, goToRoute, navigate, routeStack } from '../../core/router';
import { focusElement, focusFirst, focusedElement, registerCustomNav } from '../../core/focus';
import { pushKeyHandler } from '../../core/input';
import { lang, t } from '../../core/i18n';
import { settings, updateSettings } from '../../core/settings';
import { sanitizeDescriptionHtml, sanitizeNameHtml } from '../../core/html';
import { formatClock, resolveUrl } from '../../core/utils';
import { countryName, countryOf, flagOf } from '../../core/countries';
import { recallPortalView, rememberPortalView, portalViewKey } from './portal-memory';
import { EmptyState, ScreenHeader, Spinner, Tile } from '../components/common';
import { DescriptionPanel } from '../components/DescriptionPanel';
import { isPortalSource, playItems } from '../navigation';
import { findParser, parserForUrl } from '../../modules/registry';

interface PortalRowProps {
  item: MediaItem;
  index: number;
  liveNow?: EpgProgramme;
  logo?: string;
  clock: number;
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
  liveNow,
  logo,
  clock,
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
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement === el) el.classList.add('focused');
  });

  const elapsed = liveNow
    ? Math.max(0, Math.min(1, (clock - liveNow.start) / (liveNow.stop - liveNow.start)))
    : 0;
  const nameHtml = useMemo(
    () => (item.nameHtml ? sanitizeNameHtml(item.nameHtml) : ''),
    [item.id, item.nameHtml],
  );

  return (
    <button
      ref={ref}
      class={`list-row portal-row ${liveNow ? 'live-row' : ''}`}
      data-focusable
      data-autofocus={index === 0 ? '' : undefined}
      data-item-id={item.id}
      data-index={index}
      onFocus={() => onFocusItem(item, index)}
      onClick={() => onPlay(item)}
      aria-label={item.name}
    >
      {item.kind === 'live' ? (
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
      ) : null}
      <span class="list-main portal-main">
        {nameHtml ? (
          <span class="list-title" dangerouslySetInnerHTML={{ __html: nameHtml }} />
        ) : (
          <span class="list-title">{item.name}</span>
        )}
      </span>
      {liveNow ? (
        <span class="row-epg">
          <span class="row-epg-title">{liveNow.title}</span>
          <span class="row-epg-meta">
            <span>
              {formatClock(new Date(liveNow.start), tz)}–{formatClock(new Date(liveNow.stop), tz)}
            </span>
            <span class="row-epg-bar">
              <span style={{ width: `${elapsed * 100}%` }} />
            </span>
          </span>
        </span>
      ) : item.kind === 'page' ? (
        <span class="list-chevron">
          <ChevronRight size={22} />
        </span>
      ) : null}
    </button>
  );
});

interface PortalRowsProps {
  items: MediaItem[];
  rowEpg: Map<string, { now?: EpgProgramme; logo?: string }>;
  clock: number;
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
  rowEpg,
  clock,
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
            liveNow={info?.now}
            logo={info?.logo}
            clock={clock}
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

/** Posters resolved in the background, keyed by the item's detail URL. */
const posterCache = new Map<string, string>();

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

export function PortalScreen({ sourceId, url, title }: { sourceId: string; url: string; title?: string }): JSX.Element {
  const source = getSource(sourceId);
  const [page, setPage] = useState<PortalPage | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [groupKey, setGroupKey] = useState('all');
  const [filter, setFilter] = useState('');
  const [detailId, setDetailId] = useState('');
  const [nextUrl, setNextUrl] = useState<string | undefined>();
  const [loadingNext, setLoadingNext] = useState(false);
  const [nextError, setNextError] = useState('');
  const [clock, setClock] = useState(Date.now());
  const [renderLimit, setRenderLimit] = useState(300);
  const autoFocused = useRef(false);
  const restoreView = useRef<ReturnType<typeof recallPortalView> | null>(null);
  const loadToken = useRef(0);
  const loadingNextRef = useRef(false);
  const loadedUrlsRef = useRef<Set<string>>(new Set());
  /** URL of the page currently on screen: an in-flight loadMore for another
   *  page must not append its items to this one (that mixed a catalog into a
   *  torrent's file list). */
  const pageUrlRef = useRef('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastFolderKey = useRef('all');
  const pendingFolderFocus = useRef<'row' | 'folder' | ''>('');
  const [view, setView] = useState<'list' | 'grid'>(() => {
    try {
      return localStorage.getItem('asp4.portalView') === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });

  // Small clickable path in the header: playlist > category > subcategory.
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
    add(source?.name || entries[0].label, entries[0].index);
    for (const entry of entries) add(entry.label, entry.index);
    const current = title || page?.title;
    if (current) add(current, entries[entries.length - 1].index);
    return result;
  }, [sourceId, source?.name, routeStack.value, title, page?.title]);

  // The catalog also carries TV channels: like the original sergPlayer, the
  // guide is loaded for this source and each live row shows its current show.
  const epgRuntime = sourceId ? epgRuntimes.value[sourceId] : undefined;
  const epg = epgRuntime?.data;
  const tz = settings.value.timezoneOffset;
  const epgIndex = useMemo(() => (epg ? epgProgrammeIndex(epg) : undefined), [epg]);
  const epgChannels = useMemo(
    () => new Map((epg?.channels ?? []).map((channel) => [channel.id, channel])),
    [epg],
  );

  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);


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
  const load = (force = false): void => {
    const token = ++loadToken.current;
    setLoading(true);
    setError('');
    // A PHP/FXML parser can expose nested pages even when its source URL has
    // no .fxml/.json suffix. Only the source root uses the cached playlist;
    // every deeper URL is loaded as a portal page.
    const direct = !!source && !isPortalSource(source) && !nestedPage;
    const task = direct
      ? ensurePlaylist(source, { force }).then((playlist): PortalPage => {
          if (!playlist) throw new Error(runtimes.value[source.id]?.error || t('tv.loadFailed'));
          return {
            url: source.url,
            title: playlist.title || source.name || title || t('portal.title'),
            items: playlist.items,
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
        setPage(loaded);
        // Coming back from a nested page: restore the group, filter and row.
        const memory = recallPortalView(portalViewKey(sourceId, loaded.url));
        restoreView.current = memory ?? null;
        setGroupKey(memory?.groupKey ?? 'all');
        setFilter(memory?.filter ?? '');
        const remembered = memory && loaded.items.some((item) => item.id === memory.itemId) ? memory.itemId : '';
        setDetailId(remembered || loaded.items[0]?.id || '');
        setNextUrl(loaded.nextPageUrl);
        setLoadingNext(false);
        setNextError('');
        loadingNextRef.current = false;
        pageUrlRef.current = loaded.url;
        loadedUrlsRef.current = new Set([loaded.url]);
        if (!memory && scrollRef.current) scrollRef.current.scrollTop = 0;
        // A page whose only item is a playable file is never shown: that is a
        // prokladka ("Смотреть"). Play it at once and drop the page from the
        // history, so Back from the player lands on the catalog instead of the
        // one-row page that would auto-play again.
        const only = loaded.items.length === 1 ? loaded.items[0] : null;
        // The read-first page is for the tile catalog, where no description
        // panel exists. Coming from the list view the panel already showed the
        // text, so the release plays straight away.
        const keepPage =
          !!only && only.directPlay === false && (view === 'grid' || only.keepInList === true);
        if (only && only.kind === 'movie' && !keepPage) {
          playItems([only], 0, sourceId, source?.name || title || t('portal.title'));
          window.setTimeout(() => {
            const top = routeStack.value[routeStack.value.length - 1] as unknown as { url?: string } | undefined;
            if (top && top.url === loaded.url) goBack();
          }, 0);
        }
      })
      .catch((caught) => {
        if (token !== loadToken.current) return;
        setError(describeFetchError(caught));
      })
      .finally(() => {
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
    autoFocused.current = false;
  }, [url, sourceId]);

  useEffect(() => {
    if (loading || error || !page?.items.length || autoFocused.current) return;
    const raf = requestAnimationFrame(() => {
      if (autoFocused.current || hasDialog()) return;
      const memory = restoreView.current;
      if (memory) {
        const row = Array.from(
          scrollRef.current?.querySelectorAll<HTMLElement>('.portal-row') ?? [],
        ).find((element) => element.dataset.itemId === memory.itemId);
        if (row) {
          restoreView.current = null;
          if (scrollRef.current) scrollRef.current.scrollTop = memory.scrollTop;
          setDetailId(memory.itemId);
          focusElement(row);
          autoFocused.current = true;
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
  }, [loading, error, page, nextUrl]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (!['info', 'menu'].includes(command)) return false;
      const focused = focusedElement();
      const tile = focused?.closest<HTMLElement>('[data-item-id]');
      const itemId = tile?.getAttribute('data-item-id');
      const item = page?.items.find((entry) => entry.id === itemId);
      if (!item) return false;
      openDialog({
        kind: 'info',
        title: item.name,
        text: [item.group, item.description, item.url].filter(Boolean).join('\n'),
      });
      return true;
    });
    return remove;
  }, [page]);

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
  const groups = useMemo(() => {
    if (!page) return [];
    return [{ id: 'all', name: t('common.all'), count: pageItems.length }, ...page.groups
      .filter((group) => !isHiddenCountry(group))
      .map((group) => ({
      id: `g:${group}`,
      name: group,
      count: pageItems.filter((item) => (item.group || t('portal.noGroup')) === group).length,
    }))];
  }, [page, pageItems, isHiddenCountry, lang.value]);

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
      count: pageItems.filter((item) => (item.group || t('portal.noGroup')) === group).length,
    }));
    if (rootItems.length) {
      result.unshift({ key: 'root', name: t('portal.rootFolder'), count: rootItems.length });
    }
    return result;
  }, [hasFolders, folderGroups, rootItems, pageItems, lang.value]);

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
      if (command === 'back' && hasFolders && groupKey !== 'all') {
        returnToFolders();
        return true;
      }
      return false;
    });
    return remove;
  }, [hasFolders, groupKey]);

  const filtered = useMemo(() => {
    if (!page) return [];
    const needle = filter.trim().toLowerCase();
    return pageItems.filter((item) => {
      if (groupKey === 'root' && item.group && item.group !== t('portal.noGroup')) return false;
      if (groupKey.startsWith('g:') && (item.group || t('portal.noGroup')) !== groupKey.slice(2)) return false;
      if (needle && !item.name.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [pageItems, groupKey, filter]);

  const visible = folderRoot ? [] : filtered;

  useEffect(() => {
    setRenderLimit(300);
  }, [page?.url, groupKey, filter]);

  const renderedItems = useMemo(() => visible.slice(0, renderLimit), [visible, renderLimit]);

  // Ads are interleaved ONLY into the grid array; the list view stays ad-free.
  // Signal values are read during render so the catalog subscribes to them.
  const feed = adsFeed.value;
  const adsEnabled = settings.value.adsEnabled;
  const adsEveryN = settings.value.adsEveryN;
  const displayGrid = useMemo(() => {
    const ads = gridView && adsEnabled && feed ? activeAds(feed, clock) : [];
    return insertAds(renderedItems, ads, adsEveryN);
  }, [renderedItems, view, adsEnabled, feed, adsEveryN, clock]);
  // Navigation/loadMore arithmetic uses the array actually on screen (with ads
  // in grid mode), not the ad-free `visible` list.
  const displayItems = gridView ? displayGrid.items : renderedItems;
  const displayLength = useRef(displayItems.length);
  displayLength.current = displayItems.length;

  useEffect(() => {
    const mode = pendingFolderFocus.current;
    if (!mode) return;
    pendingFolderFocus.current = '';
    const raf = requestAnimationFrame(() => {
      const root = scrollRef.current;
      if (!root) return;
      const row = mode === 'folder'
        ? root.querySelector<HTMLElement>(`[data-folder-key="${lastFolderKey.current}"]`)
        : root.querySelector<HTMLElement>('.portal-row');
      if (row) focusElement(row);
    });
    return () => cancelAnimationFrame(raf);
  }, [groupKey, folderRoot, renderedItems.length, folders.length]);

  // One guide lookup per channel per clock tick. Recomputing this for every
  // row on every keypress made D-pad movement in EPG-heavy catalogs expensive.
  const rowEpg = useMemo(() => {
    const map = new Map<string, { now?: EpgProgramme; logo?: string }>();
    for (const item of renderedItems) {
      if (item.kind !== 'live') continue;
      const id = epg ? channelEpgId(epg, item) : null;
      map.set(item.id, {
        now: id ? nowNext(epgIndex?.get(id), clock).now : undefined,
        logo: item.logo || (id ? epgChannels.get(id)?.icon : undefined),
      });
    }
    return map;
  }, [renderedItems, epg, epgIndex, epgChannels, clock]);

  useEffect(() => {
    if (!visible.length) {
      if (detailId) setDetailId('');
      return;
    }
    if (!visible.some((item) => item.id === detailId)) setDetailId(visible[0].id);
  }, [page, groupKey, filter, detailId]);

  const detailItem = visible.find((item) => item.id === detailId) || visible[0] || null;

  // Guide info for the detail panel: current programme with its description
  // and the shows coming next, like the original sergPlayer.
  const detailEpgId =
    epg && detailItem && detailItem.kind === 'live' ? channelEpgId(epg, detailItem) : null;
  const detailProgrammes = detailEpgId ? epgIndex?.get(detailEpgId) : undefined;
  const detailNow = detailProgrammes ? nowNext(detailProgrammes, clock).now : undefined;
  const detailNext =
    detailProgrammes && detailNow
      ? detailProgrammes.filter((programme) => programme.start >= detailNow.stop).slice(0, 4)
      : [];
  // The split/full-width decision belongs to the whole loaded catalog, not to
  // the currently focused row. Toggling it on every focus forced a full page
  // relayout (and made large channel catalogs feel slow). If at least one
  // loaded item has a description the list stays in split mode; otherwise it
  // uses the full width.
  const hasDetailPanel = useMemo(
    () => !gridView && !folderRoot && !!page?.items.some((item) => item.descriptionHtml || item.description),
    [view, page?.items, folderRoot],
  );

  // Parser warnings: built-in engines send i18n keys, modules send ready text.
  const warningText = (page?.warnings ?? []).map((code) => (code.includes('.') ? t(code) : code)).join(' ');
  const sorts = page?.sorts ?? [];
  const currentSort = sorts.find((entry) => entry.value === page?.sort) || sorts[0];
  const tileScale = settings.value.tileScale;
  const descScale = settings.value.descriptionFontScale;
  const stepDescFont = (delta: number): void => {
    updateSettings({ descriptionFontScale: Math.min(175, Math.max(75, descScale + delta)) });
  };

  const stepTiles = (delta: number): void => {
    updateSettings({ tileScale: Math.min(150, Math.max(25, tileScale + delta)) });
  };
  const fontScale = settings.value.catalogFontScale;
  const stepCatalogFont = (delta: number): void => {
    updateSettings({ catalogFontScale: Math.min(175, Math.max(75, fontScale + delta)) });
  };
  const epgScale = settings.value.epgFontScale;
  const stepEpgFont = (delta: number): void => {
    updateSettings({ epgFontScale: Math.min(175, Math.max(75, epgScale + delta)) });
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
    rememberPortalView(portalViewKey(sourceId, url), {
      itemId,
      scrollTop: scrollRef.current?.scrollTop ?? 0,
      groupKey,
      filter,
    });
  };

  // An ad tile never enters the playback queue: a video opens as a standalone
  // one-item queue, a link opens externally, and an empty target just toasts.
  const clickAd = (ad: AdDef): void => {
    if (ad.video) {
      playerController.open([adVideoItem(ad)], 0, 'ads', 'Ads');
      return;
    }
    if (ad.url) {
      if (!openExternalUrl(ad.url)) toast(t('ads.openFailed'), 'error');
      return;
    }
    toast(t('ads.noTarget'), 'info');
  };

  const play = (item: MediaItem): void => {
    const ad = displayGrid.adMap.get(item.id);
    if (ad) {
      clickAd(ad);
      return;
    }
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
      rememberCurrentView(item.id);
      navigate({ name: 'portal', sourceId, url: item.url, title: item.name });
      return;
    }
    // `standalone` items (a torrent chosen from a list) play on their own:
    // no auto-advance through the rest of the catalog page.
    const queue = item.standalone
      ? [item]
      : filtered.filter((entry) => entry.kind !== 'page' && !displayGrid.adMap.has(entry.id));
    const index = queue.findIndex((entry) => entry.id === item.id);
    playItems(queue.length ? queue : [item], Math.max(0, index), sourceId, source?.name || title || t('portal.title'));
  };

  // Grid tiles start without artwork: catalog parsers keep posters on the
  // detail page (rutor). Resolve them in the background, two at a time, and
  // patch the tiles as they arrive; the cache makes Back instant.
  useEffect(() => {
    if (!page || !gridView) return;
    const pageUrl = page.url;
    let cancelled = false;
    const queue = page.items.filter((item) => !item.logo && (item.detailUrl || item.url)).slice(0, 60);
    let active = 0;
    const apply = (target: string, logo: string): void => {
      setPage((current) =>
        current && current.url === pageUrl
          ? {
              ...current,
              items: current.items.map((item) =>
                (item.detailUrl || item.url) === target ? { ...item, logo } : item,
              ),
            }
          : current,
      );
    };
    const pump = (): void => {
      if (cancelled) return;
      while (active < 2 && queue.length) {
        const item = queue.shift() as MediaItem;
        const target = item.detailUrl || item.url;
        const cached = posterCache.get(target);
        if (cached) {
          apply(target, cached);
          continue;
        }
        const parser =
          (item.parserId ? findParser(item.parserId) : undefined) ||
          parserForUrl(item.url) ||
          (item.detailUrl ? parserForUrl(item.detailUrl) : undefined);
        if (!parser || typeof parser.loadItemInfo !== 'function') continue;
        active += 1;
        Promise.resolve(parser.loadItemInfo(target))
          .then((info) => {
            if (!info || !info.logo) return;
            posterCache.set(target, info.logo);
            if (!cancelled) apply(target, info.logo);
          })
          .catch(() => undefined)
          .finally(() => {
            active -= 1;
            pump();
          });
      }
    };
    pump();
    return () => {
      cancelled = true;
    };
    // A new batch arrives with "load more": continue with what still has no art.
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
    // Ad pseudo items have no catalog detail; keep the real selection stable.
    if (!displayGrid.adMap.has(item.id)) setDetailId(item.id);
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
        const more = scrollRef.current?.querySelector<HTMLElement>('.portal-more .btn');
        if (more) {
          focusElement(more);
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
  const onFocusRow = useCallback((item: MediaItem, index: number) => focusItemRef.current(item, index), []);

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

  const split = !loading && !error && !!page?.items.length;
  return (
    <div class={`screen ${split ? 'portal-screen' : ''}`}>
      <ScreenHeader
        title={title || page?.title || t('portal.title')}
        subtitle={source ? `${source.name} · ${filtered.length} ${t('portal.items')}` : t('portal.title')}
        breadcrumbs={breadcrumbs}
        actions={
          <>
            <button class="btn" data-focusable onClick={goPortalBack} aria-label={t('common.back')}>
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
            {epgRuntime?.state === 'loading' ? (
              <span class="chip" style={{ gap: '0.4rem' }}>
                <Spinner label="" />
                {epgPercent >= 0 ? `EPG ${epgPercent}%` : 'EPG'}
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
            <button class="btn icon-only" data-focusable onClick={() => load(true)} aria-label={t('common.refresh')}>
              <RefreshCw size={19} />
            </button>
          </>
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
      ) : !page || !page.items.length ? (
        <EmptyState icon={Info} title={t('portal.empty')} text={page?.url}>
          {warningText ? <span class="portal-warning" role="status">{warningText}</span> : null}
        </EmptyState>
      ) : (
        <>
          {warningText ? <div class="portal-warning" role="status">{warningText}</div> : null}
          <div class="catalog-toolbar">
            <div class="catalog-toolbar-left">
              {sorts.length ? (
                sortIsToggle ? (
                  <button
                    class="btn icon-only"
                    data-focusable
                    onClick={flipSort}
                    aria-label={`${t('portal.sort')}: ${currentSort?.label || ''}`}
                    title={`${t('portal.sort')}: ${currentSort?.label || ''}`}
                  >
                    {sortAscending ? <ArrowDownAZ size={19} /> : <ArrowUpAZ size={19} />}
                  </button>
                ) : (
                  <button
                    class="btn"
                    data-focusable
                    onClick={openSort}
                    aria-label={`${t('portal.sort')}: ${currentSort?.label || ''}`}
                    title={`${t('portal.sort')}: ${currentSort?.label || ''}`}
                  >
                    <ArrowUpDown size={19} /> {currentSort?.label || t('portal.sort')}
                  </button>
                )
              ) : null}
              {controls.map((control) => (
                <button
                  class="btn catalog-control"
                  key={control.id}
                  data-focusable
                  onClick={() => openControl(control)}
                  title={controlText(control)}
                >
                  {control.type === 'search' ? <Search size={19} /> : <ChevronDown size={19} />}
                  {controlText(control)}
                </button>
              ))}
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
                  A−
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
                    A−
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
                    A+
                  </button>
                </div>
              ) : null}
              {hasDetailPanel && settings.value.descriptionFontControls ? (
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
                    A−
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
                    A−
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

          {!hasFolders && groups.length > 2 ? (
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
                  <PortalRows
                    items={renderedItems}
                    rowEpg={rowEpg}
                    clock={clock}
                    tz={tz}
                    stepRow={stepRow}
                    onFocusItem={onFocusRow}
                    onPlay={onPlayRow}
                  />
                ) : (
                  <div class="grid cols-4" data-view="grid">
                    {(displayGrid.items as MediaItem[]).map((item, index) => {
                      const ad = displayGrid.adMap.get(item.id);
                      return (
                        <div key={item.id} data-item-id={item.id} onFocus={() => focusItem(item, index)}>
                          <Tile
                            item={item}
                            ad={!!ad}
                            subtitle={ad ? t('ads.label') : undefined}
                            poster={item.kind !== 'live'}
                            badge={ad ? t('ads.label') : item.searchOn ? t('portal.search') : swarmBadge(item)}
                            autofocus={index === 0}
                            onClick={() => (ad ? clickAd(ad) : play(item))}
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
              </div>
            </div>

            {hasDetailPanel ? (
              <DescriptionPanel item={detailItem} epgNow={detailNow} epgNext={detailNext} tz={tz} />
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
