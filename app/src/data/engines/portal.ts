/**
 * Built-in FXML/XML and JSON engines: page-by-page catalog browsing. The two
 * formats share the portal machinery but are separate engines so the user can
 * disable one without the other.
 */
import type { SourceConfig } from '../models';
import type { EngineRegistration } from '../../modules/types';
import type { LoadedPlaylist, ParserPage } from '../models';
import { fetchText } from '../fetch';
import { parsePortalJson, parsePortalXml } from '../parsers/portal';
import { settings } from '../../core/settings';
import { t } from '../../core/i18n';
import { normalizeGithubUrl } from '../../core/utils';

type EngineDef = Omit<EngineRegistration, 'moduleId' | 'builtin'>;

function headOf(text: string): string {
  return text.slice(0, 4096).replace(/^\uFEFF/, '').trim();
}

/** Portal page options shared with the other format engines. */
function pageFetchOptions(source?: SourceConfig): { timeoutMs: number; maxBytes: number; source?: SourceConfig } {
  return { timeoutMs: settings.value.timeoutSec * 1000, maxBytes: 16 * 1024 * 1024, source };
}

async function fetchPortalPage(url: string, text: string | undefined, source?: SourceConfig): Promise<string> {
  if (text != null) return text;
  return fetchText(url, pageFetchOptions(source));
}

export const fxmlEngine: EngineDef = {
  id: 'fxml',
  name: 'FXML / XML',
  kind: 'playlist',
  matchSource: ({ type }) => type === 'fxml',
  detect(text) {
    const head = headOf(text);
    if (!head) return null;
    // An XMLTV guide also starts with `<`: it is owned by the EPG engine,
    // which sits later in the registry, so the sniff must not claim it here.
    if (/<tv[\s>]/i.test(head) && /<programme[\s>]/i.test(head)) return null;
    if (/<fxml[\s>]/i.test(head)) return 'fxml';
    if (/^\s*</.test(head)) return 'fxml';
    return null;
  },
  async parse(ctx): Promise<LoadedPlaylist> {
    const url = normalizeGithubUrl(ctx.url);
    const text = ctx.options.text ?? (await fetchText(url, { ...ctx.options, source: ctx.source }));
    const parsed = parsePortalXml(text, url);
    return {
      sourceId: ctx.sourceId,
      type: 'fxml',
      title: parsed.title,
      items: parsed.items,
      groups: parsed.groups,
      warnings: parsed.warnings,
      fetchedAt: Date.now(),
    };
  },
  async loadPage(ctx): Promise<ParserPage> {
    const absolute = normalizeGithubUrl(ctx.url);
    const text = await fetchPortalPage(absolute, ctx.text, ctx.source);
    const parsed = parsePortalXml(text, absolute);
    return {
      url: absolute,
      title: ctx.titleHint || parsed.title || t('data.portal.catalog'),
      items: parsed.items,
      groups: parsed.groups,
      warnings: parsed.warnings,
      fetchedAt: Date.now(),
      nextPageUrl: parsed.nextPageUrl,
      controls: parsed.controls,
      sorts: parsed.sorts,
      sort: parsed.sort,
      sortParam: parsed.sortParam,
      forceList: parsed.forceList,
    };
  },
  meta: {
    label: 'FXML',
    icon: 'fxml',
    get description() {
      return t('data.portal.fxmlDesc');
    },
    catalog: true,
  },
};

export const jsonEngine: EngineDef = {
  id: 'json',
  name: 'JSON',
  kind: 'playlist',
  matchSource: ({ type }) => type === 'json',
  detect(text) {
    const head = headOf(text);
    if (!head) return null;
    if (/^\s*[[{]/.test(head)) return 'json';
    // Some legacy portals prefix JSON with a byte count ("22 {...}").
    const jsonStart = head.search(/[[{]/);
    if (jsonStart >= 0 && jsonStart < 32 && /["'][^"']+["']\s*:/.test(head.slice(jsonStart, jsonStart + 512))) return 'json';
    return null;
  },
  async parse(ctx): Promise<LoadedPlaylist> {
    const url = normalizeGithubUrl(ctx.url);
    const text = ctx.options.text ?? (await fetchText(url, { ...ctx.options, source: ctx.source }));
    const parsed = parsePortalJson(text, url);
    return {
      sourceId: ctx.sourceId,
      type: 'json',
      title: parsed.title,
      items: parsed.items,
      groups: parsed.groups,
      warnings: parsed.warnings,
      fetchedAt: Date.now(),
    };
  },
  async loadPage(ctx): Promise<ParserPage> {
    const absolute = normalizeGithubUrl(ctx.url);
    const text = await fetchPortalPage(absolute, ctx.text, ctx.source);
    const parsed = parsePortalJson(text, absolute);
    return {
      url: absolute,
      title: ctx.titleHint || parsed.title || t('data.portal.catalog'),
      items: parsed.items,
      groups: parsed.groups,
      warnings: parsed.warnings,
      fetchedAt: Date.now(),
      nextPageUrl: parsed.nextPageUrl,
      forceList: parsed.forceList,
    };
  },
  meta: {
    label: 'JSON',
    icon: 'json',
    get description() {
      return t('data.portal.jsonDesc');
    },
    catalog: true,
  },
};
