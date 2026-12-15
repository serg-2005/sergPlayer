import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowLeft, ChevronRight, LayoutGrid, List, Star } from 'lucide-preact';
import type { FavoriteCategory, FavoriteEntry, MediaItem } from '../../data/models';
import { resolveFavoriteEntries } from '../../data/search-service';
import { nowNext } from '../../data/parsers/xmltv';
import { activeFavoriteEntries, favorites, toggleFavorite } from '../../store/favorites';
import { channelEpgId, ensureEpg, epgChannelMap, epgProgrammeIndex, epgRuntimes, findItem, runtimes } from '../../store/data';
import { getSource } from '../../store/sources';
import { openDialog, toast } from '../../store/ui';
import { focusElement, focusFirst, focusedElement } from '../../core/focus';
import { pushKeyHandler } from '../../core/input';
import { goBack, navigate } from '../../core/router';
import { t } from '../../core/i18n';
import { settings, updateSettingsDebounced } from '../../core/settings';
import { formatClock, sortRu } from '../../core/utils';
import { EmptyState, ScreenHeader, Spinner, Tile } from '../components/common';
import { DescriptionPanel } from '../components/DescriptionPanel';
import { playItems, playSingle } from '../navigation';

const PARSERS_VIEW_KEY = 'asp4.favParsersView';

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

