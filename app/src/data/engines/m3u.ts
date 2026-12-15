/**
 * Built-in M3U/M3U8 engine: IPTV playlists, HLS media playlists (a single
 * stream) and M3U sub-lists inside portals.
 */
import type { EngineRegistration } from '../../modules/types';
import type { LoadedPlaylist, MediaItem, ParserPage } from '../models';
import { fetchText } from '../fetch';
import { parseM3U } from '../parsers/m3u';
import { settings } from '../../core/settings';
import { t } from '../../core/i18n';
import { hashString, normalizeGithubUrl } from '../../core/utils';

type EngineDef = Omit<EngineRegistration, 'moduleId' | 'builtin'>;

function headOf(text: string): string {
  return text.slice(0, 4096).replace(/^\uFEFF/, '').trim();
}

/** Content sniffing mirroring the old detectType: head first, then the URL. */
function detectM3u(text: string, url: string): string | null {
  const head = headOf(text);
  if (!head) return null;
  if (/^#EXTM3U/i.test(head) || /^#EXTINF:/im.test(head)) return 'm3u';
  if (/^#EXT-X-/i.test(head)) return 'm3u';
  if (/\.m3u8?(\?|#|$)/i.test(url)) return 'm3u';
  return null;
}

/** Portal page options shared with the other format engines. */
function pageFetchOptions(): { timeoutMs: number; maxBytes: number } {
  return { timeoutMs: settings.value.timeoutSec * 1000, maxBytes: 16 * 1024 * 1024 };
}

export const m3uEngine: EngineDef = {
  id: 'm3u',
  name: 'M3U / M3U8',
  kind: 'playlist',
  matchSource: ({ type, url }) => type === 'm3u' || /\.m3u8?(\?|#|$)/i.test(url),
  detect: detectM3u,
  async parse(ctx): Promise<LoadedPlaylist> {
    const url = normalizeGithubUrl(ctx.url);
    const text = ctx.options.text ?? (await fetchText(url, { ...ctx.options, source: ctx.source }));
    const parsed = parseM3U(text, url);
    if (parsed.hlsMediaPlaylist && parsed.items.length === 0) {
      // An HLS media playlist describes segments, not channels: expose the
      // stream itself as a single live item.
      let name = url.split('/').pop()?.replace(/\.m3u8?$/i, '') || t('data.m3u.stream');
      try {
        name = decodeURIComponent(name);
      } catch {
        /* keep raw */
      }
      const item: MediaItem = {
        id: hashString(url),
        name,
        url,
        kind: 'live',
        group: t('data.m3u.streamsGroup'),
      };
      return {
        sourceId: ctx.sourceId,
        type: 'm3u',
        title: name,
        items: [item],
        groups: [t('data.m3u.streamsGroup')],
        warnings: ['m3u.singleStream'],
        fetchedAt: Date.now(),
      };
    }
    const items = parsed.items.map((item) => ({
      ...item,
      kind: item.kind === 'movie' ? ('movie' as const) : ('live' as const),
    }));
    return {
      sourceId: ctx.sourceId,
      type: 'm3u',
      items,
      groups: parsed.groups,
      warnings: parsed.warnings,
      fetchedAt: Date.now(),
      epgUrl: parsed.epgUrl,
    };
  },
  async loadPage(ctx): Promise<ParserPage> {
    const absolute = normalizeGithubUrl(ctx.url);
    const text = ctx.text ?? (await fetchText(absolute, { ...pageFetchOptions(), source: ctx.source }));
    const parsed = parseM3U(text, absolute);
    return {
      url: absolute,
      title: ctx.titleHint || t('data.m3u.playlist'),
      items: parsed.items,
      groups: parsed.groups,
      warnings: parsed.warnings,
      fetchedAt: Date.now(),
    };
  },
  meta: {
    label: 'M3U',
    icon: 'm3u',
    get description() {
      return t('data.m3u.desc');
    },
  },
};
