/**
 * External subtitle loader & parser (SRT, WebVTT, ASS/SSA) with automatic
 * UTF-8 / Windows-1251 charset detection for tracker releases.
 */

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

/** Decodes raw subtitle bytes: tries strict UTF-8 first, then Windows-1251. */
export function decodeSubtitleBytes(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    try {
      return new TextDecoder('utf-8').decode(bytes.subarray(3));
    } catch {
      /* fall through */
    }
  }
  if (bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))) {
    try {
      const enc = bytes[0] === 0xff ? 'utf-16le' : 'utf-16be';
      return new TextDecoder(enc).decode(bytes.subarray(2));
    } catch {
      /* fall through */
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1251').decode(bytes);
    } catch {
      try {
        return new TextDecoder('utf-8').decode(bytes);
      } catch {
        let out = '';
        for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
        return out;
      }
    }
  }
}

export function cleanCueText(raw: string): string {
  return raw
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/\{[^}]*\}/g, '')
    .replace(/<\/?(?:b|i|u|s|font|c|v|ruby|rt|lang)[^>]*>/gi, '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function parseTimestamp(raw: string): number {
  const m = /(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/.exec(raw.trim());
  if (!m) return -1;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  const fracStr = m[4];
  const ms = fracStr.length === 2 ? Number(fracStr) * 10 : fracStr.length === 1 ? Number(fracStr) * 100 : Number(fracStr);
  return h * 3600 + min * 60 + sec + ms / 1000;
}

function parseSrtOrVtt(text: string): SubtitleCue[] {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    let timeIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('-->')) {
        timeIdx = i;
        break;
      }
    }
    if (timeIdx < 0) continue;
    const parts = lines[timeIdx].split('-->');
    if (parts.length < 2) continue;
    const start = parseTimestamp(parts[0]);
    const end = parseTimestamp(parts[1].split(/\s+/)[0]);
    if (start < 0 || end <= start) continue;
    const body = cleanCueText(lines.slice(timeIdx + 1).join('\n'));
    if (!body) continue;
    cues.push({ start, end, text: body });
  }
  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues;
}

function parseAss(text: string): SubtitleCue[] {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const cues: SubtitleCue[] = [];
  let inEvents = false;
  let startCol = 1;
  let endCol = 2;
  let textCol = 9;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    if (/^\[Events\]$/i.test(line)) {
      inEvents = true;
      continue;
    }
    if (/^\[.+\]$/.test(line)) {
      inEvents = false;
      continue;
    }
    if (!inEvents) continue;
    if (/^Format:/i.test(line)) {
      const cols = line.slice(7).split(',').map((c) => c.trim().toLowerCase());
      const si = cols.indexOf('start');
      const ei = cols.indexOf('end');
      const ti = cols.indexOf('text');
      if (si >= 0) startCol = si;
      if (ei >= 0) endCol = ei;
      if (ti >= 0) textCol = ti;
      continue;
    }
    if (!/^Dialogue:/i.test(line)) continue;
    const payload = line.slice(9).trim();
    const fields: string[] = [];
    let rest = payload;
    for (let i = 0; i < textCol; i++) {
      const comma = rest.indexOf(',');
      if (comma < 0) break;
      fields.push(rest.slice(0, comma).trim());
      rest = rest.slice(comma + 1);
    }
    fields.push(rest);
    if (fields.length <= Math.max(startCol, endCol, textCol)) continue;
    const start = parseTimestamp(fields[startCol]);
    const end = parseTimestamp(fields[endCol]);
    if (start < 0 || end <= start) continue;
    const body = cleanCueText(fields[textCol]);
    if (!body) continue;
    cues.push({ start, end, text: body });
  }
  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues;
}

/** Parses SRT, VTT or ASS/SSA subtitle text into sorted cues. */
export function parseSubtitles(text: string, format?: 'srt' | 'vtt' | 'ass'): SubtitleCue[] {
  const trimmed = text.replace(/^\uFEFF/, '').trimStart();
  if (format === 'ass' || /^\[Script Info\]/i.test(trimmed) || /^Dialogue:/im.test(trimmed)) {
    return parseAss(trimmed);
  }
  return parseSrtOrVtt(trimmed);
}

/** Finds all active cue lines at `timeSec` (supports overlapping simultaneous cues). */
export function findActiveSubtitleText(cues: readonly SubtitleCue[], timeSec: number): string {
  if (!cues.length || !Number.isFinite(timeSec) || timeSec < 0) return '';
  // Binary search for the first cue whose start > timeSec, then scan backwards slightly.
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].start <= timeSec) lo = mid + 1;
    else hi = mid;
  }
  const active: string[] = [];
  // Scan backwards from `lo - 1` (at most 16 cues to cover overlapping signs/dialogues).
  const startScan = Math.max(0, lo - 16);
  for (let i = startScan; i < lo; i++) {
    const c = cues[i];
    if (c.start <= timeSec && timeSec <= c.end) {
      if (!active.includes(c.text)) active.push(c.text);
    }
  }
  return active.join('\n');
}

/** Downloads an external subtitle file as ArrayBuffer (with XHR fallback for webOS). */
export async function fetchSubtitleBuffer(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  try {
    const resp = await fetch(url, { signal, cache: 'no-store' });
    if (resp.ok) return await resp.arrayBuffer();
    throw new Error(`HTTP ${resp.status}`);
  } catch (err) {
    if (signal?.aborted) throw err;
    if (typeof XMLHttpRequest === 'undefined') throw err;
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.responseType = 'arraybuffer';
      xhr.timeout = 20_000;
      const onAbort = (): void => {
        try { xhr.abort(); } catch { /* ignore */ }
        reject(new Error('aborted'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      xhr.onload = () => {
        signal?.removeEventListener('abort', onAbort);
        if ((xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) && xhr.response instanceof ArrayBuffer) {
          resolve(xhr.response);
        } else {
          reject(new Error(`HTTP ${xhr.status}`));
        }
      };
      xhr.onerror = () => {
        signal?.removeEventListener('abort', onAbort);
        reject(new Error('XHR error'));
      };
      xhr.ontimeout = () => {
        signal?.removeEventListener('abort', onAbort);
        reject(new Error('XHR timeout'));
      };
      xhr.send();
    });
  }
}
