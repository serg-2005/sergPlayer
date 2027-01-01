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
import { peekPendingPlaybackIntent, setPendingPlaybackIntent } from '../media/player-state';
import { rememberCardOrigin } from '../ui/screens/portal-memory';
import { cleanReleaseTitle } from './watch-identity';
import { lang, t } from './i18n';
import { navigate } from './router';

const GENERIC_MODULE_PAGE_TITLE_RE = /^(torrent|торрент|смотреть|watch|file|файл|stream|поток|video|видео)$/i;

export interface ModuleListItem {
  name: string;
  url: string;
  description?: string;
  logo?: string;
}

export const MODULE_ITEMS_SOURCE = 'module-items';

const pages = signal<Record<string, PortalPage>>({});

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
  const collator = new Intl.Collator(lang.value, { numeric: true, sensitivity: 'base' });
  const sorts = [
    { value: 'name', label: t('portal.sortAz') },
    { value: 'nameDesc', label: t('portal.sortZa') },
  ];
  let items = page.items;
  if (sort === 'nameDesc') items = [...items].sort((a, b) => collator.compare(b.name, a.name));
  else items = [...items].sort((a, b) => collator.compare(a.name, b.name));
  return { ...page, url, items, sorts, sort, sortParam: 'sort', sortToggle: true };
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
  const intent = peekPendingPlaybackIntent();
  const rawTitle = String(title || '').trim();
  const intentTitle = intent?.list?.seriesTitle || intent?.list?.pageTitle || intent?.name;
  const rawClean = rawTitle && !GENERIC_MODULE_PAGE_TITLE_RE.test(rawTitle) ? rawTitle : '';
  const intentClean = intentTitle && !GENERIC_MODULE_PAGE_TITLE_RE.test(intentTitle.trim()) ? intentTitle.trim() : '';
  // Do NOT drop a Russian catalog card intent just because the torrent folder/file
  // title is in Latin (e.g. `Лиля` vs `Lilia.S01.2026...`). Only reject an intent
  // that clearly belongs to a different explicit sourceId.
  const sourceMismatch = Boolean(
    options.sourceId &&
      intent?.sourceId &&
      options.sourceId !== MODULE_ITEMS_SOURCE &&
      options.sourceId !== intent.sourceId,
  );
  const safeIntent = sourceMismatch ? null : intent;
  if (safeIntent) setPendingPlaybackIntent(null);
  const resolvedTitle =
    (safeIntent ? intentClean : '') || cleanReleaseTitle(rawClean) || rawClean || intentClean || moduleId;
  const poster = safeIntent?.list?.poster || safeIntent?.logo;
  if (poster || safeIntent?.list?.cardId || resolvedTitle) {
    rememberCardOrigin(url, {
      cardId: safeIntent?.list?.cardId,
      kpId: safeIntent?.list?.kpId,
      imdbId: safeIntent?.list?.imdbId,
      seriesTitle: resolvedTitle,
      poster,
      catalogLatestNum: safeIntent?.list?.catalogLatestNum,
      totalEpisodes: Math.max(items.length, safeIntent?.list?.totalEpisodes || 0) || undefined,
    });
  }
  const list: MediaItem[] = items.map((entry, index) => ({
    id: `${moduleId}:file:${index}`,
    name: entry.name,
    url: entry.url,
    kind: 'movie',
    group: resolvedTitle,
    description: entry.description,
    logo: entry.logo || poster,
  }));
  const current = pages.value;
  const keys = Object.keys(current);
  const next: Record<string, PortalPage> = {};
  const keepFrom = Math.max(0, keys.length - 15);
  for (let i = keepFrom; i < keys.length; i++) {
    next[keys[i]] = current[keys[i]];
  }
  next[url] = {
    url,
    title: resolvedTitle,
    items: list,
    groups: [resolvedTitle],
    warnings: [],
    fetchedAt: Date.now(),
    forceList: true,
    ...(poster ? { logo: poster } : {}),
  };
  pages.value = next;
  navigate({ name: 'portal', sourceId: options.sourceId || MODULE_ITEMS_SOURCE, url, title: resolvedTitle });
}
