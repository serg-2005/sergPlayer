import type { ComponentChildren, JSX } from 'preact';
import { memo } from 'preact/compat';
import type { LucideIcon } from 'lucide-preact';
import { ChevronRight, Star } from 'lucide-preact';
import type { MediaItem } from '../../data/models';
import { t } from '../../core/i18n';
import { sanitizeNameHtml } from '../../core/html';
import { tryImageRelayFallback } from '../../core/network-relay';
import { isBadQualityMark } from '../../core/text-patterns';
import { resolveCachedPoster } from '../../data/poster-cache';

export type IconComponent = LucideIcon;

export function Icon({ icon: I, size = 22, strokeWidth = 1.8, class: className }: { icon: IconComponent; size?: number; strokeWidth?: number; class?: string }): JSX.Element {
  return <I size={size} strokeWidth={strokeWidth} class={className} />;
}

export function Spinner({ label }: { label?: string }): JSX.Element {
  return (
    <span class="loader">
      <span class="spinner" />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  children,
}: {
  icon?: IconComponent;
  title: string;
  text?: string;
  children?: ComponentChildren;
}): JSX.Element {
  return (
    <div class="empty-state">
      <div>
        {icon ? (
          <div class="empty-icon">
            <Icon icon={icon} size={38} strokeWidth={1.5} />
          </div>
        ) : null}
        <div class="empty-title">{title}</div>
        {text ? <div class="empty-text">{text}</div> : null}
        {children ? <div style={{ marginTop: '1.1rem' }}>{children}</div> : null}
      </div>
    </div>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  breadcrumbs,
  actions,
}: {
  title?: string;
  subtitle?: string;
  /** Small clickable path shown above the screen title. */
  breadcrumbs?: { label: string; onClick?: () => void }[];
  actions?: ComponentChildren;
}): JSX.Element {
  const breadcrumbsOnly = !title && !subtitle && Boolean(breadcrumbs?.length);
  return (
    <div class={`screen-head ${breadcrumbsOnly ? 'breadcrumbs-only' : ''}`}>
      <div class="screen-head-main">
        {breadcrumbs?.length ? (
          <nav class={`screen-breadcrumbs ${breadcrumbsOnly ? 'breadcrumbs-only' : ''}`} aria-label={t('common.breadcrumbs')}>
            {breadcrumbs.map((crumb, index) => {
              const last = index === breadcrumbs.length - 1;
              return (
                <span class="screen-crumb-item" key={`${crumb.label}-${index}`}>
                  {last ? (
                    <span class="screen-crumb current" aria-current="page">
                      {crumb.label}
                    </span>
                  ) : (
                    <button type="button" class="screen-crumb" onClick={crumb.onClick}>
                      {crumb.label}
                    </button>
                  )}
                  {last ? null : (
                    <span class="screen-crumb-sep" aria-hidden="true">
                      ›
                    </span>
                  )}
                </span>
              );
            })}
          </nav>
        ) : null}
        {title ? <h1 class="screen-title">{title}</h1> : null}
        {subtitle ? <div class="screen-subtitle">{subtitle}</div> : null}
      </div>
      {actions ? <div class="screen-actions">{actions}</div> : null}
    </div>
  );
}

export function SectionHead({ title, more }: { title: string; more?: string }): JSX.Element {
  return (
    <div class="section-head">
      <h2 class="section-title">{title}</h2>
      {more ? <span class="section-more">{more}</span> : null}
    </div>
  );
}

export function Chip({ children, tone }: { children: ComponentChildren; tone?: 'ok' | 'warn' | 'err' }): JSX.Element {
  return <span class={`chip ${tone || ''}`}>{children}</span>;
}

export function initials(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\u0400-\u04ff ]/g, ' ').trim();
  if (!cleaned) return '?';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Neutral artwork for tiles without a poster (file lists, categories, roots). */
const PLACEHOLDER_ART = './poster-placeholder.jpg';

export function artwork(item: MediaItem, options?: { skipImage?: boolean; thumb?: boolean; eager?: boolean }): JSX.Element {
  if (options?.skipImage) {
    return <span class="tile-initial">{initials(item.name)}</span>;
  }
  const loadingMode = options?.eager ? 'eager' : 'lazy';
  const posterSrc = resolveCachedPoster(item.logo, options?.thumb !== false);
  return (
    <>
      {!posterSrc ? <img class="tile-placeholder" src={PLACEHOLDER_ART} alt="" loading={loadingMode} decoding="async" /> : null}
      <span class="tile-initial">{initials(item.name)}</span>
      {posterSrc ? (
        <img
          key={posterSrc}
          src={posterSrc}
          alt=""
          loading={loadingMode}
          decoding="async"
          onError={(event) => {
            const img = event.currentTarget as HTMLImageElement;
            if (!tryImageRelayFallback(img, posterSrc)) {
              img.style.display = 'none';
            }
          }}
        />
      ) : null}
    </>
  );
}

