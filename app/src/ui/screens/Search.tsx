import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Mic, Search, SearchX, Smartphone, X } from 'lucide-preact';
import type { SearchHit } from '../../data/search-service';
import { mergeSearchHits, searchLocal, searchProviders } from '../../data/search-service';
import { openDialog, toast } from '../../store/ui';
import { beginBusy, endBusy } from '../../store/busy';
import { openPhoneSearchDialog } from '../components/Dialogs';
import { clearSearchHistory, forgetSearch, phoneSearchRequest, rememberSearch, searchHistory } from '../../store/search';
import { favoriteItemIdSet, favoriteKey, favoriteNameKey, favoriteNameSet, favoriteSet, toggleFavorite } from '../../store/favorites';
import { getSource } from '../../store/sources';
import { engineForSource, findEngine } from '../../modules/registry';
import { focusedElement } from '../../core/focus';
import { pushKeyHandler } from '../../core/input';
import { navigate } from '../../core/router';
import { lang, localizeText, t } from '../../core/i18n';
import { settings, updateSettingsDebounced } from '../../core/settings';
import { EmptyState, ListRow, ScreenHeader, Spinner } from '../components/common';
import { playSingle } from '../navigation';

function engineLabel(hit: SearchHit): string {
  const source = getSource(hit.sourceId);
  if (!source) return '';
  // rutor entries are torrents: playback goes through the torrent engine, so
  // the processing engine is worth showing instead of the catalog one.
  if ((hit.item.url || '').startsWith('rutor://torrent/') || /^magnet:/i.test(hit.item.url || '')) return 'Torrent';
  const engine = source.engine ? findEngine(source.engine) : engineForSource(source);
  return localizeText(engine?.meta?.label, lang.value, engine?.id || source.type);
}

