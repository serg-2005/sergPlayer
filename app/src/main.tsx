import './polyfills';
import { render } from 'preact';
import './ui/styles/theme.css';
import { App } from './ui/App';
import { routeStack, startRoute } from './core/router';
import { settings } from './core/settings';
import { sources } from './store/sources';
import { player, playerOpen } from './media/player-state';
import { playerController } from './media/player';
import { logger } from './core/logger';
import { focusDebug } from './core/focus';
import { openSourceDialog, openUpdateDialog } from './ui/components/Dialogs';
import { checkForUpdates, getSkippedUpdateVersion } from './core/updates';
import { STORE_SHELL } from './core/build';
import { watchPointerActivity } from './core/pointer-activity';
import { fetchWebOSDeviceInfo } from './core/platform';
import { hasDialog, toast } from './store/ui';
import { t } from './core/i18n';
import { addSource, ensureDefaultSources } from './store/sources';
import { STORE_BUILD } from './core/build';
import { ensurePlaylist, epgRuntimes, runtimes } from './store/data';
import { routeForSource } from './core/startup';
import { navigate } from './core/router';
import { initModules } from './modules/bootstrap';
import { createHostDeps } from './modules/deps';
import { createHostApi, hydrateModuleSettings } from './modules/host-api';
import { installModuleZip, uninstallModule } from './modules/installer';
import { installEmbeddedModules } from './core/embedded-modules';
import { hydratePosterCache } from './data/poster-cache';
import { base64ToBytes, buildBackup, bytesToBase64, restoreBackup, type BackupSelection } from './data/backup';
import { startTvChannelsBridge } from './core/tv-channels';

void (async () => {
  try {
  // Module system first: sources may load right after the first render and
  // need the bundled engines (and installed modules) to be registered.
  const boot = await initModules(createHostDeps());
  if (!boot.ok) {
    for (const error of boot.errors) logger.warn('modules', error);
  }

  // A full/home ipk carries its modules inside the package and marks index.html
  // with <meta name="sp-full">; install them before rendering Home so auto-sources
  // and showcase catalogs are immediately available on a fresh TV.
  await installEmbeddedModules();

  // Preload cached poster data URIs from IndexedDB before/alongside initial UI render.
  void hydratePosterCache();

  if (!STORE_BUILD) ensureDefaultSources();
  const defaultSource =
    settings.value.startScreen !== 'sources' && settings.value.defaultSourceId
      ? sources.value.find((source) => source.id === settings.value.defaultSourceId)
      : undefined;
  // The default playlist opens on top of Sources, so Back shows the list of
  // sources instead of leaving the app.
  routeStack.value = defaultSource ? [{ name: 'sources' }, routeForSource(defaultSource)] : [startRoute()];

  const root = document.getElementById('app');
  if (root) {
    const bootErr = document.getElementById('boot-error');
    if (bootErr) bootErr.remove();
    render(<App />, root);
  }

  // Android TV: expose the bridge callbacks and publish channel snapshots.
  startTvChannelsBridge();

  // Бут-прелоадер (котик) отработал своё: плавно убираем оверлей.
  const bootEl = document.getElementById('serg-boot');
  if (bootEl) {
    bootEl.classList.add('cat-preloader-hidden');
    setTimeout(() => bootEl.remove(), 600);
  }

  // The full TV guide is intentionally not fetched at startup: a 50 MB download
  // and parse would compete with the first remote presses. Screens that show TV
  // channels (or the player) start it themselves when they need it.

  // Debug/automation surface used by the diagnostics screen and E2E tests.
  // On a TV (file://) it is opt-in via localStorage 'asp4.debug'='1' so playback
  // can be driven over CDP for diagnostics without exposing it to normal users.
  let debugFlag = false;
  try {
    debugFlag = localStorage.getItem('asp4.debug') === '1';
  } catch {
    /* ignore */
  }
  const debugHost =
    import.meta.env.DEV || window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost' || debugFlag;

  if (debugHost) {
    window.__asp = {
      version: __APP_VERSION__,
    build: __BUILD_TIME__,
    settings,
    sources,
    player,
    playerController,
    routeStack,
    logger,
    focusDebug,
    navigate,
    openSourceDialog,
      addSource,
      ensurePlaylist,
      runtimes,
      epgRuntimes,
      // E2E/module tests install external modules at runtime through these
      // hooks (the module zip is passed as base64).
      installModuleForTest: async (base64: string) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const res = await installModuleZip(bytes, createHostDeps());
        return res;
      },
      uninstallModuleForTest: (id: string) => uninstallModule(id),
      // Writes a module setting exactly like the module API would (persists to
      // KV and fires the module's `settings.changed` listeners). Used by E2E
      // tests for plugins whose settings UI is not rendered yet.
      setModuleSettingForTest: async (moduleId: string, key: string, value: unknown) => {
        const api = createHostApi(moduleId, createHostDeps());
        await hydrateModuleSettings(moduleId);
        await api.settings.set(key, value);
      },
      // F1b backup/restore hooks for E2E: build a real zip (base64) and
      // restore it back through the production code path.
      buildBackupForTest: async (selection: BackupSelection) => bytesToBase64(await buildBackup(selection)),
      restoreBackupForTest: async (base64: string) => restoreBackup(base64ToBytes(base64)),
    };
  }

  watchPointerActivity();
  void fetchWebOSDeviceInfo();
  if (!STORE_SHELL && settings.value.checkUpdatesOnStart) {
    setTimeout(() => {
      if (!settings.value.checkUpdatesOnStart) return;
      void checkForUpdates().then((info) => {
        if (info?.hasUpdate && info.version !== getSkippedUpdateVersion()) {
          if (!playerOpen.value && !hasDialog()) {
            openUpdateDialog(info);
          } else {
            toast(t('update.availableToast', { version: info.version }), 'info', 5000);
          }
        }
      });
    }, 4500);
  }
  } catch (err) {
    console.error('[boot] fatal error', err);
    const root = document.getElementById('app') || document.body;
    const bootEl = document.getElementById('serg-boot');
    if (bootEl) bootEl.remove();
    if (root) {
      root.textContent = '';
      const box = document.createElement('div');
      box.style.cssText =
        'padding:48px;color:#fff;background:#111;font:24px/1.4 sans-serif;min-height:100vh;box-sizing:border-box;';
      const title = document.createElement('div');
      title.style.cssText = 'font-size:32px;font-weight:700;margin-bottom:16px;color:#ff6b6b;';
      title.textContent = 'sergPlayer startup error';
      const msg = document.createElement('pre');
      msg.style.cssText = 'white-space:pre-wrap;word-break:break-word;color:#ddd;margin:0;';
      msg.textContent = err instanceof Error ? err.stack || err.message : String(err);
      box.appendChild(title);
      box.appendChild(msg);
      root.appendChild(box);
    }
  }
})();