export const Tile = memo(function Tile({
  item,
  subtitle,
  posterMeta,
  onClick,
  badge,
  progress,
  autofocus,
  poster,
  mark,
  favorite,
  longPressOk,
  dataItemId,
  skipImage,
  eager,
}: {
  item: MediaItem;
  subtitle?: string;
  /** Compact metadata overlay pinned to the bottom of the poster artwork. */
  posterMeta?: string;
  onClick: () => void;
  badge?: ComponentChildren;
  progress?: number;
  autofocus?: boolean;
  /** Draw the artwork at its natural aspect ratio: the tile grows in height. */
  poster?: boolean;
  /** Quality mark at the bottom of the artwork («Экранка»). */
  mark?: string;
  favorite?: boolean;
  longPressOk?: boolean;
  dataItemId?: string;
  skipImage?: boolean;
  eager?: boolean;
}): JSX.Element {
  const nameHtml = item.nameHtml ? sanitizeNameHtml(item.nameHtml) : '';
  return (
    <button
      class={`tile ${favorite ? 'has-fav-star' : ''} ${badge ? 'has-badge' : ''}`}
      data-focusable
      data-autofocus={autofocus ? '' : undefined}
      data-longpress-ok={longPressOk ? '' : undefined}
      data-item-id={dataItemId}
      onClick={onClick}
      aria-label={`${item.name}${posterMeta ? `, ${posterMeta}` : ''}${subtitle ? `, ${subtitle}` : ''}`}
    >
      <div class={`tile-art ${poster ? 'poster' : ''}`}>
        {artwork(item, { skipImage, thumb: true, eager })}
        {favorite ? (
          <span class="tile-fav-star" aria-label={t('common.favorites')}>
            <Star size={16} fill="currentColor" />
          </span>
        ) : null}
        {badge ? <span class="tile-badge">{badge}</span> : null}
        {mark ? (
          <span class={`tile-mark ${isBadQualityMark(mark) ? 'is-bad' : ''}`}>
            {mark}
          </span>
        ) : null}
        {posterMeta ? <div class="tile-poster-meta">{posterMeta}</div> : null}
      </div>
      <div class="tile-body">
        {nameHtml ? (
          <div class="tile-name" dangerouslySetInnerHTML={{ __html: nameHtml }} />
        ) : (
          <div class="tile-name">{item.name}</div>
        )}
        {subtitle ? <div class="tile-sub">{subtitle}</div> : null}
      </div>
      {progress != null && progress > 0 ? (
        <div class="tile-progress">
          <span style={{ width: `${Math.min(100, Math.round(progress * 100))}%` }} />
        </div>
      ) : null}
    </button>
  );
});

export function ListRow({
  icon,
  title,
  subtitle,
  value,
  chevron,
  onClick,
  danger,
  autofocus,
  selected,
  ariaLabel,
  dataId,
  favorite,
  longPressOk,
}: {
  icon?: IconComponent;
  title: string;
  subtitle?: string;
  value?: ComponentChildren;
  chevron?: boolean;
  onClick?: () => void;
  danger?: boolean;
  autofocus?: boolean;
  selected?: boolean;
  ariaLabel?: string;
  dataId?: string;
  favorite?: boolean;
  longPressOk?: boolean;
}): JSX.Element {
  return (
    <button
      class={`list-row ${selected ? 'selected' : ''} ${danger ? 'danger' : ''}`}
      data-focusable
      data-autofocus={autofocus ? '' : undefined}
      data-longpress-ok={longPressOk ? '' : undefined}
      data-item-id={dataId}
      onClick={onClick}
      aria-label={ariaLabel || title}
    >
      {icon ? (
        <span class="list-icon">
          <Icon icon={icon} size={21} />
        </span>
      ) : null}
      <span class="list-main">
        <span class="list-title">{title}</span>
        {subtitle ? <span class="list-sub">{subtitle}</span> : null}
      </span>
      {favorite ? (
        <span class="item-fav-star" aria-label={t('common.favorites')}>
          <Star size={16} fill="currentColor" />
        </span>
      ) : null}
      {value ? <span class="list-value">{value}</span> : null}
      {chevron ? (
        <span class="list-chevron">
          <Icon icon={ChevronRight} size={20} />
        </span>
      ) : null}
    </button>
  );
}
