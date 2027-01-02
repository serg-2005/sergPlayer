import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { effect, signal } from '@preact/signals';
import { Lock } from 'lucide-preact';
import { closeDialog, dialogStack, hasDialog, openDialog, toast } from '../store/ui';
import { activateAppWindow, exitApp } from '../core/platform';
import { focusedElement, focusFirst, setActiveScope } from '../core/focus';
import { installInput, pushKeyHandler, setActionHandler } from '../core/input';
import { installGlobalErrorHandlers, logger } from '../core/logger';
import { installTheme } from '../core/settings';
import { lang, localizeText, t } from '../core/i18n';
import { goBack, route } from '../core/router';
import { playerController } from '../media/player';
import { cancelPreparing, player, playerOpen } from '../media/player-state';
import { hydrateModuleSettings } from '../modules/host-api';
import { gates } from '../modules/registry';
import type { GateDef } from '../modules/types';
import { AppShell } from './AppShell';
import { DialogLayer, openProfileSwitcherDialog } from './components/Dialogs';
import { activeProfile, activeProfileId, activeProfiles, profilesRegistry, switchProfile, verifyProfilePin } from '../store/profiles';
import { getPinLockoutRemainingSec, lockAdult } from '../store/security';
import { initAutoCloudSync } from '../data/cloud-sync';
import { PlayerLayer } from './components/PlayerLayer';
import { Toasts } from './Toasts';
import { Screensaver } from './components/Screensaver';
import { Snowfall } from './components/Snowfall';
import { BusyProgressStage, CatButterflyPreloader } from './components/CatButterflyPreloader';
import { TermsGate } from './components/TermsGate';
import { termsAccepted } from '../core/legal';
import { profileDeletionNotices } from '../store/profile-deletions';
import { deviceRemovalNotice } from '../store/device-removal';

/** Gate currently blocking the app (null = unlocked). */
const lockGate = signal<GateDef | null>(null);
const startupProfileLocked = signal<boolean>(false);
let askedProfileThisSession = false;
let appliedStartupProfile = false;

let gateRun: Promise<void> | null = null;

/**
 * Runs every registered gate in order. The first gate whose `check` resolves
 * false locks the app; a gate that throws is logged and skipped so a broken
 * module can never brick the player. Concurrent calls (startup + relaunch)
 * share one run.
 */
function runGates(): Promise<void> {
  if (gateRun) return gateRun;
  const run = (async () => {
    for (const gate of gates.value) {
      try {
        // Make the gate module's persisted settings visible to its sync
        // settings.get (relevant for modules installed after boot).
        await hydrateModuleSettings(gate.moduleId);
        const ok = await gate.check({ reason: lockGate.value ? 'relaunch' : 'startup' });
        if (!ok) {
          // The lock screen replaces the whole shell, so stop playback and
          // release the video element instead of leaving a zombie player.
          if (player.value.open) playerController.close();
          lockGate.value = gate;
          return;
        }
      } catch (error) {
        logger.warn('gates', `Гейт ${gate.id} завершился с ошибкой — пропускаем`, error);
      }
    }
    lockGate.value = null;
  })().finally(() => {
    if (gateRun === run) gateRun = null;
  });
  gateRun = run;
  return run;
}

function PreparingOverlay(): JSX.Element | null {
  const preparing = player.value.preparing;
  const open = playerOpen.value;

  useEffect(() => {
    if (open || !preparing) return;
    const remove = pushKeyHandler((command) => {
      if (hasDialog()) return false;
      if (command === 'back' || command === 'stop') {
        cancelPreparing();
        toast(t('torrent.cancelled'), 'info', 2000);
        return true;
      }
      // Block navigation/OK underneath while torrent metadata is loading.
      return true;
    });
    return remove;
  }, [open, Boolean(preparing)]);

  if (open || !preparing) return null;
  return (
    <BusyProgressStage
      label={preparing.status || preparing.title || t('common.loading')}
      title={preparing.status ? preparing.title : undefined}
      detail={preparing.detail}
      progress={preparing.progress}
      cancelHint={t('torrent.backToCancel')}
      onCancel={() => {
        cancelPreparing();
        toast(t('torrent.cancelled'), 'info', 2000);
      }}
    />
  );
}
/** Full-screen lock stub shown while a gate blocks the app. */
function GateLockScreen({ gate, onUnlock }: { gate: GateDef; onUnlock: () => void }): JSX.Element {
  return (
    <div class="gate-lock" data-nav-scope="content">
      <div class="gate-lock-card">
        <div class="gate-lock-icon">
          <Lock size={54} />
        </div>
        <div class="gate-lock-title">{localizeText(gate.title, lang.value) || t('app.name')}</div>
        <div class="gate-lock-hint">{t('gate.lockedHint')}</div>
        <button class="btn primary" data-focusable data-autofocus onClick={onUnlock}>
          {t('gate.unlock')}
        </button>
      </div>
    </div>
  );
}

