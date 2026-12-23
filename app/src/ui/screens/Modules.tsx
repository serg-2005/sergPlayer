import { Fragment, type JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ArrowLeft, Blocks, Cpu, Download, ListChecks, Magnet, Palette, Puzzle, RefreshCw, Search, Settings2, SlidersHorizontal, Smartphone } from 'lucide-preact';
import { lang, localizeText, t } from '../../core/i18n';
import { goBack, navigate } from '../../core/router';
import { describeFetchError } from '../../data/fetch';
import { createHostDeps } from '../../modules/deps';
import { hydrateModuleSettings, moduleSettingsVersion, moduleSettingValue, setModuleSetting } from '../../modules/host-api';
import { fetchModuleZip, installModuleZip, setModuleEnabled, uninstallModule } from '../../modules/installer';
import { menuItems, moduleRecords, settingsSections } from '../../modules/registry';
import type {
  LocalizedText,
  ModuleKind,
  ModuleRecord,
  ModuleSettingDef,
  SettingsSectionDef,
} from '../../modules/types';
import { openDialog, toast } from '../../store/ui';
import { Chip, EmptyState, ListRow, ScreenHeader, SectionHead, type IconComponent } from '../components/common';
import { openPhoneImportDialog } from '../components/Dialogs';

const deps = createHostDeps();

function localized(text: LocalizedText | undefined, fallback = ''): string {
  return localizeText(text, lang.value, fallback);
}

function kindLabel(kind: ModuleKind): string {
  switch (kind) {
    case 'engine':
      return t('modules.kindEngine');
    case 'parser':
      return t('modules.kindParser');
    case 'plugin':
      return t('modules.kindPlugin');
    case 'skin':
      return t('modules.kindSkin');
  }
}

const MODULE_KINDS: ModuleKind[] = ['engine', 'parser', 'plugin', 'skin'];

const KIND_ICONS: Record<ModuleKind, IconComponent> = {
  engine: Cpu,
  parser: Search,
  plugin: Puzzle,
  skin: Palette,
};

/** Menu entries name their icon with a key; unknown keys get the default. */
const MENU_ICONS: Record<string, IconComponent> = {
  settings: Settings2,
  torrserve: Magnet,
  magnet: Magnet,
  update: RefreshCw,
  download: Download,
};

function kindGroupLabel(kind: ModuleKind): string {
  switch (kind) {
    case 'engine':
      return t('modules.groupEngine');
    case 'parser':
      return t('modules.groupParser');
    case 'plugin':
      return t('modules.groupPlugin');
    case 'skin':
      return t('modules.groupSkin');
  }
}

function moduleChip(record: ModuleRecord): JSX.Element {
  if (record.error) return <Chip tone="err">{t('modules.error')}</Chip>;
  if (record.enabled) return <Chip tone="ok">{t('modules.enabled')}</Chip>;
  return <Chip tone="warn">{t('modules.disabled')}</Chip>;
}

function reportResult(ok: boolean, error: string | undefined, successText: string): void {
  if (ok) toast(successText, 'success');
  else toast(`${t('modules.installFailed')}: ${error || t('common.error')}`, 'error', 4500);
}

/** Settings of one section, split by their `section` subtitle ("Авторизация"). */
function settingGroups(defs: ModuleSettingDef[]): { title: string; defs: ModuleSettingDef[] }[] {
  const groups: { title: string; defs: ModuleSettingDef[] }[] = [];
  for (const def of defs) {
    if (def.hidden) continue;
    const title = localized(def.section, '');
    let group = groups.find((entry) => entry.title === title);
    if (!group) {
      group = { title, defs: [] };
      groups.push(group);
    }
    group.defs.push(def);
  }
  return groups;
}

