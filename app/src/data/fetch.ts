import type { SourceConfig } from './models';
import { applyIdentityToUrl, applyProxyTemplate } from '../core/identity';

const DEMO_FIXTURES = import.meta.glob('../demo/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** Bundled demo fixture for a URL, when the URL points at `demo/` on this origin. */
export function demoPayload(url: string): string | null {
  try {
    const resolved = new URL(url, window.location.href);
    if (resolved.origin !== window.location.origin && resolved.protocol !== 'file:') return null;
    const pathname = resolved.pathname;
    if (!/\/demo\//.test(pathname)) return null;
    const file = pathname.split('/').pop();
    if (!file) return null;
    for (const [path, payload] of Object.entries(DEMO_FIXTURES)) {
      if (path.endsWith(`/${file}`)) return payload;
    }
  } catch {
    /* not a URL */
  }
  return null;
}

function detectCharset(bytes: Uint8Array, contentType: string | null): string {
  // BOM wins over a lying HTTP header (common on legacy PHP portals).
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8';
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  const head = Array.from(bytes.slice(0, 1024), (byte) => String.fromCharCode(byte)).join('');
  const declared = head.match(/<\?xml[^>]+encoding=["']([^"']+)["']/i)?.[1];
  if (declared) return declared.toLowerCase();
  const meta = head.match(/<meta[^>]+charset=["']?([^"'\s/>]+)/i)?.[1];
  if (meta) return meta.toLowerCase();
  const fromHeader = contentType?.match(/charset=["']?([^;"'\s]+)/i)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  return 'utf-8';
}

function decodeBytes(bytes: Uint8Array, contentType: string | null): string {
  const charset = detectCharset(bytes, contentType);
  try {
    return new TextDecoder(charset, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

export interface FetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  maxBytes?: number;
  signal?: AbortSignal;
  /** Send MAC/User-Agent identity params and headers (default true). */
  identity?: boolean;
  /** Provider context: this source's identity/proxy override the globals. */
  source?: SourceConfig;
}

export class FetchError extends Error {
  readonly kind: 'network' | 'http' | 'timeout' | 'tooLarge' | 'aborted';

  constructor(kind: FetchError['kind'], message: string) {
    super(message);
    this.name = 'FetchError';
    this.kind = kind;
  }
}

/**
 * Fetch text with a timeout and a size guard. Kept tiny on purpose: webOS has
 * no service worker/proxy of its own, so error messages mention CORS hints.
 */
export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  if (options.signal?.aborted) throw new FetchError('aborted', 'Запрос отменён');
  const demo = demoPayload(url);
  if (demo != null) return demo;
  const { timeoutMs = 20_000, headers: extraHeaders = {}, maxBytes = 24 * 1024 * 1024, signal } = options;
  const useIdentity = options.identity !== false;
  const targetUrl = useIdentity ? applyProxyTemplate(applyIdentityToUrl(url, options.source), options.source) : url;
  const headers = extraHeaders;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    let response: Response;
    try {
      response = await fetch(targetUrl, {
        method: 'GET',
        headers,
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch (error) {
      if (signal?.aborted) throw new FetchError('aborted', 'Запрос отменён');
      if (controller.signal.aborted) throw new FetchError('timeout', 'Превышено время ожидания');
      throw new FetchError('network', error instanceof Error ? error.message : 'Сетевая ошибка');
    }
    if (!response.ok) throw new FetchError('http', `HTTP ${response.status} ${response.statusText}`.trim());

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength && contentLength > maxBytes) throw new FetchError('tooLarge', 'Файл слишком большой');

    const contentType = response.headers.get('content-type');
    if (!response.body) return decodeBytes(new Uint8Array(await response.arrayBuffer()), contentType);

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new FetchError('tooLarge', 'Файл слишком большой');
        }
        chunks.push(value);
      }
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return decodeBytes(merged, contentType);
  } catch (error) {
    if (error instanceof FetchError) throw error;
    if (signal?.aborted) throw new FetchError('aborted', 'Запрос отменён');
    if (controller.signal.aborted) throw new FetchError('timeout', 'Превышено время ожидания');
    throw new FetchError('network', error instanceof Error ? error.message : 'Неизвестная ошибка');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function describeFetchError(error: unknown): string {
  if (error instanceof FetchError) {
    switch (error.kind) {
      case 'timeout':
        return 'Сервер не ответил вовремя';
      case 'network':
        return 'Не удалось соединиться (проверьте адрес или CORS)';
      case 'http':
        return error.message;
      case 'tooLarge':
        return 'Файл слишком большой';
      case 'aborted':
        return 'Запрос отменён';
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : 'Неизвестная ошибка';
}
