import type { CardSearchContext, MediaItem, PortalControl, SortOption, SourceConfig } from './models';
import { engineForContent, engineForSource } from '../modules/registry';
import { fetchText } from './fetch';
import { logger } from '../core/logger';
import { settings } from '../core/settings';
import { normalizeGithubUrl, resolveUrl } from '../core/utils';
import { resolveModulePage } from '../core/module-pages';
import { t } from '../core/i18n';
import { isAllowedForKidsItem, isKidsProfileActive } from '../core/kids-filter';
import { LruMap } from '../core/lru';

export interface PortalPage {
  url: string;
  title: string;
  items: MediaItem[];
  groups: string[];
  warnings: string[];
  fetchedAt: number;
  nextPageUrl?: string;
  /** Server-side ordering choices exposed by a site parser. */
  sorts?: SortOption[];
  sort?: string;
  sortParam?: string;
  /** Two-value sort shown as one A↕Z icon button (flips on click). */
  sortToggle?: boolean;
  controls?: PortalControl[];
  /** Page-level synopsis (a release page, a file list) — shown in tile mode
   *  where the per-item description panel is not rendered. */
  description?: string;
  descriptionHtml?: string;
  /** A release/file-list page renders as a list only: its value is the
   *  description panel, not artwork. */
  forceList?: boolean;
  /** Optional card search context for background missing-resource & "Find more" resolution. */
  card?: CardSearchContext;
}

const cache = new LruMap<string, PortalPage>(40);

function filterPageForActiveProfile(page: PortalPage): PortalPage {
  if (!isKidsProfileActive()) return page;
  const items = page.items.filter((item) => isAllowedForKidsItem(item));
  if (items.length === page.items.length) return page;
  return { ...page, items };
}

export function peekPortalPage(url: string): PortalPage | undefined {
  const injected = resolveModulePage(url);
  if (injected) return filterPageForActiveProfile(injected);
  const cached = cache.get(normalizeGithubUrl(resolveUrl(url)));
  return cached ? filterPageForActiveProfile(cached) : undefined;
}

/**
 * Loads any page inside a portal (FXML, XML, JSON or even an M3U sub-list).
 * Results are memoised for the session; a TV portal page rarely changes
 * during a single viewing session.
 */
export async function loadPortalPage(
  url: string,
  titleHint?: string,
  options: { force?: boolean; source?: SourceConfig } = {},
): Promise<PortalPage> {
  // A module may have pushed this list (e.g. the files inside a torrent):
  // it is already materialised, no fetch or engine needed.
  const injected = resolveModulePage(url);
  if (injected) return filterPageForActiveProfile(injected);
  const absolute = normalizeGithubUrl(resolveUrl(url));
  if (!options.force) {
    const cached = cache.get(absolute);
    if (cached) return filterPageForActiveProfile(cached);
  }

  const started = performance.now();

  // (a) Engines that own the URL outright (page-parser sites) answer without
  // a download: their HTML shell contains no playlist to sniff.
  const direct = engineForSource({ type: 'auto', url: absolute });
  if (direct?.loadPage) {
    const loaded = await direct.loadPage({ sourceId: options.source?.id ?? '', url: absolute, titleHint, source: options.source });
    const page: PortalPage = { ...loaded };
    cache.set(absolute, page);
    logger.info('portal', `${page.title}: ${page.items.length} элементов за ${Math.round(performance.now() - started)} мс`, {
      parser: direct.id,
    });
    return filterPageForActiveProfile(page);
  }

  // (b) Download the payload and sniff the format through the engine registry.
  const text = await fetchText(absolute, {
    timeoutMs: settings.value.timeoutSec * 1000,
    maxBytes: 16 * 1024 * 1024,
    source: options.source,
  });
  const engine = engineForContent(text, absolute);
  if (!engine?.loadPage) {
    if (engine?.id === 'xmltv') throw new Error(t('data.portalXmltvError'));
    throw new Error(t('data.portalUnsupported'));
  }
  const loaded = await engine.loadPage({ sourceId: options.source?.id ?? '', url: absolute, titleHint, text, source: options.source });
  const page: PortalPage = { ...loaded };

  cache.set(absolute, page);
  logger.info('portal', `${page.title}: ${page.items.length} элементов за ${Math.round(performance.now() - started)} мс`, {
    warnings: page.warnings,
  });
  return filterPageForActiveProfile(page);
}

/** Sets (or removes, for an empty value) one query parameter of a page URL. */
export function withPageParam(url: string, param: string, value: string): string {
  // Parser schemes are edited as strings: some TVs do not round-trip custom
  // schemes through URL() consistently.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !/^https?:/i.test(url)) {
    const hashIndex = url.indexOf('#');
    const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
    const base = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
    const queryIndex = base.indexOf('?');
    const path = queryIndex >= 0 ? base.slice(0, queryIndex) : base;
    const params = new URLSearchParams(queryIndex >= 0 ? base.slice(queryIndex + 1) : '');
    if (value) params.set(param, value);
    else params.delete(param);
    const query = params.toString();
    return `${path}${query ? `?${query}` : ''}${hash}`;
  }
  try {
    const parsed = new URL(url);
    if (value) parsed.searchParams.set(param, value);
    else parsed.searchParams.delete(param);
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Sets the ordering parameter on a catalog page URL (http(s) or a parser scheme). */
export function withPageSort(url: string, sort: string, param = 'sort'): string {
  return withPageParam(url, param, sort);
}

export function withSearch(url: string, query: string): string {
  const encoded = encodeURIComponent(query.trim());
  if (!encoded) return url;
  if (url.includes('{search}')) return url.replace(/\{search\}/g, encoded);
  if (url.includes('%s')) return url.replace(/%s/g, encoded);
  try {
    const parsed = new URL(url, window.location.href);
    parsed.searchParams.set('search', query.trim());
    return parsed.toString();
  } catch {
    return url;
  }
}

export function clearPortalCache(): void {
  cache.clear();
}

