import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import type { MediaItem } from '../../src/data/models';
import { activeScopeId, focusElement, focusedElement } from '../../src/core/focus';
import { installInput } from '../../src/core/input';
import { settings } from '../../src/core/settings';
import { playerController } from '../../src/media/player';
import { initialPlayerState, player } from '../../src/media/player-state';
import { closeDialog, dialogStack } from '../../src/store/ui';
import { DialogLayer } from '../../src/ui/components/Dialogs';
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
    while (dialogStack.value.length) closeDialog();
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

  it('focuses the Continue button automatically when the resume offer opens', async () => {
    player.value = {
      ...initialPlayerState,
      open: true,
      item: ITEM,
      status: 'paused',
      controls: true,
      resumeOffer: { position: 42, duration: 100 },
    };
    await act(() => {
      render(h(PlayerLayer, {}), container);
    });

    const continueBtn = container.querySelector<HTMLButtonElement>('.player-resume .btn.primary');
    expect(continueBtn).not.toBeNull();
    expect(focusedElement()).toBe(continueBtn);
    expect(continueBtn?.classList.contains('focused')).toBe(true);
  });

  it('hides prev/next buttons for single item or boundaries and enables zap for multi-item queue', async () => {
    player.value = {
      ...initialPlayerState,
      open: true,
      item: ITEM,
      status: 'playing',
      controls: true,
      queue: [ITEM],
      queueIndex: 0,
    };
    await act(() => {
      render(h(PlayerLayer, {}), container);
    });
    expect(container.querySelector('button[aria-label="Предыдущий фильм / серия"]')).toBeNull();
    expect(container.querySelector('button[aria-label="Следующий фильм / серия"]')).toBeNull();

    const second: MediaItem = { id: 'm2', name: 'Movie 2', url: 'http://cdn.example/m2.mp4', kind: 'movie' };
    const third: MediaItem = { id: 'm3', name: 'Movie 3', url: 'http://cdn.example/m3.mp4', kind: 'movie' };
    await act(() => {
      player.value = { ...player.value, queue: [ITEM, second, third], queueIndex: 1 };
    });
    const prevBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Предыдущий фильм / серия"]');
    const nextBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Следующий фильм / серия"]');
    expect(prevBtn).not.toBeNull();
    expect(nextBtn).not.toBeNull();
    const zapSpy = vi.spyOn(playerController, 'zap').mockImplementation(() => {});
    await act(() => {
      nextBtn?.click();
      prevBtn?.click();
    });
    expect(zapSpy).toHaveBeenNthCalledWith(1, 1);
    expect(zapSpy).toHaveBeenNthCalledWith(2, -1);

    await act(() => {
      player.value = { ...player.value, queueIndex: 0 };
    });
    expect(container.querySelector('button[aria-label="Предыдущий фильм / серия"]')).toBeNull();
    expect(container.querySelector('button[aria-label="Следующий фильм / серия"]')).not.toBeNull();

    await act(() => {
      player.value = { ...player.value, queueIndex: 2 };
    });
    expect(container.querySelector('button[aria-label="Предыдущий фильм / серия"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="Следующий фильм / серия"]')).toBeNull();
  });

  it('shows center action HUD animation on pause/play transitions and controls playback speed', async () => {
    player.value = {
      ...initialPlayerState,
      open: true,
      item: ITEM,
      status: 'playing',
      controls: true,
      queue: [ITEM],
      queueIndex: 0,
    };
    await act(() => {
      render(h(PlayerLayer, {}), container);
    });
    expect(container.querySelector('.player-action-hud')).toBeNull();

    await act(() => {
      player.value = { ...player.value, status: 'paused' };
    });
    const pauseHud = container.querySelector('.player-action-hud');
    expect(pauseHud).not.toBeNull();
    expect(pauseHud?.classList.contains('is-pill')).toBe(true);
    expect(pauseHud?.textContent?.trim()).toBe('Пауза');
    expect(pauseHud?.querySelector('svg')).toBeNull();

    await act(() => {
      player.value = { ...player.value, status: 'playing' };
    });
    const playHud = container.querySelector('.player-action-hud');
    expect(playHud).not.toBeNull();
    expect(playHud?.classList.contains('is-pill')).toBe(true);
    expect(playHud?.textContent?.trim()).toBe('Пуск');
    expect(playHud?.querySelector('svg')).toBeNull();
  });

  it('keeps the play/pause HUD pill visible for 2 seconds', async () => {
    vi.useFakeTimers();
    try {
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
      await act(() => {
        player.value = { ...player.value, status: 'paused' };
      });
      expect(container.querySelector('.player-action-hud.is-pill')?.textContent?.trim()).toBe('Пауза');

      await act(() => {
        vi.advanceTimersByTime(1500);
      });
      expect(container.querySelector('.player-action-hud.is-pill')?.textContent?.trim()).toBe('Пауза');

      await act(() => {
        vi.advanceTimersByTime(550);
      });
      expect(container.querySelector('.player-action-hud')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps focus on the Subtitles button after enabling subtitles or closing subtitle settings', async () => {
    vi.useFakeTimers();
    try {
      const rafQueue: FrameRequestCallback[] = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
      const flushRafAndTimers = async (): Promise<void> => {
        for (let round = 0; round < 4 && rafQueue.length; round++) {
          const batch = rafQueue.splice(0, rafQueue.length);
          await act(() => {
            for (const cb of batch) cb(0);
          });
        }
        await act(() => {
          vi.advanceTimersByTime(120);
        });
        for (let round = 0; round < 2 && rafQueue.length; round++) {
          const batch = rafQueue.splice(0, rafQueue.length);
          await act(() => {
            for (const cb of batch) cb(0);
          });
        }
      };

      player.value = {
        ...initialPlayerState,
        open: true,
        item: ITEM,
        status: 'playing',
        controls: true,
        subtitleTracks: [{ id: 0, name: 'Russian', lang: 'ru' }],
        subtitleIndex: -1,
      };
      await act(() => {
        render(h('div', {}, h(PlayerLayer, {}), h(DialogLayer, {})), container);
      });
      await flushRafAndTimers();

      const subBtn = container.querySelector<HTMLButtonElement>('button[aria-label="Субтитры"]');
      expect(subBtn).not.toBeNull();

      await act(() => {
        subBtn!.click();
      });
      await flushRafAndTimers();

      const rusOption = Array.from(container.querySelectorAll<HTMLButtonElement>('.dialog button')).find((btn) =>
        btn.textContent?.includes('Russian'),
      );
      expect(rusOption).not.toBeUndefined();
      await act(() => {
        rusOption!.click();
      });
      await flushRafAndTimers();

      expect(focusedElement()).toBe(subBtn);
      expect(subBtn?.classList.contains('focused')).toBe(true);

      // Open subtitle settings via the Subtitles dialog and close it.
      await act(() => {
        subBtn!.click();
      });
      await flushRafAndTimers();
      const settingsOption = Array.from(container.querySelectorAll<HTMLButtonElement>('.dialog button')).find((btn) =>
        btn.textContent?.includes('Настройки субтитров'),
      );
      expect(settingsOption).not.toBeUndefined();
      await act(() => {
        settingsOption!.click();
      });
      await flushRafAndTimers();

      const closeSubSettingsBtn = container.querySelector<HTMLButtonElement>('.sub-settings-footer .btn.primary');
      expect(closeSubSettingsBtn).not.toBeNull();
      await act(() => {
        closeSubSettingsBtn!.click();
      });
      await flushRafAndTimers();

      expect(focusedElement()).toBe(subBtn);
      expect(subBtn?.classList.contains('focused')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('wraps sourceName in a chip and renders captions on bottom player buttons', async () => {
    player.value = {
      ...initialPlayerState,
      open: true,
      item: ITEM,
      sourceName: 'Torrent',
      status: 'playing',
      controls: true,
      queue: [ITEM],
      queueIndex: 0,
    };
    await act(() => {
      render(h(PlayerLayer, {}), container);
    });

    const chips = Array.from(container.querySelectorAll('.player-subtitle .chip')).map((el) => el.textContent?.trim());
    expect(chips).toContain('Torrent');

    const closeBtn = container.querySelector('.player-top .pbutton');
    expect(closeBtn?.classList.contains('pbutton-close')).toBe(true);
    expect(closeBtn?.querySelector('.pbutton-label')).toBeNull();

    const labels = Array.from(container.querySelectorAll('.player-bottom .player-controls .pbutton-label')).map((el) =>
      el.textContent?.trim(),
    );
    expect(labels).not.toContain('Пред.');
    expect(labels).toContain('Пауза');
    expect(labels).not.toContain('След.');
    expect(labels).toContain('Заставка');
    expect(labels).toContain('Инфо');
    expect(labels).toContain('Формат');
    expect(labels).toContain('Избр.');
  });

  it('defaults intro editor timecodes to 00:00, keeps focus across timeupdates, increments once, and restores focus after input dialog', async () => {
    vi.useFakeTimers();
    try {
      const rafQueue: FrameRequestCallback[] = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
      const flushRaf = async (): Promise<void> => {
        for (let round = 0; round < 4 && rafQueue.length; round++) {
          const batch = rafQueue.splice(0, rafQueue.length);
          await act(() => {
            for (const cb of batch) cb(0);
          });
        }
      };

      player.value = {
        ...initialPlayerState,
        open: true,
        item: ITEM,
        status: 'playing',
        controls: true,
        currentTime: 5,
        duration: 120,
      };
      await act(() => {
        render(h('div', {}, h(PlayerLayer, {}), h(DialogLayer, {})), container);
      });
      await flushRaf();

      const introBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.player-bottom .pbutton')).find((b) =>
        b.textContent?.includes('Заставка'),
      );
      expect(introBtn).not.toBeUndefined();
      await act(() => {
        introBtn!.click();
      });
      await flushRaf();

      const timeBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('.intro-editor-time'));
      expect(timeBtns.map((b) => b.textContent?.trim())).toEqual(['00:00', '00:00']);
      expect(container.querySelector('.intro-editor-panel')?.textContent).not.toContain('--:--');

      // Initial focus on first switch pill ("Заставка")
      const switchBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('.intro-editor-seg'));
      expect(focusedElement()).toBe(switchBtns[0]);

      // Move down to row 1 ("Задать текущую позицию")
      await act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40 }));
      });
      const setBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('.intro-editor-set-btn'));
      expect(focusedElement()).toBe(setBtns[0]);

      // Move down to row 2 (stepper row) and right twice to start '+'
      await act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40 }));
      });
      await act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39 }));
      });
      await act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39 }));
      });
      const startPlusBtn = container.querySelector<HTMLButtonElement>(
        '.intro-editor-step[data-step-field="start"][data-step-dir="1"]',
      );
      expect(startPlusBtn).not.toBeNull();
      expect(focusedElement()).toBe(startPlusBtn);

      // Simulate timeupdate re-renders in PlayerLayer — focus must NOT jump back to switch row
      await act(() => {
        player.value = { ...player.value, currentTime: 12.5 };
      });
      await flushRaf();
      expect(focusedElement()).toBe(startPlusBtn);

      // Pressing OK on '+' increments 00:00 -> 00:01 exactly once
      await act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13 }));
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13 }));
      });
      expect(container.querySelectorAll('.intro-editor-time')[0]?.textContent?.trim()).toBe('00:01');

      // Also verify mouse mousedown -> mouseup -> click increments exactly once
      await act(() => {
        startPlusBtn!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        startPlusBtn!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        startPlusBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      });
      expect(container.querySelectorAll('.intro-editor-time')[0]?.textContent?.trim()).toBe('00:02');

      // Move left to timecode button and open input dialog, then close it
      await act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', keyCode: 37 }));
      });
      const startTimeBtn = container.querySelectorAll<HTMLButtonElement>('.intro-editor-time')[0];
      expect(focusedElement()).toBe(startTimeBtn);

      await act(() => {
        startTimeBtn!.click();
      });
      await flushRaf();
      expect(dialogStack.value.length).toBe(1);

      await act(() => {
        closeDialog();
      });
      await flushRaf();
      expect(dialogStack.value.length).toBe(0);
      expect(focusedElement()).toBe(startTimeBtn);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides buffering spinner when animations are disabled and shows it when enabled', async () => {
    const prevAnimations = settings.value.animations;
    try {
      settings.value = { ...settings.value, animations: false };
      player.value = {
        ...initialPlayerState,
        open: true,
        item: ITEM,
        status: 'buffering',
        controls: false,
      };
      await act(() => {
        render(h(PlayerLayer, {}), container);
      });
      expect(container.querySelector('.player-center .spinner')).toBeNull();

      await act(() => {
        settings.value = { ...settings.value, animations: true };
      });
      expect(container.querySelector('.player-center .spinner')).not.toBeNull();

      await act(() => {
        settings.value = { ...settings.value, animations: false };
        player.value = {
          ...player.value,
          streamInfo: { info: { title: 'Test Torrent', status: 'Buffering' } },
        };
      });
      expect(container.querySelector('.stream-stat .spinner')).toBeNull();

      await act(() => {
        settings.value = { ...settings.value, animations: true };
      });
      expect(container.querySelector('.stream-stat .spinner')).not.toBeNull();
    } finally {
      settings.value = { ...settings.value, animations: prevAnimations };
    }
  });
});
