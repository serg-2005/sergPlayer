/**
 * Per-page memory for the catalog screen: which row was focused, how far the
 * list was scrolled and which group/filter was active. Restored when the user
 * comes back from a nested page, so the list does not jump to the top.
 */
export interface PortalViewMemory {
  itemId: string;
  scrollTop: number;
  groupKey: string;
  filter: string;
}

const views = new Map<string, PortalViewMemory>();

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
