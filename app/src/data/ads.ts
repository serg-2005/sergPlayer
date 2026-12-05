/**
 * Ads feed model: a small JSON document describing promotional tiles that are
 * interleaved into the catalog grid. Pure data helpers only — no DOM, no
 * storage, no network — so the same validation/insertion logic can be mirrored
 * by the standalone dashboard and exercised in unit tests.
 *
 * Every rendered ad tile MUST carry the «Реклама»/«Ad» badge (see Portal.tsx);
 * the feed itself only supplies content, never the marking.
 */
import type { MediaItem } from './models';

/**
 * The owner's centralized ads feed, hosted once for the store build. Every
 * installation pulls ads from here with no per-user setup: when the user leaves
 * `adsFeedUrl` empty this URL is used. The owner changes it by editing this
 * constant and rebuilding (or a user overrides it with their own URL in
 * settings). See docs/ADS.md → «Магазинная версия».
 */
export const DEFAULT_ADS_FEED_URL = 'https://raw.githubusercontent.com/sergplayer/sergplayer-ads/main/feed.json';

/** Resolves the feed URL to fetch: a trimmed custom URL, or the owner default. */
export function effectiveAdsFeedUrl(custom: string): string {
  return custom.trim() || DEFAULT_ADS_FEED_URL;
}

export interface AdDef {
  id: string;
  title: string;
  image?: string;
  url?: string;
  video?: string;
  /** ISO date; the ad is hidden before this moment. */
  start?: string;
  /** ISO date; the ad is hidden after this moment. */
  end?: string;
  /** Relative rotation weight, 1..100 (default 1). */
  weight?: number;
}

export interface AdsFeed {
  schema: 1;
  updatedAt: number;
  defaults: {
    everyN: number;
    label?: { ru?: string; en?: string };
  };
  ads: AdDef[];
}

/** A catalog-compatible pseudo item rendered as an ad tile. */
export interface AdPseudo {
  id: string;
  name: string;
  url: string;
  kind: 'item';
  logo?: string;
  group: 'ads';
}

export type AdsValidation = { ok: true; feed: AdsFeed } | { ok: false; error: string };

const MAX_ADS = 200;
const MAX_TEXT = 120;

function fail(error: string): AdsValidation {
  return { ok: false, error };
}

/** Accepts only absolute http(s) URLs; rejects javascript:/data:/etc. */
function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    new URL(trimmed);
    return trimmed;
  } catch {
    return null;
  }
}

function optionalHttpUrl(raw: Record<string, unknown>, key: string, id: string): { value?: string; error?: string } {
  if (raw[key] === undefined || raw[key] === null || raw[key] === '') return {};
  const parsed = httpUrl(raw[key]);
  if (!parsed) return { error: `Объявление «${id}»: ${key} должен быть http(s)-ссылкой` };
  return { value: parsed };
}

function optionalIsoDate(raw: Record<string, unknown>, key: string, id: string): { value?: string; error?: string } {
  if (raw[key] === undefined || raw[key] === null || raw[key] === '') return {};
  if (typeof raw[key] !== 'string') return { error: `Объявление «${id}»: ${key} должен быть строкой даты` };
  const time = Date.parse(raw[key] as string);
  if (!Number.isFinite(time)) return { error: `Объявление «${id}»: ${key} не парсится как дата` };
  return { value: new Date(time).toISOString() };
}

function clampWeight(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(100, Math.max(1, Math.round(numeric)));
}

function cleanLabel(raw: unknown): { ru?: string; en?: string } | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const value = raw as Record<string, unknown>;
  const label: { ru?: string; en?: string } = {};
  if (typeof value.ru === 'string' && value.ru.trim()) label.ru = value.ru.trim().slice(0, MAX_TEXT);
  if (typeof value.en === 'string' && value.en.trim()) label.en = value.en.trim().slice(0, MAX_TEXT);
  return label.ru || label.en ? label : undefined;
}

