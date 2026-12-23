import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { CircleHelp, HardDrive, LayoutGrid, List, Plus, Smartphone } from 'lucide-preact';
import type { SourceConfig } from '../../data/models';
import { pushKeyHandler } from '../../core/input';
import { focusFirst, focusedElement } from '../../core/focus';
import { navigate } from '../../core/router';
import { t } from '../../core/i18n';
import { settings, updateSettings, updateSettingsDebounced } from '../../core/settings';
import { modulePosterForUrl } from '../../modules/registry';
import { favoriteCounts } from '../../store/favorites';
import { getSource, removeSource, sources } from '../../store/sources';
import { ensureAllPlaylists, ensurePlaylist, forgetSourceRuntime, runtimes } from '../../store/data';
import { clearPortalCache } from '../../data/portal-service';
import { openDialog, toast } from '../../store/ui';
import { EmptyState, ScreenHeader } from '../components/common';
import { FavoriteFolderCard, SourceCard } from '../components/SourceCard';
import { openPhoneImportDialog, openSourceDialog } from '../components/Dialogs';
import { openSource } from '../navigation';

function toggleDefaultSource(source: SourceConfig): void {
  const next = settings.value.defaultSourceId === source.id ? '' : source.id;
  updateSettings({ defaultSourceId: next });
  toast(next ? t('sources.defaultSet', { name: source.name }) : t('sources.defaultCleared'), 'success');
}

/**
 * Force-refreshes one source. Catalog pages are memoised separately from the
 * playlist, so both caches are dropped; a failed reload is reported instead of
 * showing «обновлён» over stale data.
 */
function refreshSource(source: SourceConfig): void {
  clearPortalCache();
  void ensurePlaylist(source, { force: true }).then((playlist) => {
    const error = runtimes.value[source.id]?.error;
    if (!playlist) toast(`${t('toast.refreshFailed')}: ${error || t('toast.error')}`, 'error', 4500);
    else if (error) toast(`${t('toast.refreshedStale')}: ${error}`, 'error', 4500);
    else toast(t('toast.refreshed'), 'success');
  });
}

function confirmDeleteSource(source: SourceConfig): void {
  openDialog({
    kind: 'confirm',
    title: t('sources.deleteTitle'),
    text: t('sources.deleteText', { name: source.name }),
    danger: true,
    confirmLabel: t('common.delete'),
    onConfirm: () => {
      removeSource(source.id);
      forgetSourceRuntime(source.id);
      toast(t('toast.sourceDeleted'), 'info');
      // The focused delete button disappears with the card; keep a visible
      // target instead of leaving the screen without focus.
      window.setTimeout(() => focusFirst('content'), 0);
    },
  });
}

function sourceActions(source: SourceConfig): void {
  openDialog({
    kind: 'select',
    title: source.name,
    options: [
      { value: 'open', label: t('sources.open'), description: source.url },
      { value: 'refresh', label: t('sources.refresh') },
      { value: settings.value.defaultSourceId === source.id ? 'default-off' : 'default', label: settings.value.defaultSourceId === source.id ? t('sources.clearDefault') : t('sources.setDefault') },
      { value: 'edit', label: t('common.edit') },
      { value: 'delete', label: t('common.delete') },
    ],
    onSelect: (value) => {
      if (value === 'open') openSource(source);
      else if (value === 'refresh') {
        refreshSource(source);
      } else if (value === 'default' || value === 'default-off') {
        toggleDefaultSource(source);
      } else if (value === 'edit') {
        openSourceDialog(source);
      } else if (value === 'delete') {
        confirmDeleteSource(source);
      }
    },
  });
}

