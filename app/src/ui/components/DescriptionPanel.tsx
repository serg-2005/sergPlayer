import type { JSX } from 'preact';
import { memo } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ActorCredit, EpgProgramme, MediaItem } from '../../data/models';
import { sanitizeDescriptionHtml, sanitizeNameHtml } from '../../core/html';
import { registerCustomNav } from '../../core/focus';
import { t } from '../../core/i18n';
import { slugifyPersonName } from '../../core/person-slug';
import { navigate } from '../../core/router';
import { MODULE_ITEMS_SOURCE } from '../../core/module-pages';
import { formatClock, maskUrl } from '../../core/utils';
import { tryImageRelayFallback } from '../../core/network-relay';
import { settings } from '../../core/settings';
import { findParser, findPersonParser, parserForUrl } from '../../modules/registry';
import { resolveCachedPoster } from '../../data/poster-cache';
import { sources } from '../../store/sources';
import type { ParserItemInfo } from '../../modules/types';
import { LruMap, LruSet } from '../../core/lru';

/** Lazy card details fetched once per item URL while the list page lives. */
const itemInfoCache = new LruMap<string, ParserItemInfo>(120);
const itemInfoFailed = new LruSet<string>(300);

export interface ReleaseHeaderInfo {
  totalCount: number;
  sourceGroup?: string;
  quality?: string;
  size?: string;
  seeds?: number;
  leeches?: number;
  translation?: string;
}

interface DescriptionPanelProps {
  item: MediaItem | null;
  /** Current programme of a live channel (from the guide). */
  epgNow?: EpgProgramme;
  /** The programmes following the current one. */
  epgNext?: EpgProgramme[];
  /** Hours relative to UTC for the programme times. */
  tz?: number;
  /** True on unified card pages where metadata comes from `page.card.meta` only. */
  staticMeta?: boolean;
  /** Per-release header metrics on unified card pages. */
  releaseInfo?: ReleaseHeaderInfo;
  /** Optional callback fired when lazy parser details (e.g. poster logo) arrive. */
  onItemInfo?: (itemId: string, info: ParserItemInfo) => void;
}

export { slugifyPersonName };

function actorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) || '?').toUpperCase();
}

function openActorFilmography(actor: ActorCredit): void {
  const name = actor.name.trim();
  if (!name) return;
  const personParser = findPersonParser();
  if (personParser?.personUrl) {
    const slug = (actor.slug || '').trim() || slugifyPersonName(name);
    if (slug) {
      const personSource = sources.value.find(
        (s) => parserForUrl(s.url)?.id === personParser.id,
      );
      navigate({
        name: 'portal',
        sourceId: personSource?.id || MODULE_ITEMS_SOURCE,
        url: personParser.personUrl(slug, name),
        title: name,
      });
      return;
    }
  }
  navigate({ name: 'search', query: name });
}

function ActorCard({ actor }: { actor: ActorCredit }): JSX.Element {
  const slug = (actor.slug || '').trim() || slugifyPersonName(actor.name);
  const personParser = findPersonParser();
  const fallbackPhoto = slug && personParser?.personPhotoUrl ? personParser.personPhotoUrl(slug) : '';
  const candidates = useMemo(() => {
    const out: string[] = [];
    const primary = (actor.photo || '').trim();
    if (primary) out.push(primary);
    if (fallbackPhoto && !out.includes(fallbackPhoto)) out.push(fallbackPhoto);
    return out;
  }, [actor.photo, fallbackPhoto]);
  const [photoIdx, setPhotoIdx] = useState(0);
  useEffect(() => {
    setPhotoIdx(0);
  }, [actor.photo, actor.slug, actor.name]);
  const photo = candidates[photoIdx] || '';
  return (
    <button
      type="button"
      class="desc-actor-card"
      data-focusable
      onClick={() => openActorFilmography(actor)}
      title={t('desc.actorFilmography', { name: actor.name })}
      aria-label={t('desc.actorFilmography', { name: actor.name })}
    >
      <span class="desc-actor-photo-wrap">
        {photo ? (
          <img
            key={photo}
            class="desc-actor-photo"
            src={photo}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={(event) => {
              const img = event.currentTarget as HTMLImageElement;
              // Skip 120x190 no-poster placeholder silhouette and try next candidate.
              if (img.naturalWidth <= 1 || (img.naturalWidth === 120 && img.naturalHeight === 190)) {
                setPhotoIdx((i) => i + 1);
              }
            }}
            onError={(event) => {
              const img = event.currentTarget as HTMLImageElement;
              if (!tryImageRelayFallback(img, photo)) {
                setPhotoIdx((i) => i + 1);
              }
            }}
          />
        ) : (
          <span class="desc-actor-avatar">{actorInitials(actor.name)}</span>
        )}
      </span>
      <span class="desc-actor-name">{actor.name}</span>
    </button>
  );
}

