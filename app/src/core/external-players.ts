/**
 * Discovery and launching of external video players installed on LG webOS TVs.
 * Uses our background Luna service (listInstalledApps / launchExternalPlayer)
 * with direct webOS.service.request fallbacks when the service is unavailable.
 */
import { t } from './i18n';
import {
  launchPhoneExternalPlayer,
  listPhoneInstalledApps,
  type LaunchExternalPlayerResult,
  type WebosAppEntry,
} from './phone-service';
import { openDialog, toast, type SelectOption } from '../store/ui';

export type ExternalPlayerKind = 'lg-media' | 'kodi' | 'pylon' | 'outplay' | 'browser' | 'other';

export interface InstalledWebosPlayer {
  id: string;
  title: string;
  kind: ExternalPlayerKind;
  knownPlayer: boolean;
}

interface DirectWebosHost {
  webOS?: {
    service?: {
      request: (
        service: string,
        options: {
          method: string;
          parameters: Record<string, unknown>;
          onSuccess: (result: unknown) => void;
          onFailure: (error: unknown) => void;
        },
      ) => void;
    };
  };
}

const SELF_APP_ID = 'com.serg4.player';
const LG_MEDIA_IDS = new Set([
  'com.webos.app.mediadiscovery',
  'com.webos.app.photovideo',
  'com.webos.app.smartshare',
]);
const KODI_ID_RE = /(?:^|\.)kodi(?:\.|$)/i;
const PYLON_ID = 'com.sostk.vplayer';
const OUTPLAY_ID = 'com.dasun.outplay';
const BROWSER_ID = 'com.webos.app.browser';
const CUSTOM_APP_ID_RE = /^[a-z0-9][a-z0-9._-]{1,127}$/i;
const KNOWN_PLAYER_RE = /player|video|media|kodi|vlc|msx|ott|iptv|plex|jellyfin|cinema|cast/i;
const EXCLUDE_HELPER_RE = /seedpipe|torrserv|hbchannel|appcasting|miracast/i;
const CACHE_TTL_MS = 30_000;

let cachedApps: InstalledWebosPlayer[] | null = null;
let cachedAt = 0;

function directHost(): DirectWebosHost {
  return window as unknown as DirectWebosHost;
}

function mimeForStreamUrl(rawUrl: string): string {
  let pathname = '';
  try {
    pathname = new URL(String(rawUrl || '')).pathname.toLowerCase();
  } catch {
    pathname = String(rawUrl || '').toLowerCase();
  }
  if (/\.mp4$|\.m4v$/.test(pathname)) return 'video/mp4';
  if (/\.m3u8$/.test(pathname)) return 'application/vnd.apple.mpegurl';
  if (/\.ts$|\.m2ts$|\.mts$/.test(pathname)) return 'video/mp2t';
  if (/\.avi$/.test(pathname)) return 'video/x-msvideo';
  if (/\.webm$/.test(pathname)) return 'video/webm';
  if (/\.mov$/.test(pathname)) return 'video/quicktime';
  return 'video/x-matroska';
}

function rankPlayer(player: InstalledWebosPlayer): number {
  if (player.kind === 'lg-media') return 0;
  if (player.kind === 'kodi' || player.kind === 'pylon' || player.kind === 'outplay') return 1;
  if (player.knownPlayer && player.kind === 'other') return 2;
  if (player.kind === 'browser') return 3;
  return 4;
}

/** Filters, deduplicates, classifies, and sorts installed webOS apps. */
export function classifyWebosApps(rawApps: WebosAppEntry[]): InstalledWebosPlayer[] {
  const seen = new Set<string>();
  const out: InstalledWebosPlayer[] = [];
  for (const entry of rawApps) {
    const id = String(entry?.id || '').trim();
    if (!id || seen.has(id)) continue;
    if (id === SELF_APP_ID) continue;
    if (/^com\.webos\.app\.(input|hdmi)/i.test(id)) continue;
    seen.add(id);
    const title = String(entry?.title || '').trim() || id;
    const hay = `${id} ${title}`;
    let kind: ExternalPlayerKind = 'other';
    let knownPlayer = false;
    if (LG_MEDIA_IDS.has(id)) {
      kind = 'lg-media';
      knownPlayer = true;
    } else if (KODI_ID_RE.test(id)) {
      kind = 'kodi';
      knownPlayer = true;
    } else if (id === PYLON_ID) {
      kind = 'pylon';
      knownPlayer = true;
    } else if (id === OUTPLAY_ID) {
      kind = 'outplay';
      knownPlayer = true;
    } else if (id === BROWSER_ID) {
      kind = 'browser';
      knownPlayer = true;
    } else if (KNOWN_PLAYER_RE.test(hay) && !EXCLUDE_HELPER_RE.test(hay)) {
      kind = 'other';
      knownPlayer = true;
    }
    out.push({ id, title, kind, knownPlayer });
  }
  out.sort((a, b) => {
    const ra = rankPlayer(a);
    const rb = rankPlayer(b);
    if (ra !== rb) return ra - rb;
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  });
  return out;
}

