import type { FavoriteCategory, FavoriteEntry, MediaItem, SourceConfig } from '../data/models';
import { ensureAllPlaylists, collectLoadedItems, findItem } from '../store/data';
import {
  activeFavoriteEntries,
  classifyFavoriteCategory,
  favorites,
  favoriteKey,
} from '../store/favorites';
import { loadPortalPage, withPageParam, withSearch } from './portal-service';
import { getSource, sources } from '../store/sources';
import { resolveUrl, sortRu } from '../core/utils';
import { cardSearchers, engineForSource, findEngine, parserForUrl } from '../modules/registry';
import type { CardSearcherDef } from '../modules/types';
import { MODULE_ITEMS_SOURCE } from '../core/module-pages';
import { settings } from '../core/settings';
import { t } from '../core/i18n';
import { isAllowedForKidsItem, isBlockedKidsSearchQuery, isKidsProfileActive } from '../core/kids-filter';

export interface SearchHit {
  sourceId: string;
  sourceName: string;
  item: MediaItem;
  /** Search provider that produced this hit, when it came from a portal. */
  provider?: string;
}

function localHits(query: string, limit: number, loaded: ReturnType<typeof collectLoadedItems>): SearchHit[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const kids = isKidsProfileActive();
  const hits: SearchHit[] = [];
  for (const { source, item } of loaded) {
    if (kids && !isAllowedForKidsItem(item)) continue;
    const credits = `${(item.actors || []).join(' ')} ${(item.directors || []).join(' ')}`;
    const haystack = `${item.name} ${item.origTitle || ''} ${item.group || ''} ${credits}`.toLowerCase();
    if (tokens.every((token) => haystack.includes(token))) {
      hits.push({ sourceId: source.id, sourceName: source.name, item });
      if (hits.length >= limit) break;
    }
  }
  return hits;
}

