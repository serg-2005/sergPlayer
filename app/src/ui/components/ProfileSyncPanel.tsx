/**
 * Family Profiles & Cross-Platform Sync (`sync-v1` / WebDAV / QR merge) panel
 * shown inside Settings → Data.
 */
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  Cloud,
  Download,
  KeyRound,
  Link2,
  RefreshCw,
  Smartphone,
  Upload,
  Users,
} from 'lucide-preact';
import { t } from '../../core/i18n';
import {
  activeProfile,
  activeProfiles,
  profilesRegistry,
  setAskProfileOnStart,
} from '../../store/profiles';
import { closeDialog, dialogStack, openDialog, toast } from '../../store/ui';
import { openProfileSwitcherDialog } from './Dialogs';
import {
  syncAllProfilesWebdav,
  updateWebdavSyncConfig,
  webdavSyncBusy,
  webdavSyncConfig,
} from '../../data/webdav-sync';
import {
  applyAllProfilesSyncArchive,
  applyProfileSyncPayload,
  encodeSyncZip,
  exportAllProfilesSyncArchive,
  isMultiProfileSyncArchive,
  parseSyncBytes,
} from '../../data/profile-sync';
import { base64ToBytes, bytesToBase64 } from '../../core/utils';
import {
  ackPhoneImport,
  pendingPhoneImport,
  putPhoneBackup,
  startPhoneServer,
  stopPhoneServer,
} from '../../core/phone-service';
import { activePhoneServer } from '../../core/phone-active';
import { phoneBackupUrl, type ModuleUploadItem, type PhoneServerInfo } from '../../core/phone-add';
import { fetchModuleZip } from '../../modules/installer';
import { ListRow } from './common';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function formatLastSync(ts?: number): string {
  if (!ts) return t('sync.never');
  return t('sync.lastAt', {
    time: new Date(ts).toLocaleString(undefined, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  });
}

function ToggleIndicator({ enabled }: { enabled: boolean }): JSX.Element {
  return (
    <span class={`toggle-indicator ${enabled ? 'is-on' : 'is-off'}`}>
      <span class="status-dot" aria-hidden="true" />
      {enabled ? t('common.enabled') : t('common.disabled')}
    </span>
  );
}

export function ProfileSyncPanel(): JSX.Element {
  const cfg = webdavSyncConfig.value;
  const busy = webdavSyncBusy.value;
  const reg = profilesRegistry.value;
  const currentProfile = activeProfile.value;
  const count = activeProfiles.value.length;
  const [phone, setPhone] = useState<{ info: PhoneServerInfo; url: string } | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (phone) void stopPhoneServer(phone.info.token).catch(() => undefined);
    };
  }, [phone]);

  const askWebdavUrl = (): void => {
    openDialog({
      kind: 'input',
      title: t('sync.webdavUrl'),
      value: cfg.url,
      language: 'en',
      placeholder: t('sync.webdavUrlPlaceholder'),
      onApply: (value) => {
        const cleaned = value.trim();
        updateWebdavSyncConfig({ url: cleaned, enabled: Boolean(cleaned) });
      },
    });
  };

  const askWebdavAuth = (): void => {
    openDialog({
      kind: 'auth',
      title: t('sync.webdavAuth'),
      login: cfg.username,
      password: cfg.password,
      onSubmit: (login, password) => {
        updateWebdavSyncConfig({ username: login.trim(), password });
        toast(t('toast.settingsSaved'), 'success', 1500);
      },
    });
  };

  const applyBytes = (bytes: Uint8Array): number => {
    const parsed = parseSyncBytes(bytes);
    if (isMultiProfileSyncArchive(parsed)) {
      return applyAllProfilesSyncArchive(parsed, 'merge');
    }
    applyProfileSyncPayload(parsed, 'merge');
    return 1;
  };

  const exportPhone = async (): Promise<void> => {
    try {
      const zip = encodeSyncZip(exportAllProfilesSyncArchive());
      if (phone) await stopPhoneServer(phone.info.token).catch(() => undefined);
      const info = await startPhoneServer();
      const id = 'sergplayer-profiles.zip';
      await putPhoneBackup(info, info.token, id, id, bytesToBase64(zip));
      const url = phoneBackupUrl(info, id);
      setPhone({ info, url });
      openDialog({
        kind: 'qr',
        title: t('sync.exportPhone'),
        text: t('sync.exportPhoneDesc'),
        url,
        qrUrl: url,
      });
    } catch (error) {
      toast(t('sync.importFailed', { error: error instanceof Error ? error.message : String(error) }), 'error', 4000);
    }
  };

  const exportBrowser = (): void => {
    try {
      const zip = encodeSyncZip(exportAllProfilesSyncArchive());
      const copy = new Uint8Array(zip);
      const blob = new Blob([copy.buffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `sergplayer-profiles-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (error) {
      toast(t('sync.importFailed', { error: error instanceof Error ? error.message : String(error) }), 'error', 4000);
    }
  };

  const waitForServer = async (): Promise<PhoneServerInfo | null> => {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      const info = activePhoneServer.value;
      if (info && info.token) return info;
      await sleep(250);
    }
    return null;
  };

  const importPhone = (): void => {
    if (importBusy) return;
    setImportBusy(true);
    openDialog({ kind: 'phone' });
    void (async () => {
      try {
        const info = await waitForServer();
        if (!info) {
          toast(t('backup.phoneStartFailed'), 'error', 4000);
          return;
        }
        while (dialogStack.value.some((d) => d.kind === 'phone')) {
          let item: ModuleUploadItem | null = null;
          try {
            item = await pendingPhoneImport(info, info.token);
          } catch {
            /* retry */
          }
          if (item) {
            try {
              const mergedCount = applyBytes(base64ToBytes(item.bytesBase64));
              await ackPhoneImport(info, info.token).catch(() => undefined);
              closeDialog();
              toast(t('sync.importDone', { n: mergedCount }), 'success', 3500);
              return;
            } catch (error) {
              toast(
                t('sync.importFailed', { error: error instanceof Error ? error.message : String(error) }),
                'error',
                4500,
              );
              await ackPhoneImport(info, info.token).catch(() => undefined);
              closeDialog();
              return;
            }
          }
          await sleep(2000);
        }
      } finally {
        setImportBusy(false);
      }
    })();
  };

  const importUrl = (): void => {
    if (importBusy) return;
    openDialog({
      kind: 'input',
      title: t('sync.importUrl'),
      value: '',
      language: 'en',
      placeholder: 'https://…/sergplayer-profiles.zip',
      onApply: (rawUrl) => {
        const target = rawUrl.trim();
        if (!/^https?:\/\//i.test(target)) {
          toast(t('backup.noUrl'), 'error', 3500);
          return;
        }
        setImportBusy(true);
        void (async () => {
          try {
            const bytes = await fetchModuleZip(target, { maxBytes: 20 * 1024 * 1024 });
            const mergedCount = applyBytes(bytes);
            toast(t('sync.importDone', { n: mergedCount }), 'success', 3500);
          } catch (error) {
            toast(
              t('sync.importFailed', { error: error instanceof Error ? error.message : String(error) }),
              'error',
              4500,
            );
          } finally {
            setImportBusy(false);
          }
        })();
      },
    });
  };

  return (
    <>
      <div class="settings-group-title">{t('sync.sectionTitle')}</div>
      <ListRow
        icon={Users}
        title={t('profiles.title')}
        subtitle={t('profiles.count', { n: count })}
        value={currentProfile.name}
        onClick={() => openProfileSwitcherDialog(true)}
        chevron
      />
      <ListRow
        icon={Users}
        title={t('profiles.askOnStart')}
        subtitle={t('profiles.askOnStartDesc')}
        value={<ToggleIndicator enabled={reg.askOnStart} />}
        onClick={() => setAskProfileOnStart(!reg.askOnStart)}
      />
      <ListRow
        icon={Cloud}
        title={t('sync.webdavUrl')}
        subtitle={t('sync.webdavUrlDesc')}
        value={cfg.url || t('sync.notSet')}
        onClick={askWebdavUrl}
        chevron
      />
      <ListRow
        icon={KeyRound}
        title={t('sync.webdavAuth')}
        subtitle={t('sync.webdavAuthDesc')}
        value={cfg.username ? t('sync.webdavAuthSet', { user: cfg.username }) : t('sync.webdavAuthEmpty')}
        onClick={askWebdavAuth}
        chevron
      />
      <ListRow
        icon={RefreshCw}
        title={t('sync.autoSync')}
        subtitle={t('sync.autoSyncDesc')}
        value={<ToggleIndicator enabled={cfg.enabled && cfg.autoSync} />}
        onClick={() => updateWebdavSyncConfig({ autoSync: !cfg.autoSync, enabled: cfg.url ? true : cfg.enabled })}
      />
      <ListRow
        icon={RefreshCw}
        title={busy ? t('sync.syncing') : t('sync.syncNow')}
        subtitle={cfg.lastError ? t('sync.failed', { error: cfg.lastError }) : formatLastSync(cfg.lastSyncAt)}
        onClick={() => void syncAllProfilesWebdav({ silent: false })}
        chevron
      />
      <ListRow
        icon={Smartphone}
        title={t('sync.exportPhone')}
        subtitle={t('sync.exportPhoneDesc')}
        onClick={() => void exportPhone()}
        chevron
      />
      <ListRow
        icon={Download}
        title={t('sync.exportBrowser')}
        subtitle={t('sync.exportPhoneDesc')}
        onClick={exportBrowser}
        chevron
      />
      <ListRow
        icon={Upload}
        title={t('sync.importPhone')}
        subtitle={t('sync.importPhoneDesc')}
        onClick={importPhone}
        chevron
      />
      <ListRow
        icon={Link2}
        title={t('sync.importUrl')}
        subtitle={t('sync.importPhoneDesc')}
        onClick={importUrl}
        chevron
      />
    </>
  );
}
