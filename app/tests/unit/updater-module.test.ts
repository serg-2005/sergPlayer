import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  InstalledModuleSummary,
  MenuEntryDef,
  ModuleEvent,
  ModuleEventPayloads,
  ModuleInstallUrlResult,
  SpApi,
} from '../../src/modules/types';

const UPDATER_DIR = join(process.cwd(), '..', 'modules', 'updater');

interface UpdaterHarness {
  menus: MenuEntryDef[];
  installed: string[];
  toasts: { text: string; tone?: string }[];
  allowedHosts: string[][];
  settings: Map<string, unknown>;
  storage: Map<string, unknown>;
  emitReady: () => void;
  uninstall: () => void;
}

function createUpdaterHarness(opts: {
  installedModules: InstalledModuleSummary[];
  responses: Record<string, unknown>;
  onSelect?: (title: string, options: { value: string; label: string }[]) => string | null;
  onConfirm?: (title: string, text: string) => boolean;
  initialSettings?: Record<string, unknown>;
  initialStorage?: Record<string, unknown>;
}): UpdaterHarness {
  const manifest = JSON.parse(readFileSync(join(UPDATER_DIR, 'manifest.json'), 'utf8')) as {
    strings: { ru: Record<string, string>; en: Record<string, string> };
    settings?: { key: string; default?: unknown }[];
  };
  const code = readFileSync(join(UPDATER_DIR, 'main.js'), 'utf8');

  const settings = new Map<string, unknown>();
  for (const def of manifest.settings ?? []) {
    if (def.default !== undefined) settings.set(def.key, def.default);
  }
  for (const [k, v] of Object.entries(opts.initialSettings ?? {})) settings.set(k, v);

  const storage = new Map<string, unknown>(Object.entries(opts.initialStorage ?? {}));
  const menus: MenuEntryDef[] = [];
  const installed: string[] = [];
  const toasts: { text: string; tone?: string }[] = [];
  const allowedHosts: string[][] = [];
  const readyListeners = new Set<() => void>();

  const sp = {
    moduleId: 'sp.updater',
    apiVersion: 1,
    registerEngine: () => {},
    registerParser: () => {},
    registerUrlHandler: () => {},
    registerInfoProvider: () => {},
    registerGate: () => {},
    registerMenu: (def: Omit<MenuEntryDef, 'moduleId'>) => {
      menus.push({ ...def, moduleId: 'sp.updater' });
    },
    registerSettings: () => {},
    sources: { list: () => [] },
    modules: {
      list: () => opts.installedModules,
      installFromUrl: async (url: string): Promise<ModuleInstallUrlResult> => {
        installed.push(url);
        return { ok: true, id: url, version: '9.9.9' };
      },
    },
    settings: {
      get: <T>(key: string, fallback: T): T => (settings.has(key) ? (settings.get(key) as T) : fallback),
      set: async (key: string, value: unknown) => {
        settings.set(key, value);
      },
      changed: () => () => {},
    },
    storage: {
      get: async <T>(key: string): Promise<T | null> => (storage.has(key) ? (storage.get(key) as T) : null),
      set: async (key: string, value: unknown) => {
        storage.set(key, value);
      },
      remove: async (key: string) => {
        storage.delete(key);
      },
    },
    service: { start: async () => null, keepAlive: () => {} },
    files: { read: async () => null },
    http: {
      fetchText: async (url: string) => {
        if (url in opts.responses) {
          const val = opts.responses[url];
          return typeof val === 'string' ? val : JSON.stringify(val);
        }
        throw new Error(`404: ${url}`);
      },
      fetchProxied: async (url: string) => {
        if (url in opts.responses) {
          const val = opts.responses[url];
          return typeof val === 'string' ? val : JSON.stringify(val);
        }
        throw new Error(`Proxy 404: ${url}`);
      },
      allowProxyHosts: (hosts: string[]) => {
        allowedHosts.push(hosts);
      },
    },
    parsers: { forEngine: () => [] },
    utils: {
      hashString: (s: string) => s,
      cleanLabel: (s: string) => s,
      resolveUrl: (target: string, base?: string) => new URL(target, base).toString(),
      mediaKind: () => 'item' as const,
      isMediaUrl: () => false,
    },
    config: { proxyTemplate: () => '', timeoutSec: () => 25 },
    ui: {
      toast: (text: string, tone?: 'info' | 'success' | 'error') => {
        toasts.push({ text, tone });
      },
      confirm: async (title: string, text: string) => (opts.onConfirm ? opts.onConfirm(title, text) : true),
      select: async <T extends string>(title: string, options: { value: T; label: string }[]) =>
        (opts.onSelect ? (opts.onSelect(title, options) as T | null) : null),
      input: async () => null,
    },
    playback: { open: () => {} },
    events: {
      on: <E extends ModuleEvent>(event: E, cb: (payload: ModuleEventPayloads[E]) => void) => {
        if (event === 'modules:ready') readyListeners.add(cb as () => void);
        return () => {
          readyListeners.delete(cb as () => void);
        };
      },
      emit: () => {},
      emitLocal: () => {},
      onLocal: () => () => {},
    },
    log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    t: (key: string, params?: Record<string, string | number>) => {
      let msg = manifest.strings.ru[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) msg = msg.split(`{${k}}`).join(String(v));
      }
      return msg;
    },
    locale: () => 'ru' as const,
  };

  type RegisterFn = (api: SpApi) => { onUninstall?: () => void } | void;
  let registerFn: RegisterFn | null = null;
  (window as unknown as { __spModuleRegister?: (fn: RegisterFn) => void }).__spModuleRegister = (fn) => {
    registerFn = fn;
  };
  new Function(code)();
  if (!registerFn) throw new Error('sp.updater did not register');
  const exit = (registerFn as RegisterFn)(sp) || {};

  return {
    menus,
    installed,
    toasts,
    allowedHosts,
    settings,
    storage,
    emitReady: () => {
      for (const cb of readyListeners) cb();
    },
    uninstall: () => exit.onUninstall?.(),
  };
}

