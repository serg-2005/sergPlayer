import type { MediaItem, SourceConfig } from '../data/models';
import { engineForSource, findEngine, handlerForUrl } from '../modules/registry';
import { navigate } from '../core/router';
import { playerController } from '../media/player';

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

export function openSource(source: SourceConfig): void {
  // Every saved source opens in the catalog. Playlist/API sources are loaded by
  // Portal directly; the old stand-alone TV screen is no longer a destination.
  navigate({ name: 'portal', sourceId: source.id, url: source.url, title: source.name });
}

/**
 * Plays one item inside a queue. Before handing the URL to the video element,
 * module URL handlers get a chance to take it over (custom URL schemes,
 * prebuilt proxy links, …); a handler that returns true consumed the URL.
 * A throwing/rejecting handler must never silently kill playback: any failure
 * (sync throw, rejected promise, or `handled === false`) falls back to the
 * regular player.
 */
export function playItem(
  item: MediaItem,
  index: number,
  queue: MediaItem[],
  sourceId: string,
  sourceName: string,
  startAt = 0,
): void {
  const fallback = (): void => {
    playerController.open(queue, index, sourceId, sourceName, startAt);
  };
  const handler = handlerForUrl(item.url);
  if (handler) {
    try {
      void handler.open(item.url, { sourceId, sourceName }).then(
        (handled) => {
          if (!handled) fallback();
        },
        () => fallback(),
      );
    } catch {
      fallback();
    }
    return;
  }
  fallback();
}

export function playItems(items: MediaItem[], index: number, sourceId: string, sourceName: string, startAt = 0): void {
  const selected = items[index];
  if (!selected) return;
  playItem(selected, index, items, sourceId, sourceName, startAt);
}

export function playSingle(item: MediaItem, sourceId: string, sourceName: string, startAt = 0): void {
  playItem(item, 0, [item], sourceId, sourceName, startAt);
}