export function App(): JSX.Element {
  const currentRoute = route.value;
  const [accepted, setAccepted] = useState(termsAccepted);

  useEffect(() => {
    installGlobalErrorHandlers();
    installTheme();
    const removeInput = installInput();
    setActionHandler((command) => {
      if (command === 'back') {
        if (hasDialog()) return closeDialog();
        if (player.value.preparing && !player.value.open) {
          cancelPreparing();
          toast(t('torrent.cancelled'), 'info', 2000);
          return true;
        }
        if (player.value.open) {
          playerController.close();
          setActiveScope('content');
          return true;
        }
        if (goBack()) return true;
        exitApp();
        return true;
      }
      if (command === 'exit') {
        exitApp();
        return true;
      }
      if (command === 'info' && player.value.open && !hasDialog()) {
        playerController.toggleInfo();
        return true;
      }
      return false;
    });
    logger.info('app', `sergPlayer ${__APP_VERSION__} запущен`, {
      ua: navigator.userAgent,
      screen: `${window.innerWidth}×${window.innerHeight}`,
    });
    return () => {
      removeInput();
      setActionHandler(null);
    };
  }, []);

  useEffect(() => {
    void runGates();
    // The app declares handlesRelaunch in appinfo: gates must be re-checked
    // when the user returns to the app. webOS delivers `webOSRelaunch` on
    // relaunch/foreground; the visibilitychange handler is the browser/dev
    // fallback covering the same scenario.
    const onRelaunch = (): void => {
      // appinfo.json declares handlesRelaunch: true, so webOS expects the app to
      // explicitly activate its window when launched again from the menu.
      lockAdult();
      activateAppWindow();
      void runGates();
    };
    document.addEventListener('webOSRelaunch', onRelaunch);
    const onVisible = (): void => {
      if (document.visibilityState === 'hidden') lockAdult();
      else if (document.visibilityState === 'visible') void runGates();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('webOSRelaunch', onRelaunch);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (hasDialog() || player.value.open) return;
      const cur = focusedElement();
      if (
        cur &&
        cur.closest('[data-nav-scope="content"]') &&
        !cur.closest('[aria-hidden="true"]') &&
        cur.getBoundingClientRect().width > 0
      ) {
        return;
      }
      if (!focusFirst('content')) {
        // Screens such as an empty Favorites list have no focusable rows.
        // Park the focus on the rail WITHOUT opening it: the drawer starts
        // collapsed and must not pop open on its own at startup.
        setActiveScope('rail', { pin: false });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [currentRoute]);

  useEffect(() => {
    if (playerOpen.value) {
      if (!player.value.resumeOffer) setActiveScope('overlay', { focus: false });
    } else if (!hasDialog()) {
      setActiveScope('content');
    }
  }, [playerOpen.value]);

  useEffect(() => {
    if (lockGate.value) {
      requestAnimationFrame(() => focusFirst('content'));
    }
  }, [lockGate.value]);

  useEffect(() => {
    const offNotice = effect(() => {
      if (lockGate.value || !accepted) return;
      const notice = profileDeletionNotices.value[0];
      if (!notice) return;
      const stack = dialogStack.value;
      const already = stack.some(
        (d) => d.kind === 'profileDeletedNotice' && d.noticeId === notice.noticeId,
      );
      if (already) return;
      // Queue one profile deletion notice at a time so closing one never leaves a stale duplicate underneath.
      if (stack.some((d) => d.kind === 'profileDeletedNotice')) return;
      openDialog({
        kind: 'profileDeletedNotice',
        noticeId: notice.noticeId,
        profileId: notice.profileId,
        profileName: notice.profileName,
        fromDevice: notice.fromDevice,
      });
    });
    return () => offNotice();
  }, [accepted]);

  useEffect(() => {
    let lastKey = '';
    const offNotice = effect(() => {
      if (lockGate.value || !accepted) return;
      const notice = deviceRemovalNotice.value;
      if (!notice) {
        lastKey = '';
        return;
      }
      const key = `${notice.at}:${notice.fromDevice}`;
      if (key === lastKey) return;
      if (dialogStack.value.some((d) => d.kind === 'deviceRemovedNotice')) return;
      lastKey = key;
      openDialog({ kind: 'deviceRemovedNotice', fromDevice: notice.fromDevice });
    });
    return () => offNotice();
  }, [accepted]);

  useEffect(() => {
    if (!accepted || lockGate.value) return;
    initAutoCloudSync();
    const promptStartupPin = (target: ReturnType<typeof activeProfile.peek>): void => {
      startupProfileLocked.value = true;
      requestAnimationFrame(() => {
        openDialog({
          kind: 'input',
          title: t('profiles.pinEnter', { name: target.name }),
          value: '',
          password: true,
          numeric: true,
          maxLength: 4,
          language: 'en',
          onApply: (entered) => {
            const wait = getPinLockoutRemainingSec();
            if (wait > 0) {
              toast(t('profiles.pinLockedWait', { sec: wait }), 'error', 2500);
              return false;
            }
            if (verifyProfilePin(target, entered)) {
              setTimeout(() => {
                if (activeProfileId.value !== target.id) switchProfile(target.id);
                startupProfileLocked.value = false;
              }, 0);
              return;
            }
            toast(t('profiles.pinWrong'), 'error', 2500);
            return false;
          },
          onCancel: () => {
            if (!startupProfileLocked.value) return;
            if (activeProfiles.value.length > 1) {
              requestAnimationFrame(() =>
                openProfileSwitcherDialog(false, {
                  locked: true,
                  onUnlocked: () => {
                    startupProfileLocked.value = false;
                  },
                }),
              );
            } else {
              promptStartupPin(target);
            }
          },
        });
      });
    };
    if (!appliedStartupProfile) {
      appliedStartupProfile = true;
      const reg = profilesRegistry.value;
      if (reg.askOnStart && activeProfiles.value.length > 1) {
        askedProfileThisSession = true;
        startupProfileLocked.value = true;
        requestAnimationFrame(() =>
          openProfileSwitcherDialog(false, {
            locked: true,
            onUnlocked: () => {
              startupProfileLocked.value = false;
            },
          }),
        );
        return;
      }
      const startupTarget =
        (reg.startupProfileId ? activeProfiles.value.find((p) => p.id === reg.startupProfileId) : undefined) ||
        activeProfile.value;
      if (startupTarget && startupTarget.pin) {
        promptStartupPin(startupTarget);
        return;
      }
      if (startupTarget && activeProfileId.value !== startupTarget.id) {
        switchProfile(startupTarget.id);
      }
      startupProfileLocked.value = false;
    }
    if (!askedProfileThisSession && profilesRegistry.value.askOnStart && activeProfiles.value.length > 1) {
      askedProfileThisSession = true;
      startupProfileLocked.value = true;
      requestAnimationFrame(() =>
        openProfileSwitcherDialog(false, {
          locked: true,
          onUnlocked: () => {
            startupProfileLocked.value = false;
          },
        }),
      );
    }
  }, [accepted, lockGate.value]);

  if (lockGate.value) {
    // A locked gate replaces the whole shell and player. DialogLayer stays so
    // the gate's own PIN dialog renders on top of the lock screen when the
    // unlock button re-runs the gates.
    return (
      <>
        <GateLockScreen gate={lockGate.value} onUnlock={() => void runGates()} />
        <DialogLayer />
        <Toasts />
      </>
    );
  }

  if (!accepted) {
    return (
      <>
        <TermsGate onAccept={() => setAccepted(true)} />
        <Toasts />
      </>
    );
  }

  if (startupProfileLocked.value) {
    return (
      <>
        <div class="gate-lock-screen" aria-hidden="true" />
        <DialogLayer />
        <Toasts />
      </>
    );
  }

  return (
    <>
      <AppShell route={currentRoute} />
      <Snowfall />
      {playerOpen.value ? <PlayerLayer /> : null}
      <PreparingOverlay />
      <CatButterflyPreloader />
      <DialogLayer />
      <Toasts />
      <Screensaver />
    </>
  );
}
