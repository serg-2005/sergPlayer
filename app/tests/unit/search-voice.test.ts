import { render, h } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSearchHistory, searchHistory } from '../../src/store/search';
import { SearchScreen } from '../../src/ui/screens/Search';

vi.mock('../../src/data/search-service', () => ({
  searchStreaming: vi.fn(() => Promise.resolve([])),
}));

interface MockRecInstance {
  lang: string;
  continuous?: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: Array<{ 0: { transcript: string }; length: number; isFinal?: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

describe('SearchScreen voice recognition history handling', () => {
  let container: HTMLDivElement;
  let lastRec: MockRecInstance | null = null;

  beforeEach(() => {
    clearSearchHistory();
    lastRec = null;
    class MockSpeechRecognition implements MockRecInstance {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: MockRecInstance['onresult'] = null;
      onerror: MockRecInstance['onerror'] = null;
      onend: MockRecInstance['onend'] = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        lastRec = this;
      }
    }
    (window as unknown as { webkitSpeechRecognition?: typeof MockSpeechRecognition }).webkitSpeechRecognition =
      MockSpeechRecognition;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    render(null, container);
    container.remove();
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    vi.useRealTimers();
    clearSearchHistory();
  });

  it('commits only the final spoken phrase to searchHistory instead of intermediate hypotheses', async () => {
    await act(() => {
      render(h(SearchScreen, { initialQuery: undefined }), container);
    });

    const micBtn = container.querySelector<HTMLButtonElement>('.search-icon-btn');
    expect(micBtn).toBeTruthy();

    await act(() => {
      micBtn!.click();
    });
    expect(lastRec).toBeTruthy();
    expect(lastRec!.start).toHaveBeenCalledTimes(1);

    const emit = async (phrase: string, isFinal = false): Promise<void> => {
      await act(() => {
        lastRec!.onresult?.({
          results: [{ 0: { transcript: phrase }, length: 1, isFinal }],
        });
      });
    };

    await emit('Как');
    await emit('Крайсс');
    await emit('Красный');
    await emit('Красная Поляна', true);

    expect(searchHistory.value).toEqual([]);

    await act(() => {
      lastRec!.onend?.();
    });

    expect(searchHistory.value).toEqual(['Красная Поляна']);
  });

  it('commits final phrase via settle timer when webOS never sends isFinal or onend', async () => {
    vi.useFakeTimers();
    await act(() => {
      render(h(SearchScreen, { initialQuery: undefined }), container);
    });

    const micBtn = container.querySelector<HTMLButtonElement>('.search-icon-btn');
    await act(() => {
      micBtn!.click();
    });

    const emit = async (phrase: string): Promise<void> => {
      await act(() => {
        lastRec!.onresult?.({
          results: [{ 0: { transcript: phrase }, length: 1, isFinal: false }],
        });
      });
    };

    await emit('Дар');
    await act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(searchHistory.value).toEqual([]);

    await emit('Дар Небес');
    await act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(searchHistory.value).toEqual([]);

    await act(() => {
      vi.advanceTimersByTime(10);
    });
    expect(lastRec!.stop).toHaveBeenCalledTimes(1);
    expect(searchHistory.value).toEqual(['Дар Небес']);
  });
});
