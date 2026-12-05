/**
 * Manual source refresh (Sources screen, Menu → «Обновить» and the green
 * remote key) must be honest: the catalog page cache is dropped and a failed
 * reload reports an error instead of «Источник обновлён».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/settings';
import { installInput } from '../../src/core/input';
import { focusElement } from '../../src/core/focus';
import { clearPortalCache, loadPortalPage } from '../../src/data/portal-service';
import { SourcesScreen } from '../../src/ui/screens/Sources';
import { addSource, sources } from '../../src/store/sources';
import { forgetSourceRuntime, runtimes } from '../../src/store/data';
import { toasts } from '../../src/store/ui';

const M3U = '#EXTM3U\n#EXTINF:-1,One\nhttp://cdn/one.m3u8';

function textResponse(body: string): Response {
  const bytes = new TextEncoder().encode(body);
  return {
    ok: true,
    status: 200,
    statusText: '',
    headers: { get: () => null },
    body: null,
    arrayBuffer: async () => bytes.buffer.slice(0),
    text: async () => body,
  } as unknown as Response;
}

function greenKey(): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true });
  Object.defineProperty(event, 'keyCode', { value: 404 });
  return event;
}

describe('Sources screen refresh', () => {
  let container: HTMLDivElement;
  let stopInput: () => void;
  let fail = false;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    localStorage.clear();
    saveSettings({ ...DEFAULT_SETTINGS });
    sources.value = [];
    toasts.value = [];
    forgetSourceRuntime('src-refresh');
    clearPortalCache();
    fail = false;
    fetchMock = vi.fn(async (_url: string) => {
      if (fail) throw new Error('offline');
      return textResponse(M3U);
    });
    vi.stubGlobal('fetch', fetchMock);
    stopInput = installInput();
    container = document.createElement('div');
    document.body.append(container);
    addSource({ id: 'src-refresh', name: 'Refresh', type: 'm3u', url: 'http://host/list.m3u' });
    await act(async () => {
      render(h(SourcesScreen, {}), container);
    });
    // The screen loads the playlist on mount; wait for the cached copy.
    await vi.waitFor(() => expect(runtimes.value['src-refresh']?.state).toBe('ready'));
  });

  afterEach(async () => {
    await act(() => render(null, container));
    container.remove();
    stopInput();
    vi.unstubAllGlobals();
    clearPortalCache();
  });

  it('reports a failed refresh over the saved list and drops page cache', async () => {
    const pageCalls = (): number =>
      fetchMock.mock.calls.filter((call) => String(call[0]).includes('catalog.fxml')).length;

    await loadPortalPage('http://host/catalog.fxml');
    expect(pageCalls()).toBe(1);

    fail = true;
    const card = container.querySelector<HTMLElement>('[data-source-id="src-refresh"] .source-open');
    focusElement(card);
    window.dispatchEvent(greenKey());

    await vi.waitFor(() =>
      expect(toasts.value.some((entry) => entry.text.startsWith('Показан сохранённый список'))).toBe(true),
    );
    expect(toasts.value.some((entry) => entry.text === 'Источник обновлён')).toBe(false);
    // The refresh failed, but the old list stays available.
    expect(runtimes.value['src-refresh']?.playlist?.items).toHaveLength(1);

    fail = false;
    await loadPortalPage('http://host/catalog.fxml');
    expect(pageCalls()).toBe(2);
  });
});