function formatDurationMin(minutes?: number): string {
  const total = Math.trunc(Number(minutes) || 0);
  if (total <= 0) return '';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return t('desc.hoursMin', { h, m });
  if (h) return t('desc.hours', { h });
  return t('desc.mins', { m });
}

export const DescriptionPanel = memo(function DescriptionPanel({
  item,
  epgNow,
  epgNext = [],
  tz = 0,
  staticMeta = false,
  releaseInfo,
  onItemInfo,
}: DescriptionPanelProps): JSX.Element {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  /** Synopsis/poster a page parser supplies for the focused card. */
  const [details, setDetails] = useState<ParserItemInfo | null>(null);
  const html = useMemo(() => {
    if (item?.description && !item.descriptionHtml) {
      // Preserve official synopsis when a torrent parser only provides tracker post HTML.
      return '';
    }
    const raw = item?.descriptionHtml || details?.descriptionHtml;
    return raw ? sanitizeDescriptionHtml(raw) : '';
  }, [item?.id, item?.description, item?.descriptionHtml, details]);
  const titleHtml = useMemo(
    () => (item?.nameHtml ? sanitizeNameHtml(item.nameHtml) : ''),
    [item?.id, item?.nameHtml],
  );

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [item?.id]);

  // Catalog cards only carry a one-line meta text; the full synopsis lives on
  // the title page. Fetch it for the FOCUSED card only (debounced + cached),
  // so scrolling a list never fans out into dozens of requests.
  useEffect(() => {
    setDetails(null);
    if (!item || item.kind === 'live' || staticMeta) return;
    // An item may be a play link (magnet) that no parser claims: the parser is
    // pointed to explicitly, and detailUrl carries the id it can resolve.
    const parser =
      (item.parserId ? findParser(item.parserId) : undefined) ||
      parserForUrl(item.url) ||
      (item.detailUrl ? parserForUrl(item.detailUrl) : undefined);
    if (!parser || typeof parser.loadItemInfo !== 'function') return;
    const key = item.detailUrl || item.url;
    const cached = itemInfoCache.get(key);
    if (cached) {
      setDetails(cached);
      if (cached.logo) onItemInfo?.(item.id, cached);
      return;
    }
    if (itemInfoFailed.has(key)) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      Promise.resolve(parser.loadItemInfo?.(key))
        .then((info) => {
          if (!info) return;
          itemInfoCache.set(key, info);
          if (!cancelled) {
            setDetails(info);
            if (info.logo) onItemInfo?.(item.id, info);
          }
        })
        .catch(() => {
          itemInfoFailed.add(key);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [item?.id, item?.url, staticMeta]);

  useEffect(() => {
    const root = rootRef.current;
    const body = bodyRef.current;
    if (!root || !body) return;
    return registerCustomNav(root, (command) => {
      // The font controls live in the shared catalog toolbar now; plain
      // spatial navigation handles them, so only vertical scrolling is custom.
      if (command !== 'up' && command !== 'down') return false;
      const step = Math.max(72, Math.round(body.clientHeight * 0.4));
      const before = body.scrollTop;
      body.scrollTop = before + (command === 'down' ? step : -step);
      return body.scrollTop !== before;
    });
  }, [item?.id]);

  if (!item) {
    return (
      <div class="portal-detail empty" aria-label={t('portal.description')}>
        <div class="portal-detail-empty">{t('portal.descriptionEmpty')}</div>
      </div>
    );
  }

  const rawSourceUrl = item.url;
  const urlParser = parserForUrl(rawSourceUrl);
  const fallback = item.description || details?.description;
  const logo = resolveCachedPoster(details?.logo || item.logo);
  const quality = details?.quality || item.quality;
  const hasRichMeta = Boolean(
    item.origTitle ||
      item.country ||
      item.genres ||
      item.year ||
      item.durationMin ||
      item.badge ||
      item.translation ||
      item.actors?.length ||
      item.directors?.length,
  );
  const showSourceUrl = !urlParser && !hasRichMeta && item.kind !== 'movie' && /^https?:\/\//i.test(rawSourceUrl);
  const origTitle = item.origTitle && item.origTitle.trim().toLowerCase() !== item.name.trim().toLowerCase()
    ? item.origTitle.trim()
    : '';
  const formattedDuration = formatDurationMin(item.durationMin);
  const displayTranslation = releaseInfo?.translation || item.translation;
  const displayActors: ActorCredit[] = item.actorProfiles?.length
    ? item.actorProfiles
    : (item.actors || []).map((name) => ({ name }));
  const releaseBar = releaseInfo ? (
    <div class="desc-release-bar">
      <span class="desc-release-chip count">{t('desc.releasesCount', { n: releaseInfo.totalCount })}</span>
      {releaseInfo.sourceGroup ? <span class="desc-release-chip source">{releaseInfo.sourceGroup}</span> : null}
      {releaseInfo.quality ? <span class="desc-release-chip quality">{releaseInfo.quality}</span> : null}
      {(releaseInfo.size || releaseInfo.seeds != null || releaseInfo.leeches != null) ? (
        <span class="desc-release-chip swarm">
          {releaseInfo.size ? <span>{releaseInfo.size}</span> : null}
          {releaseInfo.size && (releaseInfo.seeds != null || releaseInfo.leeches != null) ? <span> · </span> : null}
          {releaseInfo.seeds != null ? <span class="seed-count">↑{releaseInfo.seeds}</span> : null}
          {releaseInfo.seeds != null && releaseInfo.leeches != null ? <span> </span> : null}
          {releaseInfo.leeches != null ? <span class="leech-count">↓{releaseInfo.leeches}</span> : null}
        </span>
      ) : null}
    </div>
  ) : null;
  const creditsBlock = (displayActors.length || item.directors?.length) ? (
    <div class="desc-credits">
      {item.directors?.length ? (
        <div class="desc-credit-row">
          <span class="desc-fact-label">{t('desc.director')}</span>{' '}
          <span>{item.directors.join(', ')}</span>
        </div>
      ) : null}
      {displayActors.length ? (
        <div class="desc-actors-section">
          <div class="desc-fact-label">{t('desc.cast')}</div>
          <div class="desc-actors-grid">
            {displayActors.slice(0, 12).map((actor) => (
              <ActorCard key={`${item.id}:${actor.name}`} actor={actor} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  ) : null;
  const scale = settings.value.descriptionFontScale;
  const posterScale = settings.value.descriptionPosterScale;
  const scaleStyle = {
    '--desc-scale': String(scale / 100),
    '--desc-poster-scale': String(posterScale / 100),
  } as unknown as JSX.CSSProperties;

  return (
    <div class="portal-detail-stack" style={scaleStyle}>
      <div
        class="portal-detail"
        data-focusable
        data-item-id={item.id}
        tabIndex={-1}
        aria-label={`${t('portal.description')}: ${item.name}`}
        ref={rootRef}
      >
        <div class="portal-detail-head">
          {titleHtml ? (
            <span class="portal-detail-title" dangerouslySetInnerHTML={{ __html: titleHtml }} />
          ) : (
            <span class="portal-detail-title">{item.name}</span>
          )}
          {origTitle ? <div class="portal-detail-orig">{origTitle}</div> : null}
        </div>
        <div class="portal-detail-body" ref={bodyRef}>
        {releaseBar}
        {hasRichMeta ? (
          <>
            {logo && item.kind !== 'live' ? (
              <div class="desc-hero-poster-wrap">
                <img
                  key={logo}
                  class="desc-hero-poster"
                  src={logo}
                  alt=""
                  loading="lazy"
                  onError={(event) => {
                    tryImageRelayFallback(event.currentTarget as HTMLImageElement, logo);
                  }}
                />
              </div>
            ) : null}
            {(item.rating || item.ratingImdb || (!releaseInfo && quality) || item.badge || item.year) ? (
              <div class="desc-chips">
                {item.rating ? <span class="desc-chip rating">{item.rating}</span> : null}
                {item.ratingImdb ? <span class="desc-chip imdb">{item.ratingImdb}</span> : null}
                {!releaseInfo && quality ? <span class="desc-chip quality">{quality}</span> : null}
                {item.badge ? <span class="desc-chip badge">{item.badge}</span> : null}
                {item.year ? <span class="desc-chip">{item.year}</span> : null}
              </div>
            ) : null}
            <div class="desc-facts">
              {item.country ? (
                <div class="desc-fact">
                  <span class="desc-fact-label">{t('desc.country')}</span> <span>{item.country}</span>
                </div>
              ) : null}
              {item.genres ? (
                <div class="desc-fact">
                  <span class="desc-fact-label">{t('desc.genre')}</span> <span>{item.genres}</span>
                </div>
              ) : null}
              {formattedDuration ? (
                <div class="desc-fact">
                  <span class="desc-fact-label">{t('desc.duration')}</span> <span>{formattedDuration}</span>
                </div>
              ) : null}
              {displayTranslation ? (
                <div class="desc-fact">
                  <span class="desc-fact-label">{t('desc.translation')}</span> <span>{displayTranslation}</span>
                </div>
              ) : null}
              {!releaseInfo && (item.size || item.seeds != null) ? (
                <div class="desc-fact">
                  <span class="desc-fact-label">{t('desc.torrent')}</span>{' '}
                  <span>
                    {item.size || ''}
                    {item.size && item.seeds != null ? ' · ' : ''}
                    {item.seeds != null ? <span class="seed-count">↑{item.seeds}</span> : null}
                  </span>
                </div>
              ) : null}
            </div>
            {fallback ? <div class="desc-synopsis">{fallback}</div> : null}
            {creditsBlock}
          </>
        ) : (
          <>
        {logo && item.kind !== 'live' ? (
          // No sticky onError: a request aborted by fast scrolling used to
          // leave display:none on the reused <img>, hiding every later poster
          // (even after returning to cards that rendered fine).
          <div class="portal-detail-poster-box">
            <img
              key={logo}
              class="portal-detail-poster"
              src={logo}
              alt=""
              loading="lazy"
              onError={(event) => {
                tryImageRelayFallback(event.currentTarget as HTMLImageElement, logo);
              }}
            />
            {item.rating ? <span class="tile-badge">{item.rating}</span> : null}
            {quality ? <span class="tile-mark">{quality}</span> : null}
          </div>
        ) : null}
        {!releaseInfo && (item.size || item.seeds != null || item.leeches != null) ? (
          <div class="portal-detail-swarm">
            {item.size ? <span>{item.size}</span> : null}
            {item.size && (item.seeds != null || item.leeches != null) ? ' · ' : null}
            {item.seeds != null ? <span class="seed-count">↑{item.seeds}</span> : null}
            {item.seeds != null && item.leeches != null ? ' ' : null}
            {item.leeches != null ? <span class="leech-count">↓{item.leeches}</span> : null}
          </div>
        ) : null}
        {epgNow || epgNext.length ? (
          <div class="portal-detail-epg">
            {epgNow ? (
              <div class="detail-epg-now">
                <div class="detail-epg-head">
                  <span class="detail-epg-label">{t('common.now')}</span>
                  <span class="detail-epg-time">
                    {formatClock(new Date(epgNow.start), tz)}–{formatClock(new Date(epgNow.stop), tz)}
                  </span>
                </div>
                <div class="detail-epg-title">{epgNow.title}</div>
                {epgNow.description ? <div class="detail-epg-desc">{epgNow.description}</div> : null}
              </div>
            ) : null}
            {epgNext.length ? (
              <div class="detail-epg-next">
                <span class="detail-epg-label">{t('common.next')}</span>
                {epgNext.map((programme) => (
                  <div class="detail-epg-row" key={programme.start}>
                    <span class="detail-epg-time">{formatClock(new Date(programme.start), tz)}</span>
                    <span class="detail-epg-title">{programme.title}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {html ? (
          <div class="portal-html" dangerouslySetInnerHTML={{ __html: html }} />
        ) : fallback ? (
          <div class="portal-detail-text">{fallback}</div>
        ) : (
          <div class="portal-detail-empty">{t('portal.descriptionEmpty')}</div>
        )}
        {creditsBlock}
          </>
        )}
        {/* Show external HTTP(S) URL only when it is not a rich catalog card or parser scheme. */}
        {showSourceUrl ? <div class="portal-detail-url">{maskUrl(rawSourceUrl)}</div> : null}
        </div>
      </div>
    </div>
  );
});
