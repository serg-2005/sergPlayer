import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { EpgProgramme, MediaItem } from '../../data/models';
import { sanitizeDescriptionHtml, sanitizeNameHtml } from '../../core/html';
import { registerCustomNav } from '../../core/focus';
import { t } from '../../core/i18n';
import { formatClock, maskUrl } from '../../core/utils';
import { settings } from '../../core/settings';
import { findParser, parserForUrl } from '../../modules/registry';
import type { ParserItemInfo } from '../../modules/types';

/** Lazy card details fetched once per item URL while the list page lives. */
const itemInfoCache = new Map<string, ParserItemInfo>();
const itemInfoFailed = new Set<string>();

interface DescriptionPanelProps {
  item: MediaItem | null;
  /** Current programme of a live channel (from the guide). */
  epgNow?: EpgProgramme;
  /** The programmes following the current one. */
  epgNext?: EpgProgramme[];
  /** Hours relative to UTC for the programme times. */
  tz?: number;
}

export function DescriptionPanel({ item, epgNow, epgNext = [], tz = 0 }: DescriptionPanelProps): JSX.Element {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  /** Synopsis/poster a page parser supplies for the focused card. */
  const [details, setDetails] = useState<ParserItemInfo | null>(null);
  const html = useMemo(() => {
    const raw = details?.descriptionHtml || item?.descriptionHtml;
    return raw ? sanitizeDescriptionHtml(raw) : '';
  }, [item?.id, item?.descriptionHtml, details]);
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
    if (!item || item.kind === 'live') return;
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
      return;
    }
    if (itemInfoFailed.has(key)) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      Promise.resolve(parser.loadItemInfo?.(key))
        .then((info) => {
          if (!info) return;
          itemInfoCache.set(key, info);
          if (!cancelled) setDetails(info);
        })
        .catch(() => {
          itemInfoFailed.add(key);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [item?.id, item?.url]);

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
  // Internal scheme URLs of catalog parsers are meaningless to the user:
  // show the parser name instead of the address.
  const urlParser = parserForUrl(rawSourceUrl);
  const sourceUrl = urlParser ? urlParser.name : rawSourceUrl;
  const fallback = details?.description || item.description;
  const logo = details?.logo || item.logo;
  const scale = settings.value.descriptionFontScale;
  const scaleStyle = { '--desc-scale': String(scale / 100) } as unknown as JSX.CSSProperties;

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
        </div>
        <div class="portal-detail-body" ref={bodyRef}>
        {logo && item.kind !== 'live' ? (
          // No sticky onError: a request aborted by fast scrolling used to
          // leave display:none on the reused <img>, hiding every later poster
          // (even after returning to cards that rendered fine).
          <img class="portal-detail-poster" src={logo} alt="" loading="lazy" />
        ) : null}
        {item.size || item.seeds != null || item.leeches != null ? (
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
        {sourceUrl ? <div class="portal-detail-url">{maskUrl(sourceUrl)}</div> : null}
        </div>
      </div>
    </div>
  );
}
