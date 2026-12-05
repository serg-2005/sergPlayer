import { render } from 'preact';
import './ui/styles/theme.css';
import { App } from './ui/App';
import { routeStack, startRoute } from './core/router';
import { settings } from './core/settings';
import { sources } from './store/sources';
import { player } from './media/player-state';
import { playerController } from './media/player';
import { logger } from './core/logger';
import { LEGACY_FEATURES } from './core/legacy';
import { focusDebug } from './core/focus';
import { openSourceDialog } from './ui/components/Dialogs';
import { addDemoSources, addSource, ensureDefaultSources } from './store/sources';
import { STORE_BUILD } from './core/build';
import { ensurePlaylist, epgRuntimes, runtimes } from './store/data';
import { applyDetectedIdentity } from './core/identity';
import { routeForSource } from './core/startup';
import { navigate } from './core/router';
import { initModules } from './modules/bootstrap';
import { createHostDeps } from './modules/deps';
import { createHostApi, hydrateModuleSettings } from './modules/host-api';
import { installModuleZip, uninstallModule } from './modules/installer';
import { base64ToBytes, buildBackup, bytesToBase64, restoreBackup, type BackupSelection } from './data/backup';
import { initAds, setLocalAds } from './store/ads';
import { validateAdsFeed } from './data/ads';

void (async () => {
  // Module system first: sources may load right after the first render and
  // need the bundled engines (and installed modules) to be registered.
  const boot = await initModules(createHostDeps());
  if (!boot.ok) {
    for (const error of boot.errors) logger.warn('modules', error);
  }

  // Ads feed loads in the background; the first render never waits for it.
  initAds();

  if (!STORE_BUILD) ensureDefaultSources();
  const defaultSource =
    settings.value.startScreen !== 'sources' && settings.value.defaultSourceId
      ? sources.value.find((source) => source.id === settings.value.defaultSourceId)
      : undefined;
  // The default playlist opens on top of Sources, so Back shows the list of
  // sources instead of leaving the app.
  routeStack.value = defaultSource ? [{ name: 'sources' }, routeForSource(defaultSource)] : [startRoute()];
  void applyDetectedIdentity();

  const root = document.getElementById('app');
  if (root) render(<App />, root);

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
    legacy: LEGACY_FEATURES,
    focusDebug,
    navigate,
    openSourceDialog,
      addDemoSources,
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
      // E2E ads hook: validate a raw feed and publish it exactly like a phone
      // push would (setLocalAds writes the KV cache and fires the signal).
      setAdsFeedForTest: async (feed: unknown) => {
        const validated = validateAdsFeed(feed);
        if (!validated.ok) throw new Error(validated.error);
        await setLocalAds(validated.feed);
        return validated.feed;
      },
    };
  }
})();

