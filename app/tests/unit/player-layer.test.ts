import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import type { MediaItem } from '../../src/data/models';
import { activeScopeId, focusElement } from '../../src/core/focus';
import { installInput } from '../../src/core/input';
import { playerController } from '../../src/media/player';
import { initialPlayerState, player } from '../../src/media/player-state';
import { PlayerLayer } from '../../src/ui/components/PlayerLayer';

const ITEM: MediaItem = { id: 'm1', name: 'Movie', url: 'http://cdn.example/movie.mp4', kind: 'movie' };

function keyEvent(code: number, key = ''): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key });
  Object.defineProperty(event, 'keyCode', { value: code });
  return event;
}

describe('PlayerLayer Back handling', () => {
  let container: HTMLDivElement;
  let stopInput: () => void;

  beforeEach(() => {
    // jsdom does not implement media playback; detaching the layer calls these.
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    player.value = { ...initialPlayerState };
    stopInput = installInput();
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(async () => {
    await act(() => {
      render(null, container);
    });
    container.remove();
    stopInput();
    playerController.close();
    player.value = { ...initialPlayerState };
    vi.restoreAllMocks();
  });

  it('closes the player instead of starting over on Back at the resume offer', async () => {
    player.value = {
      ...initialPlayerState,
      open: true,
      item: ITEM,
      status: 'paused',
      controls: true,
      resumeOffer: { position: 42, duration: 100 },
    };
    const close = vi.spyOn(playerController, 'close');
    const chooseResume = vi.spyOn(playerController, 'chooseResume');

    await act(() => {
      render(h(PlayerLayer, {}), container);
    });
    await act(() => {
      document.body.dispatchEvent(keyEvent(27, 'Escape'));
    });

    expect(close).toHaveBeenCalledTimes(1);
    expect(chooseResume).not.toHaveBeenCalled();
    expect(player.value.open).toBe(false);
    // The layer is gone, so navigation must return to the screen underneath.
    expect(activeScopeId()).toBe('content');
  });

  for (const overlay of ['info', 'channelList'] as const) {
    it(`closes the ${overlay} overlay with Back through closeOverlays`, async () => {
      const overlayState = overlay === 'info' ? { info: true } : { channelList: true };
      player.value = {
        ...initialPlayerState,
        open: true,
        item: ITEM,
        status: 'paused',
        controls: true,
        ...overlayState,
      };
      const closeOverlays = vi.spyOn(playerController, 'closeOverlays');

      await act(() => {
        render(h(PlayerLayer, {}), container);
      });
      await act(() => {
        document.body.dispatchEvent(keyEvent(27, 'Escape'));
      });

      expect(closeOverlays).toHaveBeenCalledTimes(1);
      expect(player.value.info).toBe(false);
      expect(player.value.channelList).toBe(false);
      expect(player.value.open).toBe(true);
    });
  }

  it('activates a focused player button on OK instead of pausing', async () => {
    player.value = {
      ...initialPlayerState,
      open: true,
      item: ITEM,
      status: 'playing',
      controls: true,
    };
    await act(() => {
      render(h(PlayerLayer, {}), container);
    });
    const infoButton = Array.from(container.querySelectorAll<HTMLElement>('button')).find(
      (button) => button.getAttribute('aria-label') === 'Информация',
    );
    expect(infoButton).not.toBeUndefined();
    await act(() => {
      focusElement(infoButton!);
    });

    const togglePlay = vi.spyOn(playerController, 'togglePlay');
    await act(() => {
      document.body.dispatchEvent(keyEvent(13, 'Enter'));
    });

    expect(player.value.info).toBe(true);
    expect(togglePlay).not.toHaveBeenCalled();
  });
});
