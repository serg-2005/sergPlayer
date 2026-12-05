import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/core/settings';
import { describeFetchError, fetchText, FetchError } from '../../src/data/fetch';

beforeEach(() => {
  localStorage.clear();
  saveSettings({ ...DEFAULT_SETTINGS, sendIdentity: false });
});

function textResponse(
  body: string,
  options: { status?: number; statusText?: string; headers?: Record<string, string> } = {},
): Response {
  const headers = options.headers ?? {};
  const bytes = new TextEncoder().encode(body);
  return {
    ok: (options.status ?? 200) < 400,
    status: options.status ?? 200,
    statusText: options.statusText ?? '',
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    body: null,
    arrayBuffer: async () => bytes.buffer.slice(0),
    text: async () => body,
  } as unknown as Response;
}

function bytesResponse(bytes: number[], headers: Record<string, string> = {}): Response {
  const buffer = new Uint8Array(bytes).buffer;
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    body: null,
    arrayBuffer: async () => buffer,
    text: async () => '',
  } as unknown as Response;
}

function streamResponse(chunks: string[], headers: Record<string, string> = {}): { response: Response; cancelled: () => boolean } {
  const bytes = chunks.map((chunk) => new TextEncoder().encode(chunk));
  let index = 0;
  let cancelled = false;
  const response = {
    ok: true,
    status: 200,
    statusText: 'OK',
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    body: {
      getReader: () => ({
        read: async () =>
          index < bytes.length ? { done: false, value: bytes[index++] } : { done: true, value: undefined },
        cancel: async () => {
          cancelled = true;
        },
      }),
    },
  } as unknown as Response;
  return { response, cancelled: () => cancelled };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchText', () => {
  it('serves bundled demo fixtures for the current origin without hitting the network', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const demoUrl = new URL('demo/demo.m3u', window.location.href).href;
    const text = await fetchText(demoUrl);
    expect(text).toContain('#EXTM3U');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not substitute fixtures for demo paths on a foreign origin', async () => {
    const fetchMock = vi.fn(async () => textResponse('#EXTM3U\nremote'));
    vi.stubGlobal('fetch', fetchMock);

    const text = await fetchText('http://other.example/demo/demo.m3u');
    expect(text).toBe('#EXTM3U\nremote');
    expect(fetchMock).toHaveBeenCalledWith('http://other.example/demo/demo.m3u', expect.anything());
  });

  it('reads a plain text response and forwards request options', async () => {
    const fetchMock = vi.fn(async () => textResponse('#EXTM3U\n'));
    vi.stubGlobal('fetch', fetchMock);

    const text = await fetchText('http://host/list.m3u', {
      headers: { 'User-Agent': 'UA' },
      timeoutMs: 5000,
    });
    expect(text).toBe('#EXTM3U\n');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://host/list.m3u',
      expect.objectContaining({
        method: 'GET',
        headers: { 'User-Agent': 'UA' },
        credentials: 'omit',
        cache: 'no-store',
      }),
    );
  });

  it('decodes a streamed UTF-8 body split across chunks', async () => {
    const { response } = streamResponse(['Привет, ', 'мир']);
    vi.stubGlobal('fetch', vi.fn(async () => response));

    await expect(fetchText('http://host/list.m3u')).resolves.toBe('Привет, мир');
  });

  it('decodes a legacy charset announced in content-type', async () => {
    // "Привет" in windows-1251.
    const bytes = [0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => bytesResponse(bytes, { 'content-type': 'text/xml; charset=windows-1251' })),
    );

    await expect(fetchText('http://host/epg.xml')).resolves.toBe('Привет');
  });

  it('detects UTF-16LE from the BOM when no charset is declared', async () => {
    const bytes = [0xff, 0xfe, 0x1f, 0x04, 0x40, 0x04, 0x38, 0x04, 0x32, 0x04, 0x35, 0x04, 0x42, 0x04]; // "Привет"
    vi.stubGlobal('fetch', vi.fn(async () => bytesResponse(bytes)));

    await expect(fetchText('http://host/e.xml')).resolves.toBe('Привет');
  });

  it('maps non-2xx responses to FetchError kind=http', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => textResponse('', { status: 404, statusText: 'Not Found' })));

    await expect(fetchText('http://host/missing.m3u')).rejects.toMatchObject({
      name: 'FetchError',
      kind: 'http',
      message: 'HTTP 404 Not Found',
    });
  });

  it('maps rejected fetch calls to FetchError kind=network', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );

    await expect(fetchText('http://host/list.m3u')).rejects.toMatchObject({
      kind: 'network',
      message: 'Failed to fetch',
    });
  });

  it('aborts a hung request after the timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          }),
      ),
    );

    const promise = fetchText('http://host/slow.m3u', { timeoutMs: 1000 });
    const assertion = expect(promise).rejects.toMatchObject({
      kind: 'timeout',
      message: 'Превышено время ожидания',
    });
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('rejects a response whose content-length exceeds maxBytes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => textResponse('x', { headers: { 'content-length': '5000' } })),
    );

    await expect(fetchText('http://host/big.m3u', { maxBytes: 100 })).rejects.toMatchObject({
      kind: 'tooLarge',
    });
  });

  it('stops a streamed body that grows past maxBytes and cancels the reader', async () => {
    const { response, cancelled } = streamResponse(['12345', '67890']);
    vi.stubGlobal('fetch', vi.fn(async () => response));

    await expect(fetchText('http://host/big.m3u', { maxBytes: 6 })).rejects.toMatchObject({
      kind: 'tooLarge',
    });
    expect(cancelled()).toBe(true);
  });

  it('exposes a FetchError instance for callers', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => textResponse('', { status: 500, statusText: 'Oops' })));
    await expect(fetchText('http://host/x')).rejects.toBeInstanceOf(FetchError);
  });

  it('honours a signal that was aborted before the call', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => textResponse('#EXTM3U')));
    const controller = new AbortController();
    controller.abort();
    await expect(fetchText('http://host/list.m3u', { signal: controller.signal })).rejects.toThrow();
  });
});

describe('describeFetchError', () => {
  it('translates known failure kinds', () => {
    expect(describeFetchError(new FetchError('timeout', 'x'))).toBe('Сервер не ответил вовремя');
    expect(describeFetchError(new FetchError('network', 'x'))).toBe(
      'Не удалось соединиться (проверьте адрес или CORS)',
    );
    expect(describeFetchError(new FetchError('http', 'HTTP 404 Not Found'))).toBe('HTTP 404 Not Found');
    expect(describeFetchError(new FetchError('tooLarge', 'x'))).toBe('Файл слишком большой');
  });

  it('falls back to the error message for unknown values', () => {
    expect(describeFetchError(new Error('boom'))).toBe('boom');
    expect(describeFetchError('str')).toBe('Неизвестная ошибка');
  });
});
