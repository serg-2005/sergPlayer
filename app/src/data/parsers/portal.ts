import type { MediaItem, PortalControl, SortOption } from '../models';
import { cleanLabel, hashString, isMediaUrl, mediaKind, prepareDescriptionHtml, prepareNameHtml, resolveUrl } from '../../core/utils';
import { handlerForUrl } from '../../modules/registry';
import { t } from '../../core/i18n';

export interface PortalParseResult {
  title: string;
  items: MediaItem[];
  groups: string[];
  warnings: string[];
  /** ForkPlayer pagination link for infinite loading. */
  nextPageUrl?: string;
  /** Optional header controls declared by the catalog_options extension. */
  controls?: PortalControl[];
  sorts?: SortOption[];
  sort?: string;
  sortParam?: string;
  /** Release/file-list page: render as a list in both views. */
  forceList?: boolean;
}

/** `1/true/yes` → true, `0/false/no` → false, anything else → undefined. */
function flagValue(value: string): boolean | undefined {
  const text = value.trim().toLowerCase();
  if (!text) return undefined;
  if (/^(1|true|yes|on)$/.test(text)) return true;
  if (/^(0|false|no|off)$/.test(text)) return false;
  return undefined;
}

const LINK_KEYS = ['stream_url', 'url', 'link', 'stream', 'file', 'href', 'src', 'play', 'uri'];
const TITLE_KEYS = ['title', 'name', 'label', 'caption', 'text'];
const LOGO_KEYS = ['img', 'logo', 'logo_30x30', 'icon', 'poster', 'image', 'tvg-logo', 'picture'];
const GROUP_KEYS = ['group', 'category', 'genre', 'section', 'folder', 'playlist'];
const DESC_KEYS = ['desc', 'description', 'about', 'plot'];
const NAV_KEYS = ['playlist_url', 'cmd', 'action', 'page', 'command'];

function firstAttr(el: Element, keys: string[]): string {
  for (const key of keys) {
    const value = el.getAttribute(key);
    if (value && value.trim()) return value.trim();
  }
  return '';
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;|&ensp;|&emsp;|&thinsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return ' ';
      }
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      try {
        return String.fromCodePoint(Number(dec));
      } catch {
        return ' ';
      }
    });
}

function plainText(value: string): string {
  return decodeEntities(cleanLabel(value.replace(/<[^>]*>/g, ' ')));
}

/** Playable when it looks like media or a module URL handler claims the scheme. */
function isPlayableLink(url: string): boolean {
  return isMediaUrl(url) || !!handlerForUrl(url);
}

function firstChildText(el: Element, keys: string[]): string {
  for (const key of keys) {
    const node = el.getElementsByTagName(key)[0];
    const value = cleanLabel(node?.textContent || '');
    if (value) return value;
  }
  return '';
}

function firstChildRaw(el: Element, keys: string[]): string {
  for (const key of keys) {
    const node = el.getElementsByTagName(key)[0];
    const value = String(node?.textContent || '').trim();
    if (value) return value;
  }
  return '';
}

function firstChildMarkup(el: Element, keys: string[]): string {
  for (const key of keys) {
    const node = el.getElementsByTagName(key)[0];
    if (!node) continue;
    const value = node.children.length ? node.innerHTML : String(node.textContent || '');
    if (value.trim()) return value.trim();
  }
  return '';
}

function firstChildAttr(el: Element, tags: string[], keys: string[]): string {
  for (const tag of tags) {
    const nodes = el.getElementsByTagName(tag);
    for (let i = 0; i < nodes.length; i++) {
      const value = firstAttr(nodes[i], keys);
      if (value) return value;
    }
  }
  return '';
}

