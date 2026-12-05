/**
 * In-memory portal pages pushed by modules.
 *
 * A module (e.g. the local torrent engine) often has a plain list to show —
 * the files inside a torrent. A modal select is the wrong shape for that: the
 * user expects a page with a Back route. `openModuleItems` registers a
 * synthetic page and navigates to it through the normal portal route, so the
 * existing list UI, focus handling and breadcrumbs work unchanged.
 */
import { signal } from '@preact/signals';
import type { PortalPage } from '../data/portal-service';
import type { MediaItem } from '../data/models';
import { navigate } from './router';

export interface ModuleListItem {
  name: string;
  url: string;
  description?: string;
  logo?: string;
}

export const MODULE_ITEMS_SOURCE = 'module-items';

const pages = signal<Record<string, PortalPage>>({});

/** Ordering choices offered for module lists (files inside a torrent).
 * Two values only, flipped by the toolbar's A↕Z icon button. */
const MODULE_SORTS = [
  { value: 'name', label: 'По алфавиту (А→Я)' },
  { value: 'nameDesc', label: 'По алфавиту (Я→А)' },
];

const nameCollator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

/**
 * The page a module registered for this URL, with the requested ordering
 * applied. The sort travels as `?sort=` on the page URL (the same contract
 * server-side catalogs use), so the toolbar and Back keep working.
 */
export function resolveModulePage(url: string): PortalPage | undefined {
  const base = url.split('?')[0];
  const page = pages.value[base];
  if (!page) return undefined;
  const match = /[?&]sort=([^&#]*)/.exec(url);
  const requested = match ? decodeURIComponent(match[1]) : page.sort || 'name';
  const sort = requested === 'nameDesc' ? 'nameDesc' : 'name';
  let items = page.items;
  if (sort === 'nameDesc') items = [...items].sort((a, b) => nameCollator.compare(b.name, a.name));
  else items = [...items].sort((a, b) => nameCollator.compare(a.name, b.name));
  return { ...page, url, items, sorts: MODULE_SORTS, sort, sortParam: 'sort', sortToggle: true };
}

/** The page a module registered for this URL (unsorted). */
export function modulePage(url: string): PortalPage | undefined {
  return pages.value[url];
}

/** Registers a list page for `moduleId` and navigates to it. */
export function openModuleItems(
  moduleId: string,
  title: string,
  items: ModuleListItem[],
  options: { sourceId?: string } = {},
): void {
  const url = `module-items://${moduleId}/${Date.now()}`;
  const list: MediaItem[] = items.map((entry, index) => ({
    id: `${moduleId}:file:${index}`,
    name: entry.name,
    url: entry.url,
    kind: 'movie',
    group: title,
    description: entry.description,
    logo: entry.logo,
  }));
  pages.value = {
    ...pages.value,
    [url]: { url, title, items: list, groups: [title], warnings: [], fetchedAt: Date.now(), forceList: true },
  };
  navigate({ name: 'portal', sourceId: options.sourceId || MODULE_ITEMS_SOURCE, url, title });
}
