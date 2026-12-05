/**
 * P1 playback dispatch: a URL handler that throws, rejects or declines must
 * never silently kill playback — the regular player takes over in every case.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const openMock = vi.hoisted(() => vi.fn());

vi.mock('../../src/media/player', () => ({
  playerController: { open: openMock },
}));

import { playItem } from '../../src/ui/navigation';
import { urlHandlers } from '../../src/modules/registry';
import type { MediaItem } from '../../src/data/models';
import type { UrlHandlerDef } from '../../src/modules/types';

const ITEM: MediaItem = { id: 'i1', name: 'Item', url: 'http://cdn.example/x.mp4', kind: 'movie' };
const QUEUE = [ITEM];

function pushHandler(open: UrlHandlerDef['open']): void {
  urlHandlers.value = [
    ...urlHandlers.value,
    { id: 'test.handler', moduleId: 't.handler', test: (url: string) => url === ITEM.url, open },
  ];
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  openMock.mockClear();
  urlHandlers.value = urlHandlers.value.filter((handler) => handler.moduleId !== 't.handler');
});

describe('playItem fallback', () => {
  it('plays directly when no handler claims the URL', () => {
    playItem(ITEM, 0, QUEUE, 'src', 'Source');
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith(QUEUE, 0, 'src', 'Source', 0);
  });

  it('falls back when the handler throws synchronously', () => {
    pushHandler(() => {
      throw new Error('boom');
    });
    playItem(ITEM, 0, QUEUE, 'src', 'Source');
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith(QUEUE, 0, 'src', 'Source', 0);
  });

  it('falls back when the handler rejects', async () => {
    pushHandler(() => Promise.reject(new Error('denied')));
    playItem(ITEM, 0, QUEUE, 'src', 'Source');
    await flush();
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith(QUEUE, 0, 'src', 'Source', 0);
  });

  it('falls back when the handler resolves false', async () => {
    pushHandler(() => Promise.resolve(false));
    playItem(ITEM, 0, QUEUE, 'src', 'Source');
    await flush();
    expect(openMock).toHaveBeenCalledTimes(1);
  });

  it('keeps playback with the handler when it resolves true', async () => {
    pushHandler(() => Promise.resolve(true));
    playItem(ITEM, 0, QUEUE, 'src', 'Source');
    await flush();
    expect(openMock).not.toHaveBeenCalled();
  });
});
