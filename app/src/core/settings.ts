import { signal, computed, effect } from '@preact/signals';
import { emitModuleEvent } from '../modules/events';
import {
  BASE_TOKENS,
  builtInSkins,
  colorToRgb,
  getSkin,
  resolveSkinTokens,
  sanitizeCustomSkins,
  type SkinDefinition,
} from './skins';

export type Language = 'ru' | 'en';
export type StartScreen = 'playlist' | 'tv' | 'sources';
export type PlayerEngine = 'auto' | 'native' | 'hlsjs' | 'mse';
export type TorrentEngineId = 'sp.seedpipe' | 'sp.torrent.local' | 'sp.torrserve';
export const DEFAULT_TORRENT_ENGINE_PRIORITY: TorrentEngineId[] = [
  'sp.seedpipe',
  'sp.torrent.local',
  'sp.torrserve',
];
export type Accent = 'blue' | 'violet' | 'green' | 'amber';
export type SubtitleColor = 'white' | 'yellow' | 'cyan' | 'green';

export interface Settings {
  settingsVersion: 3;
  language: Language;
  startScreen: StartScreen;
  /** Source opened when the app starts; empty means the Sources screen. */
  defaultSourceId: string;
  /** Hours relative to UTC, -12…+14. */
  timezoneOffset: number;
  playerEngine: PlayerEngine;
  /** Priority order for torrent engines (`sp.seedpipe`, `sp.torrent.local`, `sp.torrserve`). */
  torrentEnginePriority: TorrentEngineId[];
  /** Empty = built-in player, 'ask' = prompt on play, otherwise a webOS appId. */
  externalPlayerId: string;
  /** Cached display name for `externalPlayerId`. */
  externalPlayerName: string;
  bufferSec: number;
  timeoutSec: number;
  quality: 'auto' | '1080' | '720' | '480';
  autoplay: boolean;
  /** Automatically skip intros/recaps using detected timestamps with a cancel countdown. */
  skipIntroEnabled: boolean;
  /** Automatically skip previews and "previously on" recaps (chained with intro when back-to-back). */
  skipPreviewEnabled: boolean;
  /** Seconds to fill the Cancel button before auto-skip / auto-next episode (3, 5, 6, 8, 10, 15). */
  skipCountdownSec: number;
  /** Ignore intros/recaps shorter than this duration in seconds (5, 8, 10, 15, 20, 30). */
  skipMinIntroSec: number;
  /** Triple the opening skip countdown on Episode 1 of Season 2+. */
  skipSeasonPremiere3x: boolean;
  uiScale: 100 | 115 | 130;
  /** Show the A−/A+ buttons in the catalog description panel. */
  descriptionFontControls: boolean;
  /** Use the webOS platform keyboard for input dialogs (false = in-app one). */
  nativeKeyboard: boolean;
  /** Description text scale in percent (75…175). */
  descriptionFontScale: number;
  /** Description poster size scale in percent (60…160). */
  descriptionPosterScale: number;
  /** Poster grid width in percent of the original 4-column tile (25…150). */
  tileScale: number;
  /** Font scale for catalog rows and tile captions (75…175). */
  catalogFontScale: number;
  /** EPG text scale in percent (75…175); independent of the catalog font. */
  epgFontScale: number;
  /** ISO-3166 alpha-2 codes hidden across catalogs (from flag emoji). */
  hiddenCountries: string[];
  /** Source tile size in percent (50…150); 100 = three tiles per row. */
  sourcesTileScale: number;
  /** Built-in or custom skin id. */
  skin: string;
  /** Downloaded colour-only skins. */
  customSkins: SkinDefinition[];
  /** Seconds of inactivity before the OLED screensaver; 0 disables it. */
  screensaverSec: number;
  animations: boolean;
  hideCursor: boolean;
  accent: Accent;
  epgUrl: string;
  refreshHours: number;
  includeVod: boolean;
  /** Sends anonymous technical logs on fatal playback errors (opt-in). */
  autoReportErrors: boolean;
  /** Automatically check for app updates on startup and open the update dialog. */
  checkUpdatesOnStart: boolean;
  /** Optional UDP-to-HTTP proxy base URL (udpxy), e.g. http://192.168.1.1:4022. */
  udpxyUrl: string;
  /** Subtitle font scale in percent (60…200). */
  subtitleFontScale: number;
  /** Subtitle vertical offset from bottom in percent of viewport height (2…40). */
  subtitleBottomPct: number;
  /** Subtitle delay/sync offset in seconds (-30…+30). */
  subtitleDelaySec: number;
  /** Subtitle background opacity in percent (0…90). */
  subtitleBgOpacity: number;
  /** Subtitle text colour. */
  subtitleColor: SubtitleColor;
  /** Subtitle line-height in percent (100…220). */
  subtitleLineHeight: number;
}