export function SourcesScreen(): JSX.Element {
  const list = sources.value;
  const favCounts = favoriteCounts(list, runtimes.value);
  const [view, setView] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem('asp4.sourcesView') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });

  useEffect(() => {
    if (list.length) void ensureAllPlaylists();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);

  // Tile size for the grid view: 100% = three per row, 150% = two, 60% = five.
  const tileScale = settings.value.sourcesTileScale;
  const stepTiles = (delta: number): void =>
    updateSettingsDebounced({ sourcesTileScale: Math.min(150, Math.max(50, tileScale + delta)) });
  // Same knob as the catalog lists: it scales source names and addresses.
  const defaultSourceId = settings.value.defaultSourceId;
  const fontScale = settings.value.catalogFontScale;
  const stepFont = (delta: number): void =>
    updateSettingsDebounced({ catalogFontScale: Math.min(175, Math.max(75, fontScale + delta)) });

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (!['menu', 'info', 'red', 'green'].includes(command)) return false;
      const card = focusedElement()?.closest<HTMLElement>('[data-source-id]');
      const source = getSource(card?.getAttribute('data-source-id') || undefined);
      if (!source) return false;
      if (command === 'red') {
        confirmDeleteSource(source);
        return true;
      }
      if (command === 'green') {
        refreshSource(source);
        return true;
      }
      sourceActions(source);
      return true;
    });
    return remove;
  }, []);

  const switchView = (): void => {
    const next = view === 'grid' ? 'list' : 'grid';
    setView(next);
    try {
      localStorage.setItem('asp4.sourcesView', next);
    } catch {
      /* storage unavailable */
    }
  };

  return (
    <div class="screen">
      <ScreenHeader
        title={t('sources.title')}
        subtitle={t('sources.subtitle')}
        actions={
          <>
            <button class="btn primary" data-focusable data-autofocus onClick={() => openSourceDialog()}>
              <Plus size={20} /> {t('sources.add')}
            </button>
            <button class="btn" data-focusable onClick={openPhoneImportDialog}>
              <Smartphone size={19} /> {t('sources.fromPhone')}
            </button>
            <button class="btn" data-focusable onClick={() => navigate({ name: 'dlna' })}>
              <HardDrive size={19} /> {t('dlna.button')}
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
            {view === 'grid' ? (
              <div class="toolbar-group tile-size-group">
                <span class="tile-size-label">{t('portal.tileSize')}</span>
                <button
                  class="detail-font-btn"
                  data-focusable
                  data-disabled={tileScale <= 50 ? 'true' : undefined}
                  disabled={tileScale <= 50}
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
            <button
              class="btn icon-only"
              data-focusable
              onClick={switchView}
              aria-label={view === 'grid' ? t('portal.viewList') : t('portal.viewGrid')}
              title={view === 'grid' ? t('portal.viewList') : t('portal.viewGrid')}
            >
              {view === 'grid' ? <List size={19} /> : <LayoutGrid size={19} />}
            </button>
          </>
        }
      />

      {list.length === 0 ? (
        <>
          <section class="section">
            <div
              class={view === 'grid' ? 'grid sources-grid' : 'sources-list'}
              style={{ '--sources-scale': String(tileScale / 100) }}
            >
              <FavoriteFolderCard
                category="playlists"
                count={favCounts.playlists}
                layout={view}
                onClick={() => navigate({ name: 'favorites', category: 'playlists' })}
              />
              <FavoriteFolderCard
                category="parsers"
                count={favCounts.parsers}
                layout={view}
                onClick={() => navigate({ name: 'favorites', category: 'parsers' })}
              />
            </div>
          </section>
          <EmptyState icon={CircleHelp} title={t('sources.empty')} text={t('sources.emptyText')}>
            <button class="btn primary" data-focusable onClick={() => openSourceDialog()}>
              <Plus size={20} /> {t('sources.add')}
            </button>
            <button class="btn" data-focusable onClick={openPhoneImportDialog}>
              <Smartphone size={19} /> {t('sources.fromPhone')}
            </button>
            <button class="btn" data-focusable onClick={() => navigate({ name: 'dlna' })}>
              <HardDrive size={19} /> {t('dlna.button')}
            </button>
          </EmptyState>
        </>
      ) : (
        <>
          <section class="section">
            <div
              class={view === 'grid' ? 'grid sources-grid' : 'sources-list'}
              style={{ '--sources-scale': String(tileScale / 100) }}
            >
              <FavoriteFolderCard
                category="playlists"
                count={favCounts.playlists}
                layout={view}
                onClick={() => navigate({ name: 'favorites', category: 'playlists' })}
              />
              <FavoriteFolderCard
                category="parsers"
                count={favCounts.parsers}
                layout={view}
                onClick={() => navigate({ name: 'favorites', category: 'parsers' })}
              />
              {list.map((source) => {
                const runtime = runtimes.value[source.id];
                return (
                  <SourceCard
                    key={source.id}
                    source={{ ...source, poster: source.poster || modulePosterForUrl(source.url) }}
                    status={runtime?.state || 'idle'}
                    count={runtime?.playlist?.items.length}
                    error={runtime?.state === 'error' ? runtime.error : undefined}
                    layout={view}
                    onClick={() => openSource(source)}
                    onEdit={() => openSourceDialog(source)}
                    onDelete={() => confirmDeleteSource(source)}
                    isDefault={defaultSourceId === source.id}
                    onDefault={() => toggleDefaultSource(source)}
                  />
                );
              })}
              <button
                class={`card source-add ${view === 'list' ? 'list-mode' : ''}`}
                data-focusable
                onClick={() => openSourceDialog()}
              >
                <span class="plus">
                  <Plus size={26} />
                </span>
                <span class="card-title">{t('sources.add')}</span>
                <span class="card-text">M3U · Xtream · FXML · JSON</span>
              </button>
            </div>
          </section>

        </>
      )}
      <div class="hero-steps" style={{ marginTop: '1rem', fontSize: '0.82rem' }}>
        <span class="hero-step">{t('sources.keysHint')}</span>
      </div>
    </div>
  );
}
