import { Gunzip } from 'fflate';
import type { EpgChannel, EpgData, EpgProgramme } from './models';
import { cleanLabel } from '../core/utils';
import { t } from '../core/i18n';
import { parseXmltv } from './parsers/xmltv';

const HOUR = 3600_000;

/** Programmes are kept only for this span around "now"; the rest of a public
 *  guide (14 days, 458 MB of XML) would not fit a TV. */
export function defaultEpgWindow(now = Date.now()): { start: number; end: number } {
  return { start: now - 6 * HOUR, end: now + 30 * HOUR };
}

function codePoint(value: number): string {
  if (!Number.isFinite(value) || value < 0 || value > 0x10ffff) return '';
  try {
    return String.fromCodePoint(value);
  } catch {
    return '';
  }
}

/** Resolves the handful of XML entities XMLTV feeds actually use. */
export function decodeXmlText(value: string): string {
  if (value.indexOf('<![CDATA[') >= 0) {
    // Sections are taken literally; a section cut short by the description
    // limit only loses its opening marker.
    value = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<!\[CDATA\[/g, '');
  }
  const plain = value.indexOf('&') < 0 ? value : value
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => codePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, dec: string) => codePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
  return cleanLabel(plain);
}

const LT = 0x3c;
const GT = 0x3e;
const QUOTE = 0x22;
const SLASH = 0x2f;

/** True when `bytes` holds the ASCII `text` at `at`. */
function matches(bytes: Uint8Array, at: number, text: string): boolean {
  const end = at + text.length;
  if (end > bytes.length) return false;
  for (let i = at; i < end; i++) if (bytes[i] !== text.charCodeAt(i - at)) return false;
  return true;
}

/** Index of the first ASCII `needle` inside bytes[from, to), or -1. */
function findBytes(bytes: Uint8Array, needle: string, from: number, to = bytes.length): number {
  const last = to - needle.length;
  const first = needle.charCodeAt(0);
  for (let at = bytes.indexOf(first, from); at >= 0 && at <= last; at = bytes.indexOf(first, at + 1)) {
    let i = 1;
    while (i < needle.length && bytes[at + i] === needle.charCodeAt(i)) i++;
    if (i === needle.length) return at;
  }
  return -1;
}

function append(tail: Uint8Array, chunk: Uint8Array): Uint8Array {
  if (!tail.length) return chunk;
  const merged = new Uint8Array(tail.length + chunk.length);
  merged.set(tail);
  merged.set(chunk, tail.length);
  return merged;
}