/** Builds the DMR launch payload expected by LG's native Media Player app. */
export function buildLgMediaLaunchParams(opts: {
  url: string;
  title?: string;
  poster?: string;
  subtitle?: string;
  positionSec?: number;
}): Record<string, unknown> {
  const mime = mimeForStreamUrl(opts.url);
  const posMs = opts.positionSec && Number(opts.positionSec) > 5 ? Math.floor(Number(opts.positionSec) * 1000) : -1;
  return {
    payload: [
      {
        fullPath: opts.url,
        fileName: opts.title || 'sergPlayer',
        mediaType: 'VIDEO',
        artist: '',
        album: '',
        genre: '',
        thumbnail: opts.poster || '',
        subtitle: opts.subtitle || '',
        deviceType: 'DMR',
        lastPlayPosition: posMs,
        duration: 0,
        dlnaInfo: {
          flagVal: 4096,
          cleartextSize: '-1',
          contentLength: '-1',
          opVal: 1,
          protocolInfo: `http-get:*:${mime}:DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000`,
          duration: 0,
        },
      },
    ],
  };
}

/** Builds launch params expected by Pylon / VPlayer (`com.sostk.vplayer`). */
export function buildPylonLaunchParams(opts: {
  url: string;
  title?: string;
  positionSec?: number;
}): Record<string, unknown> {
  const params: Record<string, unknown> = { play: opts.url };
  if (opts.title) params.title = opts.title;
  const atSec = opts.positionSec && Number(opts.positionSec) > 5 ? Math.floor(Number(opts.positionSec)) : 0;
  if (atSec > 0) params.at = atSec;
  return params;
}

function listAppsDirectLuna(): Promise<WebosAppEntry[]> {
  const req = directHost().webOS?.service?.request;
  if (typeof req !== 'function') return Promise.resolve([]);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (apps: WebosAppEntry[]) => {
      if (settled) return;
      settled = true;
      resolve(apps);
    };
    const timer = setTimeout(() => finish([]), 4_000);
    try {
      req('luna://com.webos.applicationManager', {
        method: 'listLaunchPoints',
        parameters: {},
        onSuccess: (res) => {
          clearTimeout(timer);
          const payload = (res || {}) as { launchPoints?: WebosAppEntry[]; apps?: WebosAppEntry[] };
          finish(Array.isArray(payload.launchPoints) ? payload.launchPoints : Array.isArray(payload.apps) ? payload.apps : []);
        },
        onFailure: () => {
          clearTimeout(timer);
          finish([]);
        },
      });
    } catch {
      clearTimeout(timer);
      finish([]);
    }
  });
}

function fallbackWebosPlayers(): InstalledWebosPlayer[] {
  return [
    { id: 'com.webos.app.mediadiscovery', title: 'Media Player', kind: 'lg-media', knownPlayer: true },
    { id: BROWSER_ID, title: 'Web Browser', kind: 'browser', knownPlayer: true },
  ];
}

/** Loads installed webOS apps (cached for 30 s). */
export async function listWebosInstalledApps(forceRefresh = false): Promise<InstalledWebosPlayer[]> {
  if (!forceRefresh && cachedApps && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedApps;
  }
  let raw = await listPhoneInstalledApps();
  if (!raw || raw.length === 0) {
    raw = await listAppsDirectLuna();
  }
  const classified = classifyWebosApps(raw);
  const result = classified.length > 0 ? classified : fallbackWebosPlayers();
  cachedApps = result;
  cachedAt = Date.now();
  return result;
}

