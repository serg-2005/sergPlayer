import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { History, Trash2 } from 'lucide-preact';
import type { HistoryEntry, MediaItem } from '../../data/models';
import { favoriteItemIdSet, favoriteKey, favoriteNameKey, favoriteNameSet, favoriteSet } from '../../store/favorites';
import { clearHistory, history, removeHistory } from '../../store/history';
import { findItem } from '../../store/data';
import { getSource, sources } from '../../store/sources';
import { openDialog, toast } from '../../store/ui';
import { focusedElement, setActiveScope } from '../../core/focus';
import { pushKeyHandler } from '../../core/input';
import { navigate } from '../../core/router';
import { t } from '../../core/i18n';
import { settings, updateSettingsDebounced } from '../../core/settings';
import { modulePage } from '../../core/module-pages';
import { extractInfoHash, isLocalEphemeralStreamUrl } from '../../core/watch-identity';
import { parserForUrl } from '../../modules/registry';
import { EmptyState, ListRow, ScreenHeader, SectionHead } from '../components/common';
import { playSingle } from '../navigation';
import { portalViewKey, rememberPortalView } from './portal-memory';

function asItem(entry: HistoryEntry): MediaItem {
  return {
    id: entry.itemId,
    name: entry.name,
    url: entry.url,
    logo: entry.logo,
    group: entry.group,
    kind: entry.kind,
  };
}

/**
 * The release/file-list page this entry was played from, while it can still
 * be opened: parser pages (`rutor://`, `nnm://`) need their module installed,
 * module-pushed pages live in memory. Old entries have no context.
 */
function resolveHistorySourceId(entry: HistoryEntry, pageUrl?: string): string {
  const direct = getSource(entry.sourceId);
  if (direct) return direct.id;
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
  return sources.value[0]?.id || entry.sourceId;
}

function listPageUrl(entry: HistoryEntry): string | undefined {
  const list = entry.list;
  if (!list?.pageUrl) return undefined;
  const url = list.pageUrl;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !/^https?:/i.test(url)) {
    return parserForUrl(url) || modulePage(url) ? url : undefined;
  }
  return getSource(entry.sourceId) ? url : undefined;
}

export function HistoryScreen(): JSX.Element {
  const entries = history.value;
  const favSet = favoriteSet.value;
  const favIdSet = favoriteItemIdSet.value;
  const favNameSet = favoriteNameSet.value;

  const play = (entry: HistoryEntry): void => {
    // A file watched inside a multi-file release returns to its file list,
    // focused on that row; the row's own playback then offers the resume.
    const pageUrl = listPageUrl(entry);
    const resolvedSourceId = resolveHistorySourceId(entry, pageUrl);
    if (pageUrl && entry.list) {
      rememberPortalView(portalViewKey(resolvedSourceId, pageUrl), {
        itemId: entry.list.itemId || '',
        scrollTop: 0,
        groupKey: 'all',
        filter: '',
      });
      navigate({ name: 'portal', sourceId: resolvedSourceId, url: pageUrl, title: entry.list.pageTitle });
      return;
    }
    const source = getSource(resolvedSourceId);
    const btih = entry.btih || extractInfoHash(entry.url) || extractInfoHash(entry.list?.pageUrl);
    if (isLocalEphemeralStreamUrl(entry.url)) {
      if (btih) {
        playSingle(
          {
            id: entry.itemId || `btih:${btih}`,
            name: entry.seriesTitle || entry.name,
            url: `magnet:?xt=urn:btih:${btih}`,
            logo: entry.logo,
            group: entry.group,
            kind: 'movie',
          },
          resolvedSourceId,
          source?.name || t('nav.history'),
          0,
          entry.list,
        );
        return;
      }
      navigate({ name: 'search', query: entry.seriesTitle || entry.name });
      return;
    }
    playSingle(
      findItem(resolvedSourceId, entry.itemId) || asItem(entry),
      resolvedSourceId,
      source?.name || t('nav.history'),
      entry.position,
    );
  };

  const askClear = (): void => {
    openDialog({
      kind: 'confirm',
      title: t('history.clear'),
      text: t('history.clearConfirm'),
      danger: true,
      confirmLabel: t('common.delete'),
      onConfirm: () => {
        clearHistory();
        toast(t('toast.historyCleared'), 'info');
      },
    });
  };

  useEffect(() => {
    if (entries.length) return;
    requestAnimationFrame(() => {
      if (!focusedElement()) setActiveScope('rail');
    });
  }, [entries.length]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (!['menu', 'info'].includes(command)) return false;
      const focused = focusedElement();
      const key = focused?.closest<HTMLElement>('[data-item-id]')?.getAttribute('data-item-id');
      const entry = history.value.find((item) => item.key === key);
      if (!entry) return false;
      openDialog({
        kind: 'select',
        title: entry.name,
        options: [
          { value: 'play', label: t('home.watch') },
          { value: 'remove', label: t('common.delete') },
          { value: 'info', label: t('player.info') },
        ],
        onSelect: (value) => {
          if (value === 'remove') {
            removeHistory(entry.key);
            toast(t('common.delete'), 'info', 1500);
          } else if (value === 'play') {
            play(entry);
          } else {
            openDialog({
              kind: 'info',
              title: entry.name,
              text: [entry.group, entry.url].filter(Boolean).join('\n'),
            });
          }
        },
      });
      return true;
    });
    return remove;
  }, []);

  const fontScale = settings.value.catalogFontScale;
  const stepFont = (delta: number): void =>
    updateSettingsDebounced({ catalogFontScale: Math.min(175, Math.max(75, fontScale + delta)) });

  return (
    <div class="screen">
      <ScreenHeader
        title={t('history.title')}
        subtitle={t('history.subtitle')}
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
            {entries.length ? (
              <button class="btn danger" data-focusable onClick={askClear}>
                <Trash2 size={19} /> {t('history.clear')}
              </button>
            ) : null}
          </>
        }
      />

      {entries.length === 0 ? (
        <EmptyState icon={History} title={t('history.empty')} text={t('history.emptyText')} />
      ) : (
        <div class="list font-scaled-list" style={{ '--list-font-scale': String(fontScale / 100) }}>
          <SectionHead title={t('history.title')} more={`${entries.length}`} />
          {entries.map((entry) => {
            const source = getSource(entry.sourceId);
            const progress = entry.duration > 0 ? Math.round((entry.position / entry.duration) * 100) : 0;
            return (
              <ListRow
                key={entry.key}
                dataId={entry.key}
                icon={History}
                title={entry.name}
                subtitle={`${source?.name || t('nav.history')} · ${new Date(entry.updatedAt).toLocaleString(undefined, {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}`}
                value={progress > 0 ? `${progress}%` : entry.kind === 'live' ? t('common.live') : ''}
                favorite={
                  favSet.has(favoriteKey(entry.sourceId, entry.itemId)) ||
                  favIdSet.has(entry.itemId) ||
                  (() => {
                    const nk = favoriteNameKey(entry.name);
                    return Boolean(nk && favNameSet.has(nk));
                  })()
                }
                chevron
                onClick={() => play(entry)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
