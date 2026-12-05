import type { Route, SourceConfig } from '../data/models';

/** Route used when a saved playlist opens automatically at app startup. */
export function routeForSource(source: SourceConfig): Route {
  // All formats, including M3U/Xtream, open in the catalog. The old TV screen
  // is not a user-facing destination anymore.
  return { name: 'portal', sourceId: source.id, url: source.url, title: source.name };
}
