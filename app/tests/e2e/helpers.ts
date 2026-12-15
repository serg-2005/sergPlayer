import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import type { MediaItem, Route, SourceType } from '../../src/data/models';
import { TERMS_VERSION } from '../../src/core/legal';

export interface AppApi {
  [key: string]: unknown;
  routeStack: { value: { name: string }[] };
  player: {
    value: {
      open: boolean;
      status: string;
      item?: { name: string; id?: string; url?: string };
      sourceId?: string;
      engine?: string;
      live: boolean;
      duration: number;
      currentTime: number;
      channelList: boolean;
      error?: string;
      queue: { name: string }[];
      queueIndex: number;
      favorite: boolean;
      audioTracks: { id: number | string; name: string; lang?: string }[];
      audioIndex: number;
      subtitleTracks: { id: number | string; name: string; lang?: string }[];
      subtitleIndex: number;
      levels: { index: number; label: string; bitrate?: number }[];
      levelIndex: number;
    };
  };
  /** TV guide state per source id, as published by the EPG store. */
  epgRuntimes: {
    value: Record<string, { state: string; error?: string; data?: { channels: unknown[]; programmes: unknown[] } }>;
  };
  settings: {
    value: {
      language: string;
      epgUrl: string;
      timezoneOffset: number;
      descriptionFontScale: number;
      descriptionFontControls: boolean;
      defaultSourceId: string;
      adsEnabled: boolean;
      adsEveryN: number;
      adsFeedUrl: string;
    };
  };
  sources: { value: { id: string; name: string }[] };
  focusDebug: () => { scope: string; text: string } | null;
  navigate: (route: Route) => void;
  openSourceDialog: () => void;
  addSource: (config: { name: string; type: SourceType; url: string }) => { id: string };
  playerController: {
    open: (items: MediaItem[], index: number, sourceId: string, sourceName: string) => void;
    close: () => void;
  };
  /** Test hooks for module installation (see app/src/main.tsx). */
  installModuleForTest: (base64: string) => Promise<{ ok: boolean; error?: string }>;
  uninstallModuleForTest: (id: string) => Promise<{ ok: boolean; error?: string }>;
  /** Writes a module setting exactly like the module API would (see main.tsx). */
  setModuleSettingForTest: (moduleId: string, key: string, value: unknown) => Promise<void>;
  /** F1b backup hooks: build a zip as base64 / restore a base64 zip. */
  buildBackupForTest: (
    selection: {
      plugins: 'all' | string[];
      engines: 'all' | string[];
      parsers: 'all' | string[];
      settings: 'all' | string[];
      sources: 'all' | string[];
      skins: 'all' | string[];
      favorites: boolean;
      history: boolean;
    },
  ) => Promise<string>;
  restoreBackupForTest: (
    base64: string,
  ) => Promise<{
    modules: { id: string; name: string; ok: boolean; skipped?: boolean; error?: string }[];
    settings: boolean;
    sources: number;
    skins: number;
    favorites: boolean;
    history: boolean;
  }>;
  /** Ads hook: validate a raw feed and publish it (see main.tsx). */
  setAdsFeedForTest: (feed: unknown) => Promise<unknown>;
}

declare global {
  interface Window {
    __asp: AppApi;
  }
}

// ─── module archives for tests ──────────────────────────────────────────────

const MODULES_ROOT = join(process.cwd(), '..', 'modules');

/** Resolves a module id to its directory: a directory name wins, otherwise
 *  the directory whose manifest.id matches (e.g. sp.torrserve → torrserve). */
function moduleDir(id: string): string {
  const direct = join(MODULES_ROOT, id);
  if (existsSync(join(direct, 'manifest.json'))) return direct;
  for (const name of readdirSync(MODULES_ROOT)) {
    const full = join(MODULES_ROOT, name);
    if (!statSync(full).isDirectory() || name === 'dist') continue;
    try {
      const manifest = JSON.parse(readFileSync(join(full, 'manifest.json'), 'utf8'));
      if (manifest.id === id) return full;
    } catch {
      /* not a module */
    }
  }
  return direct;
}

