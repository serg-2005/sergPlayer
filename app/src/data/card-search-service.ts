/**
 * Generic background card-search orchestration for catalog detail cards.
 * Resolves missing resource coverage automatically on card open and powers
 * the "Find more" action across installed balancers, searchers, and parsers.
 */
import type { CardSearchContext, MediaItem } from './models';
import { cardSearcherByResource, cardSearchers } from '../modules/registry';
import type { CardSearcherDef } from '../modules/types';

interface CardSessionEntry {
  resolvedMissing: Set<string>;
  searchedMore: boolean;
  items: MediaItem[];
}

const MAX_CACHE = 60;
const sessionCache = new Map<string, CardSessionEntry>();

function touchEntry(pageUrl: string): CardSessionEntry {
  let entry = sessionCache.get(pageUrl);
  if (entry) {
    sessionCache.delete(pageUrl);
    sessionCache.set(pageUrl, entry);
    return entry;
  }
  if (sessionCache.size >= MAX_CACHE) {
    const oldest = sessionCache.keys().next().value;
    if (oldest !== undefined) sessionCache.delete(oldest);
  }
  entry = {
    resolvedMissing: new Set<string>(),
    searchedMore: false,
    items: [],
  };
  sessionCache.set(pageUrl, entry);
  return entry;
}

export function clearCardSearchCache(): void {
  sessionCache.clear();
}

export function getCachedCardItems(pageUrl: string): {
  items: MediaItem[];
  resolvedMissing: Set<string>;
  searchedMore: boolean;
} | null {
  const entry = sessionCache.get(pageUrl);
  if (!entry) return null;
  return {
    items: entry.items.slice(),
    resolvedMissing: new Set(entry.resolvedMissing),
    searchedMore: entry.searchedMore,
  };
}

function itemDedupeKey(item: MediaItem): string {
  const url = String(item.url || '').trim();
  const btih = /btih:([a-f0-9]{32,40})/i.exec(url);
  if (btih) return `btih:${btih[1].toLowerCase()}`;
  return `url:${url.toLowerCase()}`;
}

export function dedupeCardItems(existing: MediaItem[], incoming: MediaItem[]): MediaItem[] {
  const seen = new Set<string>();
  for (const item of existing) {
    seen.add(itemDedupeKey(item));
  }
  const added: MediaItem[] = [];
  for (const item of incoming) {
    if (!item || !item.url) continue;
    const key = itemDedupeKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    added.push(item);
  }
  return added;
}

