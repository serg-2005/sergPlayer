import type { EpgChannel, EpgData, EpgProgramme } from '../models';
import { cleanLabel } from '../../core/utils';
import { t } from '../../core/i18n';

export interface XmltvParseResult {
  data: EpgData;
  warnings: string[];
}

/** Parse XMLTV timestamps like `20261123203000 +0300` into epoch millis. */
export function parseXmltvDate(value: string): number | null {
  const match = String(value || '')
    .trim()
    .match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?\s*([+-]\d{4})?/);
  if (!match) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00', tz] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const base = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(base);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  if (!tz) return base;
  const sign = tz[0] === '-' ? -1 : 1;
  const tzHours = Number(tz.slice(1, 3));
  const tzMinutes = Number(tz.slice(3, 5));
  if (tzHours > 23 || tzMinutes > 59) return null;
  const offsetMinutes = tzHours * 60 + tzMinutes;
  return base - sign * offsetMinutes * 60_000;
}

function textOf(el: Element, tag: string): string {
  const node = el.getElementsByTagName(tag)[0];
  return cleanLabel(node?.textContent || '');
}

/**
 * Parses an XMLTV document. Programmes outside [now - 1 day, now + 3 days]
 * are dropped to keep TV memory bounded; the full guide can be re-fetched.
 */
export function parseXmltv(
  xml: string,
  now = Date.now(),
  window?: { start: number; end: number },
): XmltvParseResult {
  const warnings: string[] = [];
  const channels: EpgChannel[] = [];
  const programmes: EpgProgramme[] = [];

  if (typeof DOMParser === 'undefined') {
    return { data: { channels, programmes, fetchedAt: Date.now() }, warnings: ['epg.noDomParser'] };
  }
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    return { data: { channels, programmes, fetchedAt: Date.now() }, warnings: ['epg.parseError'] };
  }

  const channelNodes = doc.getElementsByTagName('channel');
  for (let i = 0; i < channelNodes.length; i++) {
    const node = channelNodes[i];
    const id = node.getAttribute('id') || '';
    if (!id) continue;
    const names: string[] = [];
    const displayNames = node.getElementsByTagName('display-name');
    for (let j = 0; j < displayNames.length; j++) {
      const name = cleanLabel(displayNames[j].textContent || '');
      if (name) names.push(name);
    }
    const iconNode = node.getElementsByTagName('icon')[0];
    channels.push({ id, names, icon: iconNode?.getAttribute('src') || undefined });
  }

  const min = window?.start ?? now - 24 * 3600_000;
  const max = window?.end ?? now + 72 * 3600_000;
  const programmeNodes = doc.getElementsByTagName('programme');
  for (let i = 0; i < programmeNodes.length; i++) {
    const node = programmeNodes[i];
    const channelId = node.getAttribute('channel') || '';
    const start = parseXmltvDate(node.getAttribute('start') || '');
    const stop = parseXmltvDate(node.getAttribute('stop') || '');
    if (!channelId || start == null || stop == null || stop <= start) continue;
    if ((stop < min && start < min) || start > max) continue;
    programmes.push({
      channelId,
      title: textOf(node, 'title') || t('data.xmltv.untitled'),
      description: textOf(node, 'desc') || undefined,
      category: textOf(node, 'category') || undefined,
      start,
      stop,
    });
  }

  programmes.sort((a, b) => a.start - b.start);
  sortedProgrammeLists.add(programmes);
  if (!channels.length) warnings.push('epg.noChannels');
  if (!programmes.length) warnings.push('epg.noProgrammes');
  return { data: { channels, programmes, fetchedAt: Date.now() }, warnings };
}

const sortedProgrammeLists = new WeakSet<EpgProgramme[]>();
const MAX_PROGRAMME_SPAN_MS = 48 * 3600_000;

function lowerBound(list: EpgProgramme[], startTime: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid].start < startTime) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBound(list: EpgProgramme[], startTime: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid].start <= startTime) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function buildEpgIndex(programmes: EpgProgramme[]): Map<string, EpgProgramme[]> {
  const map = new Map<string, EpgProgramme[]>();
  for (const programme of programmes) {
    const list = map.get(programme.channelId);
    if (list) list.push(programme);
    else map.set(programme.channelId, [programme]);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.start - b.start);
    sortedProgrammeLists.add(list);
  }
  return map;
}

/** Find the current and next programme for a channel at `at`. */
export function nowNext(
  programmes: EpgProgramme[] | undefined,
  at = Date.now(),
): { now?: EpgProgramme; next?: EpgProgramme } {
  if (!programmes?.length) return {};
  if (sortedProgrammeLists.has(programmes)) {
    const hi = upperBound(programmes, at) - 1;
    let now: EpgProgramme | undefined;
    for (let i = hi; i >= 0; i--) {
      const programme = programmes[i];
      if (at - programme.start > MAX_PROGRAMME_SPAN_MS) break;
      if (now && programme.start < now.start) break;
      if (programme.stop > at) {
        now = programme;
      }
    }
    const after = now ? now.stop : at + 1;
    const nextIdx = lowerBound(programmes, after);
    const next = nextIdx < programmes.length ? programmes[nextIdx] : undefined;
    return { now, next };
  }
  let now: EpgProgramme | undefined;
  for (const programme of programmes) {
    if (programme.start <= at && programme.stop > at) {
      if (!now || programme.start > now.start) now = programme;
    }
  }
  let next: EpgProgramme | undefined;
  const after = now ? now.stop : at + 1;
  for (const programme of programmes) {
    if (programme.start >= after) {
      if (!next || programme.start < next.start) next = programme;
    }
  }
  return { now, next };
}

/** Return up to `limit` upcoming programmes starting at or after `after`. */
export function nextProgrammes(
  programmes: EpgProgramme[] | undefined,
  after: number,
  limit = 4,
): EpgProgramme[] {
  if (!programmes?.length || limit <= 0) return [];
  if (sortedProgrammeLists.has(programmes)) {
    const idx = lowerBound(programmes, after);
    return programmes.slice(idx, idx + limit);
  }
  return programmes.filter((programme) => programme.start >= after).slice(0, limit);
}
