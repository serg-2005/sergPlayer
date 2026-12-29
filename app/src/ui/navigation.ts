import type { MediaItem, PlaybackListContext } from '../data/models';
import { isPortalSource } from '../data/source-kind';
import { handlersForUrl } from '../modules/registry';
import { navigate } from '../core/router';
import { playerController } from '../media/player';

export { isPortalSource };

export function openSource(source: import('../data/models').SourceConfig): void {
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
  list?: PlaybackListContext,
): void {
  // A module handler may rewrite the item into a stream URL with a different
  // id. The intent keeps the catalog identity, the resume position and the
  // release-file context for the player.
  const intent = {
    sourceId,
    itemId: item.id,
    url: item.url,
    name: item.name,
    group: item.group,
    logo: item.logo,
    kind: item.kind,
    startAt,
    ...(list ? { list } : {}),
  };
  const fallback = (): void => {
    playerController.setIntent?.(intent);
    playerController.open(queue, index, sourceId, sourceName, startAt);
  };
  const handlers = handlersForUrl(item.url);
  if (handlers.length > 0) {
    const tryNext = (i: number): void => {
      if (i >= handlers.length) {
        fallback();
        return;
      }
      playerController.setIntent?.(intent);
      try {
        void handlers[i].open(item.url, { sourceId, sourceName, hasFallback: i + 1 < handlers.length }).then(
          (handled) => {
            if (!handled) tryNext(i + 1);
          },
          () => tryNext(i + 1),
        );
      } catch {
        tryNext(i + 1);
      }
    };
    tryNext(0);
    return;
  }
  fallback();
}

export function playItems(
  items: MediaItem[],
  index: number,
  sourceId: string,
  sourceName: string,
  startAt = 0,
  list?: PlaybackListContext,
): void {
  const selected = items[index];
  if (!selected) return;
  playItem(selected, index, items, sourceId, sourceName, startAt, list);
}

export function playSingle(
  item: MediaItem,
  sourceId: string,
  sourceName: string,
  startAt = 0,
  list?: PlaybackListContext,
): void {
  playItem(item, 0, [item], sourceId, sourceName, startAt, list);
}
