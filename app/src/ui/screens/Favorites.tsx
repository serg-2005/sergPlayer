import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Star } from 'lucide-preact';
import type { FavoriteHit } from '../../data/search-service';
import { favoriteItems } from '../../data/search-service';
import { favorites, toggleFavorite } from '../../store/favorites';
import { openDialog, toast } from '../../store/ui';
import { focusedElement, setActiveScope } from '../../core/focus';
import { pushKeyHandler } from '../../core/input';
import { t } from '../../core/i18n';
import { sortRu } from '../../core/utils';
import { EmptyState, ListRow, ScreenHeader, Spinner } from '../components/common';
import { playSingle } from '../navigation';

export function FavoritesScreen(): JSX.Element {
  const [hits, setHits] = useState<FavoriteHit[]>([]);
  const [loading, setLoading] = useState(true);
  const favCount = favorites.value.length;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void favoriteItems()
      .then((items) => {
        if (!cancelled) setHits(items.sort((a, b) => sortRu(a.item.name, b.item.name)));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [favCount]);

  useEffect(() => {
    if (loading || hits.length) return;
    requestAnimationFrame(() => {
      if (!focusedElement()) setActiveScope('rail');
    });
  }, [loading, hits.length]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (!['red', 'menu', 'info'].includes(command)) return false;
      const focused = focusedElement();
      const id = focused?.closest<HTMLElement>('[data-item-id]')?.getAttribute('data-item-id') || '';
      const [sourceId, itemId] = id.split('|');
      const hit = hits.find((entry) => entry.source.id === sourceId && entry.item.id === itemId);
      if (!hit) return false;
      if (command === 'red') {
        toggleFavorite(hit.source.id, hit.item.id);
        toast(t('toast.favRemoved'), 'info', 1600);
        return true;
      }
      openDialog({
        kind: 'select',
        title: hit.item.name,
        options: [
          { value: 'play', label: t('home.watch') },
          { value: 'remove', label: t('tv.favRemove') },
          { value: 'info', label: t('player.info') },
        ],
        onSelect: (value) => {
          if (value === 'play') playSingle(hit.item, hit.source.id, hit.source.name);
          else if (value === 'remove') {
            toggleFavorite(hit.source.id, hit.item.id);
            toast(t('toast.favRemoved'), 'info', 1600);
          } else {
            openDialog({
              kind: 'info',
              title: hit.item.name,
              text: [hit.source.name, hit.item.group, hit.item.url].filter(Boolean).join('\n'),
            });
          }
        },
      });
      return true;
    });
    return remove;
  }, [hits]);

  return (
    <div class="screen">
      <ScreenHeader title={t('favorites.title')} subtitle={t('favorites.subtitle')} />
      {loading ? (
        <div class="empty-state">
          <Spinner label={t('common.loading')} />
        </div>
      ) : hits.length === 0 ? (
        <EmptyState icon={Star} title={t('favorites.empty')} text={t('favorites.emptyText')} />
      ) : (
        <div class="list">
          {hits.map((hit) => (
            <ListRow
              key={`${hit.source.id}|${hit.item.id}`}
              dataId={`${hit.source.id}|${hit.item.id}`}
              icon={Star}
              title={hit.item.name}
              subtitle={`${hit.source.name}${hit.item.group ? ` · ${hit.item.group}` : ''}`}
              value={hit.item.kind === 'live' ? t('common.live') : hit.item.kind === 'movie' ? t('common.vod') : ''}
              chevron
              onClick={() => playSingle(hit.item, hit.source.id, hit.source.name)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
