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
import { settings } from '../../core/settings';
import {
  TORRENT_ENGINE_IDS,
  formatTorrentPriority,
  installedTorrentEngines,
  openTorrentPriorityDialog,
} from '../components/torrent-priority';

const TORRENT_MODULE_SET = new Set<string>(TORRENT_ENGINE_IDS);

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

let lastRootFocus: 'installed' | 'manage' = 'installed';
let lastKindFocus = '';
let lastManageFocus = '';

export function ModulesScreen({
  moduleId,
  section,
}: {
  moduleId?: string;
  section?: ModuleKind | 'manage' | 'installed' | 'torrents';
} = {}): JSX.Element {
  const records = moduleRecords.value;
  const visibleRecords = records.filter((record) => record.id !== 'sp.updater');
  const sections = settingsSections.value;
  const menus = menuItems.value;
  // Module settings live in a plain cache (not a signal); bump this counter
  // after each write so rows re-read the values through moduleSettingValue.
  const [, setSettingsTick] = useState(0);
  // A module may rewrite its own settings (e.g. the Filmix auth status).
  void moduleSettingsVersion.value;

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
      void saveSetting(section, def, current !== true);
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

  const settingValueView = (section: SettingsSectionDef, def: ModuleSettingDef): JSX.Element | string => {
    if (def.type === 'toggle') {
      const enabled = moduleSettingValue(section.moduleId, def) === true;
      return (
        <span class={`toggle-indicator ${enabled ? 'is-on' : 'is-off'}`}>
          <span class="status-dot" aria-hidden="true" />
          {enabled ? t('common.enabled') : t('common.disabled')}
        </span>
      );
    }
    return settingValueLabel(section, def);
  };

  if (moduleId) {
    const record = records.find((entry) => entry.id === moduleId);
    const moduleTitle = record ? localized(record.manifest.name, record.id) : moduleId;
    const mine = sections.filter((sec) => sec.moduleId === moduleId);
    const items = menus.filter((item) => item.moduleId === moduleId);

    const isTorrentModule = TORRENT_MODULE_SET.has(moduleId);

    return (
      <div class="screen">
        <ScreenHeader
          title={moduleTitle}
          subtitle={record ? `${kindLabel(record.manifest.kind)} · v${record.manifest.version}` : undefined}
          breadcrumbs={
            isTorrentModule
              ? [
                  { label: t('modules.title'), onClick: () => navigate({ name: 'modules' }, { replace: true }) },
                  { label: t('modules.manage'), onClick: () => navigate({ name: 'modules', section: 'manage' }, { replace: true }) },
                  { label: t('modules.torrents'), onClick: () => goBack() },
                  { label: moduleTitle },
                ]
              : [
                  { label: t('modules.title'), onClick: () => navigate({ name: 'modules' }, { replace: true }) },
                  { label: t('modules.manage'), onClick: () => goBack() },
                  { label: moduleTitle },
                ]
          }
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
              {mine.map((sec) => {
                const sectionTitle = localized(sec.title, sec.id);
                const showSectionTitle = mine.length > 1 || (sectionTitle && sectionTitle !== moduleTitle);
                return (
                  <Fragment key={`${sec.moduleId}:${sec.id}`}>
                    {showSectionTitle ? <div class="settings-group-title">{sectionTitle}</div> : null}
                    {settingGroups(sec.settings).map((group) => (
                      <Fragment key={group.title || 'general'}>
                        {group.title ? <div class="settings-group-title">{group.title}</div> : null}
                        {group.defs.map((def) => (
                          <ListRow
                            key={def.key}
                            icon={Settings2}
                            title={localized(def.label, def.key)}
                            value={settingValueView(sec, def)}
                            chevron={!def.readonly && def.type !== 'toggle'}
                            onClick={def.readonly ? undefined : () => openSettingEditor(sec, def)}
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

  const configurableRecords = visibleRecords.filter(
    (record) =>
      sections.some((sec) => sec.moduleId === record.id) ||
      menus.some((item) => item.moduleId === record.id),
  );
  const priorityOrder = settings.value.torrentEnginePriority;
  const torrentConfigurableRecords = configurableRecords
    .filter((record) => TORRENT_MODULE_SET.has(record.id))
    .slice()
    .sort((a, b) => {
      const ia = priorityOrder.indexOf(a.id as (typeof TORRENT_ENGINE_IDS)[number]);
      const ib = priorityOrder.indexOf(b.id as (typeof TORRENT_ENGINE_IDS)[number]);
      return (ia >= 0 ? ia : 99) - (ib >= 0 ? ib : 99);
    });
  const otherConfigurableRecords = configurableRecords.filter((record) => !TORRENT_MODULE_SET.has(record.id));

  if (section === 'torrents') {
    const showPriority = installedTorrentEngines(visibleRecords).length >= 2;
    const renderTorrentEnabled = (record: ModuleRecord): JSX.Element | null => {
      const sec = sections.find((entry) => entry.moduleId === record.id);
      const enabledDef = sec?.settings.find((def) => def.key === 'enabled' && def.type === 'toggle');
      if (!sec || !enabledDef) return null;
      const isOn = moduleSettingValue(sec.moduleId, enabledDef) === true;
      return (
        <span class={`toggle-indicator ${isOn ? 'is-on' : 'is-off'}`}>
          <span class="status-dot" aria-hidden="true" />
          {isOn ? t('common.enabled') : t('common.disabled')}
        </span>
      );
    };

    return (
      <div class="screen">
        <ScreenHeader
          title={t('modules.torrents')}
          subtitle={t('modules.torrentsHint')}
          breadcrumbs={[
            { label: t('modules.title'), onClick: () => navigate({ name: 'modules' }, { replace: true }) },
            { label: t('modules.manage'), onClick: () => goBack() },
            { label: t('modules.torrents') },
          ]}
          actions={
            <button
              class="btn portal-footer-btn"
              data-focusable
              data-autofocus={!showPriority && !torrentConfigurableRecords.length ? '' : undefined}
              onClick={() => goBack()}
              aria-label={t('common.back')}
            >
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          }
        />

        {!showPriority && !torrentConfigurableRecords.length ? (
          <EmptyState icon={Magnet} title={t('modules.torrents')} text={t('modules.noModulesText')}>
            <button class="btn portal-footer-btn" data-focusable data-autofocus onClick={() => goBack()}>
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          </EmptyState>
        ) : (
          <section class="section">
            <div class="list">
              {showPriority ? (
                <ListRow
                  icon={Magnet}
                  title={t('settings.torrentPriority')}
                  subtitle={t('settings.torrentPriorityDesc')}
                  value={formatTorrentPriority(settings.value.torrentEnginePriority, visibleRecords)}
                  chevron
                  autofocus
                  onClick={() => openTorrentPriorityDialog(visibleRecords)}
                />
              ) : null}
              {torrentConfigurableRecords.map((record, idx) => {
                const title = localized(record.manifest.name, record.id);
                return (
                  <ListRow
                    key={record.id}
                    icon={Magnet}
                    title={title}
                    subtitle={`v${record.manifest.version}`}
                    value={renderTorrentEnabled(record)}
                    chevron
                    dataId={record.id}
                    autofocus={!showPriority && idx === 0}
                    onClick={() => navigate({ name: 'modules', moduleId: record.id })}
                  />
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  if (section === 'manage') {
    const hasTorrents = torrentConfigurableRecords.length > 0;
    const matchesPrev =
      (lastManageFocus === '__torrents__' && hasTorrents) ||
      otherConfigurableRecords.some((entry) => entry.id === lastManageFocus);
    return (
      <div class="screen">
        <ScreenHeader
          title={t('modules.manage')}
          subtitle={t('modules.manageHint')}
          breadcrumbs={[
            { label: t('modules.title'), onClick: () => goBack() },
            { label: t('modules.manage') },
          ]}
          actions={
            <button
              class="btn portal-footer-btn"
              data-focusable
              data-autofocus={!configurableRecords.length ? '' : undefined}
              onClick={() => goBack()}
              aria-label={t('common.back')}
            >
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          }
        />

        {!configurableRecords.length ? (
          <EmptyState icon={SlidersHorizontal} title={t('modules.manage')} text={t('modules.noModulesText')}>
            <button class="btn portal-footer-btn" data-focusable data-autofocus onClick={() => goBack()}>
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          </EmptyState>
        ) : (
          <section class="section">
            <div class="list">
              {hasTorrents ? (
                <ListRow
                  icon={Magnet}
                  title={t('modules.torrents')}
                  subtitle={t('modules.torrentsHint')}
                  value={String(torrentConfigurableRecords.length)}
                  chevron
                  dataId="__torrents__"
                  autofocus={lastManageFocus === '__torrents__' || !matchesPrev}
                  onClick={() => {
                    lastManageFocus = '__torrents__';
                    navigate({ name: 'modules', section: 'torrents' });
                  }}
                />
              ) : null}
              {otherConfigurableRecords.map((record, idx) => {
                const title = localized(record.manifest.name, record.id);
                return (
                  <ListRow
                    key={record.id}
                    icon={KIND_ICONS[record.manifest.kind]}
                    title={title}
                    subtitle={`${kindLabel(record.manifest.kind)} · v${record.manifest.version}`}
                    chevron
                    dataId={record.id}
                    autofocus={lastManageFocus === record.id || (!hasTorrents && !matchesPrev && idx === 0)}
                    onClick={() => {
                      lastManageFocus = record.id;
                      navigate({ name: 'modules', moduleId: record.id });
                    }}
                  />
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  if (section === 'installed') {
    const nonEmptyKinds = MODULE_KINDS.filter((kind) => visibleRecords.some((record) => record.manifest.kind === kind));
    const kindMatchesPrev = nonEmptyKinds.some((kind) => kind === lastKindFocus);
    return (
      <div class="screen">
        <ScreenHeader
          title={t('modules.installed')}
          subtitle={t('modules.installedHint')}
          breadcrumbs={[
            { label: t('modules.title'), onClick: () => goBack() },
            { label: t('modules.installed') },
          ]}
          actions={
            <button
              class="btn portal-footer-btn"
              data-focusable
              data-autofocus={!nonEmptyKinds.length ? '' : undefined}
              onClick={() => goBack()}
              aria-label={t('common.back')}
            >
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          }
        />

        {!nonEmptyKinds.length ? (
          <EmptyState icon={Blocks} title={t('modules.noModules')} text={t('modules.noModulesText')}>
            <button class="btn portal-footer-btn" data-focusable data-autofocus onClick={() => goBack()}>
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          </EmptyState>
        ) : (
          <section class="section">
            <div class="list">
              {nonEmptyKinds.map((kind, idx) => {
                const count = visibleRecords.filter((record) => record.manifest.kind === kind).length;
                return (
                  <ListRow
                    key={kind}
                    icon={KIND_ICONS[kind]}
                    title={kindGroupLabel(kind)}
                    value={String(count)}
                    chevron
                    autofocus={lastKindFocus === kind || (!kindMatchesPrev && idx === 0)}
                    onClick={() => {
                      lastKindFocus = kind;
                      navigate({ name: 'modules', section: kind });
                    }}
                  />
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  if (section) {
    const list = visibleRecords.filter((record) => record.manifest.kind === section);
    const groupTitle = kindGroupLabel(section);
    return (
      <div class="screen">
        <ScreenHeader
          title={groupTitle}
          breadcrumbs={[
            { label: t('modules.title'), onClick: () => navigate({ name: 'modules' }, { replace: true }) },
            { label: t('modules.installed'), onClick: () => goBack() },
            { label: groupTitle },
          ]}
          actions={
            <button
              class="btn portal-footer-btn"
              data-focusable
              data-autofocus={!list.length ? '' : undefined}
              onClick={() => goBack()}
              aria-label={t('common.back')}
            >
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          }
        />

        {!list.length ? (
          <EmptyState icon={KIND_ICONS[section]} title={groupTitle} text={t('modules.noModulesText')}>
            <button class="btn portal-footer-btn" data-focusable data-autofocus onClick={() => goBack()}>
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          </EmptyState>
        ) : (
          <section class="section">
            <div class="list">
              {list.map((record, idx) => (
                <ListRow
                  key={record.id}
                  icon={KIND_ICONS[record.manifest.kind]}
                  title={localized(record.manifest.name, record.id)}
                  subtitle={`${kindLabel(record.manifest.kind)} · v${record.manifest.version}${record.builtin ? ` · ${t('modules.builtin')}` : ''}`}
                  value={moduleChip(record)}
                  chevron
                  dataId={record.id}
                  autofocus={idx === 0}
                  onClick={() => openModuleActions(record)}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  const rootFocusManage = configurableRecords.length > 0 && lastRootFocus === 'manage';

  return (
    <div class="screen">
      <ScreenHeader title={t('modules.title')} subtitle={t('modules.subtitle')} />

      {visibleRecords.length === 0 ? (
        <EmptyState icon={Blocks} title={t('modules.noModules')} text={t('modules.noModulesText')}>
          <button class="btn primary" data-focusable onClick={installFromUrl}>
            <Download size={18} /> {t('modules.installUrl')}
          </button>
          <button class="btn" data-focusable onClick={openPhoneImportDialog}>
            <Smartphone size={18} /> {t('modules.fromPhone')}
          </button>
        </EmptyState>
      ) : (
        <section class="section">
          <div class="list">
            <ListRow
              icon={Blocks}
              title={t('modules.installed')}
              subtitle={t('modules.installedHint')}
              value={String(visibleRecords.length)}
              chevron
              autofocus={!rootFocusManage}
              onClick={() => {
                lastRootFocus = 'installed';
                navigate({ name: 'modules', section: 'installed' });
              }}
            />
            {configurableRecords.length > 0 ? (
              <ListRow
                icon={SlidersHorizontal}
                title={t('modules.manage')}
                subtitle={t('modules.manageHint')}
                value={String(configurableRecords.length)}
                chevron
                autofocus={rootFocusManage}
                onClick={() => {
                  lastRootFocus = 'manage';
                  navigate({ name: 'modules', section: 'manage' });
                }}
              />
            ) : null}
          </div>
        </section>
      )}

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