function clip(value: string, limit: number): string {
  if (value.length <= limit) return value;
  const cut = value.slice(0, limit);
  // Do not split a surrogate pair.
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/**
 * Incremental XMLTV reader working on raw bytes. Complete `<channel>` and
 * `<programme>` elements are consumed as they arrive, and only the few fields
 * that are kept get decoded into strings. Cutting strings out of a text buffer
 * instead would pin every 150 KB buffer that still holds one kept programme.
 */
export class XmltvStream {
  private buffer = new Uint8Array(0);
  private readonly channelIds = new Map<string, string>();
  readonly channels: EpgChannel[] = [];
  readonly programmes: EpgProgramme[] = [];

  constructor(
    private readonly decoder: TextDecoder,
    private readonly from: number,
    private readonly to: number,
    private readonly maxDescription = 240,
  ) {}

  push(chunk: Uint8Array): void {
    const buffer = append(this.buffer, chunk);
    let cursor = 0;
    for (;;) {
      const next = this.nextElement(buffer, cursor);
      if (!next) break;
      const name = next.programme ? 'programme' : 'channel';
      const end = findBytes(buffer, `</${name}>`, next.at);
      if (end < 0) break;
      const element = buffer.subarray(next.at, end);
      if (next.programme) this.readProgramme(element);
      else this.readChannel(element);
      cursor = end + name.length + 3;
    }
    // Keep only the unfinished tail; a guide programme can span many chunks.
    const tail = buffer.slice(cursor);
    if (tail.length > 4_000_000) throw new Error('XMLTV element is too large');
    this.buffer = tail;
  }

  finish(): EpgData {
    this.buffer = new Uint8Array(0);
    return { channels: this.channels, programmes: this.programmes, fetchedAt: Date.now() };
  }

  private nextElement(bytes: Uint8Array, from: number): { programme: boolean; at: number } | null {
    for (let at = bytes.indexOf(LT, from); at >= 0; at = bytes.indexOf(LT, at + 1)) {
      if (matches(bytes, at, '<programme')) return { programme: true, at };
      if (matches(bytes, at, '<channel')) {
        const after = bytes[at + 8];
        // `<channels…` is some other element; a name ends at a space or `>`.
        if (after === GT || after === SLASH || after === 32 || after === 9 || after === 10 || after === 13) {
          return { programme: false, at };
        }
      }
    }
    return null;
  }

  private attribute(element: Uint8Array, headEnd: number, name: string): string {
    const at = findBytes(element, ` ${name}="`, 0, headEnd);
    if (at < 0) return '';
    const from = at + name.length + 3;
    const end = element.indexOf(QUOTE, from);
    if (end < 0 || end > headEnd) return '';
    return this.decoder.decode(element.subarray(from, end));
  }

  /** `20261115232400 +0300` → epoch millis; accepts a bare date too. */
  private timestamp(element: Uint8Array, headEnd: number, name: string): number | null {
    const at = findBytes(element, ` ${name}="`, 0, headEnd);
    if (at < 0) return null;
    const p = at + name.length + 3;
    const quote = element.indexOf(QUOTE, p);
    if (quote < 0 || quote > headEnd) return null;
    const digit = (offset: number): number => {
      if (p + offset >= quote) return NaN;
      const value = element[p + offset] - 48;
      return value < 0 || value > 9 ? NaN : value;
    };
    const pair = (offset: number): number => digit(offset) * 10 + digit(offset + 1);
    const year = pair(0) * 100 + pair(2);
    const month = pair(4);
    const day = pair(6);
    const hasTime = quote - p >= 14;
    const hour = hasTime ? pair(8) : 0;
    const minute = hasTime ? pair(10) : 0;
    const second = hasTime ? pair(12) : 0;
    if (
      Number.isNaN(year) ||
      month < 1 || month > 12 || day < 1 || day > 31 ||
      hour > 23 || minute > 59 || second > 59
    ) {
      return null;
    }
    const base = Date.UTC(year, month - 1, day, hour, minute, second);
    const sign = element[p + 15];
    if (!hasTime || (sign !== 43 && sign !== 45)) return base;
    const offsetHours = pair(16);
    const offsetMinutes = pair(18);
    if (offsetHours > 23 || offsetMinutes > 59) return base;
    const offset = (offsetHours * 60 + offsetMinutes) * 60_000;
    return sign === 45 ? base + offset : base - offset;
  }

  private tagBody(element: Uint8Array, from: number, name: string, maxChars = 0): string {
    const open = findBytes(element, `<${name}`, from);
    if (open < 0) return '';
    const after = open + 1 + name.length;
    const next = element[after];
    if (next !== GT && next !== SLASH && next !== 32 && next !== 9 && next !== 10 && next !== 13) return '';
    const gt = element.indexOf(GT, after);
    if (gt < 0 || element[gt - 1] === SLASH) return '';
    const close = findBytes(element, `</${name}>`, gt);
    if (close < 0) return '';
    let end = close;
    if (maxChars && close - gt - 1 > maxChars * 4) {
      end = gt + 1 + maxChars * 4;
      // A UTF-8 continuation byte (10xxxxxx) never starts a character.
      while (end > gt + 1 && (element[end] & 0xc0) === 0x80) end--;
    }
    return this.decoder.decode(element.subarray(gt + 1, end));
  }

  private readChannel(element: Uint8Array): void {
    const headEnd = element.indexOf(GT);
    if (headEnd < 0) return;
    const id = this.attribute(element, headEnd, 'id');
    if (!id) return;
    const names: string[] = [];
    let cursor = headEnd + 1;
    for (;;) {
      const open = findBytes(element, '<display-name', cursor);
      if (open < 0) break;
      const gt = element.indexOf(GT, open);
      if (gt < 0) break;
      if (element[gt - 1] === SLASH) {
        cursor = gt + 1;
        continue;
      }
      const close = findBytes(element, '</display-name>', gt);
      if (close < 0) break;
      const name = decodeXmlText(this.decoder.decode(element.subarray(gt + 1, close)));
      if (name) names.push(name);
      cursor = close + 14;
    }
    let icon: string | undefined;
    const iconOpen = findBytes(element, '<icon', headEnd);
    if (iconOpen >= 0) {
      const gt = element.indexOf(GT, iconOpen);
      if (gt >= 0) icon = this.attribute(element.subarray(iconOpen, gt + 1), gt - iconOpen, 'src') || undefined;
    }
    this.channels.push({ id, names, icon });
  }

  private readProgramme(element: Uint8Array): void {
    const headEnd = element.indexOf(GT);
    if (headEnd < 0) return;
    const start = this.timestamp(element, headEnd, 'start');
    const stop = this.timestamp(element, headEnd, 'stop');
    if (start == null || stop == null || stop <= start) return;
    // Cheap reject first: most of a two-week guide is outside the window.
    if (stop < this.from || start > this.to) return;
    const rawId = this.attribute(element, headEnd, 'channel');
    if (!rawId) return;
    let channelId = this.channelIds.get(rawId);
    if (channelId === undefined) {
      channelId = rawId;
      this.channelIds.set(rawId, channelId);
    }
    const description = this.tagBody(element, headEnd + 1, 'desc', this.maxDescription);
    this.programmes.push({
      channelId,
      title: decodeXmlText(this.tagBody(element, headEnd + 1, 'title')) || t('data.xmltv.untitled'),
      description: description ? clip(decodeXmlText(description), this.maxDescription) : undefined,
      start,
      stop,
    });
  }
}

export class EpgLoadError extends Error {
  constructor(readonly kind: 'http' | 'network' | 'timeout' | 'tooLarge' | 'aborted', message: string) {
    super(message);
    this.name = 'EpgLoadError';
  }
}

export interface EpgLoadOptions {
  window: { start: number; end: number };
  /** Abort when no bytes arrive for this long (a 50 MB guide takes minutes on Wi-Fi). */
  idleMs?: number;
  /** Limit for the inflated payload. */
  maxBytes?: number;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}

/** Input bytes handled before the thread is handed back to the UI. */
const SLICE = 32 * 1024;
const TURN = 160 * 1024;

const pause = (): Promise<void> =>
  new Promise((resolve) => {
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number })
      .requestIdleCallback;
    if (typeof idle === 'function') idle(() => resolve(), { timeout: 120 });
    else setTimeout(resolve, 0);
  });