async function runWithTimeout(
  searcher: CardSearcherDef,
  card: CardSearchContext,
  timeoutMs: number,
  outerSignal?: AbortSignal,
): Promise<MediaItem[]> {
  if (outerSignal?.aborted) return [];
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const onOuterAbort = (): void => {
    try {
      ctrl?.abort();
    } catch {
      /* ignore */
    }
  };
  outerSignal?.addEventListener('abort', onOuterAbort);

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = searcher.search(card.query, ctrl?.signal);
    const timeout = new Promise<MediaItem[]>((resolve) => {
      timer = setTimeout(() => {
        try {
          ctrl?.abort();
        } catch {
          /* ignore */
        }
        resolve([]);
      }, timeoutMs);
    });
    const list = await Promise.race([work, timeout]);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

async function runPool(
  tasks: { searcher: CardSearcherDef; label: string }[],
  card: CardSearchContext,
  concurrency: number,
  timeoutMs: number,
  opts: {
    signal?: AbortSignal;
    onProgress?: (activeLabels: string[]) => void;
    onResult?: (searcher: CardSearcherDef, items: MediaItem[]) => void;
  },
): Promise<void> {
  if (!tasks.length) return;
  let cursor = 0;
  const active = new Set<string>();

  const emitProgress = (): void => {
    opts.onProgress?.(Array.from(active));
  };

  const worker = async (): Promise<void> => {
    while (cursor < tasks.length) {
      if (opts.signal?.aborted) return;
      const current = tasks[cursor++];
      active.add(current.label);
      emitProgress();
      try {
        const items = await runWithTimeout(current.searcher, card, timeoutMs, opts.signal);
        if (!opts.signal?.aborted) {
          opts.onResult?.(current.searcher, items);
        }
      } finally {
        active.delete(current.label);
        emitProgress();
      }
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
  await Promise.all(workers);
}

export async function runMissingResourceSearch(
  pageUrl: string,
  card: CardSearchContext,
  opts: {
    existingItems?: MediaItem[];
    signal?: AbortSignal;
    onProgress?: (activeNames: string[]) => void;
    onItems?: (items: MediaItem[], searcherName: string) => void;
  } = {},
): Promise<{ added: number; checked: string[] }> {
  const missing = Array.isArray(card.missingResources) ? card.missingResources : [];
  if (!missing.length) return { added: 0, checked: [] };

  const entry = touchEntry(pageUrl);
  const tasks: { searcher: CardSearcherDef; label: string; code: string }[] = [];
  const seenIds = new Set<string>();

  for (const rawCode of missing) {
    const code = String(rawCode || '').trim().toLowerCase();
    if (!code || entry.resolvedMissing.has(code)) continue;
    const searcher = cardSearcherByResource(code);
    if (!searcher || seenIds.has(searcher.id)) continue;
    seenIds.add(searcher.id);
    const label = card.missingLabels?.[rawCode] || card.missingLabels?.[code] || searcher.name;
    tasks.push({ searcher, label, code });
  }

  if (!tasks.length) return { added: 0, checked: [] };

  let totalAdded = 0;
  const checked: string[] = [];

  await runPool(tasks, card, 3, 15_000, {
    signal: opts.signal,
    onProgress: opts.onProgress,
    onResult: (searcher, rawItems) => {
      const code = String(searcher.resourceCode || '').toLowerCase();
      if (code) {
        entry.resolvedMissing.add(code);
        checked.push(code);
      }
      const fresh = dedupeCardItems(
        opts.existingItems?.length ? [...opts.existingItems, ...entry.items] : entry.items,
        rawItems,
      );
      if (fresh.length) {
        entry.items = [...entry.items, ...fresh];
        totalAdded += fresh.length;
        opts.onItems?.(fresh, searcher.name);
      }
    },
  });

  return { added: totalAdded, checked };
}

export async function runSearchMore(
  pageUrl: string,
  card: CardSearchContext,
  opts: {
    existingItems?: MediaItem[];
    signal?: AbortSignal;
    onProgress?: (activeNames: string[]) => void;
    onItems?: (items: MediaItem[], searcherName: string) => void;
  } = {},
): Promise<{ added: number; totalSearchers: number }> {
  const all = cardSearchers.value;
  if (!all.length) return { added: 0, totalSearchers: 0 };

  const roleOrder: Record<CardSearcherDef['role'], number> = {
    balancer: 0,
    searcher: 1,
    resource: 2,
  };
  const sorted = all
    .slice()
    .sort((a, b) => (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9));

  const entry = touchEntry(pageUrl);
  const tasks = sorted.map((searcher) => ({
    searcher,
    label: searcher.name,
  }));

  let totalAdded = 0;

  await runPool(tasks, card, 4, 18_000, {
    signal: opts.signal,
    onProgress: opts.onProgress,
    onResult: (searcher, rawItems) => {
      const code = String(searcher.resourceCode || '').toLowerCase();
      if (code) entry.resolvedMissing.add(code);
      const fresh = dedupeCardItems(
        opts.existingItems?.length ? [...opts.existingItems, ...entry.items] : entry.items,
        rawItems,
      );
      if (fresh.length) {
        entry.items = [...entry.items, ...fresh];
        totalAdded += fresh.length;
        opts.onItems?.(fresh, searcher.name);
      }
    },
  });

  if (!opts.signal?.aborted) {
    entry.searchedMore = true;
  }

  return { added: totalAdded, totalSearchers: tasks.length };
}