/**
 * Shared TV guides, comma-separated. The small feed (9 MB) arrives in seconds
 * and carries every channel icon; the full archive (50 MB gzip, 458 MB of XML)
 * carries the complete schedule and descriptions for ~1.5 days.
 */
export const DEFAULT_EPG_URL = 'http://epg.one/epg2.xml, http://epg.one/edem.xml.gz';
/** The default shipped in 3.1.8; its schedule is truncated around noon. */
const TRUNCATED_EPG_URL = 'http://epg.one/epg2.xml';

export const DEFAULT_SETTINGS: Settings = {
  settingsVersion: 3,
  language: 'ru',
  startScreen: 'playlist',
  defaultSourceId: '',
  timezoneOffset: 0,
  playerEngine: 'auto',
  torrentEnginePriority: [...DEFAULT_TORRENT_ENGINE_PRIORITY],
  externalPlayerId: '',
  externalPlayerName: '',
  bufferSec: 30,
  timeoutSec: 25,
  quality: 'auto',
  autoplay: true,
  skipIntroEnabled: true,
  skipPreviewEnabled: true,
  skipCountdownSec: 6,
  skipMinIntroSec: 10,
  skipSeasonPremiere3x: true,
  uiScale: 100,
  descriptionFontControls: true,
  nativeKeyboard: true,
  descriptionFontScale: 100,
  descriptionPosterScale: 100,
  tileScale: 33,
  catalogFontScale: 100,
  epgFontScale: 100,
  hiddenCountries: [],
  sourcesTileScale: 100,
  skin: 'default',
  customSkins: [],
  screensaverSec: 300,
  animations: false,
  hideCursor: true,
  accent: 'blue',
  epgUrl: DEFAULT_EPG_URL,
  refreshHours: 12,
  includeVod: true,
  autoReportErrors: false,
  checkUpdatesOnStart: true,
  udpxyUrl: '',
  subtitleFontScale: 100,
  subtitleBottomPct: 6,
  subtitleDelaySec: 0,
  subtitleBgOpacity: 60,
  subtitleColor: 'white',
  subtitleLineHeight: 130,
};

const SETTINGS_KEY = 'asp4.settings.v1';