function extractLink(el: Element, base: string): { url: string; navigation: boolean } {
  const streamAttr = firstAttr(el, ['stream_url', 'stream', 'file', 'play', 'uri']);
  if (streamAttr) return { url: resolveUrl(streamAttr, base), navigation: false };
  const direct = firstAttr(el, LINK_KEYS);
  if (direct) return { url: resolveUrl(direct, base), navigation: !isPlayableLink(direct) };
  const childStream = firstChildAttr(el, ['stream_url', 'stream', 'file'], ['value', 'url', 'href', 'src']);
  if (childStream) return { url: resolveUrl(childStream, base), navigation: false };
  const child = firstChildAttr(
    el,
    ['playlist_url', 'url', 'link', 'href', 'src'],
    ['value', 'url', 'href', 'src'],
  );
  if (child) return { url: resolveUrl(child, base), navigation: !isPlayableLink(child) };
  const childText = firstChildText(el, ['stream_url', 'playlist_url', 'url', 'link']);
  if (childText) return { url: resolveUrl(childText, base), navigation: !isPlayableLink(childText) };
  const pageLink = firstAttr(el, ['playlist_url', 'page', 'action']);
  if (pageLink && (!/^[a-z][a-z0-9+.-]*:/i.test(pageLink) || /^https?:/i.test(pageLink))) {
    return { url: resolveUrl(pageLink, base), navigation: !isPlayableLink(pageLink) };
  }
  const nav = firstAttr(el, NAV_KEYS);
  if (nav) {
    const http = nav.match(/https?:\/\/[^\s"'<>]+/);
    if (http) return { url: resolveUrl(http[0], base), navigation: !isPlayableLink(http[0]) };
  }
  return { url: '', navigation: false };
}


function stripCdata(value: string): string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ');
}

function stripCdataRaw(value: string): string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
}

function tagValue(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? decodeEntities(cleanLabel(stripCdata(match[1]))) : '';
}

function tagRaw(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? stripCdataRaw(match[1]) : '';
}

/**
 * Legacy XML pages (for example a LAN-hosted `test.xml`) are often not
 * well-formed: duplicated or unclosed <channel> tags. DOMParser rejects them,
 * so we fall back to a block scanner that reads the same tags tolerantly.
 */
function parseTolerantXml(xml: string, baseUrl: string): PortalParseResult {
  const items: MediaItem[] = [];
  const seen = new Set<string>();
  const title = tagValue(xml, 'playlist_name') || tagValue(xml, 'title') || t('data.portal.catalog');
  const blocks = xml.split(/<channel(?:\s[^>]*)?>/i).slice(1);
  for (const block of blocks) {
    const segment = block.split(/<channel(?:\s|>)/i)[0];
    const nameRaw = tagRaw(segment, 'title') || tagRaw(segment, 'name');
    const name = tagValue(segment, 'title') || tagValue(segment, 'name');
    const stream = tagValue(segment, 'stream_url');
    const page = tagValue(segment, 'playlist_url') || tagValue(segment, 'url');
    const link = stream || page;
    if (!name || !link) continue;
    const key = `${link}|${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const logo = tagValue(segment, 'logo_30x30') || tagValue(segment, 'logo') || tagValue(segment, 'img');
    const group = tagValue(segment, 'group') || tagValue(segment, 'category') || t('portal.noGroup');
    const navigation = !stream && !isPlayableLink(link);
    const descriptionRaw = tagRaw(segment, 'description');
    const audioNames: string[] = [];
    const audioRe = /<audio_name(?:\s[^>]*)?>([\s\S]*?)<\/audio_name>/gi;
    let audioMatch: RegExpExecArray | null;
    while ((audioMatch = audioRe.exec(segment))) {
      const name = cleanLabel(stripCdata(audioMatch[1]));
      if (name) audioNames.push(name);
    }
    const forceHlsjs = /^(1|true|yes)$/i.test(tagValue(segment, 'force_hlsjs'));
    const directPlay = flagValue(tagValue(segment, 'direct_play'));
    const keepInList = flagValue(tagValue(segment, 'keep_in_list'));
    items.push({
      id: hashString(key),
      name,
      nameHtml: prepareNameHtml(nameRaw),
      url: resolveUrl(link, baseUrl),
      kind: navigation ? 'page' : mediaKind(link),
      group,
      logo: logo ? resolveUrl(logo, baseUrl) : undefined,
      description: descriptionRaw ? cleanLabel(stripCdata(descriptionRaw)).slice(0, 2000) : undefined,
      descriptionHtml: prepareDescriptionHtml(descriptionRaw),
      searchOn: tagValue(segment, 'search_on') || undefined,
      ...(audioNames.length ? { audioNames } : {}),
      ...(forceHlsjs ? { forceHlsjs: true } : {}),
      ...(directPlay === undefined ? {} : { directPlay }),
      ...(keepInList === undefined ? {} : { keepInList }),
    });
  }
  let nextPageUrl: string | undefined;
  const nextMatch = xml.match(/<next_page_url([^>]*)>([\s\S]*?)<\/next_page_url>/i);
  if (nextMatch) {
    const link = cleanLabel(stripCdata(nextMatch[2]));
    if (link) nextPageUrl = resolveUrl(link, baseUrl);
  }
  const groups = Array.from(new Set(items.map((item) => item.group || t('portal.noGroup'))));
  return {
    title,
    items,
    groups,
    warnings: items.length ? ['portal.tolerantXml'] : ['portal.parseError'],
    nextPageUrl,
    forceList: flagValue(tagValue(xml, 'force_list')) === true ? true : undefined,
    ...parseCatalogOptions(xml, baseUrl),
  };
}

function xmlAttribute(attrs: string, key: string): string {
  const match = new RegExp(String.raw`(?:^|\s)${key}\s*=\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs);
  return match ? decodeEntities(match[1] ?? match[2] ?? '').trim() : '';
}

