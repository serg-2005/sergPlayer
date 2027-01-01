import { unzipSync } from 'fflate';
import type { SourceConfig } from './models';
import { t } from '../core/i18n';
import { stripUrlCredentials } from '../core/utils';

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

/* A playlist uploaded from the phone can arrive as a zip (a plain .m3u inside
 * often carries non-text names, and phones share archives). One entry is
 * enough: the format sniffer reads the text afterwards. */
const PLAYLIST_ENTRY_RE = /\.(m3u8?|txt|xml|fxml|json)$/i;
const MAX_UNPACKED_ENTRY = 8 * 1024 * 1024;

function isZipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** Text of the first playlist-like entry in a zip, or null when there is none.
 * Module archives (manifest.json + main.js) are NOT playlists: skip them so a
 * parser zip uploaded as a playlist fails with a clear error instead of being
 * parsed as a JSON "playlist". */
function playlistFromZip(bytes: Uint8Array): string | null {
  if (!isZipBytes(bytes)) return null;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) =>
        PLAYLIST_ENTRY_RE.test(file.name) &&
        file.name.indexOf('__MACOSX/') !== 0 &&
        file.name !== 'manifest.json' &&
        file.name !== 'package.json' &&
        file.originalSize <= MAX_UNPACKED_ENTRY,
    });
  } catch {
    return null;
  }
  const name = Object.keys(files)[0];
  if (!name) return null;
  return decodeBytes(files[name], null);
}

function decodePayload(bytes: Uint8Array, contentType: string | null): string {
  if (isZipBytes(bytes)) {
    const text = playlistFromZip(bytes);
    if (text === null) {
      throw new FetchError('format', t('data.fetchNoPlaylist'));
    }
    return text;
  }
  return decodeBytes(bytes, contentType);
}

export interface FetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  maxBytes?: number;
  signal?: AbortSignal;
  /** Deprecated: kept for module call compatibility; no device identity is sent. */
  identity?: boolean;
  /** Deprecated: kept for caller compatibility. */
  source?: SourceConfig;
}

export class FetchError extends Error {
  readonly kind: 'network' | 'http' | 'timeout' | 'tooLarge' | 'aborted' | 'format';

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
  if (options.signal?.aborted) throw new FetchError('aborted', t('data.fetchAborted'));
  const { timeoutMs = 20_000, headers: extraHeaders = {}, maxBytes = 24 * 1024 * 1024, signal } = options;
  const { cleanUrl, authHeader } = stripUrlCredentials(url);
  const targetUrl = cleanUrl;
  const hasAuthHeader = Object.keys(extraHeaders).some((key) => key.toLowerCase() === 'authorization');
  const headers = authHeader && !hasAuthHeader ? { ...extraHeaders, Authorization: authHeader } : extraHeaders;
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
      if (signal?.aborted) throw new FetchError('aborted', t('data.fetchAborted'));
      if (controller.signal.aborted) throw new FetchError('timeout', t('data.fetchTimeout'));
      throw new FetchError('network', error instanceof Error ? error.message : t('data.epgNetwork'));
    }
    if (!response.ok) {
      let detail = '';
      try {
        const ct = response.headers?.get?.('content-type') || '';
        if (ct.includes('json') && typeof response.text === 'function') {
          const rawErr = await response.text();
          const parsed = rawErr ? (JSON.parse(rawErr) as { error?: unknown }) : null;
          if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
            detail = `: ${parsed.error.trim().slice(0, 200)}`;
          }
        }
      } catch {
        /* keep status line only */
      }
      throw new FetchError('http', `HTTP ${response.status} ${response.statusText}${detail}`.trim());
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength && contentLength > maxBytes) throw new FetchError('tooLarge', t('data.fetchTooLarge'));

    const contentType = response.headers.get('content-type');
    if (!response.body) return decodePayload(new Uint8Array(await response.arrayBuffer()), contentType);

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
          throw new FetchError('tooLarge', t('data.fetchTooLarge'));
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
    return decodePayload(merged, contentType);
  } catch (error) {
    if (error instanceof FetchError) throw error;
    if (signal?.aborted) throw new FetchError('aborted', t('data.fetchAborted'));
    if (controller.signal.aborted) throw new FetchError('timeout', t('data.fetchTimeout'));
    throw new FetchError('network', error instanceof Error ? error.message : t('data.fetchUnknown'));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function describeFetchError(error: unknown): string {
  if (error instanceof FetchError) {
    switch (error.kind) {
      case 'timeout':
        return t('data.fetchTimeoutHint');
      case 'network':
        return t('data.fetchNetworkHint');
      case 'http':
        return error.message;
      case 'tooLarge':
        return t('data.fetchTooLarge');
      case 'aborted':
        return t('data.fetchAborted');
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : t('data.fetchUnknown');
}