function sanitise(input: Partial<Settings> | null | undefined): Settings {
  const value = { ...DEFAULT_SETTINGS, ...(input || {}) };
  value.settingsVersion = 3;
  if (!['ru', 'en'].includes(value.language)) value.language = DEFAULT_SETTINGS.language;
  if ((value.startScreen as string) === 'home' || (value.startScreen as string) === 'tv') value.startScreen = 'playlist';
  if (!['playlist', 'sources'].includes(value.startScreen)) value.startScreen = DEFAULT_SETTINGS.startScreen;
  value.defaultSourceId = String(value.defaultSourceId || '').trim().slice(0, 80);
  if (!['auto', 'native', 'hlsjs', 'mse'].includes(value.playerEngine)) value.playerEngine = DEFAULT_SETTINGS.playerEngine;
  {
    const valid = Array.isArray(input?.torrentEnginePriority)
      ? input!.torrentEnginePriority.filter((id): id is TorrentEngineId =>
          DEFAULT_TORRENT_ENGINE_PRIORITY.includes(id as TorrentEngineId),
        )
      : [];
    const deduped: TorrentEngineId[] = [];
    for (const id of valid) {
      if (!deduped.includes(id)) deduped.push(id);
    }
    for (const id of DEFAULT_TORRENT_ENGINE_PRIORITY) {
      if (!deduped.includes(id)) deduped.push(id);
    }
    value.torrentEnginePriority = deduped;
  }
  const rawExt = String(value.externalPlayerId || '').trim().slice(0, 80);
  value.externalPlayerId =
    rawExt === '' || rawExt === 'ask' || /^[a-z0-9][a-z0-9._-]{2,63}$/i.test(rawExt) ? rawExt : '';
  value.externalPlayerName =
    value.externalPlayerId && value.externalPlayerId !== 'ask'
      ? String(value.externalPlayerName || '').trim().slice(0, 80)
      : '';
  if (!['auto', '1080', '720', '480'].includes(value.quality as string)) value.quality = DEFAULT_SETTINGS.quality;
  if (![100, 115, 130].includes(value.uiScale)) value.uiScale = DEFAULT_SETTINGS.uiScale;
  value.descriptionFontControls = value.descriptionFontControls !== false;
  value.nativeKeyboard = value.nativeKeyboard !== false;
  // Boolean fields default true unless explicitly disabled; autoReportErrors and animations default false.
  value.autoplay = value.autoplay !== false;
  value.skipIntroEnabled = value.skipIntroEnabled !== false;
  value.skipPreviewEnabled = value.skipPreviewEnabled !== false;
  const sc = Number(value.skipCountdownSec);
  value.skipCountdownSec = [3, 5, 6, 8, 10, 15].includes(sc) ? sc : DEFAULT_SETTINGS.skipCountdownSec;
  const sm = Number(value.skipMinIntroSec);
  value.skipMinIntroSec = [5, 8, 10, 15, 20, 30].includes(sm) ? sm : DEFAULT_SETTINGS.skipMinIntroSec;
  value.skipSeasonPremiere3x = value.skipSeasonPremiere3x !== false;
  value.animations = value.animations === true;
  value.hideCursor = value.hideCursor !== false;
  value.includeVod = value.includeVod !== false;
  value.autoReportErrors = value.autoReportErrors === true;
  value.checkUpdatesOnStart = value.checkUpdatesOnStart !== false;
  value.subtitleFontScale = Math.min(200, Math.max(60, Math.round((Number(value.subtitleFontScale) || 100) / 10) * 10));
  value.subtitleBottomPct = Math.min(40, Math.max(2, Math.round((Number(value.subtitleBottomPct) ?? 6) / 2) * 2));
  value.subtitleDelaySec = Math.min(30, Math.max(-30, Math.round((Number(value.subtitleDelaySec) || 0) * 2) / 2));
  value.subtitleBgOpacity = Math.min(90, Math.max(0, Math.round((Number(value.subtitleBgOpacity) ?? 60) / 10) * 10));
  if (!['white', 'yellow', 'cyan', 'green'].includes(value.subtitleColor)) {
    value.subtitleColor = DEFAULT_SETTINGS.subtitleColor;
  }
  value.subtitleLineHeight = Math.min(220, Math.max(100, Math.round((Number(value.subtitleLineHeight) || 130) / 10) * 10));
  value.descriptionFontScale = Math.min(
    175,
    Math.max(75, Math.round((Number(value.descriptionFontScale) || 100) / 5) * 5),
  );
  value.descriptionPosterScale = Math.min(
    160,
    Math.max(60, Math.round((Number(value.descriptionPosterScale) || 100) / 10) * 10),
  );
  value.tileScale = Math.min(150, Math.max(25, Math.round(Number(value.tileScale) || 33)));
  value.catalogFontScale = Math.min(
    175,
    Math.max(75, Math.round((Number(value.catalogFontScale) || 100) / 5) * 5),
  );
  value.epgFontScale = Math.min(
    175,
    Math.max(75, Math.round((Number(value.epgFontScale) || 100) / 5) * 5),
  );
  value.hiddenCountries = Array.isArray(value.hiddenCountries)
    ? [...new Set(value.hiddenCountries.filter((code): code is string => typeof code === 'string' && /^[A-Z]{2}$/.test(code)))]
    : [];
  value.sourcesTileScale = Math.min(
    150,
    Math.max(50, Math.round((Number(value.sourcesTileScale) || 100) / 10) * 10),
  );
  value.customSkins = sanitizeCustomSkins(value.customSkins);
  if (![...builtInSkins, ...value.customSkins].some((skin) => skin.id === value.skin)) {
    value.skin = 'default';
  }
  value.screensaverSec = [0, 5, 60, 300, 600].includes(Number(value.screensaverSec)) ? Number(value.screensaverSec) : 300;
  if (!['blue', 'violet', 'green', 'amber'].includes(value.accent)) value.accent = DEFAULT_SETTINGS.accent;
  value.timezoneOffset = Math.max(-12, Math.min(14, Number(value.timezoneOffset) || 0));
  value.bufferSec = Math.max(5, Math.min(120, Number(value.bufferSec) || DEFAULT_SETTINGS.bufferSec));
  value.timeoutSec = Math.max(5, Math.min(120, Number(value.timeoutSec) || DEFAULT_SETTINGS.timeoutSec));
  value.refreshHours = Math.max(1, Math.min(168, Number(value.refreshHours) || DEFAULT_SETTINGS.refreshHours));
  value.epgUrl = String(value.epgUrl || '').trim().slice(0, 2000);
  value.udpxyUrl = String(value.udpxyUrl || '').trim().replace(/\/+$/, '').slice(0, 200);
  // Pre-4.0 / removed identity fields: drop stale legacy keys so old
  // persisted settings never keep them around.
  const raw = value as Partial<Settings> & Record<string, unknown>;
  delete raw.torrserveEnabled;
  delete raw.torrserveUrl;
  delete raw.eimInput;
  delete raw.sendIdentity;
  delete raw.deviceMac;
  delete raw.deviceId;
  delete raw.userAgent;
  delete raw.proxyTemplate;
  delete raw.debugLog;
  delete raw.diagLog;
  return value;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const stored = JSON.parse(raw) as Partial<Settings>;
    if (stored.epgUrl === TRUNCATED_EPG_URL) {
      // 3.1.8 shipped only the small feed, whose schedule stops around noon.
      stored.epgUrl = DEFAULT_EPG_URL;
    } else if (!stored.settingsVersion && !stored.epgUrl) {
      // Settings from before 3.1.8 had no shared guide at all.
      stored.epgUrl = DEFAULT_EPG_URL;
    }
    return sanitise(stored);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export const settings = signal<Settings>(loadSettings());
export const lang = computed(() => settings.value.language);

let pendingWriteTimer: ReturnType<typeof setTimeout> | undefined;

function writeSettingsNow(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.value));
  } catch {
    /* storage may be full or blocked – the app keeps working in memory */
  }
}

