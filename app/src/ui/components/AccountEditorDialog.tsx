/**
 * Account editor. The main screen places the profile avatar card on the left
 * (name, icon carousel, kids/PIN mini-toggles), the startup-profile selector,
 * the expanded cloud-sync section and the remaining grouped sections.
 */
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Eye,
  EyeOff,
  Pencil,
  RefreshCw,
  Trash2,
  Tv,
  Users,
} from 'lucide-preact';
import { currentIntlLocale, t } from '../../core/i18n';
import { focusElement, focusFirst, registerCustomNav } from '../../core/focus';
import { pushKeyHandler } from '../../core/input';
import { closeDialog, dialogStack, openDialog, toast } from '../../store/ui';
import {
  DEFAULT_PROFILE_ID,
  activeProfile,
  activeProfiles,
  profileAvatar,
  profilesRegistry,
  setAskProfileOnStart,
  setStartupProfile,
  updateProfile,
  verifyProfilePin,
  type FamilyProfile,
} from '../../store/profiles';
import {
  checkCloudPairingStatus,
  cloudStatus,
  cloudSyncBusy,
  createCloudQuickPairingCode,
  deleteProfileWithSync,
  disableCloudSync,
  enableCloudSync,
  fetchCloudManifestSignature,
  hasActiveCloudMembership,
  isDeviceRemovedError,
  isRecoveryBlockedError,
  recoverCloudAccount,
  redeemCloudPairingCode,
  regenerateCloudRecoveryCode,
  startNewCloudAccount,
  syncCloudNow,
} from '../../data/cloud-sync';
import { readSyncPrefs, writeSyncPrefs, type ProfileSyncPrefs } from '../../store/sync-prefs';
import { hasAdultPin, lockAdult, setAdultPin, verifyAdultPin } from '../../store/security';
import { pushAccountPhoneSnapshot } from '../../data/account-phone-bridge';
import { resetProfileSyncCategory, type SyncResetCategory } from '../../data/profile-sync';
import {
  AVATAR_KINDS,
  avatarImageSrc,
  avatarLabel,
} from './ProfileAvatar';

type EditorPage = 'main' | 'sync';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatPairRemaining(expiresAt: number, now: number): string {
  const ms = Math.max(0, expiresAt - now);
  const totalSec = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  const millis = ms % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function PairCountdown({ expiresAt }: { expiresAt: number }): JSX.Element {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!expiresAt) return;
    let timer: number | undefined;
    const tick = (): void => {
      const current = Date.now();
      setNow(current);
      if (current < expiresAt) timer = window.setTimeout(tick, 50);
    };
    tick();
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [expiresAt]);
  return <>{formatPairRemaining(expiresAt, now)}</>;
}

function focusRowSoon(id: string): void {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (el) focusElement(el);
  });
}

function ToggleIndicator({ enabled }: { enabled: boolean }): JSX.Element {
  return (
    <span class={`toggle-indicator ${enabled ? 'is-on' : 'is-off'}`}>
      <span class="status-dot" aria-hidden="true" />{' '}
      {enabled ? t('common.enabled') : t('common.disabled')}
    </span>
  );
}

function SectionTitle({ children }: { children: ComponentChildren }): JSX.Element {
  return <div class="account-section-title">{children}</div>;
}

function ToggleRow({
  label,
  enabled,
  onClick,
  autoFocus,
}: {
  label: string;
  enabled: boolean;
  onClick: () => void;
  autoFocus?: boolean;
}): JSX.Element {
  return (
    <button
      class="option-row account-row"
      data-focusable
      data-autofocus={autoFocus ? '' : undefined}
      onClick={onClick}
    >
      <span class="list-main">
        <span class="list-title">{label}</span>
      </span>
      <ToggleIndicator enabled={enabled} />
    </button>
  );
}