function queryValue(baseUrl: string, param: string): string {
  if (!param) return '';
  try {
    return new URL(baseUrl).searchParams.get(param) || '';
  } catch {
    return '';
  }
}

/**
 * Optional `catalog_options` block in FXML. Other players ignore the unknown
 * element, so a playlist stays compatible while sergPlayer can render sorting,
 * search or season buttons. Invalid options are skipped, never fatal.
 */
function parseCatalogOptions(xml: string, baseUrl: string): {
  controls?: PortalControl[];
  sorts?: SortOption[];
  sort?: string;
  sortParam?: string;
} {
  const block = /<catalog_options\b[^>]*>([\s\S]*?)<\/catalog_options>/i.exec(xml);
  if (!block) return {};
  const body = block[1];
  const controls: PortalControl[] = [];
  let sorts: SortOption[] | undefined;
  let sort = '';
  let sortParam = '';

  const optionRe = /<option\b([^>]*?)(?:\/>|>([\s\S]*?)<\/option>)/gi;
  let optionMatch: RegExpExecArray | null;
  while ((optionMatch = optionRe.exec(body))) {
    const attrs = optionMatch[1] || '';
    const inner = optionMatch[2] || '';
    const type = xmlAttribute(attrs, 'type').toLowerCase() || (inner.includes('<value') ? 'select' : 'search');
    const title = xmlAttribute(attrs, 'title') || xmlAttribute(attrs, 'label') || '';
    const param = xmlAttribute(attrs, 'param');
    const values: SortOption[] = [];
    const valueRe = /<value\b([^>]*)>([\s\S]*?)<\/value>/gi;
    let valueMatch: RegExpExecArray | null;
    while ((valueMatch = valueRe.exec(inner))) {
      const valueAttrs = valueMatch[1] || '';
      const key = xmlAttribute(valueAttrs, 'key') || xmlAttribute(valueAttrs, 'value') || xmlAttribute(valueAttrs, 'id');
      const label = decodeEntities(cleanLabel(stripCdata(valueMatch[2])));
      const value = key || label;
      if (value) values.push({ value, label: label || value });
    }

    if (type === 'sort') {
      if (!values.length) continue;
      sortParam = param || 'sort';
      sorts = values;
      sort = queryValue(baseUrl, sortParam) || xmlAttribute(attrs, 'value') || values[0].value;
      continue;
    }
    if (type === 'search') {
      const searchParam = param || 'q';
      controls.push({
        id: xmlAttribute(attrs, 'id') || `search:${searchParam}`,
        type: 'search',
        label: title || t('common.search'),
        param: searchParam,
        value: queryValue(baseUrl, searchParam) || xmlAttribute(attrs, 'value') || undefined,
        placeholder: xmlAttribute(attrs, 'placeholder') || undefined,
      });
      continue;
    }
    if (type !== 'select' && type !== 'season') continue;
    if (!values.length) continue;
    const selectParam = param || xmlAttribute(attrs, 'id') || `filter:${controls.length + 1}`;
    controls.push({
      id: xmlAttribute(attrs, 'id') || `select:${selectParam}`,
      type: 'select',
      label: title || selectParam,
      param: selectParam,
      value: queryValue(baseUrl, selectParam) || xmlAttribute(attrs, 'value') || values[0].value,
      values,
    });
  }

  return {
    controls: controls.length ? controls : undefined,
    sorts,
    sort: sorts ? sort : undefined,
    sortParam: sorts ? sortParam : undefined,
  };
}

function nearestGroup(el: Element): string {
  let node: Element | null = el.parentElement;
  let depth = 0;
  while (node && depth < 4) {
    const name = firstAttr(node, ['group', 'category', 'section', 'name', 'title', 'label']);
    if (name) return cleanLabel(name);
    node = node.parentElement;
    depth++;
  }
  return '';
}

