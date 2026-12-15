import type { SourceConfig } from './models';
import { engineForSource, findEngine } from '../modules/registry';

/** Decides whether a source opens as a channel list or as a catalog page. */
export function isPortalSource(source: SourceConfig): boolean {
  // Catalog engines (page parsers, FXML/JSON) mark themselves in `meta.catalog`.
  const engine = source.engine ? findEngine(source.engine) : engineForSource(source);
  if (engine?.meta?.catalog) return true;
  if (source.type === 'fxml' || source.type === 'json') return true;
  if (source.type === 'm3u' || source.type === 'xtream' || source.type === 'torrserve') return false;
  // Xtream endpoints are API calls, not catalog pages even though they end in .php.
  if (/player_api\.php|get\.php\?/i.test(source.url)) return false;
  return /\.(fxml|xml|json|php)(\?|#|$)/i.test(source.url);
}