/** Zips modules/<id> (the same layout build.mjs uses) and returns its bytes. */
export function buildModuleZipBytes(id: string): Uint8Array {
  const dir = moduleDir(id);
  const files: Record<string, Uint8Array> = {};
  const walk = (current: string): void => {
    for (const name of readdirSync(current)) {
      const full = join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else {
        const rel = full.slice(dir.length + 1).replace(/\\/g, '/');
        const buffer = readFileSync(full);
        files[rel] = /\.(json|js|txt|md)$/.test(name) ? strToU8(buffer.toString('utf8')) : new Uint8Array(buffer);
      }
    }
  };
  walk(dir);
  return zipSync(files, { level: 6 });
}

/** Installs a module from `modules/<id>` through the app's test hook. */
export async function installModuleForTest(page: Page, id: string): Promise<void> {
  const bytes = buildModuleZipBytes(id);
  const base64 = Buffer.from(bytes).toString('base64');
  const result = await page.evaluate((data) => window.__asp.installModuleForTest(data), base64);
  expect(result?.ok, `module ${id} install: ${result?.error ?? 'unknown error'}`).toBe(true);
}


export async function waitForApp(page: Page): Promise<void> {
  await page.addInitScript((terms) => {
    try {
      localStorage.setItem('asp4.noSeed', '1');
      // First-run EULA gate: tests would otherwise stop on the terms screen.
      localStorage.setItem('asp4.terms.accepted', terms);
      if (!localStorage.getItem('asp4.settings.v1')) {
        // Keep E2E offline: the product default points at a shared EPG feed.
        localStorage.setItem(
          'asp4.settings.v1',
          JSON.stringify({ sendIdentity: false, settingsVersion: 2, epgUrl: '', nativeKeyboard: false }),
        );
      }
    } catch {
      /* ignore */
    }
  }, TERMS_VERSION);
  await page.goto('/');
  await page.waitForFunction(() => !!window.__asp);
  await expect(page.getByText('sergPlayer', { exact: true }).first()).toBeVisible();
}

export async function addDemoThroughUi(page: Page): Promise<void> {
  await waitForApp(page);
  // With no default playlist the product starts on Sources; this legacy helper
  // exercises the Home onboarding button.
  await page.evaluate(() => window.__asp.navigate({ name: 'home' }));
  await page.getByRole('button', { name: 'Попробовать демо' }).click();
  await page.waitForFunction(() => window.__asp.sources.value.some((source) => source.id === 'demo-m3u'));
  // The user-facing demo opens the catalog. Legacy TV-screen tests still need
  // the channel list, so open it explicitly through the route.
  await page.evaluate(() => window.__asp.navigate({ name: 'tv', sourceId: 'demo-m3u' }));
  await expect(page.locator('.tv-layout')).toBeVisible();
  await page.waitForFunction(() => document.querySelectorAll('.channels-list .channel-row').length > 0);
}

export async function state(page: Page): Promise<AppApi['player']['value']> {
  return page.evaluate(() => window.__asp.player.value);
}

export async function focusText(page: Page): Promise<string> {
  return page.evaluate(() => window.__asp.focusDebug()?.text || '');
}

export async function pressCode(page: Page, keyCode: number): Promise<void> {
  await page.evaluate((code) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'keyCode', { value: code });
    window.dispatchEvent(event);
  }, keyCode);
  await page.waitForTimeout(250);
}

export async function goToTv(page: Page): Promise<void> {
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('.tv-layout')).toBeVisible();
}

export async function focusScope(page: Page): Promise<string> {
  return page.evaluate(() => window.__asp.focusDebug()?.scope || '');
}

export async function railTo(page: Page, label: string): Promise<void> {
  // The rail is a horizontal top bar: enter it with Left (walks to the left
  // edge first), clamp to the first item, then step right to the target.
  for (let i = 0; i < 8; i++) {
    if ((await focusScope(page)) === 'rail') break;
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(80);
  }
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('ArrowLeft');
  }
  for (let i = 0; i < 12; i++) {
    const current = await focusText(page);
    if (current === label) break;
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(60);
  }
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
}

/** Expands a collapsed module kind group ("Плагины"/"Движки") when needed. */
export async function openModuleGroup(page: Page, label: string): Promise<void> {
  if (await page.locator('.list-row[data-item-id]').count()) return;
  const group = page.getByRole('button', { name: label, exact: true });
  if (await group.count()) await group.click();
  await page.waitForTimeout(250);
}
