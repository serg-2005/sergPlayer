import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Clapperboard, FileCode2, FileJson, Layers, ListVideo, Magnet, Pencil, Server, Star, Trash2 } from 'lucide-preact';
import type { FavoriteCategory, SourceConfig, SourceType } from '../../data/models';
import { Icon, type IconComponent } from './common';
import { t } from '../../core/i18n';
import { engineForSource, findEngine, parserForUrl } from '../../modules/registry';

const TYPE_META: Record<SourceType, { icon: IconComponent; label: string }> = {
  auto: { icon: Layers, label: 'Auto' },
  m3u: { icon: ListVideo, label: 'M3U' },
  xtream: { icon: Server, label: 'Xtream' },
  fxml: { icon: FileCode2, label: 'FXML' },
  json: { icon: FileJson, label: 'JSON' },
  xmltv: { icon: FileCode2, label: 'XMLTV' },
  torrserve: { icon: Magnet, label: 'TorrServe' },
};

/** Icon keys known to the built-in engines; unknown keys fall back to `auto`. */
const ENGINE_ICONS: Record<string, IconComponent> = {
  m3u: ListVideo,
  xtream: Server,
  fxml: FileCode2,
  json: FileJson,
  xmltv: FileCode2,
  torrserve: Magnet,
};

export function sourceTypeMeta(source: SourceConfig): { icon: IconComponent; label: string } {
  const engine = source.engine ? findEngine(source.engine) : engineForSource(source) ?? findEngine(source.type);
  const label = engine?.meta?.label;
  if (label) {
    const iconKey = engine?.meta?.icon;
    return { icon: (iconKey && ENGINE_ICONS[iconKey]) || Layers, label };
  }
  return TYPE_META[source.type] ?? TYPE_META.auto;
}

export function SourceCard({
  source,
  status,
  count,
  error,
  onClick,
  onEdit,
  onDelete,
  onDefault,
  layout = 'grid',
  isDefault = false,
}: {
  source: SourceConfig;
  status: 'idle' | 'loading' | 'ready' | 'error';
  count?: number;
  error?: string;
  onClick: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onDefault?: () => void;
  isDefault?: boolean;
  layout?: 'grid' | 'list';
}): JSX.Element {
  // A catalog parser that owns the URL (e.g. an installed page parser)
  // presents itself as the source badge, like the built-in engines do.
  const cardParser = parserForUrl(source.url);
  const meta = cardParser ? { icon: Clapperboard, label: cardParser.name } : sourceTypeMeta(source);
  const [posterFailed, setPosterFailed] = useState(false);
  useEffect(() => {
    setPosterFailed(false);
  }, [source.poster]);
  // The badge is only useful when it adds information: "Auto" says nothing and
  // a parser label equal to the source name would be a duplicate.
  const showBadge =
    meta.label !== 'Auto' && meta.label.trim().toLowerCase() !== source.name.trim().toLowerCase();
  if (layout === 'grid') {
    return (
      <div class="card source-card grid-mode" data-source-id={source.id}>
        <button class="source-open source-tile" data-focusable onClick={onClick} aria-label={source.name}>
          <span class="source-cover">
            {source.poster && !posterFailed ? (
              <img src={source.poster} alt="" loading="lazy" onError={() => setPosterFailed(true)} />
            ) : (
              <span class="source-cover-fallback">
                <Icon icon={meta.icon} size={34} />
              </span>
            )}
          </span>
          <span class="source-title">{source.name}</span>
        </button>
      </div>
    );
  }

  return (
    <div class="card source-card list-mode" data-source-id={source.id}>
      <button class="source-open" data-focusable onClick={onClick} aria-label={source.name}>
        <div class="source-card-main">
          <div class="card-row">
            <span class="card-icon">
              <Icon icon={meta.icon} size={24} />
            </span>
            <span class="source-name">{source.name}</span>
          </div>
          <div class="source-meta">
            {showBadge ? <span class="chip">{meta.label}</span> : null}
            {status === 'loading' ? (
              <span class="chip warn">{t('common.loading')}</span>
            ) : error ? (
              <span class="chip err">{error}</span>
            ) : count != null ? (
              <span class="chip">{count} {t('common.items')}</span>
            ) : (
              <span class="chip">{t('sources.never')}</span>
            )}
          </div>
        </div>
      </button>
      {onEdit || onDelete || onDefault ? (
        <div class="source-actions">
          {onDefault ? (
            <button
              class={`source-action ${isDefault ? 'is-default' : ''}`}
              data-focusable
              data-nav-horizontal-only
              onClick={(event) => {
                event.stopPropagation();
                onDefault();
              }}
              aria-label={`${isDefault ? t('sources.clearDefault') : t('sources.setDefault')}: ${source.name}`}
              title={isDefault ? t('sources.clearDefault') : t('sources.setDefault')}
            >
              <Star size={16} fill={isDefault ? 'currentColor' : 'none'} />
              {isDefault ? t('sources.default') : t('sources.setDefault')}
            </button>
          ) : null}
          {onEdit ? (
            <button
              class="source-action"
              data-focusable
              data-nav-horizontal-only
              onClick={(event) => {
                event.stopPropagation();
                onEdit();
              }}
              aria-label={`${t('common.edit')}: ${source.name}`}
              title={t('common.edit')}
            >
              <Pencil size={16} /> {t('common.edit')}
            </button>
          ) : null}
          {onDelete ? (
            <button
              class="source-action danger"
              data-focusable
              data-nav-horizontal-only
              onClick={(event) => {
                event.stopPropagation();
                onDelete();
              }}
              aria-label={`${t('common.delete')}: ${source.name}`}
              title={t('common.delete')}
            >
              <Trash2 size={16} /> {t('common.delete')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

}

export function FavoriteFolderCard({
  category,
  count,
  layout = 'grid',
  onClick,
}: {
  category: FavoriteCategory;
  count: number;
  layout?: 'grid' | 'list';
  onClick: () => void;
}): JSX.Element {
  const label = category === 'playlists' ? t('favorites.playlists') : t('favorites.parsers');
  const FolderIcon = category === 'playlists' ? ListVideo : Clapperboard;

  if (layout === 'list') {
    return (
      <div class="card fav-folder-card list-mode" data-fav-folder={category}>
        <button class="source-open" data-focusable onClick={onClick} aria-label={label}>
          <div class="source-card-main">
            <div class="card-row">
              <span class="card-icon fav-list-icon">
                <Icon icon={FolderIcon} size={24} />
                <span class="fav-list-star" aria-hidden="true">
                  <Star size={12} fill="currentColor" />
                </span>
              </span>
              <span class="source-name">{label}</span>
            </div>
            <div class="source-meta">
              <span class="chip">{t('common.favorites')}</span>
              <span class="chip">{count} {t('common.items')}</span>
            </div>
          </div>
        </button>
      </div>
    );
  }

  return (
    <div class="card fav-folder-card grid-mode" data-fav-folder={category}>
      <button class="source-open source-tile" data-focusable onClick={onClick} aria-label={label}>
        <span class="source-cover fav-folder-cover">
          <span class="source-cover-fallback">
            <Icon icon={FolderIcon} size={34} />
          </span>
          <span class="fav-tile-star" aria-hidden="true">
            <Star size={18} fill="currentColor" />
          </span>
          <span class="fav-tile-count">{count}</span>
        </span>
        <span class="source-title">{label}</span>
      </button>
    </div>
  );
}
