import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Search, SearchX, Smartphone, X } from 'lucide-preact';
import type { SearchHit } from '../../data/search-service';
import { mergeSearchHits, searchLocal, searchProviders } from '../../data/search-service';
import { openDialog } from '../../store/ui';
import { openPhoneSearchDialog } from '../components/Dialogs';
import { clearSearchHistory, forgetSearch, phoneSearchRequest, rememberSearch, searchHistory } from '../../store/search';
import { getSource } from '../../store/sources';
import { engineForSource, findEngine } from '../../modules/registry';
import { navigate } from '../../core/router';
import { lang, localizeText, t } from '../../core/i18n';
import { settings, updateSettings } from '../../core/settings';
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

export function SearchScreen(): JSX.Element {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [providerLoading, setProviderLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const requestRef = useRef(0);
  // Same font knob as the catalogs: only the result rows follow it.
  const fontScale = settings.value.catalogFontScale;
  const stepFont = (delta: number): void =>
    updateSettings({ catalogFontScale: Math.min(175, Math.max(75, fontScale + delta)) });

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
    void searchLocal(trimmed)
      .then((local) => {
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
        if (request === requestRef.current) {
          setLoading(false);
          setProviderLoading(false);
        }
      });
  };

  useEffect(() => {
    const pending = phoneSearchRequest.value;
    if (!pending) return;
    phoneSearchRequest.value = null;
    run(pending.query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phoneSearchRequest.value]);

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
            <button class="btn" data-focusable onClick={openPhoneSearchDialog} aria-label={t('phone.searchTitle')} title={t('phone.searchTitle')}>
              <Smartphone size={19} /> {t('phone.searchTitle')}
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
