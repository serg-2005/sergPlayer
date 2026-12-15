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
import { engineForSource, findEngine } from '../modules/registry';

export interface SearchHit {
  sourceId: string;
  sourceName: string;
  item: MediaItem;
  /** Search provider that produced this hit, when it came from a portal. */
  provider?: string;
}

function localHits(query: string, limit: number, loaded: ReturnType<typeof collectLoadedItems>): SearchHit[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits: SearchHit[] = [];
  for (const { source, item } of loaded) {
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
  return mergeSearchHits(discovered.nested, external.flat(), limit);
}

/** Full search (kept for callers that want one promise). */
export async function searchAll(query: string, limit = 400): Promise<SearchHit[]> {
  const local = await searchLocal(query, limit);
  const external = await searchProviders(query, limit);
  return mergeSearchHits(local, external, limit);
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