function launchDirectLuna(
  appId: string,
  opts: { url: string; title?: string; poster?: string; subtitle?: string; positionSec?: number },
): Promise<LaunchExternalPlayerResult> {
  const req = directHost().webOS?.service?.request;
  if (typeof req !== 'function') return Promise.resolve({ launched: false });
  const isLgMedia = LG_MEDIA_IDS.has(appId);
  const isPylon = appId === PYLON_ID;
  const isOutplay = appId === OUTPLAY_ID;
  const isKodi = KODI_ID_RE.test(appId);
  const params = isLgMedia
    ? buildLgMediaLaunchParams(opts)
    : isPylon
      ? buildPylonLaunchParams(opts)
      : isOutplay
        ? { target: opts.url, ...(opts.title ? { title: opts.title } : {}) }
        : appId === BROWSER_ID
          ? { target: opts.url }
          : { target: opts.url, url: opts.url, contentTarget: opts.url, file: opts.url, title: opts.title || 'sergPlayer' };
  const mode = isLgMedia ? 'dmr' : isPylon ? 'pylon' : isOutplay ? 'outplay' : isKodi ? 'kodi' : appId === BROWSER_ID ? 'browser' : 'generic';
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: LaunchExternalPlayerResult) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    const timer = setTimeout(() => finish({ launched: false, mode }), 4_000);
    try {
      req('luna://com.webos.applicationManager', {
        method: 'launch',
        parameters: { id: appId, params },
        onSuccess: () => {
          clearTimeout(timer);
          finish({ launched: true, mode, ...(isKodi ? { rpcOk: false } : {}) });
        },
        onFailure: () => {
          clearTimeout(timer);
          finish({ launched: false, mode });
        },
      });
    } catch {
      clearTimeout(timer);
      finish({ launched: false, mode });
    }
  });
}

/** Launches a stream URL in the chosen webOS app via phone-service (or direct Luna fallback). */
export async function launchWebosExternalPlayer(
  appId: string,
  opts: { url: string; title?: string; poster?: string; subtitle?: string; positionSec?: number },
): Promise<LaunchExternalPlayerResult> {
  const viaService = await launchPhoneExternalPlayer({ appId, ...opts });
  if (viaService) return viaService;
  return launchDirectLuna(appId, opts);
}

/** Opens a modal picker listing installed video players (and optionally all TV apps). */
export async function openWebosPlayerPicker(options: {
  title: string;
  selectedId?: string;
  includeBuiltin?: boolean;
  includeAsk?: boolean;
  showAll?: boolean;
  onSelect: (choice: { id: string; title: string }) => void;
}): Promise<void> {
  const apps = await listWebosInstalledApps(false);
  if (!apps.length) {
    toast(t('player.externalNoApps'), 'error', 2800);
    return;
  }
  const selectOpts: SelectOption[] = [];
  if (options.includeBuiltin) {
    selectOpts.push({ value: '__builtin__', label: t('player.externalBuiltin') });
  }
  if (options.includeAsk) {
    selectOpts.push({ value: 'ask', label: t('player.externalAsk') });
  }
  const known = apps.filter((a) => a.knownPlayer);
  const visible = options.showAll || known.length === 0 ? apps : known;
  for (const app of visible) {
    selectOpts.push({
      value: app.id,
      label: app.title,
      description: app.id,
    });
  }
  const hasMore = !options.showAll && known.length > 0 && apps.some((a) => !a.knownPlayer);
  if (hasMore) {
    selectOpts.push({ value: '__show_all__', label: t('player.externalShowAll') });
  }
  selectOpts.push({ value: '__custom__', label: t('player.externalCustomId') });
  const nameById = new Map<string, string>();
  for (const app of apps) nameById.set(app.id, app.title);
  openDialog({
    kind: 'select',
    title: options.title,
    options: selectOpts,
    value: options.selectedId || (options.includeBuiltin ? '__builtin__' : visible[0]?.id),
    onSelect: (val) => {
      if (val === '__show_all__') {
        void openWebosPlayerPicker({ ...options, showAll: true });
        return;
      }
      if (val === '__custom__') {
        const currentCustom =
          options.selectedId && options.selectedId !== '__builtin__' && options.selectedId !== 'ask'
            ? options.selectedId
            : '';
        openDialog({
          kind: 'input',
          title: t('player.externalCustomId'),
          value: currentCustom,
          placeholder: t('player.externalCustomIdPlaceholder'),
          language: 'en',
          maxLength: 128,
          onApply: (raw) => {
            const cleanId = raw.trim();
            if (!CUSTOM_APP_ID_RE.test(cleanId)) {
              toast(t('player.externalCustomIdInvalid'), 'error', 2600);
              return;
            }
            options.onSelect({ id: cleanId, title: nameById.get(cleanId) || cleanId });
          },
        });
        return;
      }
      if (val === '__builtin__') {
        options.onSelect({ id: '__builtin__', title: t('player.externalBuiltin') });
        return;
      }
      if (val === 'ask') {
        options.onSelect({ id: 'ask', title: t('player.externalAsk') });
        return;
      }
      options.onSelect({ id: val, title: nameById.get(val) || val });
    },
  });
}