/**
 * Tolerant FXML / XML portal parser.
 *
 * ForkPlayer pages come in several dialects; instead of hard-coding one DTD we
 * look for elements that expose a link (attribute or child) and derive a flat
 * list with groups. Navigation links stay as `page` items, media links become
 * playable items.
 */
export function parsePortalXml(xml: string, baseUrl: string): PortalParseResult {
  const warnings: string[] = [];
  const items: MediaItem[] = [];
  let title = '';
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(xml, 'text/xml');
  } catch {
    return parseTolerantXml(xml, baseUrl);
  }
  if (doc.getElementsByTagName('parsererror').length) {
    return parseTolerantXml(xml, baseUrl);
  }

  const root = doc.documentElement;
  title =
    firstAttr(root, ['title', 'name', 'label']) ||
    firstChildText(root, ['playlist_name', 'title', 'name']) ||
    doc.title ||
    '';
  if (!title) {
    const page = doc.getElementsByTagName('page')[0];
    title = page ? firstAttr(page, ['title', 'name', 'label']) || firstChildText(page, ['title', 'name']) : '';
  }

  const all = doc.getElementsByTagName('*');
  const seen = new Set<string>();
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    // The <items>/<fxml> wrapper also contains the first title and link. It is
    // not an item: treating it as one leaks search_on/description into the
    // first row.
    if (el === root) continue;
    const { url, navigation } = extractLink(el, baseUrl);
    if (!url) continue;
    const ownName = firstAttr(el, TITLE_KEYS) || firstChildText(el, TITLE_KEYS);
    if (!ownName) continue;
    const nameRaw = firstChildMarkup(el, ['title', 'name']) || firstAttr(el, TITLE_KEYS);
    // Skip `<url>...</url>` helper nodes and duplicates.
    const key = `${url}|${ownName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const group = cleanLabel(firstAttr(el, GROUP_KEYS)) || firstChildText(el, GROUP_KEYS) || nearestGroup(el);
    const logo =
      firstAttr(el, LOGO_KEYS) ||
      firstChildAttr(el, ['img', 'logo', 'logo_30x30', 'icon', 'poster', 'image'], ['src', 'url']) ||
      firstChildText(el, LOGO_KEYS);
    const descriptionRaw = firstAttr(el, DESC_KEYS) || firstChildRaw(el, DESC_KEYS);
    const description = descriptionRaw ? plainText(descriptionRaw).slice(0, 2000) : undefined;
    const audioNames: string[] = [];
    const audioNodes = el.getElementsByTagName('audio_name');
    for (let j = 0; j < audioNodes.length; j++) {
      const name = plainText(audioNodes[j].textContent || '');
      if (name) audioNames.push(name);
    }
    const forceHlsjs = /^(1|true|yes)$/i.test(
      firstAttr(el, ['force_hlsjs', 'hlsjs']) || firstChildText(el, ['force_hlsjs']),
    );
    const directPlay = flagValue(firstAttr(el, ['direct_play']) || firstChildText(el, ['direct_play']));
    const keepInList = flagValue(firstAttr(el, ['keep_in_list']) || firstChildText(el, ['keep_in_list']));
    items.push({
      id: hashString(key),
      name: plainText(ownName),
      nameHtml: prepareNameHtml(nameRaw),
      url,
      kind: navigation ? 'page' : mediaKind(url),
      group: plainText(group) || t('portal.noGroup'),
      logo: logo ? resolveUrl(logo, baseUrl) : undefined,
      description,
      descriptionHtml: prepareDescriptionHtml(descriptionRaw),
      searchOn: plainText(firstChildText(el, ['search_on'])) || undefined,
      ...(audioNames.length ? { audioNames } : {}),
      ...(forceHlsjs ? { forceHlsjs: true } : {}),
      ...(directPlay === undefined ? {} : { directPlay }),
      ...(keepInList === undefined ? {} : { keepInList }),
    });
  }

  let nextPageUrl: string | undefined;
  const nextNode = doc.getElementsByTagName('next_page_url')[0];
  if (nextNode) {
    const link = cleanLabel(nextNode.textContent || '');
    if (link) nextPageUrl = resolveUrl(link, baseUrl);
  }
  if (!items.length) {
    const tolerant = parseTolerantXml(xml, baseUrl);
    if (tolerant.items.length) return tolerant;
    warnings.push('portal.empty');
  }
  const groups = Array.from(new Set(items.map((item) => item.group || t('portal.noGroup'))));
  return {
    title: cleanLabel(title),
    items,
    groups,
    warnings,
    nextPageUrl,
    forceList: flagValue(firstChildText(root, ['force_list'])) === true ? true : undefined,
    ...parseCatalogOptions(xml, baseUrl),
  };
}

interface JsonRecord {
  [key: string]: unknown;
}

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : null;
}

function pickString(record: JsonRecord, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return '';
}

function walkJson(
  value: unknown,
  baseUrl: string,
  inheritedGroup: string,
  items: MediaItem[],
  seen: Set<string>,
  depth = 0,
): void {
  if (depth > 8) return;
  if (Array.isArray(value)) {
    for (const entry of value) walkJson(entry, baseUrl, inheritedGroup, items, seen, depth + 1);
    return;
  }
  const record = asRecord(value);
  if (!record) return;

  const streamLink = pickString(record, ['stream_url', 'stream', 'file', 'play', 'uri']);
  const link = streamLink || pickString(record, LINK_KEYS) || pickString(record, NAV_KEYS);
  const nameRaw = pickString(record, TITLE_KEYS);
  const name = plainText(nameRaw);
  const explicitGroup = pickString(record, GROUP_KEYS);
  const group = explicitGroup || inheritedGroup;
  const logo = pickString(record, LOGO_KEYS);
  const descriptionRaw = pickString(record, DESC_KEYS);

  if (link && name) {
    const url = resolveUrl(link, baseUrl);
    const navigation = record.kind === 'page' || !!record.cmd || (!streamLink && !isPlayableLink(link));
    const key = `${url}|${name}`;
    if (!seen.has(key)) {
      seen.add(key);
      items.push({
        id: pickString(record, ['id', 'key']) || hashString(key),
        name: plainText(name),
        url,
        kind: navigation ? 'page' : mediaKind(url),
        group: plainText(group) || t('portal.noGroup'),
        logo: logo ? resolveUrl(logo, baseUrl) : undefined,
        description: descriptionRaw ? plainText(descriptionRaw).slice(0, 400) : undefined,
        descriptionHtml: prepareDescriptionHtml(descriptionRaw),
        searchOn: pickString(record, ['search_on']) || undefined,
        ...(typeof record.directPlay === 'boolean' ? { directPlay: record.directPlay } : {}),
        ...(record.keepInList === true ? { keepInList: true } : {}),
      });
    }
    return;
  }

  // Object containers: keys often describe categories.
  const containerName = name || pickString(record, ['section', 'category']);
  for (const [key, child] of Object.entries(record)) {
    if (['title', 'name', 'label', 'meta', 'info'].includes(key)) continue;
    if (Array.isArray(child) || asRecord(child)) {
      const childGroup = containerName && containerName !== key ? containerName : key;
      walkJson(child, baseUrl, inheritedGroup || cleanLabel(childGroup), items, seen, depth + 1);
    }
  }
}

function parseJsonLoose(text: string): unknown {
  const value = text.replace(/^\uFEFF/, '').trim();
  try {
    return JSON.parse(value);
  } catch {
    const start = value.search(/[[{]/);
    if (start <= 0) return null;
    try {
      return JSON.parse(value.slice(start).trim());
    } catch {
      return null;
    }
  }
}

/** Parses generic JSON portals (`items`, `list`, category maps, flat arrays). */
export function parsePortalJson(text: string, baseUrl: string): PortalParseResult {
  const warnings: string[] = [];
  const data = parseJsonLoose(text);
  if (data == null) {
    return { title: '', items: [], groups: [], warnings: ['portal.badJson'] };
  }
  const record = asRecord(data);
  const title = record ? pickString(record, ['playlist_name', 'title', 'name', 'label']) : '';
  const nextRaw = record ? pickString(record, ['next_page_url', 'nextPageUrl']) : '';
  const items: MediaItem[] = [];
  const seen = new Set<string>();
  walkJson(data, baseUrl, '', items, seen, 0);
  if (!items.length) warnings.push('portal.empty');
  const groups = Array.from(new Set(items.map((item) => item.group || t('portal.noGroup'))));
  return {
    title: cleanLabel(title),
    items,
    groups,
    warnings,
    nextPageUrl: nextRaw ? resolveUrl(nextRaw, baseUrl) : undefined,
    forceList: record && record.forceList === true ? true : undefined,
  };
}