describe('sp.updater module', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { __spModuleRegister?: unknown }).__spModuleRegister;
  });

  it('auto-updates outdated enabled modules, respects deps and installs self last, with anti-loop cooldown', async () => {
    vi.useFakeTimers();
    const h = createUpdaterHarness({
      initialSettings: { sourceUrl: 'Webos-play/sergPlayer', autoUpdate: true, checkIntervalHours: '6' },
      installedModules: [
        { id: 'sp.engine.page', name: 'Page Engine', kind: 'engine', version: '1.0.0', enabled: true, builtin: false },
        { id: 'sp.parser.foo', name: 'Foo Parser', kind: 'parser', version: '1.0.0', enabled: true, builtin: false },
        { id: 'sp.parser.disabled', name: 'Disabled', kind: 'parser', version: '1.0.0', enabled: false, builtin: false },
        { id: 'sp.builtin', name: 'Builtin', kind: 'engine', version: '1.0.0', enabled: true, builtin: true },
        { id: 'sp.updater', name: 'Updater', kind: 'plugin', version: '1.0.0', enabled: true, builtin: false },
      ],
      responses: {
        'https://api.github.com/repos/Webos-play/sergPlayer/releases/latest': {
          tag_name: 'v4.7.0',
          assets: [
            { name: 'modules-index.json', browser_download_url: 'https://cdn.example/modules-index.json' },
            { name: 'sp.engine.page-1.1.0.zip', browser_download_url: 'https://cdn.example/page-1.1.0.zip' },
            { name: 'sp.parser.foo-1.2.0.zip', browser_download_url: 'https://cdn.example/foo-1.2.0.zip' },
            { name: 'sp.parser.disabled-2.0.0.zip', browser_download_url: 'https://cdn.example/disabled-2.0.0.zip' },
            { name: 'sp.updater-1.1.0.zip', browser_download_url: 'https://cdn.example/updater-1.1.0.zip' },
          ],
        },
        'https://cdn.example/modules-index.json': {
          schema: 1,
          modules: [
            { id: 'sp.updater', kind: 'plugin', name: 'Updater', version: '1.1.0', file: 'sp.updater-1.1.0.zip' },
            {
              id: 'sp.parser.foo',
              kind: 'parser',
              name: 'Foo',
              version: '1.2.0',
              requires: ['sp.engine.page', 'sp.missing.dep'],
              file: 'sp.parser.foo-1.2.0.zip',
            },
            { id: 'sp.engine.page', kind: 'engine', name: 'Page', version: '1.1.0', file: 'sp.engine.page-1.1.0.zip' },
            { id: 'sp.parser.disabled', kind: 'parser', name: 'Disabled', version: '2.0.0', file: 'sp.parser.disabled-2.0.0.zip' },
            { id: 'sp.private.only', kind: 'parser', name: 'Private', version: '1.0.0', file: 'sp.private-1.0.0.zip' },
          ],
        },
      },
    });

    await vi.advanceTimersByTimeAsync(11_000);

    // sp.parser.foo requires sp.engine.page -> engine must be updated before foo;
    // sp.updater must be updated strictly last; disabled/builtin/private skipped.
    expect(h.installed).toEqual([
      'https://cdn.example/page-1.1.0.zip',
      'https://cdn.example/foo-1.2.0.zip',
      'https://cdn.example/updater-1.1.0.zip',
    ]);
    expect(typeof h.storage.get('lastAutoCheckAt')).toBe('number');
    expect(String(h.settings.get('lastStatus') ?? '')).toContain('Обновлено: 3');

    // Re-registering right after self-update with persisted storage must NOT loop.
    const h2 = createUpdaterHarness({
      initialSettings: { sourceUrl: 'Webos-play/sergPlayer', autoUpdate: true, checkIntervalHours: '0' },
      initialStorage: Object.fromEntries(h.storage.entries()),
      installedModules: [
        { id: 'sp.updater', name: 'Updater', kind: 'plugin', version: '1.0.0', enabled: true, builtin: false },
      ],
      responses: {
        'https://api.github.com/repos/Webos-play/sergPlayer/releases/latest': {
          tag_name: 'v4.7.0',
          assets: [{ name: 'sp.updater-1.1.0.zip', browser_download_url: 'https://cdn.example/updater-1.1.0.zip' }],
        },
      },
    });
    await vi.advanceTimersByTimeAsync(11_000);
    expect(h2.installed).toEqual([]);

    h.uninstall();
    h2.uninstall();
  });

  it('supports direct modules-index.json with relative file URLs and installs missing deps in catalog menu', async () => {
    let seenOptions: { value: string; label: string }[] = [];
    const h = createUpdaterHarness({
      initialSettings: { sourceUrl: 'https://my.nas.local/sp/modules-index.json', autoUpdate: false },
      installedModules: [],
      responses: {
        'https://my.nas.local/sp/modules-index.json': {
          schema: 1,
          modules: [
            { id: 'sp.engine.custom', kind: 'engine', name: 'Custom Engine', version: '1.0.0', file: 'sp.engine.custom-1.0.0.zip' },
            {
              id: 'sp.parser.custom',
              kind: 'parser',
              name: 'Custom Parser',
              version: '1.0.0',
              requires: ['sp.engine.custom'],
              file: 'sp.parser.custom-1.0.0.zip',
            },
          ],
        },
      },
      onSelect: (_title, options) => {
        seenOptions = options;
        return 'sp.parser.custom';
      },
      onConfirm: () => true,
    });

    const catalogMenu = h.menus.find((m) => m.id === 'catalog');
    expect(catalogMenu).toBeDefined();
    catalogMenu?.onActivate();
    await new Promise((r) => setTimeout(r, 20));

    expect(seenOptions.map((o) => o.value)).toEqual(['sp.engine.custom', 'sp.parser.custom']);
    expect(h.installed).toEqual([
      'https://my.nas.local/sp/sp.engine.custom-1.0.0.zip',
      'https://my.nas.local/sp/sp.parser.custom-1.0.0.zip',
    ]);
    expect(h.allowedHosts.some((list) => list.includes('my.nas.local'))).toBe(true);
    h.uninstall();
  });

  it('falls back to release zip asset names when modules-index.json asset is absent', async () => {
    let pickedTitle = '';
    const h = createUpdaterHarness({
      initialSettings: { sourceUrl: 'https://github.com/custom-org/custom-repo', autoUpdate: false },
      installedModules: [
        { id: 'sp.parser.demo', name: 'Demo', kind: 'parser', version: '1.0.0', enabled: true, builtin: false },
      ],
      responses: {
        'https://api.github.com/repos/custom-org/custom-repo/releases/latest': {
          tag_name: 'v1.2.0',
          assets: [
            { name: 'sp.parser.demo-1.2.0.zip', browser_download_url: 'https://github.com/custom-org/custom-repo/releases/download/v1.2.0/sp.parser.demo-1.2.0.zip' },
          ],
        },
      },
      onSelect: (title, options) => {
        pickedTitle = title;
        return options[0]?.value ?? null;
      },
    });

    const checkMenu = h.menus.find((m) => m.id === 'check-updates');
    checkMenu?.onActivate();
    await new Promise((r) => setTimeout(r, 20));

    expect(pickedTitle).toContain('1');
    expect(h.installed).toEqual([
      'https://github.com/custom-org/custom-repo/releases/download/v1.2.0/sp.parser.demo-1.2.0.zip',
    ]);
    h.uninstall();
  });
});
