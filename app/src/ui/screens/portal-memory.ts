/**
 * Per-page memory for the catalog screen: which row was focused, how far the
 * list was scrolled and which group/filter was active. Restored when the user
 * comes back from a nested page, so the list does not jump to the top.
 */
import { LruMap } from '../../core/lru';

export interface PortalViewMemory {
  itemId: string;
  scrollTop: number;
  groupKey: string;
  filter: string;
}

const views = new LruMap<string, PortalViewMemory>(80);

export function portalViewKey(sourceId: string, url: string): string {
  return `${sourceId}\n${url}`;
}

export function rememberPortalView(key: string, memory: PortalViewMemory): void {
  views.set(key, memory);
}

export function recallPortalView(key: string): PortalViewMemory | undefined {
  return views.get(key);
}

export function forgetPortalView(key: string): void {
  views.delete(key);
}

export interface CardOriginContext {
  cardId?: string;
  kpId?: string;
  imdbId?: string;
  seriesTitle?: string;
  poster?: string;
  totalEpisodes?: number;
  catalogLatestNum?: number;
}

const cardOrigins = new LruMap<string, CardOriginContext>(80);

export function rememberCardOrigin(targetUrl: string, origin: CardOriginContext): void {
  if (!targetUrl) return;
  cardOrigins.set(targetUrl, origin);
}

export function recallCardOrigin(targetUrl: string): CardOriginContext | undefined {
  return targetUrl ? cardOrigins.get(targetUrl) : undefined;
}