export function mergeSearchHits(base: SearchHit[], extra: SearchHit[], limit = 400): SearchHit[] {
  const seen = new Set(base.map((hit) => `${hit.sourceId}|${hit.item.id}`));
  const merged = [...base];
  for (const hit of extra) {
    const key = `${hit.sourceId}|${hit.item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(hit);
    if (merged.length >= limit) break;
  }
  return merged.sort((a, b) => sortRu(a.item.name, b.item.name));
}

/** Fast local search across already loaded playlists. */
export async function searchLocal(query: string, limit = 200): Promise<SearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (isKidsProfileActive() && isBlockedKidsSearchQuery(trimmed)) return [];
  await ensureAllPlaylists();
  return localHits(trimmed, limit, collectLoadedItems());
}

/** Catalog sources (FXML/JSON and every installed catalog parser). */
function portalSource(source: SourceConfig): boolean {
  const engine = source.engine ? findEngine(source.engine) : engineForSource(source);
  return !!engine?.meta?.catalog || source.type === 'fxml' || source.type === 'json';
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), ms)),
  ]);
}

/**
 * Walks a few portal levels, collects `search_on` endpoints and matches items
 * on nested catalog pages. Search engines are often one level below the root
 * (a search page leads to its search item), while useful catalog matches can
 * be one level deeper still.
 */
async function discoverProviders(
  query: string,
  limit: number,
): Promise<{ providers: { source: SourceConfig; item: MediaItem; label?: string }[]; nested: SearchHit[] }> {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let level = sources.value
    .filter(portalSource)
    .map((source) => ({ source, url: source.url, depth: 0 }));
  const visited = new Set<string>();
  const seenProviders = new Set<string>();
  const seenNested = new Set<string>();
  const providers: { source: SourceConfig; item: MediaItem; label?: string }[] = [];
  const nested: SearchHit[] = [];
  let loadedPages = 0;
  let searches = 0;

  for (let depth = 0; depth <= 2 && level.length && loadedPages < 40; depth++) {
    const batch = level.slice(0, Math.max(0, 40 - loadedPages));
    const pages = await Promise.all(
      batch.map(async (entry) => {
        const absolute = resolveUrl(entry.url);
        if (!absolute || visited.has(absolute)) return null;
        visited.add(absolute);
        loadedPages++;
        try {
          const page = await withTimeout(loadPortalPage(absolute, entry.source.name, { source: entry.source }), 5000);
          return page ? { entry, page } : null;
        } catch {
          return null;
        }
      }),
    );
    const next: { source: SourceConfig; url: string; depth: number }[] = [];
    for (const loaded of pages) {
      if (!loaded) continue;
      const pageTitle = loaded.page.title && loaded.page.title !== loaded.entry.source.name
        ? loaded.page.title
        : undefined;
      // A catalog with its own search box (rutor, …) is queried directly: the
      // site does the matching, we only collect what it returns.
      const searchControl = loaded.page.controls?.find((control) => control.type === 'search' && control.param);
      if (searchControl && loaded.entry.depth === 0 && searches < 4) {
        searches++;
        let url = withPageParam(loaded.page.url, searchControl.param, query);
        const seenItems = new Set<string>();
        // Catalog search is paginated (rutor returns 100 per page): walk the
        // next-page links until the provider runs dry or the limit is reached.
        for (let pageIndex = 0; pageIndex < 6 && nested.length < limit; pageIndex++) {
          const found = await withTimeout(loadPortalPage(url, pageTitle || loaded.entry.source.name, { source: loaded.entry.source }), 12000);
          if (!found) break;
          for (const item of found.items) {
            if (seenItems.has(item.id)) continue;
            seenItems.add(item.id);
            const key = `${loaded.entry.source.id}|${item.id}`;
            if (seenNested.has(key)) continue;
            seenNested.add(key);
            nested.push({
              sourceId: loaded.entry.source.id,
              sourceName: loaded.entry.source.name,
              provider: found.title && found.title !== loaded.entry.source.name ? found.title : pageTitle,
              item,
            });
            if (nested.length >= limit) break;
          }
          const next = found.nextPageUrl;
          if (!next || next === found.url || found.items.length === 0) break;
          url = next;
        }
      }
      for (const item of loaded.page.items) {
        if (item.searchOn && item.url) {
          const key = `${loaded.entry.source.id}|${resolveUrl(item.url)}`;
          if (!seenProviders.has(key) && providers.length < 8) {
            seenProviders.add(key);
            providers.push({ source: loaded.entry.source, item, label: pageTitle || item.name });
          }
          continue;
        }
        if (tokens.length && tokens.every((token) => item.name.toLowerCase().includes(token))) {
          const key = `${loaded.entry.source.id}|${item.id}`;
          if (!seenNested.has(key)) {
            seenNested.add(key);
            nested.push({
              sourceId: loaded.entry.source.id,
              sourceName: loaded.entry.source.name,
              provider: pageTitle,
              item,
            });
            if (nested.length >= limit) break;
          }
        }
        if (item.kind === 'page' && depth < 2 && item.url) {
          next.push({ source: loaded.entry.source, url: item.url, depth: depth + 1 });
        }
      }
      if (nested.length >= limit) break;
    }
    level = next;
    if (!batch.length || nested.length >= limit) break;
  }
  return { providers, nested };
}

/** Searches nested catalog pages and ForkPlayer-style `search_on` providers. */
export async function searchProviders(query: string, limit = 300): Promise<SearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (isKidsProfileActive() && isBlockedKidsSearchQuery(trimmed)) return [];
  const discovered = await discoverProviders(trimmed, limit);
  const external = await Promise.all(
    discovered.providers.map(async ({ source, item, label }) => {
      try {
        const page = await withTimeout(loadPortalPage(withSearch(item.url, trimmed), item.name, { source }), 6000);
        if (!page) return [];
        return page.items.map((result) => ({
          sourceId: source.id,
          sourceName: source.name,
          provider: label || item.name || item.searchOn,
          item: result,
        }));
      } catch {
        return [];
      }
    }),
  );
  return mergeSearchHits(discovered.nested, external.flat(), limit).filter(
    (hit) => !isKidsProfileActive() || isAllowedForKidsItem(hit.item),
  );
}

/** Full search (kept for callers that want one promise). */
export async function searchAll(query: string, limit = 400): Promise<SearchHit[]> {
  if (isKidsProfileActive() && isBlockedKidsSearchQuery(query)) return [];
  const local = await searchLocal(query, limit);
  const external = await searchProviders(query, limit);
  return mergeSearchHits(local, external, limit);
}

export interface SearchStreamProgress {
  phase: 'preparing' | 'searching' | 'done';
  currentSource: string;
  completed: number;
  total: number;
  percent: number;
  foundCount: number;
  timedOutSources: string[];
}

function normalizeTitleKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, '');
}

/**
 * Extracts normalized title aliases and optional 4-digit year from raw
 * catalog or torrent release names (e.g. "Матрица / The Matrix (1999) BDRip 1080p").
 */
export function extractTitleCandidates(
  rawName: string,
  origTitle?: string,
): { titles: string[]; year: string } {
  let cleaned = String(rawName || '').trim();
  // Strip leading bracketed tags such as [4K], [1080p], [S01E01].
  cleaned = cleaned.replace(/^(?:\s*\[[^\]]*\]\s*)+/, '');

  const yearMatch = /(?:19|20)\d{2}/.exec(cleaned);
  const year = yearMatch ? yearMatch[0] : '';

  // Drop trailing year/release metadata and quality or season suffixes.
  cleaned = cleaned
    .replace(/\s*[\(\[]\s*(?:19|20)\d{2}\b.*$/, '')
    .replace(/\s+\b(?:19|20)\d{2}\b.*$/, '')
    .replace(/\s+\b(?:bdrip|bdremux|web-?dl|web-?rip|webrip|hdrip|hdtv|dvdrip|remux|1080p|2160p|720p|4k|hevc|uhd|s\d{2}(?:e\d{2})?)\b.*$/i, '')
    .replace(/\s+\b\d+(?:\s*[-–]\s*\d+)?\s*сезон.*$/i, '')
    .trim();

  const seen = new Set<string>();
  const titles: string[] = [];
  const addCandidate = (value: string | undefined): void => {
    const key = normalizeTitleKey(value || '');
    if (key.length < 2 || seen.has(key)) return;
    seen.add(key);
    titles.push(key);
  };

  for (const part of cleaned.split(/\s*[\/|]\s*/)) {
    addCandidate(part);
  }
  if (origTitle) addCandidate(origTitle);

  return { titles, year };
}

function isUsablePosterUrl(raw?: string): raw is string {
  if (!raw) return false;
  const val = String(raw).trim();
  return val.length > 0 && /^(?:https?:\/\/|\.{0,2}\/|data:image\/)/i.test(val);
}

function searchHitDedupeKey(hit: SearchHit): string {
  const url = String(hit.item.url || '').trim();
  const btih = /btih:([a-f0-9]{32,40})/i.exec(url);
  if (btih) return `btih:${btih[1].toLowerCase()}`;
  if (url) return `url:${url.toLowerCase()}`;
  return `${hit.sourceId}|${hit.item.id}`;
}

async function runSearcherWithTimeout(
  searcher: CardSearcherDef,
  query: string,
  timeoutMs: number,
  outerSignal?: AbortSignal,
): Promise<{ items: MediaItem[]; timedOut: boolean }> {
  if (outerSignal?.aborted) return { items: [], timedOut: false };
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const onAbort = (): void => {
    try {
      ctrl?.abort();
    } catch {
      /* ignore */
    }
  };
  outerSignal?.addEventListener('abort', onAbort);
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = searcher.search({ title: query, freeSearch: true }, ctrl?.signal).then(
      (res) => ({ items: Array.isArray(res) ? res : [], timedOut: false }),
      () => ({ items: [] as MediaItem[], timedOut: true }),
    );
    const timeout = new Promise<{ items: MediaItem[]; timedOut: boolean }>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        try {
          ctrl?.abort();
        } catch {
          /* ignore */
        }
        resolve({ items: [], timedOut: true });
      }, timeoutMs);
    });
    const out = await Promise.race([work, timeout]);
    return { items: out.items, timedOut: out.timedOut || timedOut };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Streaming global search across local playlists, installed card searchers,
 * and portal search providers. Emits per-source progress and streams fresh
 * hits immediately as each source completes.
 */
export async function searchStreaming(
  query: string,
  opts: {
    signal?: AbortSignal;
    limit?: number;
    onProgress?: (progress: SearchStreamProgress) => void;
    onHits?: (added: SearchHit[], all: SearchHit[]) => void;
  } = {},
): Promise<SearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (isKidsProfileActive() && isBlockedKidsSearchQuery(trimmed)) {
    opts.onProgress?.({
      phase: 'done',
      currentSource: '',
      completed: 1,
      total: 1,
      percent: 100,
      foundCount: 0,
      timedOutSources: [],
    });
    return [];
  }
  const limit = opts.limit ?? 400;
  const perSourceTimeoutMs = Math.min(25, Math.max(5, settings.value.timeoutSec || 15)) * 1000;

  const roleOrder: Record<CardSearcherDef['role'], number> = {
    balancer: 0,
    searcher: 1,
    resource: 2,
  };
  const sortedSearchers = cardSearchers.value
    .slice()
    .sort((a, b) => (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9));
  const novinkiParser = parserForUrl('novinki://search');
  const hasPortalSources = sources.value.some(portalSource);

  const totalSteps =
    1 + (novinkiParser ? 1 : 0) + sortedSearchers.length + (hasPortalSources ? 1 : 0);
  const timedOutSources: string[] = [];
  const accumulated: SearchHit[] = [];
  const seen = new Set<string>();
  const posterByTitleYear = new Map<string, string>();
  const posterByTitle = new Map<string, string>();
  let completed = 0;

  const indexPoster = (item: MediaItem): boolean => {
    if (!isUsablePosterUrl(item.logo)) return false;
    const logo = item.logo.trim();
    const { titles, year: parsedYear } = extractTitleCandidates(item.name, item.origTitle);
    const year = String(item.year || '').trim().slice(0, 4) || parsedYear;
    let added = false;
    for (const titleKey of titles) {
      if (year) {
        const yKey = `${titleKey}|${year}`;
        if (!posterByTitleYear.has(yKey)) {
          posterByTitleYear.set(yKey, logo);
          added = true;
        }
      }
      if (!posterByTitle.has(titleKey)) {
        posterByTitle.set(titleKey, logo);
        added = true;
      }
    }
    return added;
  };

  const resolvePoster = (item: MediaItem): string | undefined => {
    if (isUsablePosterUrl(item.logo)) return item.logo.trim();
    const { titles, year: parsedYear } = extractTitleCandidates(item.name, item.origTitle);
    const year = String(item.year || '').trim().slice(0, 4) || parsedYear;
    if (year) {
      for (const titleKey of titles) {
        const matched = posterByTitleYear.get(`${titleKey}|${year}`);
        if (matched) return matched;
      }
    }
    for (const titleKey of titles) {
      const matched = posterByTitle.get(titleKey);
      if (matched) return matched;
    }
    return undefined;
  };

  const backfillPosters = (): boolean => {
    let changed = false;
    for (let i = 0; i < accumulated.length; i++) {
      const hit = accumulated[i];
      if (isUsablePosterUrl(hit.item.logo)) continue;
      const poster = resolvePoster(hit.item);
      if (poster) {
        accumulated[i] = { ...hit, item: { ...hit.item, logo: poster } };
        changed = true;
      }
    }
    return changed;
  };

  const appendHits = (incoming: SearchHit[]): { fresh: SearchHit[]; backfilled: boolean } => {
    let addedPoster = false;
    for (const hit of incoming) {
      if (hit?.item && indexPoster(hit.item)) {
        addedPoster = true;
      }
    }
    const kids = isKidsProfileActive();
    const fresh: SearchHit[] = [];
    for (const hit of incoming) {
      if (!hit || !hit.item || accumulated.length >= limit) continue;
      if (kids && !isAllowedForKidsItem(hit.item)) continue;
      const key = searchHitDedupeKey(hit);
      if (seen.has(key)) continue;
      seen.add(key);
      const logo = isUsablePosterUrl(hit.item.logo) ? hit.item.logo.trim() : resolvePoster(hit.item);
      const enriched = logo && logo !== hit.item.logo ? { ...hit, item: { ...hit.item, logo } } : hit;
      accumulated.push(enriched);
      fresh.push(enriched);
    }
    const backfilled = addedPoster ? backfillPosters() : false;
    return { fresh, backfilled };
  };

  const emitProgress = (phase: SearchStreamProgress['phase'], currentSource: string): void => {
    const percent =
      phase === 'done'
        ? 100
        : phase === 'preparing'
          ? 2
          : Math.min(99, Math.max(2, Math.round((completed / Math.max(1, totalSteps)) * 100)));
    opts.onProgress?.({
      phase,
      currentSource,
      completed,
      total: totalSteps,
      percent,
      foundCount: accumulated.length,
      timedOutSources: timedOutSources.slice(),
    });
  };

  emitProgress('preparing', '');

  // Step 1: fast local playlists.
  const playlistsLabel = t('search.playlistsSource');
  if (!opts.signal?.aborted) {
    emitProgress('searching', playlistsLabel);
    try {
      const local = await searchLocal(trimmed, limit);
      if (!opts.signal?.aborted) {
        const { fresh, backfilled } = appendHits(local);
        if (fresh.length || backfilled) opts.onHits?.(fresh, accumulated.slice());
      }
    } catch {
      /* ignore local failure */
    }
    completed++;
    emitProgress('searching', playlistsLabel);
  }

  // Step 2: novinki showcase catalog (provides clean official posters first).
  if (novinkiParser && !opts.signal?.aborted && accumulated.length < limit) {
    const catalogLabel = novinkiParser.name || t('search.catalogSource');
    emitProgress('searching', catalogLabel);
    const catalogPage = await withTimeout(
      loadPortalPage(`novinki://search?q=${encodeURIComponent(trimmed)}`, trimmed),
      perSourceTimeoutMs,
    );
    if (!opts.signal?.aborted) {
      if (catalogPage === null) {
        timedOutSources.push(catalogLabel);
      } else if (catalogPage.items?.length) {
        const mapped: SearchHit[] = catalogPage.items.map((item) => ({
          sourceId: MODULE_ITEMS_SOURCE,
          sourceName: catalogLabel,
          provider: catalogLabel,
          item,
        }));
        const { fresh, backfilled } = appendHits(mapped);
        if (fresh.length || backfilled) opts.onHits?.(fresh, accumulated.slice());
      }
    }
    completed++;
    emitProgress('searching', catalogLabel);
  }

  // Step 3: installed card searchers (balancers, searchers, resources).
  for (const searcher of sortedSearchers) {
    if (opts.signal?.aborted || accumulated.length >= limit) break;
    emitProgress('searching', searcher.name);
    const { items, timedOut } = await runSearcherWithTimeout(
      searcher,
      trimmed,
      perSourceTimeoutMs,
      opts.signal,
    );
    if (opts.signal?.aborted) break;
    if (timedOut) {
      timedOutSources.push(searcher.name);
    } else if (items.length) {
      const mapped: SearchHit[] = items.map((item) => ({
        sourceId: MODULE_ITEMS_SOURCE,
        sourceName: searcher.name,
        provider: searcher.name,
        item,
      }));
      const { fresh, backfilled } = appendHits(mapped);
      if (fresh.length || backfilled) opts.onHits?.(fresh, accumulated.slice());
    }
    completed++;
    emitProgress('searching', searcher.name);
  }

  // Step 4: portal search providers.
  if (hasPortalSources && !opts.signal?.aborted && accumulated.length < limit) {
    const portalsLabel = t('search.portalsSource');
    emitProgress('searching', portalsLabel);
    const external = await withTimeout(searchProviders(trimmed, limit), perSourceTimeoutMs);
    if (!opts.signal?.aborted) {
      if (external === null) {
        timedOutSources.push(portalsLabel);
      } else if (external.length) {
        const { fresh, backfilled } = appendHits(external);
        if (fresh.length || backfilled) opts.onHits?.(fresh, accumulated.slice());
      }
    }
    completed++;
    emitProgress('searching', portalsLabel);
  }

  if (!opts.signal?.aborted) {
    completed = totalSteps;
    emitProgress('done', '');
  }
  return accumulated;
}