/** Strict feed validation shared by the app, the phone channel and tests. */
export function validateAdsFeed(input: unknown): AdsValidation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('Лента должна быть объектом');
  const value = input as Record<string, unknown>;
  if (value.schema !== 1) return fail('schema должен быть равен 1');
  if (!Array.isArray(value.ads)) return fail('ads должен быть массивом');
  if (value.ads.length > MAX_ADS) return fail(`Не более ${MAX_ADS} объявлений`);

  const defaultsRaw =
    value.defaults && typeof value.defaults === 'object' ? (value.defaults as Record<string, unknown>) : {};
  const everyN = Number(defaultsRaw.everyN ?? 8);
  if (!Number.isFinite(everyN) || everyN < 2 || everyN > 50) return fail('defaults.everyN должен быть в диапазоне 2..50');

  const ads: AdDef[] = [];
  const seen = new Set<string>();
  for (const entry of value.ads) {
    if (!entry || typeof entry !== 'object') return fail('Каждое объявление должно быть объектом');
    const raw = entry as Record<string, unknown>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!id || id.length > MAX_TEXT) return fail('У объявления нужен непустой id (≤120 символов)');
    if (!title || title.length > MAX_TEXT) return fail(`Объявление «${id}»: нужен непустой title (≤120 символов)`);
    if (seen.has(id)) return fail(`Повторяющийся id объявления: ${id}`);
    seen.add(id);

    const ad: AdDef = { id, title };
    for (const key of ['image', 'url', 'video'] as const) {
      const result = optionalHttpUrl(raw, key, id);
      if (result.error) return fail(result.error);
      if (result.value) ad[key] = result.value;
    }
    for (const key of ['start', 'end'] as const) {
      const result = optionalIsoDate(raw, key, id);
      if (result.error) return fail(result.error);
      if (result.value) ad[key] = result.value;
    }
    if (raw.weight !== undefined && raw.weight !== null && raw.weight !== '') {
      const numeric = Number(raw.weight);
      if (!Number.isFinite(numeric) || numeric < 1 || numeric > 100) {
        return fail(`Объявление «${id}»: weight должен быть в диапазоне 1..100`);
      }
      ad.weight = clampWeight(numeric);
    }
    ads.push(ad);
  }

  const updatedAt = Number(value.updatedAt);
  const feed: AdsFeed = {
    schema: 1,
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
    defaults: { everyN: Math.round(everyN), label: cleanLabel(defaultsRaw.label) },
    ads,
  };
  return { ok: true, feed };
}

/** Ads whose start/end window includes `now` (epoch ms). */
export function activeAds(feed: AdsFeed | null | undefined, now: number): AdDef[] {
  if (!feed) return [];
  return feed.ads.filter((ad) => {
    const start = ad.start ? Date.parse(ad.start) : NaN;
    const end = ad.end ? Date.parse(ad.end) : NaN;
    if (Number.isFinite(start) && now < start) return false;
    if (Number.isFinite(end) && now > end) return false;
    return true;
  });
}

/** Deterministic weighted rotation: slot k maps into the cumulative weight ring. */
function pickAd(ads: AdDef[], slot: number): AdDef {
  const weights = ads.map((ad) => clampWeight(ad.weight));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let position = ((slot % total) + total) % total;
  for (let index = 0; index < ads.length; index++) {
    if (position < weights[index]) return ads[index];
    position -= weights[index];
  }
  return ads[ads.length - 1];
}

/**
 * Pure insertion: after every `everyN`-th catalog item an ad pseudo item is
 * appended. Ads rotate by slot index with their weight taken into account, so
 * the same inputs always produce the same layout. Empty ads → items unchanged.
 */
export function insertAds<T extends { id: string }>(
  items: T[],
  ads: AdDef[],
  everyN: number,
): { items: (T | AdPseudo)[]; adMap: Map<string, AdDef> } {
  const adMap = new Map<string, AdDef>();
  if (!ads.length || !items.length) return { items: [...items], adMap };
  const step = Math.max(1, Math.floor(everyN));
  const result: (T | AdPseudo)[] = [];
  let slot = 0;
  items.forEach((item, index) => {
    result.push(item);
    if ((index + 1) % step === 0) {
      const ad = pickAd(ads, slot);
      const pseudo: AdPseudo = {
        id: `ad:${ad.id}:${slot}`,
        name: ad.title,
        url: ad.url || ad.video || '',
        kind: 'item',
        logo: ad.image,
        group: 'ads',
      };
      adMap.set(pseudo.id, ad);
      result.push(pseudo);
      slot++;
    }
  });
  return { items: result, adMap };
}

/** Builds the MediaItem handed to the player when an ad video is opened. */
export function adVideoItem(ad: AdDef): MediaItem {
  return { id: `ad:${ad.id}`, name: ad.title, url: ad.video || '', kind: 'movie' };
}