export function flushSettingsWrite(): void {
  if (pendingWriteTimer === undefined) return;
  clearTimeout(pendingWriteTimer);
  pendingWriteTimer = undefined;
  writeSettingsNow();
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', () => flushSettingsWrite());
}

export function saveSettings(next: Settings): void {
  if (pendingWriteTimer !== undefined) {
    clearTimeout(pendingWriteTimer);
    pendingWriteTimer = undefined;
  }
  settings.value = sanitise(next);
  writeSettingsNow();
  // Modules subscribe through sp.events.on('settings:changed'). The emitter
  // lives in modules/events (no runtime imports), so this stays cycle-free.
  emitModuleEvent('settings:changed');
}

export function updateSettings(patch: Partial<Settings>): void {
  saveSettings({ ...settings.value, ...patch });
}

export function updateSettingsDebounced(patch: Partial<Settings>, delayMs = 400): void {
  settings.value = sanitise({ ...settings.value, ...patch });
  if (pendingWriteTimer !== undefined) clearTimeout(pendingWriteTimer);
  pendingWriteTimer = setTimeout(() => {
    pendingWriteTimer = undefined;
    writeSettingsNow();
  }, Math.max(0, delayMs));
  emitModuleEvent('settings:changed');
}

export function resetSettings(): void {
  saveSettings({ ...DEFAULT_SETTINGS });
}

const ACCENTS: Record<Accent, { main: string; second: string; soft: string }> = {
  blue: { main: '#5b8cff', second: '#8b5cf6', soft: 'rgba(91,140,255,.35)' },
  violet: { main: '#a78bfa', second: '#f472b6', soft: 'rgba(167,139,250,.35)' },
  green: { main: '#34d399', second: '#22d3ee', soft: 'rgba(52,211,153,.32)' },
  amber: { main: '#fbbf24', second: '#fb7185', soft: 'rgba(251,191,36,.32)' },
};

const RADII = {
  sharp: { xl: '0.45rem', lg: '0.32rem', base: '0.22rem', sm: '0.12rem' },
  soft: { xl: '1.9rem', lg: '1.35rem', base: '1rem', sm: '0.7rem' },
  round: { xl: '2.3rem', lg: '1.7rem', base: '1.25rem', sm: '0.9rem' },
};