function loadError(error: unknown, controller: AbortController, signal?: AbortSignal): EpgLoadError {
  if (signal?.aborted) return new EpgLoadError('aborted', t('data.epgAborted'));
  if (controller.signal.aborted) return new EpgLoadError('timeout', t('data.epgTimeout'));
  return new EpgLoadError('network', error instanceof Error ? error.message : t('data.epgNetwork'));
}

/**
 * Downloads and parses an XMLTV file as a stream. gzip archives (the common
 * way to ship a full guide) are inflated on the fly with fflate.
 */
export async function loadEpgStream(url: string, options: EpgLoadOptions): Promise<EpgData> {
  const {
    window: bounds,
    idleMs = 30_000,
    maxBytes = 900 * 1024 * 1024,
    signal,
    onProgress,
  } = options;
  const controller = new AbortController();
  let idle: ReturnType<typeof setTimeout> | undefined;
  const touch = (): void => {
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => controller.abort(), idleMs);
  };
  const onAbort = (): void => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    touch();
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch (error) {
      throw loadError(error, controller, signal);
    }
    if (!response.ok) {
      throw new EpgLoadError('http', `HTTP ${response.status} ${response.statusText}`.trim());
    }

    const total = Number(response.headers.get('content-length') || 0);
    const declared = (response.headers.get('content-type') || '').match(/charset=["']?([^;"'\s]+)/i)?.[1];
    const decoder = new TextDecoder(declared || 'utf-8', { fatal: false });
    const parser = new XmltvStream(decoder, bounds.start, bounds.end);
    // Holder object: the inflater appears in `receive`, and TypeScript must not
    // narrow it back to `null` between the callback and the final flush.
    const state: { inflate: Gunzip | null; wide: { bytes: Uint8Array[]; little: boolean } | null } = {
      inflate: null,
      wide: null,
    };
    let sniffed = false;
    let loaded = 0;
    let inflated = 0;

    const consume = (chunk: Uint8Array): void => {
      if (!chunk.length) return;
      inflated += chunk.length;
      if (inflated > maxBytes) throw new EpgLoadError('tooLarge', t('data.epgTooLarge'));
      if (state.wide) {
        state.wide.bytes.push(chunk.slice());
        return;
      }
      parser.push(chunk);
    };

    const process = (part: Uint8Array): void => {
      if (!sniffed) {
        sniffed = true;
        if (part[0] === 0x1f && part[1] === 0x8b) {
          state.inflate = new Gunzip((slice) => consume(slice));
        } else if ((part[0] === 0xff && part[1] === 0xfe) || (part[0] === 0xfe && part[1] === 0xff)) {
          // UTF-16 feeds are rare and small: keep the bytes and parse as text.
          state.wide = { bytes: [], little: part[0] === 0xff };
        }
      }
      if (state.inflate) state.inflate.push(part);
      else consume(part);
    };

    // A fast server hands over megabytes in one read. Work through the input
    // in small slices and give the thread back between turns, so the UI keeps
    // responding while the guide is processed.
    const reader = response.body ? response.body.getReader() : null;
    // Older engines do not fail a pending read when the request is aborted;
    // cancel the stream ourselves so the idle timeout always takes effect.
    const cancel = (): void => {
      void reader?.cancel().catch(() => undefined);
    };
    controller.signal.addEventListener('abort', cancel, { once: true });

    try {
      let pending = new Uint8Array(0);
      let offset = 0;
      let sincePause = 0;
      let finished = false;
      while (!finished) {
        if (offset >= pending.length) {
          touch();
          if (reader) {
            const next = await reader.read();
            if (next.done) {
              if (controller.signal.aborted) throw loadError(new Error('aborted'), controller, signal);
              break;
            }
            pending = next.value;
          } else {
            pending = new Uint8Array(await response.arrayBuffer());
            finished = true;
          }
          offset = 0;
          touch();
        }
        for (;;) {
          if (offset >= pending.length) break;
          const end = Math.min(offset + SLICE, pending.length);
          process(pending.subarray(offset, end));
          loaded += end - offset;
          sincePause += end - offset;
          offset = end;
          if (sincePause >= TURN) {
            sincePause = 0;
            onProgress?.(loaded, total);
            await pause();
            touch();
          }
        }
        onProgress?.(loaded, total);
      }
      if (state.inflate) state.inflate.push(new Uint8Array(0), true);
      onProgress?.(total || loaded, total || loaded);
      if (state.wide) {
        const whole = state.wide.bytes.reduce(append, new Uint8Array(0));
        const text = new TextDecoder(state.wide.little ? 'utf-16le' : 'utf-16be', { fatal: false }).decode(whole);
        return parseXmltv(text, Date.now(), bounds).data;
      }
      return parser.finish();
    } catch (error) {
      if (error instanceof EpgLoadError) throw error;
      throw loadError(error, controller, signal);
    } finally {
      controller.signal.removeEventListener('abort', cancel);
    }
  } finally {
    if (idle) clearTimeout(idle);
    signal?.removeEventListener('abort', onAbort);
  }
}