function GroupRow({
  id,
  label,
  desc,
  icon,
  value,
  onClick,
  disabled,
}: {
  id?: string;
  label: string;
  desc: string;
  icon: JSX.Element;
  value?: ComponentChildren;
  onClick: () => void;
  disabled?: boolean;
}): JSX.Element {
  return (
    <button
      id={id}
      class={`option-row account-group-row ${disabled ? 'is-disabled' : ''}`}
      data-focusable
      data-disabled={disabled ? '' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <span class="account-group-icon">{icon}</span>
      <span class="list-main">
        <span class="list-title">{label}</span>
        <span class="list-sub">{desc}</span>
      </span>
      {value ? <span class="list-value">{value}</span> : null}
      <ChevronRight size={18} />
    </button>
  );
}

export function AccountEditorDialog(): JSX.Element {
  const [, setTick] = useState(0);
  const [page, setPage] = useState<EditorPage>('main');
  const [startupOpen, setStartupOpen] = useState(false);
  const [enablingCloud, setEnablingCloud] = useState(false);
  const [pairCode, setPairCode] = useState('');
  const [pairExpiresAt, setPairExpiresAt] = useState(0);
  const [pairConnected, setPairConnected] = useState(false);
  const [pairBusy, setPairBusy] = useState(false);
  const [recoveryVisible, setRecoveryVisible] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const pairIdRef = useRef('');
  const pairManifestRef = useRef('');
  const avatarButtonRef = useRef<HTMLButtonElement | null>(null);

  const profile = activeProfile.value;
  const cloud = cloudStatus.value;
  const busyCloud = cloudSyncBusy.value || enablingCloud;
  const currentAvatar = profileAvatar(profile);
  const reg = profilesRegistry.value;
  const aliveProfiles = activeProfiles.value;

  const startupMode = reg.askOnStart
    ? 'ask'
    : reg.startupProfileId && aliveProfiles.some((p) => p.id === reg.startupProfileId)
      ? reg.startupProfileId
      : 'last';
  const startupLabel =
    startupMode === 'ask'
      ? t('account.startupAsk')
      : startupMode === 'last'
        ? t('account.startupLast')
        : aliveProfiles.find((p) => p.id === startupMode)?.name || t('account.startupLast');
  const startupOptions = [
    { value: 'ask', label: t('account.startupAsk') },
    { value: 'last', label: t('account.startupLast') },
    ...aliveProfiles.map((p) => ({ value: p.id, label: p.name })),
  ];

  const refresh = (): void => {
    setTick((v) => v + 1);
    pushAccountPhoneSnapshot();
  };

  useEffect(() => () => lockAdult(), []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => focusFirst('overlay'));
    return () => cancelAnimationFrame(raf);
  }, [page]);

  useEffect(() => {
    if (!startupOpen) return;
    let cleanupNav: (() => void)[] = [];
    const raf = requestAnimationFrame(() => {
      const panel = document.querySelector<HTMLElement>('.account-startup-panel');
      if (!panel) return;
      const options = Array.from(panel.querySelectorAll<HTMLElement>('[data-focusable]'));
      cleanupNav = options.map((opt, idx) =>
        registerCustomNav(opt, (command) => {
          if (command === 'up') {
            const prev = options[(idx - 1 + options.length) % options.length];
            if (prev) focusElement(prev);
            return true;
          }
          if (command === 'down') {
            const next = options[(idx + 1) % options.length];
            if (next) focusElement(next);
            return true;
          }
          if (command === 'left' || command === 'right') return true;
          return false;
        }),
      );
      const target = panel.querySelector<HTMLElement>('.is-selected') || options[0];
      if (target) focusElement(target);
    });
    return () => {
      cancelAnimationFrame(raf);
      for (const fn of cleanupNav) fn();
    };
  }, [startupOpen]);

  useEffect(() => {
    if (page !== 'main' || startupOpen) return;
    const cleanups: (() => void)[] = [];
    const startupRow = document.getElementById('account-startup-row') as HTMLButtonElement | null;
    const cloudToggle = document.getElementById('account-cloud-toggle') as HTMLButtonElement | null;
    const cloudSyncBtn = document.querySelector<HTMLButtonElement>('.account-cloud-sync');
    const cloudDevicesBtn = document.querySelector<HTMLButtonElement>('.account-cloud-devices');
    const syncGroupRow = document.getElementById('account-sync-group-row') as HTMLButtonElement | null;

    if (startupRow) {
      cleanups.push(
        registerCustomNav(startupRow, (command) => {
          if (command !== 'down') return false;
          if (cloudToggle && !cloudToggle.disabled) {
            focusElement(cloudToggle);
            return true;
          }
          return false;
        }),
      );
    }

    for (const el of [cloudToggle, cloudSyncBtn, cloudDevicesBtn]) {
      if (!el) continue;
      cleanups.push(
        registerCustomNav(el, (command) => {
          if (command === 'up' && startupRow && !startupRow.disabled) {
            focusElement(startupRow);
            return true;
          }
          if (command === 'down' && cloud.enabled && syncGroupRow && !syncGroupRow.disabled) {
            focusElement(syncGroupRow);
            return true;
          }
          return false;
        }),
      );
    }

    if (syncGroupRow) {
      cleanups.push(
        registerCustomNav(syncGroupRow, (command) => {
          if (command !== 'up') return false;
          if (cloudToggle && !cloudToggle.disabled) {
            focusElement(cloudToggle);
            return true;
          }
          return false;
        }),
      );
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, [page, startupOpen, cloud.enabled]);

  useEffect(() => {
    const el = avatarButtonRef.current;
    if (!el) return;
    return registerCustomNav(el, (command) => {
      if (command !== 'left' && command !== 'right') return false;
      const idx = AVATAR_KINDS.indexOf(currentAvatar);
      const delta = command === 'right' ? 1 : -1;
      const next = AVATAR_KINDS[(idx + delta + AVATAR_KINDS.length) % AVATAR_KINDS.length];
      updateProfile(profile.id, { avatar: next });
      refresh();
      return true;
    });
  }, [profile.id, currentAvatar]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (command !== 'back') return false;
      const top = dialogStack.value[dialogStack.value.length - 1];
      if (top?.kind !== 'accountEditor') return false;
      if (startupOpen) {
        setStartupOpen(false);
        focusRowSoon('account-startup-row');
        return true;
      }
      if (page !== 'main') {
        setPage('main');
        return true;
      }
      return false;
    });
    return remove;
  }, [page, startupOpen]);

  useEffect(() => {
    if (!cloud.enabled) {
      pairIdRef.current = '';
      pairManifestRef.current = '';
      setPairCode('');
      setPairExpiresAt(0);
      setPairConnected(false);
    }
  }, [cloud.enabled]);

  useEffect(() => {
    if (!pairCode || !pairExpiresAt || pairConnected) return;
    let cancelled = false;
    let timer: number | undefined;
    const clearExpired = (): void => {
      pairIdRef.current = '';
      pairManifestRef.current = '';
      setPairCode('');
      setPairExpiresAt(0);
    };
    const check = async (): Promise<void> => {
      if (cancelled) return;
      if (Date.now() >= pairExpiresAt) {
        clearExpired();
        return;
      }
      try {
        if (pairIdRef.current) {
          const st = await checkCloudPairingStatus(pairIdRef.current);
          if (cancelled) return;
          if (st === 'redeemed') {
            pairIdRef.current = '';
            setPairConnected(true);
            setPairCode('');
            setPairExpiresAt(0);
            return;
          }
          if (st === 'expired') {
            clearExpired();
            return;
          }
          if (st === 'pending') {
            if (!cancelled) timer = window.setTimeout(() => void check(), 2000);
            return;
          }
          // Older deployed auth-worker without /v1/pairings/status: fall back to manifest signature.
          pairIdRef.current = '';
        }
        if (!cloudSyncBusy.value) {
          const sig = await fetchCloudManifestSignature();
          if (cancelled) return;
          if (sig) {
            if (!pairManifestRef.current) {
              pairManifestRef.current = sig;
            } else if (sig !== pairManifestRef.current) {
              setPairConnected(true);
              setPairCode('');
              setPairExpiresAt(0);
              return;
            }
          }
        }
      } catch {
        /* ignore polling errors, try again */
      }
      if (!cancelled) timer = window.setTimeout(() => void check(), 2000);
    };
    timer = window.setTimeout(() => void check(), 1200);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [pairCode, pairExpiresAt, pairConnected]);

  const askProfileName = (p: FamilyProfile): void => {
    openDialog({
      kind: 'input',
      title: t('profiles.rename'),
      value: p.name,
      maxLength: 32,
      onApply: (val) => {
        const name = val.trim();
        if (!name) return;
        updateProfile(p.id, { name });
        refresh();
      },
    });
  };

  const askPinFormat = (title: string, onPin: (pin: string) => void): void => {
    openDialog({
      kind: 'input',
      title,
      value: '',
      password: true,
      maxLength: 4,
      language: 'en',
      onApply: (val) => {
        const digits = val.replace(/\D+/g, '');
        if (digits.length === 4) onPin(digits);
        else toast(t('profiles.pinInvalid'), 'error', 2500);
      },
    });
  };

  const toggleProfilePin = (p: FamilyProfile): void => {
    if (p.pin) {
      openDialog({
        kind: 'input',
        title: t('profiles.pinEnter', { name: p.name }),
        value: '',
        password: true,
        maxLength: 4,
        language: 'en',
        onApply: (val) => {
          if (!verifyProfilePin(p, val)) {
            toast(t('profiles.pinWrong'), 'error', 2500);
            return false;
          }
          updateProfile(p.id, { pin: undefined });
          refresh();
        },
      });
      return;
    }
    askPinFormat(t('profiles.pinSet'), (digits) => {
      updateProfile(p.id, { pin: digits });
      refresh();
    });
  };

  const toggleKids = (): void => {
    if (profile.kids && hasAdultPin()) {
      openDialog({
        kind: 'input',
        title: t('account.adultPinEnter'),
        value: '',
        password: true,
        maxLength: 4,
        language: 'en',
        onApply: (val) => {
          if (!verifyAdultPin(val)) {
            toast(t('account.adultPinWrong'), 'error', 2500);
            return false;
          }
          updateProfile(profile.id, { kids: false });
          refresh();
          setTimeout(() => {
            openDialog({
              kind: 'confirm',
              title: t('account.adultPinDisableTitle'),
              text: t('account.adultPinDisableAfterKids'),
              confirmLabel: t('common.yes'),
              cancelLabel: t('common.no'),
              onConfirm: () => {
                setAdultPin(undefined);
                toast(t('account.adultPinRemoved'), 'info', 2500);
                refresh();
              },
            });
          }, 0);
        },
      });
      return;
    }
    const nextKids = !profile.kids;
    updateProfile(profile.id, { kids: nextKids });
    if (nextKids && !hasAdultPin()) {
      toast(t('profiles.kidsPinRecommend'), 'info', 4500);
    }
    refresh();
  };

  const askDeleteProfile = (): void => {
    const cloudWide = cloud.enabled && cloud.configured && readSyncPrefs(profile.id).enabled;
    openDialog({
      kind: 'confirm',
      title: t('profiles.delete'),
      text: t(cloudWide ? 'account.deleteProfileCloudWarning' : 'account.deleteProfileLocalWarning', {
        name: profile.name,
      }),
      danger: true,
      confirmLabel: t('common.delete'),
      onConfirm: () => {
        const runDelete = async (): Promise<void> => {
          try {
            await deleteProfileWithSync(profile.id);
            closeDialog();
            toast(t('account.profileDeleted', { name: profile.name }), 'info', 3000);
          } catch (error) {
            toast(t('cloud.failed', { error: errorText(error) }), 'error', 4000);
          }
        };
        if (hasAdultPin()) {
          openDialog({
            kind: 'input',
            title: t('account.adultPinEnter'),
            value: '',
            password: true,
            maxLength: 4,
            language: 'en',
            onApply: (val) => {
              if (!verifyAdultPin(val)) {
                toast(t('account.adultPinWrong'), 'error', 2500);
                return false;
              }
              setTimeout(() => void runDelete(), 0);
            },
          });
          return;
        }
        void runDelete();
      },
    });
  };

  const selectStartup = (mode: string): void => {
    if (mode === 'ask') {
      setAskProfileOnStart(true);
      setStartupProfile(undefined);
    } else if (mode === 'last') {
      setAskProfileOnStart(false);
      setStartupProfile(undefined);
    } else {
      setAskProfileOnStart(false);
      setStartupProfile(mode);
    }
    setStartupOpen(false);
    refresh();
    focusRowSoon('account-startup-row');
  };

  const toggleAdultPin = (): void => {
    if (hasAdultPin()) {
      openDialog({
        kind: 'input',
        title: t('account.adultPinEnter'),
        value: '',
        password: true,
        maxLength: 4,
        language: 'en',
        onApply: (val) => {
          if (!verifyAdultPin(val)) {
            toast(t('account.adultPinWrong'), 'error', 2500);
            return false;
          }
          setAdultPin(undefined);
          toast(t('account.adultPinRemoved'), 'info', 2500);
          refresh();
        },
      });
      return;
    }
    askPinFormat(t('account.adultPinSet'), (digits) => {
      setAdultPin(digits);
      toast(t('account.adultPinSetDone'), 'success', 2500);
      refresh();
    });
  };

  const togglePref = (key: keyof ProfileSyncPrefs): void => {
    const prefs = readSyncPrefs(profile.id);
    writeSyncPrefs({ ...prefs, [key]: !prefs[key] }, profile.id);
    refresh();
  };

  const ensureProfileSyncOn = (): void => {
    const current = readSyncPrefs(profile.id);
    if (!current.enabled) writeSyncPrefs({ ...current, enabled: true }, profile.id);
  };

  const runCloudConnect = async (action: () => Promise<void>): Promise<void> => {
    if (busyCloud) return;
    setEnablingCloud(true);
    try {
      ensureProfileSyncOn();
      await action();
    } catch (error) {
      if (isDeviceRemovedError(error) || isRecoveryBlockedError(error)) return;
      toast(t('cloud.failed', { error: errorText(error) }), 'error', 4000);
    } finally {
      setEnablingCloud(false);
      refresh();
    }
  };

  const confirmGroupSwitch = (proceed: () => void): void => {
    if (!hasActiveCloudMembership()) {
      proceed();
      return;
    }
    openDialog({
      kind: 'confirm',
      title: t('deviceGroupSwitchTitle'),
      text: t('deviceGroupSwitchText'),
      confirmLabel: t('deviceGroupSwitchConfirm'),
      cancelLabel: t('common.cancel'),
      onConfirm: proceed,
    });
  };

  const askRecoveryConnect = (): void => {
    confirmGroupSwitch(() => {
      openDialog({
        kind: 'input',
        title: t('cloud.recoveryTitle'),
        value: '',
        language: 'en',
        maxLength: 16,
        placeholder: 'XXXX-XXXX-XXXX-XXXX',
        onApply: (raw) => {
          const code = raw.trim();
          if (!code) return;
          void runCloudConnect(async () => {
            await recoverCloudAccount(code);
            toast(t('account.recoveryDone'), 'success', 2500);
          });
        },
      });
    });
  };

  const askQuickConnect = (): void => {
    confirmGroupSwitch(() => {
      openDialog({
        kind: 'input',
        title: t('account.quickConnectTitle'),
        value: '',
        language: 'en',
        numeric: true,
        maxLength: 4,
        placeholder: t('account.quickConnectPlaceholder'),
        onApply: (raw) => {
          const code = raw.trim();
          if (!code) return;
          void runCloudConnect(async () => {
            await redeemCloudPairingCode(code);
            toast(t('account.quickConnectDone'), 'success', 2500);
          });
        },
      });
    });
  };

  const askRegenerateRecovery = (): void => {
    if (recoveryBusy || !cloud.enabled || !cloud.configured) return;
    openDialog({
      kind: 'confirm',
      title: t('account.recoveryRegenerate'),
      text: t('account.recoveryRegenerateWarning'),
      danger: Boolean(cloud.recoveryCode),
      confirmLabel: t('account.recoveryRegenerate'),
      onConfirm: () => {
        const run = async (): Promise<void> => {
          setRecoveryBusy(true);
          try {
            await regenerateCloudRecoveryCode();
            setRecoveryVisible(true);
            toast(t('account.recoveryRegenerated'), 'success', 3000);
            refresh();
          } catch (error) {
            if (!isDeviceRemovedError(error)) {
              toast(t('cloud.failed', { error: errorText(error) }), 'error', 4000);
            }
          } finally {
            setRecoveryBusy(false);
          }
        };
        if (hasAdultPin()) {
          openDialog({
            kind: 'input',
            title: t('account.adultPinEnter'),
            value: '',
            password: true,
            maxLength: 4,
            language: 'en',
            onApply: (val) => {
              if (!verifyAdultPin(val)) {
                toast(t('account.adultPinWrong'), 'error', 2500);
                return false;
              }
              setTimeout(() => void run(), 0);
            },
          });
          return;
        }
        void run();
      },
    });
  };

  const openCloudEnableChoices = (): void => {
    const canResume = hasActiveCloudMembership();
    const options = [
      ...(canResume ? [{ value: 'resume', label: t('account.cloudEnableResume') }] : []),
      { value: 'create', label: t('account.cloudEnableCreate') },
      { value: 'recovery', label: t('account.cloudEnableRecovery') },
      { value: 'quick', label: t('account.cloudEnableQuick') },
    ];
    openDialog({
      kind: 'select',
      title: t('account.cloudEnableTitle'),
      options,
      onSelect: (choice) => {
        if (choice === 'resume') {
          void runCloudConnect(async () => {
            await enableCloudSync();
            toast(t('account.cloudEnabledDone'), 'success', 2500);
          });
        } else if (choice === 'create') {
          confirmGroupSwitch(() => {
            void runCloudConnect(async () => {
              await startNewCloudAccount();
              toast(t('account.cloudEnabledDone'), 'success', 2500);
            });
          });
        } else if (choice === 'recovery') {
          askRecoveryConnect();
        } else {
          askQuickConnect();
        }
      },
    });
  };

  const toggleCloud = (): void => {
    if (busyCloud) return;
    if (cloud.enabled) {
      openDialog({
        kind: 'confirm',
        title: t('account.cloudDisable'),
        text: t('account.cloudDisableWarning'),
        danger: true,
        confirmLabel: t('account.cloudDisable'),
        onConfirm: () => {
          disableCloudSync();
          toast(t('account.cloudDisabledDone'), 'info', 2500);
          refresh();
        },
      });
      return;
    }
    openCloudEnableChoices();
  };

  const requestQuickPairCode = async (): Promise<void> => {
    if (pairBusy) return;
    if (!cloud.enabled || !cloud.configured) {
      toast(t('account.quickPairNeedCloud'), 'error', 3000);
      return;
    }
    setPairBusy(true);
    try {
      const { code, pairingId, expiresAt } = await createCloudQuickPairingCode();
      const until = expiresAt && expiresAt > Date.now() ? expiresAt : Date.now() + 15 * 60_000;
      pairIdRef.current = pairingId || '';
      pairManifestRef.current = pairingId ? '' : await fetchCloudManifestSignature().catch(() => '');
      setPairConnected(false);
      setPairCode(code);
      setPairExpiresAt(until);
    } catch (error) {
      if (!isDeviceRemovedError(error)) {
        toast(t('cloud.failed', { error: errorText(error) }), 'error', 4000);
      }
    } finally {
      setPairBusy(false);
    }
  };

  const runSync = (): void => {
    void syncCloudNow()
      .then(() => {
        toast(t('cloud.done'), 'success', 2000);
        refresh();
      })
      .catch((error) => {
        if (isDeviceRemovedError(error)) return;
        toast(t('cloud.failed', { error: errorText(error) }), 'error', 4000);
      });
  };

  const prefs = readSyncPrefs(profile.id);
  const adultOn = hasAdultPin();
  const cloudStatusText = cloud.lastError
    ? t('cloud.failed', { error: cloud.lastError })
    : !cloud.configured
      ? t('cloud.off')
      : t('cloud.syncedAt', {
          time: cloud.lastSyncAt
            ? new Date(cloud.lastSyncAt).toLocaleString(currentIntlLocale(), {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              })
            : t('sync.never'),
        }) + (cloud.lastViaGateway ? ` · ${t('cloud.viaGateway')}` : '');

  const askResetCategory = (key: SyncResetCategory): void => {
    openDialog({
      kind: 'confirm',
      title: t('account.resetDefaults'),
      text: t('account.resetDefaultWarning'),
      danger: true,
      confirmLabel: t('account.resetConfirm'),
      onConfirm: () => {
        resetProfileSyncCategory(key, profile.id);
        toast(t('account.resetDefaultDone'), 'success', 2500);
        refresh();
        if (cloud.enabled && cloud.configured && readSyncPrefs(profile.id).enabled) {
          void syncCloudNow().catch(() => undefined);
        }
      },
    });
  };

  const prefRows: Array<{ key: Exclude<keyof ProfileSyncPrefs, 'enabled'>; label: string }> = [
    { key: 'favorites', label: t('account.syncFavorites') },
    { key: 'watch', label: t('account.syncWatch') },
    { key: 'skip', label: t('account.syncSkip') },
    { key: 'tracks', label: t('account.syncTracks') },
    { key: 'vitrine', label: t('account.syncVitrine') },
  ];

  const pageTitle: Record<Exclude<EditorPage, 'main'>, string> = {
    sync: t('account.syncSection'),
  };

  return (
    <div class="dialog account-editor" role="dialog" aria-label={t('account.editorTitle')}>
      <div class="dialog-head">
        <div class="dialog-title">{t('account.editorTitle')}</div>
      </div>
      <div class="dialog-body account-editor-body">
        <div class="account-layout">
          <div class="account-profile-card">
            <button
              class="account-name-btn"
              data-focusable
              onClick={() => askProfileName(profile)}
              aria-label={t('profiles.rename')}
            >
              <span class="account-name-text">{profile.name}</span>
              <Pencil size={15} />
            </button>

            <button
              ref={avatarButtonRef}
              class="account-avatar-picker"
              data-focusable
              aria-label={t('account.icon')}
              onClick={() =>
                openDialog({
                  kind: 'avatar',
                  title: t('account.icon'),
                  profileId: profile.id,
                  value: currentAvatar,
                })
              }
            >
              <span class="account-avatar-hint left" aria-hidden="true">
                <ChevronLeft size={18} />
              </span>
              <img
                class="account-avatar-big"
                src={avatarImageSrc(currentAvatar)}
                alt={avatarLabel(currentAvatar)}
                draggable={false}
              />
              <span class="account-avatar-hint right" aria-hidden="true">
                <ChevronRight size={18} />
              </span>
            </button>

            <div class="account-split-toggle" role="group">
              <button
                class={`account-split-part toggle-indicator ${profile.kids ? 'is-on' : 'is-off'}`}
                data-focusable
                onClick={() => toggleKids()}
              >
                {t('profiles.kids')}
              </button>
              <button
                class={`account-split-part toggle-indicator ${adultOn ? 'is-on' : 'is-off'}`}
                data-focusable
                onClick={() => toggleAdultPin()}
              >
                {t('account.adultPin')}
              </button>
            </div>
            <div class="account-mini-toggles">
              <button
                class={`account-mini-toggle toggle-indicator ${profile.pin ? 'is-on' : 'is-off'}`}
                data-focusable
                onClick={() => toggleProfilePin(profile)}
              >
                {t('profiles.pinProtected')}
              </button>
              <button
                class={`account-mini-toggle toggle-indicator ${prefs.enabled ? 'is-on' : 'is-off'} ${!cloud.enabled ? 'is-disabled' : ''}`}
                data-focusable
                data-disabled={!cloud.enabled ? '' : undefined}
                disabled={!cloud.enabled}
                onClick={() => {
                  if (!cloud.enabled) return;
                  if (prefs.enabled) {
                    openDialog({
                      kind: 'confirm',
                      title: t('account.syncShort'),
                      text: t('account.syncDisableWarning'),
                      danger: true,
                      onConfirm: () => {
                        writeSyncPrefs({ ...prefs, enabled: false }, profile.id);
                        refresh();
                      },
                    });
                    return;
                  }
                  writeSyncPrefs({ ...prefs, enabled: true }, profile.id);
                  refresh();
                }}
              >
                {t('account.syncShort')}
              </button>
            </div>
            <button
              class="btn account-delete-profile"
              data-focusable
              data-disabled={profile.id === DEFAULT_PROFILE_ID || activeProfiles.value.length <= 1 ? '' : undefined}
              disabled={profile.id === DEFAULT_PROFILE_ID || activeProfiles.value.length <= 1}
              onClick={() => askDeleteProfile()}
            >
              <Trash2 size={15} /> {t('profiles.delete')}
            </button>
          </div>

          <div class="account-pane">
            {page === 'main' ? (
              <>
                <div class="dialog-options account-main-top">
                  <div class="account-dropdown">
                    <button
                      id="account-startup-row"
                      class={`option-row account-row ${startupOpen ? 'is-open' : ''}`}
                      data-focusable
                      data-autofocus={page === 'main' && !startupOpen ? '' : undefined}
                      onClick={() => setStartupOpen((v) => !v)}
                    >
                      <span class="list-main">
                        <span class="list-title">{t('account.startupProfile')}</span>
                      </span>
                      <span class="list-value">{startupLabel}</span>
                      <ChevronRight size={18} className={`account-chevron ${startupOpen ? 'is-open' : ''}`} />
                    </button>
                    {startupOpen ? (
                      <div class="account-dropdown-panel account-startup-panel" role="listbox" aria-label={t('account.startupProfile')}>
                        {startupOptions.map((opt) => (
                          <button
                            key={opt.value}
                            class={`option-row account-row account-dropdown-option ${startupMode === opt.value ? 'is-selected' : ''}`}
                            data-focusable
                            onClick={() => selectStartup(opt.value)}
                          >
                            <span class="list-main">
                              <span class="list-title">{opt.label}</span>
                            </span>
                            {startupMode === opt.value ? (
                              <span class="option-check">
                                <Check size={18} />
                              </span>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div class="account-menu-divider" />

                <div class="account-cloud-row">
                  <button
                    id="account-cloud-toggle"
                    class="option-row account-row account-cloud-toggle"
                    data-focusable
                    data-disabled={busyCloud ? '' : undefined}
                    disabled={busyCloud}
                    onClick={toggleCloud}
                  >
                    <span class="account-row-icon">
                      <Cloud size={19} />
                    </span>
                    <span class="list-main">
                      <span class="list-title">{t('account.cloudSection')}</span>
                    </span>
                    <ToggleIndicator enabled={cloud.enabled} />
                  </button>
                  <button
                    class={`account-icon-btn account-cloud-sync ${busyCloud ? 'is-spinning' : ''}`}
                    data-focusable
                    data-disabled={!cloud.enabled || busyCloud ? '' : undefined}
                    disabled={!cloud.enabled || busyCloud}
                    aria-label={t('cloud.syncNow')}
                    title={t('cloud.syncNow')}
                    onClick={runSync}
                  >
                    <RefreshCw size={18} />
                  </button>
                  <button
                    class="account-icon-btn account-cloud-devices"
                    data-focusable
                    data-disabled={!cloud.enabled ? '' : undefined}
                    disabled={!cloud.enabled}
                    aria-label={t('account.devicesTitle')}
                    title={t('account.devicesTitle')}
                    onClick={() => openDialog({ kind: 'devices' })}
                  >
                    <Tv size={18} />
                  </button>
                </div>

                <div class="muted-note account-cloud-status">
                  {cloud.enabled ? cloudStatusText : t('account.cloudEnableHint')}
                </div>

                <div class="dialog-options account-groups account-bottom-groups">
                  <GroupRow
                    id="account-sync-group-row"
                    icon={<Users size={20} />}
                    label={t('account.syncSection')}
                    desc={t('account.groupSyncDesc')}
                    disabled={!cloud.enabled}
                    onClick={() => {
                      if (cloud.enabled) setPage('sync');
                    }}
                  />
                </div>

                <div class="account-extra-row">
                  <div class={`account-extra-card account-recovery-card ${!cloud.enabled ? 'is-disabled' : ''}`}>
                    <div class="account-recovery-label">{t('cloud.recoveryTitle')}</div>
                    <div class="account-recovery-line">
                      {cloud.recoveryCode ? (
                        <>
                          <button
                            class="account-eye-btn account-regen-btn"
                            data-focusable
                            data-disabled={!cloud.enabled || recoveryBusy ? '' : undefined}
                            disabled={!cloud.enabled || recoveryBusy}
                            aria-label={t('account.recoveryRegenerate')}
                            title={t('account.recoveryRegenerate')}
                            onClick={askRegenerateRecovery}
                          >
                            <RefreshCw size={16} />
                          </button>
                          <div class="account-recovery-code">
                            {recoveryVisible
                              ? cloud.recoveryCode
                              : '•'.repeat(cloud.recoveryCode.length)}
                          </div>
                          <button
                            class="account-eye-btn"
                            data-focusable
                            data-disabled={!cloud.enabled ? '' : undefined}
                            disabled={!cloud.enabled}
                            aria-label={recoveryVisible ? t('account.recoveryHide') : t('account.recoveryShow')}
                            title={recoveryVisible ? t('account.recoveryHide') : t('account.recoveryShow')}
                            onClick={() => setRecoveryVisible((v) => !v)}
                          >
                            {recoveryVisible ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </>
                      ) : (
                        <button
                          class="btn account-quick-btn"
                          data-focusable
                          data-disabled={!cloud.enabled || !cloud.configured || recoveryBusy ? '' : undefined}
                          disabled={!cloud.enabled || !cloud.configured || recoveryBusy}
                          onClick={askRegenerateRecovery}
                        >
                          {t('account.recoveryRegenerate')}
                        </button>
                      )}
                    </div>
                    <div class="account-recovery-hint">{t('account.recoveryHint')}</div>
                  </div>
                  <div class={`account-extra-card account-quick-card ${!cloud.enabled ? 'is-disabled' : ''}`}>
                    <div class="account-quick-title">{t('account.quickPairTitle')}</div>
                    <table class="account-quick-table" role="presentation">
                      <tbody>
                        <tr>
                          <td class="account-quick-cell-btn">
                            <button
                              class="btn account-quick-btn"
                              data-focusable
                              data-disabled={pairBusy || !cloud.enabled ? '' : undefined}
                              disabled={pairBusy || !cloud.enabled}
                              onClick={() => void requestQuickPairCode()}
                            >
                              {t('account.quickPairGet')}
                            </button>
                          </td>
                          {pairConnected ? (
                            <td class="account-quick-cell-connected" colspan={2}>
                              {t('account.quickPairConnected')}
                            </td>
                          ) : (
                            <>
                              <td class="account-quick-cell-code">{pairCode || ''}</td>
                              <td class="account-quick-cell-timer">
                                {pairCode ? <PairCountdown expiresAt={pairExpiresAt} /> : ''}
                              </td>
                            </>
                          )}
                        </tr>
                      </tbody>
                    </table>
                    <div class="account-quick-instruction">{t('account.quickPairInstruction')}</div>
                  </div>
                </div>
              </>
            ) : (
              <div class="account-subpage">
                <SectionTitle>{pageTitle[page]}</SectionTitle>
                <div class="dialog-options">
                  {page === 'sync' ? (
                    <>
                      {prefRows.map((row, idx) => (
                        <div class="account-sync-row" key={row.key}>
                          <ToggleRow
                            label={row.label}
                            enabled={prefs[row.key]}
                            autoFocus={idx === 0}
                            onClick={() => togglePref(row.key)}
                          />
                          <button
                            class="btn account-reset-btn"
                            data-focusable
                            onClick={() => askResetCategory(row.key)}
                          >
                            {t('account.resetDefaults')}
                          </button>
                        </div>
                      ))}
                      <div class="muted-note">{t('account.groupSyncDesc')}</div>
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div class="dialog-foot">
        {page !== 'main' ? (
          <button class="btn" data-focusable onClick={() => setPage('main')}>
            {t('common.back')}
          </button>
        ) : null}
        <button class="btn primary" data-focusable onClick={() => closeDialog()}>
          {t('common.close')}
        </button>
      </div>
    </div>
  );
}