export function SearchScreen({ initialQuery }: { initialQuery?: string } = {}): JSX.Element {
  const favSet = favoriteSet.value;
  const favNameSet = favoriteNameSet.value;
  const favIdSet = favoriteItemIdSet.value;
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const voiceRecRef = useRef<{ stop?: () => void } | null>(null);
  const [providerLoading, setProviderLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const requestRef = useRef(0);
  const lastInitialQueryRef = useRef('');
  // Same font knob as the catalogs: only the result rows follow it.
  const fontScale = settings.value.catalogFontScale;
  const stepFont = (delta: number): void =>
    updateSettingsDebounced({ catalogFontScale: Math.min(175, Math.max(75, fontScale + delta)) });

  const run = (value: string): void => {
    const trimmed = value.trim();
    const request = ++requestRef.current;
    if (trimmed) rememberSearch(trimmed);
    setQuery(trimmed);
    setSearched(true);
    if (!trimmed) {
      setHits([]);
      setLoading(false);
      setProviderLoading(false);
      return;
    }
    setHits([]);
    setLoading(true);
    setProviderLoading(false);
    const busyTok = beginBusy();
    void searchLocal(trimmed)
      .then((local) => {
        endBusy(busyTok);
        if (request !== requestRef.current) return;
        setHits(local);
        setLoading(false);
        // Local results are shown immediately; portal search providers may take
        // several seconds and must never hold the whole search hostage.
        setProviderLoading(true);
        void searchProviders(trimmed)
          .then((external) => {
            if (request === requestRef.current) setHits((current) => mergeSearchHits(current, external));
          })
          .finally(() => {
            if (request === requestRef.current) setProviderLoading(false);
          });
      })
      .catch(() => {
        endBusy(busyTok);
        if (request === requestRef.current) {
          setLoading(false);
          setProviderLoading(false);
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
      language: 'ru',
      placeholder: t('search.placeholder'),
      onApply: run,
    });
  };

  const open = (hit: SearchHit): void => {
    if (hit.item.kind === 'page') {
      navigate({ name: 'portal', sourceId: hit.sourceId, url: hit.item.url, title: hit.item.name });
      return;
    }
    playSingle(hit.item, hit.sourceId, hit.sourceName);
  };

  return (
    <div class="screen">
      <ScreenHeader
        title={t('search.title')}
        subtitle={t('search.subtitle')}
        actions={
          <>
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
            <button class="btn" data-focusable onClick={openPhoneSearchDialog} aria-label={t('phone.searchTitle')} title={t('phone.searchTitle')}>
              <Smartphone size={19} /> {t('phone.searchTitle')}
            </button>
            <button
              class={`btn ${listening ? 'primary' : ''}`}
              data-focusable
              onClick={() => {
                if (listening && voiceRecRef.current?.stop) {
                  voiceRecRef.current.stop();
                  setListening(false);
                  return;
                }
                const w = window as unknown as {
                  SpeechRecognition?: new () => {
                    lang: string;
                    interimResults: boolean;
                    maxAlternatives: number;
                    onresult: ((e: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
                    onerror: (() => void) | null;
                    onend: (() => void) | null;
                    start: () => void;
                    stop: () => void;
                  };
                  webkitSpeechRecognition?: new () => {
                    lang: string;
                    interimResults: boolean;
                    maxAlternatives: number;
                    onresult: ((e: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
                    onerror: (() => void) | null;
                    onend: (() => void) | null;
                    start: () => void;
                    stop: () => void;
                  };
                };
                const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
                if (!Ctor) {
                  toast(t('search.voiceUnavailable'), 'info', 2600);
                  return;
                }
                try {
                  const rec = new Ctor();
                  rec.lang = lang.value === 'ru' ? 'ru-RU' : 'en-US';
                  rec.interimResults = false;
                  rec.maxAlternatives = 1;
                  voiceRecRef.current = rec;
                  setListening(true);
                  toast(t('search.voiceListening'), 'info', 2200);
                  rec.onresult = (ev) => {
                    const text = ev.results?.[0]?.[0]?.transcript?.trim() || '';
                    setListening(false);
                    if (text) run(text);
                  };
                  rec.onerror = () => {
                    setListening(false);
                    toast(t('search.voiceFailed'), 'error', 2200);
                  };
                  rec.onend = () => {
                    setListening(false);
                  };
                  rec.start();
                } catch {
                  setListening(false);
                  toast(t('search.voiceUnavailable'), 'info', 2600);
                }
              }}
              aria-label={t('search.voice')}
              title={t('search.voice')}
            >
              <Mic size={19} /> {listening ? t('search.voiceListening') : t('search.voice')}
            </button>
            <button class="btn primary" data-focusable data-autofocus onClick={ask}>
              <Search size={20} /> {t('search.placeholder')}
            </button>
          </>
        }
      />

      <div class="list" style={{ marginBottom: '1.2rem' }}>
        <button class="list-row" data-focusable onClick={ask} aria-label={t('search.placeholder')}>
          <span class="list-icon">
            <Search size={21} />
          </span>
          <span class="list-main">
            <span class="list-title">{query || t('search.placeholder')}</span>
            <span class="list-sub">{t('search.keyboard')}</span>
          </span>
          {query ? (
            <span
              class="list-chevron"
              onClick={(event) => {
                event.stopPropagation();
                run('');
              }}
            >
              <X size={18} />
            </span>
          ) : null}
        </button>
      </div>

      {!query && searchHistory.value.length ? (
        <div class="list search-history" style={{ marginBottom: '1.2rem' }}>
          <div class="section-head">
            <h2 class="section-title">{t('search.history')}</h2>
            <button class="btn" data-focusable onClick={() => clearSearchHistory()}>
              {t('search.clearHistory')}
            </button>
          </div>
          {searchHistory.value.map((entry) => (
            <button class="list-row" data-focusable key={entry} onClick={() => run(entry)}>
              <span class="list-icon">
                <Search size={20} />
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
                <X size={18} />
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {loading || (providerLoading && hits.length === 0) ? (
        <div class="empty-state">
          <Spinner label={providerLoading ? t('search.providers') : t('common.loading')} />
        </div>
      ) : !searched ? (
        <EmptyState icon={Search} title={t('search.title')} text={t('search.hint')} />
      ) : hits.length === 0 ? (
        <EmptyState icon={SearchX} title={t('search.noResults')} text={`«${query}»`} />
      ) : (
        <div class="list search-results">
          <div class="section-head">
            <h2 class="section-title">{t('search.results')}</h2>
            <span class="section-more">{hits.length}</span>
          </div>
          {hits.map((hit) => (
            <ListRow
              key={`${hit.sourceId}|${hit.item.id}`}
              dataId={`${hit.sourceId}|${hit.item.id}`}
              title={hit.item.name}
              subtitle={[...new Set([hit.sourceName, hit.provider, hit.item.group].filter(Boolean))].join(' · ')}
              favorite={
                favSet.has(favoriteKey(hit.sourceId, hit.item.id)) ||
                (hit.item.kind !== 'live' &&
                  (favIdSet.has(hit.item.id) || favNameSet.has(favoriteNameKey(hit.item.name))))
              }
              longPressOk={!hit.item.searchOn}
              value={engineLabel(hit)}
              chevron
              onClick={() => open(hit)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