const FONTS = {
  sans: "'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "Consolas, 'Courier New', monospace",
};

/** Applies theme tokens to <html> whenever settings change. */
export function installTheme(): void {
  effect(() => {
    const current = settings.value;
    const root = document.documentElement;
    const skin = getSkin(current.skin, current.customSkins);
    const tokens = resolveSkinTokens(skin);
    const accent = skin.id === 'default' ? ACCENTS[current.accent] : null;
    const accentMain = accent?.main || tokens.accent;
    const accentSecond = accent?.second || tokens.accent2;
    const accentSoft = accent?.soft || tokens.accentSoft;
    const accentRgb = colorToRgb(accentMain) || colorToRgb(BASE_TOKENS.accent) || '91, 140, 255';
    const accent2Rgb = colorToRgb(accentSecond) || colorToRgb(BASE_TOKENS.accent2) || '139, 92, 246';
    const glow1 = skin.id === 'default' ? `rgba(${accentRgb}, 0.16)` : tokens.glow1;
    const glow2 = skin.id === 'default' ? `rgba(${accent2Rgb}, 0.13)` : tokens.glow2;
    const radii = RADII[skin.radius];
    const backgroundImage = skin.backgroundImage
      ? new URL(skin.backgroundImage, document.baseURI).href
      : '';
    const scrim = skin.scrim || 'rgba(0, 0, 0, 0.28)';
    const bodyBg = backgroundImage
      ? `linear-gradient(${scrim}, ${scrim}), url("${backgroundImage}") center / cover no-repeat, ${tokens.bg0}`
      : skin.body === 'flat'
        ? tokens.bg0
        : `radial-gradient(70rem 40rem at 12% -10%, ${glow1}, transparent 60%), ` +
          `radial-gradient(60rem 38rem at 100% 0%, ${glow2}, transparent 58%), ` +
          `radial-gradient(50rem 35rem at 60% 110%, ${tokens.glow3}, transparent 60%), ` +
          `linear-gradient(180deg, ${tokens.bg0} 0%, ${tokens.bg1} 100%)`;

    root.style.setProperty('--bg-0', tokens.bg0);
    root.style.setProperty('--bg-1', tokens.bg1);
    root.style.setProperty('--bg-2', tokens.bg2);
    root.style.setProperty('--surface', tokens.surface);
    root.style.setProperty('--surface-2', tokens.surface2);
    root.style.setProperty('--surface-3', tokens.surface3);
    root.style.setProperty('--stroke', tokens.stroke);
    root.style.setProperty('--stroke-strong', tokens.strokeStrong);
    root.style.setProperty('--text', tokens.text);
    root.style.setProperty('--text-2', tokens.text2);
    root.style.setProperty('--text-3', tokens.text3);
    root.style.setProperty('--accent', accentMain);
    root.style.setProperty('--accent-2', accentSecond);
    root.style.setProperty('--accent-soft', accentSoft);
    root.style.setProperty('--accent-rgb', accentRgb);
    root.style.setProperty('--accent2-rgb', accent2Rgb);
    root.style.setProperty('--danger', tokens.danger);
    root.style.setProperty('--ok', tokens.ok);
    root.style.setProperty('--warn', tokens.warn);
    root.style.setProperty('--body-bg', bodyBg);
    root.style.setProperty('--font-ui', FONTS[skin.font]);
    root.style.setProperty('--radius-xl', radii.xl);
    root.style.setProperty('--radius-lg', radii.lg);
    root.style.setProperty('--radius', radii.base);
    root.style.setProperty('--radius-sm', radii.sm);
    root.style.setProperty('--ui-scale', String(current.uiScale / 100));
    root.style.setProperty('--tile-scale', String(current.tileScale / 100));
    root.style.setProperty('--list-font-scale', String(current.catalogFontScale / 100));
    root.style.setProperty('--epg-scale', String(current.epgFontScale / 100));
    root.dataset.skin = skin.id;
    root.dataset.animations = current.animations ? 'on' : 'off';
    root.dataset.hideCursor = current.hideCursor ? 'on' : 'off';
    root.lang = current.language;
  });
}
