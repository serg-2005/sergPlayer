import type { JSX } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ChevronDown, ChevronRight, LayoutGrid, List, ListFilter, Mic, Search, SearchX, Smartphone, Star, X } from 'lucide-preact';
import type { SearchHit, SearchStreamProgress } from '../../data/search-service';
import { searchStreaming } from '../../data/search-service';
import { hasDialog, openDialog, toast } from '../../store/ui';
import { beginBusy, endBusy } from '../../store/busy';
import { openPhoneSearchDialog } from '../components/Dialogs';
import { clearSearchHistory, forgetSearch, phoneSearchRequest, rememberSearch, searchHistory } from '../../store/search';
import {
  favoriteItemIdSet,
  favoriteKey,
  favoriteNameKey,
  favoriteNameSet,
  favoriteSet,
  toggleFavorite,
} from '../../store/favorites';
import { getSource } from '../../store/sources';
import { focusElement, focusedElement, focusFirst, setActiveScope } from '../../core/focus';
import type { ParserItemInfo } from '../../modules/types';
import { pushKeyHandler } from '../../core/input';
import { navigate } from '../../core/router';
import { lang, t } from '../../core/i18n';
import { isAllowedForKidsItem, isBlockedKidsSearchQuery, isKidsProfileActive } from '../../core/kids-filter';
import { activeProfile, onProfileSwitch } from '../../store/profiles';
import { settings, updateSettingsDebounced } from '../../core/settings';
import { resolveCachedPoster } from '../../data/poster-cache';
import { DescriptionPanel } from '../components/DescriptionPanel';
import { EmptyState, initials, Tile } from '../components/common';
import { playSingle } from '../navigation';

interface SearchCacheState {
  query: string;
  hits: SearchHit[];
  sourceFilter: string;
  view: 'list' | 'grid';
}

let lastSearchCache: SearchCacheState | null = null;
onProfileSwitch(() => {
  lastSearchCache = null;
});

const BAD_QUALITY_RE = /^(?:cam|ts|tc|scr|camrip|tsrip|dvdscr|telesync)$/i;

function isBadQuality(q?: string): boolean {
  return Boolean(q && BAD_QUALITY_RE.test(q.trim()));
}

function hitKey(hit: SearchHit): string {
  return `${hit.sourceId}|${hit.item.id}`;
}