export function ModulesScreen({ moduleId }: { moduleId?: string } = {}): JSX.Element {
  const records = moduleRecords.value;
  const sections = settingsSections.value;
  const menus = menuItems.value;
  // Module settings live in a plain cache (not a signal); bump this counter
  // after each write so rows re-read the values through moduleSettingValue.
  const [, setSettingsTick] = useState(0);
  // A module may rewrite its own settings (e.g. the Filmix auth status).
  void moduleSettingsVersion.value;
  // Kind groups and the management section start collapsed; the page then only
  // lists kinds until the user asks for one.
  const [openKinds, setOpenKinds] = useState<Record<string, boolean>>({});
  const [manageOpen, setManageOpen] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      settingsSections.value.map((section) => hydrateModuleSettings(section.moduleId).catch(() => undefined)),
    ).then(() => {
      // The first paint used defaults: re-read the hydrated values.
      if (!cancelled) setSettingsTick((tick) => tick + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [settingsSections.value]);

  const openModuleInfo = (record: ModuleRecord): void => {
    const name = localized(record.manifest.name, record.id);
    const author = typeof record.manifest.author === 'string' ? record.manifest.author : '';
    const description = localized(record.manifest.description, '');
    const lines = [`id: ${record.id}`, `${t('modules.version')}: ${record.manifest.version}`];
    if (author) lines.push(`${t('modules.author')}: ${author}`);
    if (description) lines.push('', description);
    if (record.error) lines.push('', `${t('modules.error')}: ${record.error}`);
    openDialog({ kind: 'info', title: name, text: lines.join('\n') });
  };

  const askDelete = (record: ModuleRecord): void => {
    openDialog({
      kind: 'confirm',
      title: t('modules.deleteTitle'),
      text: t('modules.deleteText', { name: localized(record.manifest.name, record.id) }),
      danger: true,
      confirmLabel: t('common.delete'),
      onConfirm: () => {
        void uninstallModule(record.id).then((result) => reportResult(result.ok, result.ok ? undefined : result.error, t('modules.toastRemoved')));
      },
    });
  };

  const openModuleActions = (record: ModuleRecord): void => {
    const name = localized(record.manifest.name, record.id);
    const options = [
      record.enabled
        ? { value: 'disable', label: t('modules.disable') }
        : { value: 'enable', label: t('modules.enable') },
    ];
    if (!record.builtin) options.push({ value: 'delete', label: t('modules.delete') });
    options.push({ value: 'info', label: t('modules.info') });
    openDialog({
      kind: 'select',
      title: name,
      options,
      onSelect: (value) => {
        if (value === 'enable' || value === 'disable') {
          const enabled = value === 'enable';
          void setModuleEnabled(record.id, enabled, deps).then((result) =>
            reportResult(result.ok, result.ok ? undefined : result.error, enabled ? t('modules.toastEnabled') : t('modules.toastDisabled')),
          );
        } else if (value === 'delete') {
          askDelete(record);
        } else if (value === 'info') {
          openModuleInfo(record);
        }
      },
    });
  };

  const saveSetting = async (section: SettingsSectionDef, def: ModuleSettingDef, value: unknown): Promise<void> => {
    try {
      await setModuleSetting(section.moduleId, def.key, value);
      setSettingsTick((tick) => tick + 1);
      toast(t('modules.toastSaved'), 'success', 1400);
    } catch {
      toast(t('modules.installFailed'), 'error', 4000);
    }
  };

  const openSettingEditor = (section: SettingsSectionDef, def: ModuleSettingDef): void => {
    if (def.readonly) return;
    if (def.type === 'action') {
      void Promise.resolve(def.onAction?.()).finally(() => setSettingsTick((tick) => tick + 1));
      return;
    }
    const title = localized(def.label, def.key);
    const current = moduleSettingValue(section.moduleId, def);
    if (def.type === 'auth') {
      // One row for both credential fields, which stay hidden in the list.
      const field = (key: string): ModuleSettingDef | undefined => section.settings.find((entry) => entry.key === key);
      const loginDef = field('login');
      const passwordDef = field('password');
      openDialog({
        kind: 'auth',
        title,
        login: loginDef ? String(moduleSettingValue(section.moduleId, loginDef) ?? '') : '',
        password: passwordDef ? String(moduleSettingValue(section.moduleId, passwordDef) ?? '') : '',
        onSubmit: (login, password) => {
          void (async () => {
            try {
              if (loginDef) await setModuleSetting(section.moduleId, loginDef.key, login);
              if (passwordDef) await setModuleSetting(section.moduleId, passwordDef.key, password);
              setSettingsTick((tick) => tick + 1);
              toast(t('modules.toastSaved'), 'success', 1400);
            } catch {
              toast(t('modules.installFailed'), 'error', 4000);
            }
          })();
        },
      });
    } else if (def.type === 'toggle') {
      openDialog({
        kind: 'select',
        title,
        options: [
          { value: 'on', label: t('common.on') },
          { value: 'off', label: t('common.off') },
        ],
        value: current === true ? 'on' : 'off',
        onSelect: (value) => void saveSetting(section, def, value === 'on'),
      });
    } else if (def.type === 'select') {
      openDialog({
        kind: 'select',
        title,
        options: (def.options ?? []).map((option) => ({ value: option.value, label: localized(option.label, option.value) })),
        value: String(current ?? ''),
        onSelect: (value) => void saveSetting(section, def, value),
      });
    } else {
      openDialog({
        kind: 'input',
        title,
        value: String(current ?? ''),
        language: 'en',
        placeholder: title,
        password: def.type === 'password',
        onApply: (value) => void saveSetting(section, def, value),
      });
    }
  };

  const settingValueLabel = (section: SettingsSectionDef, def: ModuleSettingDef): string => {
    if (def.type === 'action') return '';
    if (def.type === 'auth') {
      // The auth row reports the module's own status ("Авторизован").
      const status = section.settings.find((entry) => entry.key === 'status');
      return status ? String(moduleSettingValue(section.moduleId, status) ?? '') : '';
    }
    const value = moduleSettingValue(section.moduleId, def);
    if (def.type === 'toggle') return value === true ? t('common.on') : t('common.off');
    if (def.type === 'password') return value ? '••••••••' : '';
    if (def.type === 'select') {
      const option = def.options?.find((entry) => entry.value === String(value));
      return option ? localized(option.label, option.value) : String(value ?? '');
    }
    return String(value ?? '');
  };

  const installFromUrl = (): void => {
    openDialog({
      kind: 'input',
      title: t('modules.installUrl'),
      value: '',
      language: 'en',
      placeholder: 'https://example.com/module.zip',
      onApply: (raw) => {
        const url = raw.trim();
        if (!url || !/^https?:\/\//i.test(url)) {
          toast(t('modules.noUrl'), 'error', 3500);
          return;
        }
        void (async () => {
          try {
            const bytes = await fetchModuleZip(url);
            const result = await installModuleZip(bytes, deps);
            if (result.ok) toast(t('modules.toastInstalled'), 'success');
            else toast(`${t('modules.installFailed')}: ${result.error}`, 'error', 4500);
          } catch (error) {
            toast(`${t('modules.invalidZip')}: ${describeFetchError(error)}`, 'error', 4500);
          }
        })();
      },
    });
  };

  if (moduleId) {
    const record = records.find((entry) => entry.id === moduleId);
    const moduleTitle = record ? localized(record.manifest.name, record.id) : moduleId;
    const mine = sections.filter((section) => section.moduleId === moduleId);
    const items = menus.filter((item) => item.moduleId === moduleId);

    return (
      <div class="screen">
        <ScreenHeader
          title={moduleTitle}
          subtitle={record ? `${kindLabel(record.manifest.kind)} · v${record.manifest.version}` : undefined}
          breadcrumbs={[
            { label: t('modules.title'), onClick: () => goBack() },
            { label: moduleTitle },
          ]}
          actions={
            <button
              class="btn portal-footer-btn"
              data-focusable
              data-autofocus={!mine.length && !items.length ? '' : undefined}
              onClick={() => goBack()}
              aria-label={t('common.back')}
            >
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          }
        />

        {!mine.length && !items.length ? (
          <EmptyState icon={Settings2} title={moduleTitle} text={t('modules.noModulesText')}>
            <button class="btn portal-footer-btn" data-focusable data-autofocus onClick={() => goBack()}>
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          </EmptyState>
        ) : (
          <section class="section">
            <div class="list">
              {mine.map((section) => {
                const sectionTitle = localized(section.title, section.id);
                const showSectionTitle = mine.length > 1 || (sectionTitle && sectionTitle !== moduleTitle);
                return (
                  <Fragment key={`${section.moduleId}:${section.id}`}>
                    {showSectionTitle ? <div class="settings-group-title">{sectionTitle}</div> : null}
                    {settingGroups(section.settings).map((group) => (
                      <Fragment key={group.title || 'general'}>
                        {group.title ? <div class="settings-group-title">{group.title}</div> : null}
                        {group.defs.map((def) => (
                          <ListRow
                            key={def.key}
                            icon={Settings2}
                            title={localized(def.label, def.key)}
                            value={settingValueLabel(section, def)}
                            chevron={!def.readonly}
                            onClick={def.readonly ? undefined : () => openSettingEditor(section, def)}
                          />
                        ))}
                      </Fragment>
                    ))}
                  </Fragment>
                );
              })}
              {items.map((item) => (
                <ListRow
                  key={item.id}
                  icon={(item.icon && MENU_ICONS[item.icon]) || ListChecks}
                  title={localized(item.title, item.id)}
                  chevron
                  onClick={() => {
                    try {
                      item.onActivate();
                    } catch (error) {
                      console.error('[sp4:modules] menu action failed', error);
                    }
                  }}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div class="screen">
      <ScreenHeader title={t('modules.title')} subtitle={t('modules.subtitle')} />

      {records.length === 0 ? (
        <EmptyState icon={Blocks} title={t('modules.noModules')} text={t('modules.noModulesText')}>
          <button class="btn primary" data-focusable onClick={installFromUrl}>
            <Download size={18} /> {t('modules.installUrl')}
          </button>
          <button class="btn" data-focusable onClick={openPhoneImportDialog}>
            <Smartphone size={18} /> {t('modules.fromPhone')}
          </button>
        </EmptyState>
      ) : (
        MODULE_KINDS.map((kind) => {
          const list = records.filter((record) => record.manifest.kind === kind);
          if (!list.length) return null;
          const open = !!openKinds[kind];
          return (
            <section class="section" key={kind}>
              <div class="list">
                <ListRow
                  icon={KIND_ICONS[kind]}
                  title={kindGroupLabel(kind)}
                  chevron
                  selected={open}
                  onClick={() => setOpenKinds({ ...openKinds, [kind]: !open })}
                />
                {open ? (
                  <div class="module-panel">
                    {list.map((record) => (
                      <ListRow
                        key={record.id}
                        icon={KIND_ICONS[record.manifest.kind]}
                        title={localized(record.manifest.name, record.id)}
                        subtitle={`${kindLabel(record.manifest.kind)} · v${record.manifest.version}${record.builtin ? ` · ${t('modules.builtin')}` : ''}`}
                        value={moduleChip(record)}
                        chevron
                        dataId={record.id}
                        onClick={() => openModuleActions(record)}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            </section>
          );
        })
      )}

      <section class="section">
        <div class="list">
          <ListRow
            icon={SlidersHorizontal}
            title={t('modules.manage')}
            subtitle={t('modules.manageHint')}
            chevron
            selected={manageOpen}
            onClick={() => setManageOpen(!manageOpen)}
          />
          {manageOpen ? (
            <div class="module-panel">
              <div class="list">
                {records.map((record) => {
                  const mine = sections.filter((section) => section.moduleId === record.id);
                  const items = menus.filter((item) => item.moduleId === record.id);
                  if (!mine.length && !items.length) return null;
                  const title = localized(record.manifest.name, record.id);
                  return (
                    <ListRow
                      key={record.id}
                      icon={KIND_ICONS[record.manifest.kind]}
                      title={title}
                      subtitle={`${kindLabel(record.manifest.kind)} · v${record.manifest.version}`}
                      chevron
                      dataId={record.id}
                      onClick={() => navigate({ name: 'modules', moduleId: record.id })}
                    />
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section class="section">
        <SectionHead title={t('modules.install')} />
        <div class="list">
          <ListRow icon={Download} title={t('modules.installUrl')} subtitle={t('modules.urlPrompt')} chevron onClick={installFromUrl} />
          <ListRow icon={Smartphone} title={t('modules.fromPhone')} subtitle={t('modules.fromPhoneHint')} chevron onClick={openPhoneImportDialog} />
        </div>
      </section>
    </div>
  );
}
