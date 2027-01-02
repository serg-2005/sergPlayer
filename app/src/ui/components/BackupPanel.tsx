/**
 * F1b «Перенос и резервная копия»: the form is collapsed by default and
 * expands under the single «Перенос и резервная копия» row of the data tab.
 * Inside: per-group all/some/none switches, build → download (browser or
 * phone) and restore flows (phone dialog polling + by URL).
 */
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Archive, Check, ChevronDown, Download, Smartphone, Upload } from 'lucide-preact';
import {
  base64ToBytes,
  buildBackup,
  bytesToBase64,
  defaultBackupSelection,
  describeBackup,
  isBackupSelectionEmpty,
  restoreBackup,
  restoreConfirmText,
  SETTINGS_GROUPS,
  type BackupSelection,
  type GroupSelection,
} from '../../data/backup';
import { lang, localizeText, t } from '../../core/i18n';
import { settings } from '../../core/settings';
import { moduleRecords } from '../../modules/registry';
import type { ModuleRecord } from '../../modules/types';
import { sources } from '../../store/sources';
import { closeDialog, dialogStack, openDialog, toast } from '../../store/ui';
import { fetchModuleZip } from '../../modules/installer';
import { ackPhoneImport, acquirePhoneServer, pendingPhoneImport, putPhoneBackup, releasePhoneServer } from '../../core/phone-service';
import { activePhoneServer } from '../../core/phone-active';
import { phoneBackupUrl, type PhoneServerInfo, type ModuleUploadItem } from '../../core/phone-add';
import { QrCode } from './QrCode';
import { Icon, ListRow } from './common';
import { requireAdultPin } from './Dialogs';

type GroupId = 'plugins' | 'engines' | 'parsers' | 'settings' | 'sources' | 'skins';

const GROUPS: { id: GroupId; labelKey: string }[] = [
  { id: 'plugins', labelKey: 'backup.groups.plugins' },
  { id: 'engines', labelKey: 'backup.groups.engines' },
  { id: 'parsers', labelKey: 'backup.groups.parsers' },
  { id: 'settings', labelKey: 'backup.groups.settings' },
  { id: 'sources', labelKey: 'backup.groups.sources' },
  { id: 'skins', labelKey: 'backup.groups.skins' },
];

function moduleLabel(record: ModuleRecord): string {
  return localizeText(record.manifest.name, lang.value, record.id);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return t('backup.sizeB', { n: bytes });
  if (bytes < 1024 * 1024) return t('backup.sizeKb', { n: (bytes / 1024).toFixed(1) });
  return t('backup.sizeMb', { n: (bytes / (1024 * 1024)).toFixed(2) });
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Promise wrapper over the confirm dialog (same pattern as modules/deps). */
function askConfirm(title: string, text: string, danger: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let unsub: () => void = () => undefined;
    const done = (value: boolean): void => {
      if (settled) return;
      settled = true;
      unsub();
      resolve(value);
    };
    const request = {
      kind: 'confirm' as const,
      title,
      text,
      danger,
      confirmLabel: t('backup.restore'),
      onConfirm: () => done(true),
    };
    openDialog(request);
    unsub = dialogStack.subscribe((stack) => {
      if (!stack.includes(request)) done(false);
    });
  });
}

