import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { focusedElement } from '../../src/core/focus';
import { installInput } from '../../src/core/input';
import { closeDialog, dialogStack, openDialog } from '../../src/store/ui';
import { DialogLayer } from '../../src/ui/components/Dialogs';

describe('QrDialogView', () => {
  let container: HTMLDivElement;
  let stopInput: () => void;

  beforeEach(() => {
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
    vi.restoreAllMocks();
  });

  it('renders confirmation code, QR SVG, URL, and focuses the close button', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 120,
      bottom: 40,
      width: 120,
      height: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);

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

    openDialog({
      kind: 'qr',
      title: 'Подключение Seedpipe',
      code: '42',
      codeLabel: 'Число-подтверждение',
      text: 'Откройте Seedpipe (192.168.1.98:7373/ui)',
      url: 'http://192.168.1.98:7373/ui',
      qrUrl: 'http://192.168.1.98:7373/ui',
      statusText: 'Ожидание подтверждения доступа…',
      cancelLabel: 'Отмена',
    });

    await act(() => {
      render(h(DialogLayer, {}), container);
    });
    await flushRaf();

    const pin = container.querySelector('.qr-dialog-pin');
    expect(pin?.textContent).toBe('42');
    const qrSvg = container.querySelector('.phone-qr svg');
    expect(qrSvg).not.toBeNull();
    const urlEl = container.querySelector('.phone-add-url');
    expect(urlEl?.textContent).toBe('http://192.168.1.98:7373/ui');
    const cancelBtn = container.querySelector<HTMLButtonElement>('.dialog-foot .btn');
    expect(cancelBtn).not.toBeNull();
    expect(focusedElement()).toBe(cancelBtn);
  });
});