export function FavoritesScreen({ category = 'playlists' }: { category?: FavoriteCategory }): JSX.Element {
  const [legacyEntries, setLegacyEntries] = useState<FavoriteEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [detailKey, setDetailKey] = useState('');
  const [clock, setClock] = useState(Date.now());
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [parsersView, setParsersView] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem(PARSERS_VIEW_KEY) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });

  const storedEntries = activeFavoriteEntries.value;
  const allKeys = favorites.value;

  const missingLegacy = useMemo(() => {
    const storedSet = new Set(storedEntries.map((entry) => entry.key));
    return allKeys.some((key) => !storedSet.has(key));
  }, [storedEntries, allKeys]);

  useEffect(() => {
    if (!missingLegacy) {
      setLegacyEntries([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void resolveFavoriteEntries(category)
      .then((resolved) => {
        if (!cancelled) {
          const storedSet = new Set(activeFavoriteEntries.value.map((entry) => entry.key));
          setLegacyEntries(resolved.filter((entry) => !storedSet.has(entry.key)));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, missingLegacy, allKeys]);

  const entries = useMemo<FavoriteEntry[]>(() => {
    const combined = new Map<string, FavoriteEntry>();
    for (const entry of storedEntries) {
      if (entry.category !== category) continue;
      const fresh = findItem(entry.sourceId, entry.item.id);
      const source = getSource(entry.sourceId);
      combined.set(entry.key, {
        ...entry,
        sourceName: source?.name || entry.sourceName,
        item: fresh ? { ...entry.item, ...fresh } : entry.item,
      });
    }
    for (const entry of legacyEntries) {
      if (entry.category !== category || combined.has(entry.key)) continue;
      combined.set(entry.key, entry);
    }
    return Array.from(combined.values()).sort((a, b) => sortRu(a.item.name, b.item.name));
  }, [storedEntries, legacyEntries, category, runtimes.value]);

  const isParsers = category === 'parsers';
  const gridView = isParsers && parsersView === 'grid';

  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (category !== 'playlists') return;
    const seen = new Set<string>();
    for (const entry of entries) {
      if (entry.item.kind !== 'live' || seen.has(entry.sourceId)) continue;
      seen.add(entry.sourceId);
      const source = getSource(entry.sourceId);
      if (source) {
        const playlist = runtimes.value[source.id]?.playlist;
        void ensureEpg(source, playlist);
      }
    }
  }, [category, entries]);

  useEffect(() => {
    if (!entries.length) {
      if (detailKey) setDetailKey('');
      return;
    }
    if (!entries.some((entry) => entry.key === detailKey)) {
      setDetailKey(entries[0].key);
    }
  }, [entries, detailKey]);

  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const openEntry = (entry: FavoriteEntry): void => {
    const source = getSource(entry.sourceId);
    const sourceName = entry.sourceName || source?.name || t('common.favorites');
    if (entry.item.kind === 'page') {
      navigate({ name: 'portal', sourceId: entry.sourceId, url: entry.item.url, title: entry.item.name });
      return;
    }
    if (category === 'playlists') {
      const queueEntries = entries.filter((candidate) => candidate.item.kind !== 'page');
      const index = queueEntries.findIndex((candidate) => candidate.key === entry.key);
      if (queueEntries.length && index >= 0) {
        const queue = queueEntries.map((candidate) => ({ ...candidate.item, sourceId: candidate.sourceId }));
        playItems(queue, index, entry.sourceId, sourceName, 0, entry.list);
        return;
      }
    }
    playSingle(entry.item, entry.sourceId, sourceName, 0, entry.list);
  };

  const removeEntryAndFocus = (entry: FavoriteEntry): void => {
    const currentList = entriesRef.current;
    const removedIdx = currentList.findIndex((candidate) => candidate.key === entry.key);
    toggleFavorite(entry.sourceId, entry.item.id);
    toast(t('toast.favRemoved'), 'info', 1600);
    requestAnimationFrame(() => {
      const remaining = currentList.filter((candidate) => candidate.key !== entry.key);
      if (remaining.length && scrollRef.current) {
        const nextEntry = remaining[Math.min(Math.max(0, removedIdx), remaining.length - 1)];
        const target = scrollRef.current.querySelector<HTMLElement>(
          `[data-item-id="${CSS.escape(nextEntry.key)}"]`,
        );
        if (target) {
          focusElement(target);
          return;
        }
      }
      focusFirst('content');
    });
  };

  useEffect(() => {
    if (loading) return;
    requestAnimationFrame(() => {
      if (!focusedElement()) focusFirst('content');
    });
  }, [loading, entries.length, category]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (!['red', 'menu', 'info', 'long-ok'].includes(command)) return false;
      const focused = focusedElement();
      const key = focused?.closest<HTMLElement>('[data-item-id]')?.getAttribute('data-item-id') || '';
      const hit = entriesRef.current.find((entry) => entry.key === key);
      if (!hit) return false;
      if (command === 'red' || command === 'long-ok') {
        removeEntryAndFocus(hit);
        return true;
      }
      openDialog({
        kind: 'select',
        title: hit.item.name,
        options: [
          { value: 'play', label: hit.item.kind === 'page' ? t('portal.open') : t('home.watch') },
          { value: 'remove', label: t('tv.favRemove') },
          { value: 'info', label: t('player.info') },
        ],
        onSelect: (value) => {
          if (value === 'play') openEntry(hit);
          else if (value === 'remove') removeEntryAndFocus(hit);
          else {
            openDialog({
              kind: 'info',
              title: hit.item.name,
              text: [hit.sourceName, hit.item.group, hit.item.description, hit.item.url].filter(Boolean).join('\n'),
            });
          }
        },
      });
      return true;
    });
    return remove;
  }, [category]);

  const switchParsersView = (): void => {
    const next = parsersView === 'grid' ? 'list' : 'grid';
    setParsersView(next);
    try {
      localStorage.setItem(PARSERS_VIEW_KEY, next);
    } catch {
      /* storage unavailable */
    }
  };

  const fontScale = settings.value.catalogFontScale;
  const stepFont = (delta: number): void =>
    updateSettingsDebounced({ catalogFontScale: Math.min(175, Math.max(75, fontScale + delta)) });
  const tileScale = settings.value.tileScale;
  const stepTiles = (delta: number): void =>
    updateSettingsDebounced({ tileScale: Math.min(150, Math.max(25, tileScale + delta)) });

  const tz = settings.value.timezoneOffset;
  const epgAll = epgRuntimes.value;

  const detailEntry = entries.find((entry) => entry.key === detailKey) || entries[0] || null;
  const hasDetailPanel =
    !gridView &&
    isParsers &&
    entries.some((entry) => !!(entry.item.descriptionHtml || entry.item.description));

  const title = category === 'playlists' ? t('favorites.playlists') : t('favorites.parsers');
  const split = !loading && entries.length > 0;

  return (
    <div class={`screen ${split ? 'portal-screen' : ''}`}>
      <ScreenHeader
        title={title}
        subtitle={`${t('common.favorites')} · ${entries.length}`}
        actions={
          <>
            <button class="btn" data-focusable onClick={() => goBack()} aria-label={t('common.back')}>
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
            <div class="toolbar-group font-size-group">
              <span class="tile-size-label">{t('portal.catalogFont')}</span>
              <button
                class="detail-font-btn"
                data-focusable
                data-disabled={fontScale <= 75 ? 'true' : undefined}
                disabled={fontScale <= 75}
                onClick={() => stepFont(-10)}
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
                onClick={() => stepFont(10)}
                aria-label={t('portal.catalogFontLarger')}
                title={t('portal.catalogFontLarger')}
              >
                A+
              </button>
            </div>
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
            {isParsers ? (
              <button
                class="btn icon-only"
                data-focusable
                onClick={switchParsersView}
                aria-label={parsersView === 'grid' ? t('portal.viewList') : t('portal.viewGrid')}
                title={parsersView === 'grid' ? t('portal.viewList') : t('portal.viewGrid')}
              >
                {parsersView === 'grid' ? <List size={19} /> : <LayoutGrid size={19} />}
              </button>
            ) : null}
          </>
        }
      />

      {loading ? (
        <div class="empty-state">
          <Spinner label={t('common.loading')} />
        </div>
      ) : entries.length === 0 ? (
        <EmptyState icon={Star} title={t('favorites.empty')} text={t('favorites.emptyText')} />
      ) : (
        <div class={`portal-body ${hasDetailPanel ? 'with-detail' : 'no-detail'}`}>
          <div class="portal-results">
            <div ref={scrollRef} class={`portal-results-scroll ${gridView ? 'for-grid' : ''}`}>
              {gridView ? (
                <div class="grid cols-4" data-view="grid">
                  {entries.map((entry, index) => (
                    <div key={entry.key} data-item-id={entry.key}>
                      <Tile
                        item={entry.item}
                        favorite
                        longPressOk
                        dataItemId={entry.key}
                        subtitle={entry.sourceName || entry.item.group}
                        poster={entry.item.kind !== 'live'}
                        mark={entry.item.quality}
                        badge={entry.item.rating || swarmBadge(entry.item)}
                        autofocus={index === 0}
                        onClick={() => openEntry(entry)}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  class="portal-list font-scaled-list"
                  data-view="list"
                  style={{ '--list-font-scale': String(fontScale / 100) }}
                >
                  {entries.map((entry, index) => {
                    const epg = entry.item.kind === 'live' ? epgAll[entry.sourceId]?.data : undefined;
                    const epgId = epg ? channelEpgId(epg, entry.item) : null;
                    const liveNow = epgId ? nowNext(epgProgrammeIndex(epg!).get(epgId), clock).now : undefined;
                    const epgLogo = epgId && epg ? epgChannelMap(epg).get(epgId)?.icon : undefined;
                    const logo = entry.item.logo || epgLogo;
                    const elapsed = liveNow
                      ? Math.max(0, Math.min(1, (clock - liveNow.start) / (liveNow.stop - liveNow.start)))
                      : 0;
                    const sub = [entry.sourceName, entry.item.group].filter(Boolean).join(' · ');

                    return (
                      <button
                        key={entry.key}
                        class={`list-row portal-row ${liveNow ? 'live-row' : ''}`}
                        data-focusable
                        data-autofocus={index === 0 ? '' : undefined}
                        data-longpress-ok
                        data-item-id={entry.key}
                        onFocus={() => setDetailKey(entry.key)}
                        onClick={() => openEntry(entry)}
                        aria-label={entry.item.name}
                      >
                        {entry.item.kind === 'live' ? (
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
                              <span class="logo-initial">{entry.item.name.slice(0, 2).toUpperCase()}</span>
                            )}
                          </span>
                        ) : null}
                        <span class="list-main portal-main">
                          <span class="list-title">{entry.item.name}</span>
                          {sub ? <span class="list-sub">{sub}</span> : null}
                        </span>
                        <span class="item-fav-star" aria-label={t('common.favorites')}>
                          <Star size={16} fill="currentColor" />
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
                        ) : entry.item.kind === 'page' ? (
                          <span class="list-chevron">
                            <ChevronRight size={22} />
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          {hasDetailPanel ? (
            <DescriptionPanel item={detailEntry?.item || null} tz={tz} />
          ) : null}
        </div>
      )}
    </div>
  );
}
