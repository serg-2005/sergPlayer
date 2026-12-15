import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installInput, pushKeyHandler } from '../../src/core/input';
import { focusElement } from '../../src/core/focus';

function enterKey(type: 'keydown' | 'keyup', repeat = false): KeyboardEvent {
  const event = new KeyboardEvent(type, { key: 'Enter', bubbles: true, cancelable: true, repeat });
  Object.defineProperty(event, 'keyCode', { value: 13 });
  return event;
}

describe('long-press OK input handling', () => {
  let cleanup: (() => void) | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    cleanup = installInput();
  });

  afterEach(() => {
    cleanup?.();
    cleanup = null;
    vi.useRealTimers();
  });

  it('triggers click on short OK press and long-ok when held on [data-longpress-ok]', () => {
    const scope = document.createElement('div');
    scope.setAttribute('data-nav-scope', 'content');
    const btn = document.createElement('button');
    btn.setAttribute('data-focusable', '');
    btn.setAttribute('data-longpress-ok', '');
    const clicked = vi.fn();
    btn.addEventListener('click', clicked);
    scope.appendChild(btn);
    document.body.appendChild(scope);
    focusElement(btn);

    const commands: string[] = [];
    const remove = pushKeyHandler((cmd) => {
      if (cmd === 'long-ok') {
        commands.push(cmd);
        return true;
      }
      return false;
    });

    // Short press: keydown + keyup before 550ms triggers click, not long-ok.
    window.dispatchEvent(enterKey('keydown'));
    vi.advanceTimersByTime(200);
    window.dispatchEvent(enterKey('keyup'));
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(commands).toEqual([]);

    // Long press (with auto-repeat): fires long-ok at 550ms and suppresses click on keyup.
    window.dispatchEvent(enterKey('keydown'));
    vi.advanceTimersByTime(300);
    window.dispatchEvent(enterKey('keydown', true));
    vi.advanceTimersByTime(250);
    expect(commands).toEqual(['long-ok']);
    window.dispatchEvent(enterKey('keyup'));
    expect(clicked).toHaveBeenCalledTimes(1);

    remove();
  });

  it('keeps immediate keydown click for regular buttons without [data-longpress-ok]', () => {
    const scope = document.createElement('div');
    scope.setAttribute('data-nav-scope', 'content');
    const btn = document.createElement('button');
    btn.setAttribute('data-focusable', '');
    const clicked = vi.fn();
    btn.addEventListener('click', clicked);
    scope.appendChild(btn);
    document.body.appendChild(scope);
    focusElement(btn);

    window.dispatchEvent(enterKey('keydown'));
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