export function BackupPanel(): JSX.Element {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<BackupSelection>(() => defaultBackupSelection());
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [archive, setArchive] = useState<{ bytes: Uint8Array; size: number } | null>(null);
  const [phone, setPhone] = useState<{ info: PhoneServerInfo; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyRestore, setBusyRestore] = useState(false);

  // Release our phone-server reference when the panel goes away or is replaced.
  useEffect(() => {
    return () => {
      if (phone) void releasePhoneServer(phone.info.token).catch(() => undefined);
    };
  }, [phone]);

  const groupItems = (group: GroupId): { id: string; name: string }[] => {
    switch (group) {
      case 'plugins':
        return moduleRecords.value
          .filter((record) => record.manifest.kind === 'plugin' && !record.builtin)
          .map((record) => ({ id: record.id, name: moduleLabel(record) }));
      case 'engines':
        return moduleRecords.value
          .filter((record) => record.manifest.kind === 'engine' && !record.builtin)
          .map((record) => ({ id: record.id, name: moduleLabel(record) }));
      case 'parsers':
        return moduleRecords.value
          .filter((record) => record.manifest.kind === 'parser' && !record.builtin)
          .map((record) => ({ id: record.id, name: moduleLabel(record) }));
      case 'settings':
        return SETTINGS_GROUPS.map((group2) => ({ id: group2.id, name: t(group2.labelKey) }));
      case 'sources':
        return sources.value.map((source) => ({ id: source.id, name: source.name }));
      case 'skins':
        return settings.value.customSkins.map((skin) => ({ id: skin.id, name: skin.name }));
    }
  };

  const statusLabel = (sel: GroupSelection): string =>
    sel === 'all' ? t('backup.all') : sel.length ? t('backup.selected', { n: sel.length }) : t('backup.none');

  const askGroup = (group: GroupId): void => {
    const def = GROUPS.find((entry) => entry.id === group)!;
    const current: GroupSelection = selection[group];
    openDialog({
      kind: 'select',
      title: t(def.labelKey),
      options: [
        { value: 'all', label: t('backup.all') },
        { value: 'choose', label: t('backup.choose') },
        { value: 'none', label: t('backup.none') },
      ],
      value: current === 'all' ? 'all' : current.length ? 'choose' : 'none',
      onSelect: (value) => {
        if (value === 'all') {
          setSelection({ ...selection, [group]: 'all' });
          setExpanded({ ...expanded, [group]: false });
        } else if (value === 'none') {
          setSelection({ ...selection, [group]: [] });
          setExpanded({ ...expanded, [group]: false });
        } else {
          // «Выбрать…»: from «Все» start with everything checked.
          const items = groupItems(group).map((item) => item.id);
          const next: string[] = current === 'all' ? items : [...current];
          setSelection({ ...selection, [group]: next });
          setExpanded({ ...expanded, [group]: true });
        }
      },
    });
  };

  const toggleItem = (group: GroupId, id: string): void => {
    const current = selection[group];
    const list = current === 'all' ? groupItems(group).map((item) => item.id) : [...current];
    const next = list.includes(id) ? list.filter((value) => value !== id) : [...list, id];
    setSelection({ ...selection, [group]: next });
  };

  const build = async (): Promise<void> => {
    if (isBackupSelectionEmpty(selection)) {
      toast(t('backup.emptySelection'), 'error', 3500);
      return;
    }
    setBusy(true);
    try {
      const bytes = await buildBackup(selection);
      setArchive({ bytes, size: bytes.byteLength });
    } catch (error) {
      toast(t('backup.buildFailed', { error: messageOf(error) }), 'error', 4500);
    } finally {
      setBusy(false);
    }
  };

  const downloadBrowser = (): void => {
    if (!archive) return;
    // Copy into a fresh typed array so its buffer is a plain ArrayBuffer.
    const copy = new Uint8Array(archive.bytes);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `sergplayer-backup-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const uploadPhone = async (): Promise<void> => {
    if (!archive) return;
    setBusy(true);
    try {
      const info = phone ? phone.info : await acquirePhoneServer();
      const id = 'sergplayer-backup.zip';
      await putPhoneBackup(info, info.token, id, 'sergplayer-backup.zip', bytesToBase64(archive.bytes));
      if (!phone) setPhone({ info, url: phoneBackupUrl(info, id) });
      else setPhone({ info, url: phoneBackupUrl(info, id) });
      toast(t('backup.phoneUpload'), 'success', 3000);
    } catch (error) {
      toast(`${t('backup.phoneStartFailed')}: ${messageOf(error)}`, 'error', 4500);
    } finally {
      setBusy(false);
    }
  };

  const applyImport = async (bytesBase64: string, ack: () => Promise<void>): Promise<boolean> => {
    let bytes: Uint8Array;
    try {
      bytes = base64ToBytes(bytesBase64);
    } catch {
      toast(t('backup.invalidArchive'), 'error', 4000);
      closeDialog();
      return true;
    }
    let description: Awaited<ReturnType<typeof describeBackup>>;
    try {
      description = await describeBackup(bytes);
    } catch (error) {
      toast(`${t('backup.invalidArchive')}: ${messageOf(error)}`, 'error', 4500);
      closeDialog();
      return true;
    }
    const counts = description.counts;
    const confirmed = await askConfirm(t('backup.restore'), restoreConfirmText(counts), true);
    // Cancelled: the phone dialog stays open so the user can upload again.
    if (!confirmed) return false;
    try {
      await restoreBackup(bytes);
    } catch (error) {
      toast(`${t('backup.invalidArchive')}: ${messageOf(error)}`, 'error', 4500);
      closeDialog();
      return true;
    }
    await ack().catch(() => undefined);
    // Restore finished: close the phone dialog explicitly when it is open
    // (the URL flow has no phone dialog and closeDialog is a safe no-op).
    closeDialog();
    return true;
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

  /** Restore from the phone: the phone dialog opens and we poll the import. */
  const restoreFromPhone = (): void => {
    // Guard against double activation: one restore flow at a time.
    if (busyRestore) return;
    requireAdultPin(() => {
      if (busyRestore) return;
      setBusyRestore(true);
      openDialog({ kind: 'phone' });
      void (async () => {
        try {
          const info = await waitForServer();
          if (!info) {
            toast(t('backup.phoneStartFailed'), 'error', 4000);
            return;
          }
          while (dialogStack.value.some((dialog) => dialog.kind === 'phone')) {
            let item: ModuleUploadItem | null = null;
            try {
              item = await pendingPhoneImport(info, info.token);
            } catch {
              /* server hiccup — retry after the interval */
            }
            if (item) {
              const done = await applyImport(item.bytesBase64, () => ackPhoneImport(info, info.token));
              if (done) return;
            }
            await sleep(2000);
          }
        } finally {
          setBusyRestore(false);
        }
      })();
    }, { alwaysPrompt: true });
  };

  const restoreByUrl = (): void => {
    if (busyRestore) return;
    requireAdultPin(() => {
      if (busyRestore) return;
      openDialog({
        kind: 'input',
        title: t('backup.restoreByUrl'),
        value: '',
        language: 'en',
        placeholder: 'https://…/backup.zip',
        onApply: (url) => {
          const target = url.trim();
          if (!/^https?:\/\//i.test(target)) {
            toast(t('backup.noUrl'), 'error', 3500);
            return;
          }
          setBusyRestore(true);
          void (async () => {
            try {
              const bytes = await fetchModuleZip(target, { maxBytes: 50 * 1024 * 1024 });
              await applyImport(bytesToBase64(bytes), async () => undefined);
            } catch (error) {
              toast(`${t('backup.restoreByUrl')}: ${messageOf(error)}`, 'error', 4500);
            } finally {
              setBusyRestore(false);
            }
          })();
        },
      });
    }, { alwaysPrompt: true });
  };

  const toggleFavorites = (): void => setSelection({ ...selection, favorites: !selection.favorites });
  const toggleHistory = (): void => setSelection({ ...selection, history: !selection.history });

  return (
    <div class="backup">
      <ListRow
        icon={Archive}
        title={t('backup.title')}
        subtitle={t('backup.desc')}
        chevron
        selected={open}
        dataId="backup-toggle"
        onClick={() => setOpen(!open)}
      />
      {open ? (
        <div class="backup-panel">
          {GROUPS.map((group) => {
            const items = groupItems(group.id);
            const empty = group.id === 'skins' && !items.length;
            return (
              <div class="backup-group" key={group.id}>
                <button
                  class="option-row backup-group-row"
                  data-focusable
                  data-item-id={`backup-group-${group.id}`}
                  onClick={() => askGroup(group.id)}
                >
                  <span class="list-main">
                    <span class="list-title">{t(group.labelKey)}</span>
                  </span>
                  <span class="list-value">{statusLabel(selection[group.id])}</span>
                  <span class="option-check">
                    <ChevronDown size={18} />
                  </span>
                </button>
                {empty ? <div class="backup-empty">{t('backup.noCustomSkins')}</div> : null}
                {expanded[group.id] && !empty ? (
                  <div class="backup-items">
                    {items.map((item) => {
                      const sel = selection[group.id];
                      const checked = sel === 'all' || (Array.isArray(sel) && sel.includes(item.id));
                      return (
                        <button
                          class="option-row backup-item-row"
                          data-focusable
                          data-item-id={`backup-item-${item.id}`}
                          key={item.id}
                          onClick={() => toggleItem(group.id, item.id)}
                        >
                          <span class="list-main">
                            <span class="list-title">{item.name}</span>
                          </span>
                          {checked ? (
                            <span class="option-check">
                              <Check size={18} />
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}

          <div class="backup-group">
            <button
              class="option-row backup-item-row"
              data-focusable
              data-item-id="backup-favorites"
              onClick={toggleFavorites}
            >
              <span class="list-main">
                <span class="list-title">{t('backup.groups.favorites')}</span>
              </span>
              {selection.favorites ? (
                <span class="option-check">
                  <Check size={18} />
                </span>
              ) : null}
            </button>
            <button
              class="option-row backup-item-row"
              data-focusable
              data-item-id="backup-history"
              onClick={toggleHistory}
            >
              <span class="list-main">
                <span class="list-title">{t('backup.groups.history')}</span>
              </span>
              {selection.history ? (
                <span class="option-check">
                  <Check size={18} />
                </span>
              ) : null}
            </button>
          </div>

          <div class="backup-actions">
            <button
              class="btn primary"
              data-focusable
              data-item-id="backup-build"
              disabled={busy}
              data-disabled={busy ? 'true' : undefined}
              onClick={() => void build()}
            >
              <Icon icon={Archive} size={18} /> {t('backup.build')}
            </button>
          </div>

          {archive ? (
            <div class="backup-result">
              <div class="backup-result-line">{t('backup.built', { size: formatSize(archive.size) })}</div>
              <div class="backup-actions">
                <button class="btn primary" data-focusable data-item-id="backup-download-phone" onClick={() => void uploadPhone()}>
                  <Icon icon={Smartphone} size={18} /> {t('backup.downloadPhone')}
                </button>
                <button class="btn" data-focusable data-item-id="backup-download-browser" onClick={downloadBrowser}>
                  <Icon icon={Download} size={18} /> {t('backup.downloadBrowser')}
                </button>
              </div>
              <div class="backup-hint">{t('backup.downloadBrowserHint')}</div>
              {phone && phone.url ? (
                <div class="backup-phone">
                  <QrCode value={phone.url} label={t('backup.downloadPhone')} />
                  <div class="backup-phone-copy">
                    <div class="backup-phone-hint">{t('backup.phoneUploadHint')}</div>
                    <div class="backup-phone-url" title={phone.url}>
                      {phone.url}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div class="backup-actions">
            <button
              class="btn"
              data-focusable
              data-item-id="backup-restore-phone"
              disabled={busyRestore}
              data-disabled={busyRestore ? 'true' : undefined}
              onClick={restoreFromPhone}
            >
              <Icon icon={Upload} size={18} /> {t('backup.restore')}
            </button>
            <button
              class="btn"
              data-focusable
              data-item-id="backup-restore-url"
              disabled={busyRestore}
              data-disabled={busyRestore ? 'true' : undefined}
              onClick={restoreByUrl}
            >
              <Icon icon={Download} size={18} /> {t('backup.restoreByUrl')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