export interface FavoriteHit {
  source: SourceConfig;
  item: MediaItem;
}

export async function resolveFavoriteEntries(category?: FavoriteCategory): Promise<FavoriteEntry[]> {
  if (!favorites.value.length) return [];
  const stored = activeFavoriteEntries.value;
  const storedKeys = new Set(stored.map((entry) => entry.key));
  const result: FavoriteEntry[] = [];

  for (const entry of stored) {
    if (category && entry.category !== category) continue;
    const fresh = findItem(entry.sourceId, entry.item.id);
    const source = getSource(entry.sourceId);
    result.push({
      ...entry,
      sourceName: source?.name || entry.sourceName,
      item: fresh ? { ...entry.item, ...fresh } : entry.item,
    });
  }

  const missingKeys = favorites.value.filter((key) => !storedKeys.has(key));
  if (missingKeys.length) {
    await ensureAllPlaylists();
    const wantedMissing = new Set(missingKeys);
    for (const { source, item } of collectLoadedItems()) {
      const key = favoriteKey(source.id, item.id);
      if (!wantedMissing.has(key)) continue;
      wantedMissing.delete(key);
      const entryCategory = classifyFavoriteCategory(source, item);
      if (category && entryCategory !== category) continue;
      result.push({
        key,
        category: entryCategory,
        sourceId: source.id,
        sourceName: source.name,
        item,
        addedAt: 0,
      });
    }
  }

  return result;
}

export async function favoriteItems(category?: FavoriteCategory): Promise<FavoriteHit[]> {
  const entries = await resolveFavoriteEntries(category);
  const result: FavoriteHit[] = [];
  for (const entry of entries) {
    const source = getSource(entry.sourceId) ?? {
      id: entry.sourceId,
      name: entry.sourceName || entry.sourceId,
      type: 'auto',
      url: entry.item.url,
      createdAt: entry.addedAt || 0,
    };
    result.push({ source, item: entry.item });
  }
  return result;
}