export function SearchScreen({ initialQuery }: { initialQuery?: string } = {}): JSX.Element {
  const favSet = favoriteSet.value;
  const favNameSet = favoriteNameSet.value;
  const favIdSet = favoriteItemIdSet.value;

  const canRestoreCache = !String(initialQuery || '').trim() && lastSearchCache !== null;
  const [query, setQuery] = useState<string>(() => (canRestoreCache ? lastSearchCache!.query : ''));
  const [hits, setHits] = useState<SearchHit[]>(() => (canRestoreCache ? lastSearchCache!.hits : []));
  const [sourceFilter, setSourceFilter] = useState<string>(() => (canRestoreCache ? lastSearchCache!.sourceFilter : 'all'));
  const [view, setView] = useState<'list' | 'grid'>(() => (canRestoreCache ? lastSearchCache!.view : 'list'));
  const [activeHit, setActiveHit] = useState<SearchHit | null>(() =>
    canRestoreCache && lastSearchCache!.hits.length ? lastSearchCache!.hits[0] : null,
  );
  const [searching, setSearching] = useState(false);
  const [progress, setProgress] = useState<SearchStreamProgress | null>(null);
  const [searched, setSearched] = useState<boolean>(() => (canRestoreCache ? lastSearchCache!.query.length > 0 : false));
  const [listening, setListening] = useState(false);
  const [triggerFocused, setTriggerFocused] = useState(false);
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);
  const [sourceMenuPos, setSourceMenuPos] = useState<{ top: number; left: number; minWidth: number } | null>(null);

  const voiceRecRef = useRef<{ stop?: () => void } | null>(null);
  const voiceSettleTimerRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);
  const lastInitialQueryRef = useRef('');
  const sourceFilterBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const fontScale = settings.value.catalogFontScale;
  const descScale = settings.value.descriptionFontScale;
  const tileScale = settings.value.tileScale;
  const stepFont = (delta: number): void =>
    updateSettingsDebounced({ catalogFontScale: Math.min(175, Math.max(75, fontScale + delta)) });
  const stepDescFont = (delta: number): void =>
    updateSettingsDebounced({ descriptionFontScale: Math.min(175, Math.max(75, descScale + delta)) });
  const stepTiles = (delta: number): void =>
    updateSettingsDebounced({ tileScale: Math.min(150, Math.max(25, tileScale + delta)) });

  const sourceStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const hit of hits) {
      const name = hit.sourceName || t('search.portalsSource');
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [hits]);

  const kidsMode = Boolean(activeProfile.value?.kids);
  const filteredHits = useMemo(() => {
    return hits.filter((hit) => {
      if (kidsMode && !isAllowedForKidsItem(hit.item)) return false;
      if (sourceFilter !== 'all' && (hit.sourceName || t('search.portalsSource')) !== sourceFilter) return false;
      return true;
    });
  }, [hits, sourceFilter, kidsMode]);

  useEffect(() => {
    if (!query) {
      lastSearchCache = null;
      return;
    }
    lastSearchCache = { query, hits, sourceFilter, view };
  }, [query, hits, sourceFilter, view]);

  useEffect(() => {
    if (!filteredHits.length) {
      setActiveHit(null);
      return;
    }
    if (!activeHit || !filteredHits.some((h) => hitKey(h) === hitKey(activeHit))) {
      setActiveHit(filteredHits[0]);
    }
  }, [filteredHits, activeHit]);

  const clearVoiceTimer = (): void => {
    if (voiceSettleTimerRef.current) {
      window.clearTimeout(voiceSettleTimerRef.current);
      voiceSettleTimerRef.current = 0;
    }
  };

  useEffect(() => {
    return () => {
      clearVoiceTimer();
      try {
        abortRef.current?.abort();
      } catch {
        /* ignore */
      }
      try {
        voiceRecRef.current?.stop?.();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const cancelInFlight = (): void => {
    try {
      abortRef.current?.abort();
    } catch {
      /* ignore */
    }
    abortRef.current = null;
  };

  const run = (value: string): void => {
    clearVoiceTimer();
    const trimmed = value.trim();
    const request = ++requestRef.current;
    cancelInFlight();
    setSourceMenuOpen(false);
    setSourceFilter('all');
    if (trimmed && isKidsProfileActive() && isBlockedKidsSearchQuery(trimmed)) {
      lastSearchCache = null;
      setQuery(trimmed);
      setHits([]);
      setActiveHit(null);
      setSearching(false);
      setProgress(null);
      setSearched(true);
      toast(t('profiles.kidsRestricted'), 'info', 2500);
      return;
    }
    if (trimmed) rememberSearch(trimmed);
    setQuery(trimmed);
    if (!trimmed) {
      lastSearchCache = null;
      setHits([]);
      setActiveHit(null);
      setSearching(false);
      setProgress(null);
      setSearched(false);
      return;
    }
    setHits([]);
    setActiveHit(null);
    setSearched(true);
    setSearching(true);
    setProgress({
      phase: 'preparing',
      currentSource: '',
      completed: 0,
      total: 1,
      percent: 2,
      foundCount: 0,
      timedOutSources: [],
    });

    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = ctrl;
    const busyTok = beginBusy();

    void searchStreaming(trimmed, {
      signal: ctrl?.signal,
      onProgress: (p) => {
        if (request === requestRef.current) setProgress(p);
      },
      onHits: (_added, all) => {
        if (request !== requestRef.current) return;
        setHits(all);
        setActiveHit((cur) => cur ?? all[0] ?? null);
      },
    })
      .finally(() => {
        endBusy(busyTok);
        if (request === requestRef.current) {
          setSearching(false);
          abortRef.current = null;
        }
      });
  };

  useEffect(() => {
    const q = String(initialQuery || '').trim();
    if (!q || q === lastInitialQueryRef.current) return;
    lastInitialQueryRef.current = q;
    run(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  useEffect(() => {
    const pending = phoneSearchRequest.value;
    if (!pending) return;
    phoneSearchRequest.value = null;
    run(pending.query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phoneSearchRequest.value]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (command !== 'long-ok') return false;
      const focused = focusedElement();
      const historyEl = focused?.closest<HTMLElement>('[data-history-query]');
      if (historyEl) {
        const entry = historyEl.getAttribute('data-history-query') || '';
        if (entry) {
          forgetSearch(entry);
          toast(t('search.removeFromHistory'), 'info', 1600);
          return true;
        }
      }
      const id = focused?.closest<HTMLElement>('[data-item-id]')?.getAttribute('data-item-id') || '';
      const sep = id.indexOf('|');
      if (sep <= 0) return false;
      const sourceId = id.slice(0, sep);
      const itemId = id.slice(sep + 1);
      const hit = hits.find((entry) => entry.sourceId === sourceId && entry.item.id === itemId);
      if (!hit || hit.item.searchOn) return false;
      const added = toggleFavorite(hit.sourceId, hit.item.id, {
        item: hit.item,
        source: getSource(hit.sourceId),
        sourceName: hit.sourceName,
      });
      toast(added ? t('toast.favAdded') : t('toast.favRemoved'), added ? 'success' : 'info', 1800);
      return true;
    });
    return remove;
  }, [hits]);

  const ask = (): void => {
    openDialog({
      kind: 'input',
      title: t('search.title'),
      value: query,
      language: lang.value,
      placeholder: t('search.placeholder'),
      onApply: run,
    });
  };

  const startVoice = (): void => {
    if (listening && voiceRecRef.current?.stop) {
      clearVoiceTimer();
      try {
        voiceRecRef.current.stop();
      } catch {
        setListening(false);
      }
      return;
    }
    type SpeechResultLike = ArrayLike<{ transcript?: string }> & { isFinal?: boolean };
    type SpeechEventLike = { results?: ArrayLike<SpeechResultLike> };
    type SpeechRecognitionLike = {
      lang: string;
      continuous?: boolean;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((e: SpeechEventLike) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      toast(t('search.voiceUnavailable'), 'info', 2600);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = lang.value === 'ru' ? 'ru-RU' : 'en-US';
      try {
        rec.continuous = false;
      } catch {
        /* some webOS builds reject setting continuous */
      }
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      voiceRecRef.current = rec;

      let latestTranscript = '';
      let committed = false;
      const commitVoice = (): void => {
        clearVoiceTimer();
        if (committed) return;
        committed = true;
        setListening(false);
        const finalText = latestTranscript.trim();
        if (finalText) run(finalText);
      };

      setListening(true);
      toast(t('search.voiceListening'), 'info', 2200);
      rec.onresult = (ev) => {
        const results = ev.results;
        if (!results || !results.length) return;
        const parts: string[] = [];
        for (let i = 0; i < results.length; i++) {
          const piece = results[i]?.[0]?.transcript?.trim() || '';
          if (piece) parts.push(piece);
        }
        const text = parts.join(' ').trim();
        if (text) {
          latestTranscript = text;
          // Preview live speech without triggering search or polluting history.
          setQuery(text);
          const lastEntry = results[results.length - 1];
          const delay = lastEntry?.isFinal === true ? 500 : 1000;
          clearVoiceTimer();
          voiceSettleTimerRef.current = window.setTimeout(() => {
            try {
              rec.stop();
            } catch {
              /* ignore */
            }
            commitVoice();
          }, delay);
        }
      };
      rec.onerror = () => {
        if (latestTranscript.trim()) {
          commitVoice();
          return;
        }
        clearVoiceTimer();
        committed = true;
        setListening(false);
        toast(t('search.voiceFailed'), 'error', 2200);
      };
      rec.onend = () => {
        commitVoice();
      };
      rec.start();
    } catch {
      clearVoiceTimer();
      setListening(false);
      toast(t('search.voiceUnavailable'), 'info', 2600);
    }
  };

  const openSourceMenu = useCallback((): void => {
    const btn = sourceFilterBtnRef.current;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const minWidth = Math.max(240, Math.round(rect.width));
      const maxLeft = Math.max(12, window.innerWidth - minWidth - 12);
      const left = Math.max(12, Math.min(Math.round(rect.left), maxLeft));
      const maxTop = Math.max(12, window.innerHeight - 220);
      const top = Math.max(12, Math.min(Math.round(rect.bottom + 6), maxTop));
      setSourceMenuPos({ top, left, minWidth });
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

  const handleItemInfo = useCallback((itemId: string, info: ParserItemInfo): void => {
    if (!info.logo) return;
    const logo = info.logo;
    setHits((current) => {
      let changed = false;
      const next = current.map((hit) => {
        if (hit.item.id !== itemId || hit.item.logo) return hit;
        changed = true;
        return { ...hit, item: { ...hit.item, logo } };
      });
      return changed ? next : current;
    });
  }, []);

  const open = (hit: SearchHit): void => {
    if (hit.item.kind === 'page') {
      navigate({ name: 'portal', sourceId: hit.sourceId, url: hit.item.url, title: hit.item.name });
      return;
    }
    playSingle(hit.item, hit.sourceId, hit.sourceName);
  };

  const isFavoriteHit = (hit: SearchHit): boolean =>
    favSet.has(favoriteKey(hit.sourceId, hit.item.id)) ||
    (hit.item.kind !== 'live' &&
      (favIdSet.has(hit.item.id) || favNameSet.has(favoriteNameKey(hit.item.name))));

  const docked = hits.length > 0;
  const historyItems = searchHistory.value.slice(0, 10);

  return (
    <div
      class={`screen search-screen ${docked ? 'is-docked' : 'is-landing'}`}
      style={
        {
          '--list-font-scale': String(fontScale / 100),
          '--detail-font-scale': String(descScale / 100),
          '--tile-scale': String(tileScale / 100),
        } as unknown as JSX.CSSProperties
      }
    >
      <div class="search-bar-outer">
        <div class={`search-bar-pill ${triggerFocused ? 'is-trigger-focused' : ''}`}>
          <button
            class="search-bar-trigger"
            data-focusable
            data-autofocus={!docked ? '' : undefined}
            onFocus={() => setTriggerFocused(true)}
            onBlur={() => setTriggerFocused(false)}
            onClick={ask}
            aria-label={t('search.placeholder')}
          >
            <Search size={20} />
            <span class={query ? 'search-bar-value' : 'search-bar-placeholder'}>
              {query || t('search.placeholder')}
            </span>
          </button>
          {query ? (
            <button
              class="search-bar-clear"
              data-focusable
              onClick={() => run('')}
              aria-label={t('search.clear')}
              title={t('search.clear')}
            >
              <X size={18} />
            </button>
          ) : null}
        </div>
        <button
          class={`search-icon-btn ${listening ? 'primary' : ''}`}
          data-focusable
          onClick={startVoice}
          aria-label={listening ? t('search.voiceListening') : t('search.voice')}
          title={listening ? t('search.voiceListening') : t('search.voice')}
        >
          <Mic size={20} />
        </button>
        <button
          class="search-icon-btn"
          data-focusable
          onClick={openPhoneSearchDialog}
          aria-label={t('phone.searchTitle')}
          title={t('phone.searchTitle')}
        >
          <Smartphone size={20} />
        </button>
      </div>

      {searching && progress ? (
        <div class="search-progress-box">
          <div class="search-progress-track">
            <div class="search-progress-fill" style={{ width: `${progress.percent}%` }} />
          </div>
          <div class="search-progress-title">
            {progress.phase === 'preparing'
              ? t('search.progressPreparing', { q: query })
              : t('search.progressSource', {
                  q: query,
                  source: progress.currentSource,
                  current: Math.min(progress.completed + 1, progress.total),
                  total: progress.total,
                  pct: progress.percent,
                })}
          </div>
          <div class="search-progress-sub">
            {t('search.progressFound', { count: progress.foundCount })}
            {progress.timedOutSources.length
              ? ` · ${t('search.progressTimeout', { sources: progress.timedOutSources.join(', ') })}`
              : ''}
          </div>
        </div>
      ) : null}

      {!docked && !searching && historyItems.length > 0 ? (
        <div class="search-history-card">
          <div class="search-history-head">
            <h2 class="section-title">{t('search.history')}</h2>
            <span class="search-history-hint">{t('search.historyHint')}</span>
            <button class="btn" data-focusable onClick={() => clearSearchHistory()}>
              {t('search.clearHistory')}
            </button>
          </div>
          <div class="search-history-list">
            {historyItems.map((entry) => (
              <button
                class="list-row search-history-row"
                data-focusable
                data-history-query={entry}
                data-longpress-ok=""
                key={entry}
                onClick={() => run(entry)}
              >
                <span class="list-icon">
                  <Search size={16} />
                </span>
                <span class="list-main">
                  <span class="list-title">{entry}</span>
                </span>
                <span
                  class="list-chevron"
                  onClick={(event) => {
                    event.stopPropagation();
                    forgetSearch(entry);
                  }}
                  aria-label={t('search.removeFromHistory')}
                >
                  <X size={17} />
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {!docked && !searching && searched && hits.length === 0 ? (
        <div class="search-empty-wrap">
          <EmptyState icon={SearchX} title={t('search.noResults')} text={`«${query}»`} />
        </div>
      ) : null}

      {docked ? (
        <>
          <div class="catalog-toolbar search-results-toolbar">
            <div class="catalog-toolbar-left">
              <button
                class="detail-font-btn toolbar-action-btn"
                data-focusable
                onClick={() => setView((v) => (v === 'list' ? 'grid' : 'list'))}
                title={view === 'list' ? t('home.gridTooltip') : t('home.listTooltip')}
              >
                {view === 'list' ? <LayoutGrid size={16} /> : <List size={16} />}
                {view === 'list' ? t('home.grid') : t('home.list')}
              </button>

              {sourceStats.length >= 1 ? (
                <button
                  ref={sourceFilterBtnRef}
                  type="button"
                  class={`detail-font-btn toolbar-action-btn catalog-control source-filter-trigger ${sourceFilter !== 'all' ? 'active' : ''}`}
                  data-focusable
                  aria-haspopup="menu"
                  aria-expanded={sourceMenuOpen}
                  onClick={openSourceMenu}
                >
                  <ListFilter size={16} />
                  <span>
                    {sourceFilter === 'all'
                      ? `${t('search.sourcesFilter')}: ${t('search.allSources')}`
                      : `${t('search.sourcesFilter')}: ${sourceFilter}`}
                  </span>
                  <ChevronDown size={15} />
                </button>
              ) : null}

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
                  A-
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
            </div>

            <div class="catalog-toolbar-right">
              {view === 'list' ? (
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
              ) : (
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
              )}
            </div>
          </div>

          <div class={`portal-body ${view === 'list' ? 'with-detail' : 'no-detail'}`}>
            <div class="portal-results">
              <div class="portal-results-count">
                {filteredHits.length} {t('portal.items')}
              </div>
              <div ref={scrollRef} class={`portal-results-scroll ${view === 'grid' ? 'for-grid' : ''}`}>
                {view === 'list' ? (
                  <div class="portal-list search-results">
                    {filteredHits.map((hit, idx) => {
                      const fav = isFavoriteHit(hit);
                      const isLive = hit.item.kind === 'live';
                      const posterSrc = resolveCachedPoster(hit.item.logo, true);
                      const metaTokens: string[] = [];
                      if (hit.item.year) metaTokens.push(String(hit.item.year));
                      if (hit.item.size) metaTokens.push(hit.item.size);
                      if (hit.item.translation) metaTokens.push(hit.item.translation);
                      const hasSeeds = hit.item.seeds != null && Number.isFinite(hit.item.seeds);
                      const hasLeeches = hit.item.leeches != null && Number.isFinite(hit.item.leeches);
                      return (
                        <button
                          key={hitKey(hit)}
                          class={`list-row portal-row search-result-row ${isLive ? 'live-row' : ''}`}
                          data-focusable
                          data-autofocus={idx === 0 ? '' : undefined}
                          data-longpress-ok={!hit.item.searchOn ? '' : undefined}
                          data-item-id={hitKey(hit)}
                          onFocus={() => setActiveHit(hit)}
                          onClick={() => open(hit)}
                          aria-label={hit.item.name}
                        >
                          {posterSrc || isLive ? (
                            <span class={`search-row-poster ${isLive ? 'is-live' : ''}`} aria-hidden="true">
                              {posterSrc ? (
                                <img
                                  src={posterSrc}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  onError={(ev) => {
                                    (ev.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                              ) : (
                                <span class="logo-initial">{initials(hit.item.name)}</span>
                              )}
                            </span>
                          ) : null}
                          <span class="list-main portal-main">
                            <span class="list-title">{hit.item.name}</span>
                            <span class="search-row-meta">
                              <span class="search-meta-source">{hit.sourceName}</span>
                              {hit.item.rating ? (
                                <span class="search-meta-rating">{hit.item.rating}</span>
                              ) : null}
                              {hit.item.quality ? (
                                <span class={`search-meta-qual ${isBadQuality(hit.item.quality) ? 'is-bad' : ''}`}>
                                  {hit.item.quality}
                                </span>
                              ) : null}
                              {metaTokens.map((tok, i) => (
                                <span key={i} class="search-meta-text">
                                  · {tok}
                                </span>
                              ))}
                              {hasSeeds ? (
                                <span class={`search-meta-seeds ${(hit.item.seeds || 0) > 0 ? 'is-ok' : ''}`}>
                                  · ↑{hit.item.seeds}
                                </span>
                              ) : null}
                              {hasLeeches ? (
                                <span class="search-meta-text">↓{hit.item.leeches}</span>
                              ) : null}
                            </span>
                          </span>
                          {fav ? (
                            <span class="item-fav-star" aria-label={t('common.favorites')}>
                              <Star size={16} fill="currentColor" />
                            </span>
                          ) : null}
                          {hit.item.kind === 'page' ? (
                            <span class="list-chevron">
                              <ChevronRight size={20} />
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div class="grid cols-4" data-view="grid">
                    {filteredHits.map((hit, idx) => {
                      const posterMeta = [
                        hit.item.year ? String(hit.item.year) : '',
                        hit.item.size || '',
                        hit.item.seeds != null ? `↑${hit.item.seeds}` : '',
                        hit.sourceName,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      const sub = [hit.sourceName, hit.item.translation].filter(Boolean).join(' · ');
                      return (
                        <Tile
                          key={hitKey(hit)}
                          item={hit.item}
                          badge={hit.item.rating || hit.item.badge || hit.sourceName}
                          mark={hit.item.quality}
                          posterMeta={posterMeta || undefined}
                          subtitle={sub || undefined}
                          favorite={isFavoriteHit(hit)}
                          longPressOk={!hit.item.searchOn}
                          dataItemId={hitKey(hit)}
                          autofocus={idx === 0}
                          poster
                          onClick={() => open(hit)}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {view === 'list' ? (
              <DescriptionPanel
                item={activeHit?.item ?? filteredHits[0]?.item ?? null}
                onItemInfo={handleItemInfo}
              />
            ) : null}
          </div>
          {sourceMenuOpen && sourceStats.length >= 1 ? (
            <div
              class="source-dropdown-backdrop"
              data-nav-scope="overlay"
              role="dialog"
              aria-modal="true"
              aria-label={t('search.sourcesFilter')}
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
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={sourceFilter === 'all'}
                  class={`btn source-dropdown-item ${sourceFilter === 'all' ? 'active primary' : ''}`}
                  data-focusable
                  onClick={() => {
                    setSourceFilter('all');
                    if (scrollRef.current) scrollRef.current.scrollTop = 0;
                    setSourceMenuOpen(false);
                  }}
                >
                  <span class="source-dropdown-label">{t('search.allSources')}</span>
                  <span class="source-dropdown-count">{hits.length}</span>
                </button>
                {sourceStats.map(({ name, count }) => (
                  <button
                    key={name}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sourceFilter === name}
                    class={`btn source-dropdown-item ${sourceFilter === name ? 'active primary' : ''}`}
                    data-focusable
                    onClick={() => {
                      setSourceFilter(name);
                      if (scrollRef.current) scrollRef.current.scrollTop = 0;
                      setSourceMenuOpen(false);
                    }}
                  >
                    <span class="source-dropdown-label">{name}</span>
                    <span class="source-dropdown-count">{count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
