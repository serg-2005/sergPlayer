import type { MediaItem } from '../models';
import { cleanLabel, hashString, mediaKind, resolveUrl } from '../../core/utils';
import { t } from '../../core/i18n';

export interface M3UParseResult {
  items: MediaItem[];
  groups: string[];
  warnings: string[];
  /** EPG endpoint declared in the #EXTM3U header. */
  epgUrl?: string;
  /** True when the payload is an HLS media playlist rather than a channel list. */
  hlsMediaPlaylist: boolean;
}

const ATTR_RE = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/g;

function parseAttrs(chunk: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let match: RegExpExecArray | null;
  ATTR_RE.lastIndex = 0;
  while ((match = ATTR_RE.exec(chunk)) !== null) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

/** Name is everything after the first comma that is not inside quotes. */
function extinfName(line: string): { attrs: Record<string, string>; name: string } {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ',') return { attrs: parseAttrs(line.slice(0, i)), name: line.slice(i + 1).trim() };
  }
  return { attrs: parseAttrs(line), name: '' };
}

function urlName(rawUrl: string): string {
  const clean = rawUrl.split(/[?#]/, 1)[0];
  let last = clean.split('/').filter(Boolean).pop() || '';
  try {
    last = decodeURIComponent(last);
  } catch {
    /* keep raw */
  }
  if (!last || /\.(php|asp|aspx|cgi|jsp)$/i.test(last)) {
    try {
      return new URL(rawUrl).hostname || t('data.m3u.stream');
    } catch {
      return last || t('data.m3u.stream');
    }
  }
  return last;
}

function toItem(rawUrl: string, name: string, attrs: Record<string, string>, groupFallback: string, headers: Record<string, string>, baseUrl?: string): MediaItem {
  const url = baseUrl ? resolveUrl(rawUrl, baseUrl) : rawUrl;
  const group = cleanLabel(attrs['group-title'] || groupFallback || t('portal.noGroup'));
  const tvgId = cleanLabel(attrs['tvg-id']);
  const finalName = cleanLabel(name || attrs['tvg-name'] || urlName(url) || t('data.m3u.channel'));
  const number = attrs['tvg-chno'] ? Number(attrs['tvg-chno']) : undefined;
  const id = tvgId || hashString(`${url}|${finalName}`);
  const rawLogo = cleanLabel(attrs['tvg-logo']);
  return {
    id,
    name: finalName,
    url,
    kind: mediaKind(url) === 'movie' ? 'movie' : 'live',
    logo: rawLogo ? (baseUrl ? resolveUrl(rawLogo, baseUrl) : rawLogo) : undefined,
    group,
    tvgId: tvgId || undefined,
    number: Number.isFinite(number) ? number : undefined,
    catchup: attrs['catchup'] || undefined,
    catchupSource: attrs['catchup-source'] || undefined,
    headers: Object.keys(headers).length ? { ...headers } : undefined,
  };
}

/**
 * Parses an extended M3U/M3U8 playlist (IPTV channel list).
 * Tolerant to BOM, CRLF, comments, missing names and unquoted attributes.
 */
export function parseM3U(text: string, baseUrl?: string): M3UParseResult {
  const warnings: string[] = [];
  const items: MediaItem[] = [];
  const groups = new Set<string>();
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);

  if (!lines.some((l) => /^#?EXTM3U/i.test(l.trim()))) {
    warnings.push('playlist.noExtM3u');
  }
  const hlsMediaPlaylist = lines.some((l) => /^#EXT-X-/i.test(l.trim()));

  let pending: { attrs: Record<string, string>; name: string } | null = null;
  let groupFallback = '';
  let headers: Record<string, string> = {};
  let extinfCount = 0;
  let epgUrl = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^#?EXTM3U/i.test(line)) {
      const headAttrs = parseAttrs(line.replace(/^#?EXTM3U/i, ''));
      const declared = headAttrs['url-tvg'] || headAttrs['x-tvg-url'] || headAttrs['tvg-url'];
      if (declared) epgUrl = baseUrl ? resolveUrl(declared, baseUrl) : declared;
      continue;
    }

    if (/^#?EXTINF:/i.test(line)) {
      extinfCount++;
      pending = extinfName(line.replace(/^#?EXTINF:/i, ''));
      continue;
    }
    if (/^#?EXTGRP:/i.test(line)) {
      groupFallback = line.replace(/^#?EXTGRP:/i, '').trim();
      continue;
    }
    if (/^#EXTVLCOPT:/i.test(line)) {
      const opt = line.slice(11).trim();
      const idx = opt.indexOf('=');
      if (idx > 0) {
        const key = opt.slice(0, idx).trim();
        const value = opt.slice(idx + 1).trim();
        if (/^http-user-agent$/i.test(key)) headers['User-Agent'] = value;
        else if (/^http-referrer$/i.test(key)) headers.Referer = value;
        else if (/^http-useragent$/i.test(key)) headers['User-Agent'] = value;
      }
      continue;
    }
    if (/^#EXTHTTP:/i.test(line)) {
      try {
        const parsed = JSON.parse(line.slice(9)) as Record<string, string>;
        headers = { ...headers, ...parsed };
      } catch {
        warnings.push('playlist.badExthttp');
      }
      continue;
    }
    if (line.startsWith('#')) continue;

    if (pending) {
      if (hlsMediaPlaylist) {
        // HLS media playlists describe segments, not channels.
        pending = null;
        headers = {};
        continue;
      }
      const item = toItem(line, pending.name, pending.attrs, groupFallback, headers, baseUrl);
      items.push(item);
      groups.add(item.group || t('portal.noGroup'));
      pending = null;
      headers = {};
    } else if (/^(https?|rtmp|rtsp|udp|rtp|file):\/\//i.test(line) && !hlsMediaPlaylist) {
      // Bare URL list without EXTINF – still useful.
      const item = toItem(line, urlName(line), {}, '', headers, baseUrl);
      items.push(item);
      groups.add(item.group || t('portal.noGroup'));
      headers = {};
    }
  }

  if (pending) warnings.push('playlist.danglingExtinf');
  if (extinfCount > 0 && items.length === 0) warnings.push('playlist.empty');

  // Duplicate tvg-id values must not collide in favorites/history/keys.
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) item.id = `${item.id}-${hashString(`${item.url}|${item.name}`).slice(0, 4)}`;
    seen.add(item.id);
  }

  return { items, groups: Array.from(groups), warnings, epgUrl: epgUrl || undefined, hlsMediaPlaylist };
}
