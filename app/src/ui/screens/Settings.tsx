import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
  Activity,
  Clock,
  Database,
  ExternalLink,
  FastForward,
  FileText,
  Info,
  Keyboard,
  Languages,
  Magnet,
  MessageCircle,
  Monitor,
  Paintbrush,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
  Users,
} from 'lucide-preact';
import type { Accent, Settings } from '../../core/settings';
import { resetSettings, settings, updateSettings } from '../../core/settings';
import { promptAndSendDiagnosticReport } from '../../core/diagnostics-report';
import { SUPPORTED_LANGUAGES, t } from '../../core/i18n';
import { navigate } from '../../core/router';
import { clearAllCache } from '../../data/cache';
import { clearPortalCache } from '../../data/portal-service';
import { fetchText } from '../../data/fetch';
import { builtInSkins, getSkin, sanitizeSkin } from '../../core/skins';
import { forgetAllRuntimes, refreshAllPlaylists, runtimes, splitEpgUrls } from '../../store/data';
import { sources } from '../../store/sources';
import { openDialog, toast } from '../../store/ui';
import { ListRow, ScreenHeader, type IconComponent } from '../components/common';
import { openFeedbackDialog, openProfileSwitcherDialog, openUpdateDialog } from '../components/Dialogs';
import { activeProfile, activeProfiles } from '../../store/profiles';
import { ProfileSyncPanel } from '../components/ProfileSyncPanel';
import { availableUpdate, checkForUpdates, updateChecking } from '../../core/updates';
import { STORE_SHELL } from '../../core/build';
import { BackupPanel } from '../components/BackupPanel';
import { moduleRecords } from '../../modules/registry';
import { formatTorrentPriority, openTorrentPriorityDialog } from '../components/torrent-priority';
import { platformInfo } from '../../core/platform';
import { openWebosPlayerPicker } from '../../core/external-players';

type Category = 'general' | 'playback' | 'interface' | 'data' | 'about';

const CATEGORIES: { id: Category; label: string; icon: IconComponent }[] = [
  { id: 'general', label: 'settings.general', icon: SlidersHorizontal },
  { id: 'playback', label: 'settings.playback', icon: Play },
  { id: 'interface', label: 'settings.interface', icon: Monitor },
  { id: 'data', label: 'settings.data', icon: Database },
  { id: 'about', label: 'settings.about', icon: Info },
];

function selectValue(title: string, options: { value: string; label: string }[], current: string, apply: (value: string) => void): void {
  openDialog({
    kind: 'select',
    title,
    options,
    value: current,
    onSelect: apply,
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

export function SettingsScreen(): JSX.Element {
  const [category, setCategory] = useState<Category>('general');
  const current: Settings = settings.value;

  const set = (patch: Partial<Settings>): void => {
    updateSettings(patch);
    toast(t('toast.settingsSaved'), 'success', 1400);
  };

  const activeSkin = getSkin(current.skin, current.customSkins);

  const importSkin = (): void => {
    openDialog({
      kind: 'input',
      title: t('settings.skinImport'),
      value: '',
      language: 'en',
      placeholder: 'https://example.com/skin.json',
      onApply: (url) => {
        const target = url.trim();
        if (!/^https?:\/\//i.test(target)) {
          toast(t('settings.skinImportFailed'), 'error', 4000);
          return;
        }
        void (async () => {
          try {
            const text = await fetchText(target, { identity: false, timeoutMs: 12_000, maxBytes: 256 * 1024 });
            const skin = sanitizeSkin(JSON.parse(text));
            if (!skin) throw new Error(t('settings.skinInvalid'));
            updateSettings({
              customSkins: [...current.customSkins.filter((entry) => entry.id !== skin.id), skin],
              skin: skin.id,
            });
            toast(t('settings.skinImported', { name: skin.name }), 'success', 3500);
          } catch (error) {
            toast(
              `${t('settings.skinImportFailed')}: ${error instanceof Error ? error.message : t('settings.skinInvalid')}`,
              'error',
              4500,
            );
          }
        })();
      },
    });
  };

  const deleteSkin = (): void => {
    const custom = current.customSkins;
    if (!custom.length) return;
    selectValue(
      t('settings.skinDelete'),
      custom.map((skin) => ({ value: skin.id, label: skin.name })),
      current.skin,
      (id) => {
        updateSettings({
          customSkins: custom.filter((skin) => skin.id !== id),
          skin: current.skin === id ? 'default' : current.skin,
        });
        toast(t('settings.skinDeleted'), 'success', 2200);
      },
    );
  };

  const chooseSkin = (): void => {
    const options = [
      ...builtInSkins.map((skin) => ({ value: skin.id, label: skin.name })),
      ...current.customSkins.map((skin) => ({ value: skin.id, label: `${skin.name} · ${t('settings.skinCustom')}` })),
      { value: '__import__', label: t('settings.skinImport') },
      ...(current.customSkins.length ? [{ value: '__delete__', label: t('settings.skinDelete') }] : []),
    ];
    selectValue(t('settings.skin'), options, current.skin, (value) => {
      if (value === '__import__') importSkin();
      else if (value === '__delete__') deleteSkin();
      else set({ skin: value });
    });
  };

  const askReset = (): void => {
    openDialog({
      kind: 'confirm',
      title: t('settings.reset'),
      text: t('settings.resetConfirm'),
      danger: true,
      confirmLabel: t('settings.reset'),
      onConfirm: () => {
        resetSettings();
        toast(t('settings.resetDone'), 'success');
      },
    });
  };

  const askClearCache = (): void => {
    openDialog({
      kind: 'confirm',
      title: t('settings.clearCache'),
      text: t('settings.clearCacheDesc'),
      onConfirm: () => {
        void clearAllCache().then(() => {
          clearPortalCache();
          forgetAllRuntimes();
          toast(t('settings.clearCacheDone'), 'success');
        });
      },
    });
  };

  const askReload = (): void => {
    openDialog({
      kind: 'confirm',
      title: t('settings.reloadSources'),
      text: t('settings.reloadSourcesDesc'),
      onConfirm: () => {
        // A reload must drop memoised catalog pages as well as playlists.
        clearPortalCache();
        void refreshAllPlaylists().then(() => {
          const failed = sources.value.filter((source) => runtimes.value[source.id]?.error).length;
          if (failed) toast(t('settings.reloadedPartial', { failed }), 'error', 4500);
          else toast(t('settings.reloaded'), 'info');
        });
      },
    });
  };

  const askEpg = (): void => {
    openDialog({
      kind: 'input',
      title: t('settings.epgUrl'),
      value: current.epgUrl,
      language: 'en',
      placeholder: 'https://…/guide.xml, https://…/guide.xml.gz',
      onApply: (value) => set({ epgUrl: value }),
    });
  };

  // A full guide address list is too long for one row: show the hosts only.
  const epgSummary = (): string => {
    const urls = splitEpgUrls(current.epgUrl);
    if (!urls.length) return '—';
    const host = (url: string): string => {
      try {
        return new URL(url).hostname;
      } catch {
        return url;
      }
    };
    return urls.length === 1 ? urls[0] : `${host(urls[0])} +${urls.length - 1}`;
  };

  const licenses = (): void => {
    openDialog({
      kind: 'info',
      title: t('settings.licenses'),
      text:
        'Preact — MIT\n@preact/signals — MIT\nhls.js — Apache-2.0\nLucide icons — ISC\nqrcode-generator — MIT\n\n' +
        'SkipDB (https://skipdb.tv) — Open Database License (ODbL 1.0)\n' +
        'TheIntroDB (https://theintrodb.org) · IntroDB (https://introdb.app) · AniSkip (https://aniskip.com)\n\n' +
        t('settings.licensesDescApp', { version: __APP_VERSION__ }),
    });
  };

  return (
    <div class="screen">
      <ScreenHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div class="settings-cats">
        {CATEGORIES.map((entry) => (
          <button
            key={entry.id}
            class={`tab ${entry.id === category ? 'active' : ''}`}
            data-focusable
            data-autofocus={entry.id === 'general' ? '' : undefined}
            onClick={() => setCategory(entry.id)}
          >
            <entry.icon size={18} /> {t(entry.label)}
          </button>
        ))}
      </div>

      <div data-settings-row>
        {category === 'general' ? (
          <div class="list">
            <ListRow
              icon={Languages}
              title={t('settings.language')}
              subtitle={t('settings.languageDesc')}
              value={
                SUPPORTED_LANGUAGES.find((entry) => entry.id === current.language)?.nativeName ??
                SUPPORTED_LANGUAGES[0].nativeName
              }
              onClick={() =>
                selectValue(
                  t('settings.language'),
                  SUPPORTED_LANGUAGES.map((entry) => ({ value: entry.id, label: entry.nativeName })),
                  current.language,
                  (value) => set({ language: value as Settings['language'] }),
                )
              }
              chevron
            />
            <ListRow
              icon={Clock}
              title={t('settings.timezone')}
              subtitle={t('settings.timezoneDesc')}
              value={`${current.timezoneOffset >= 0 ? '+' : ''}${current.timezoneOffset} ${t('settings.hours')}`}
              onClick={() => {
                const options = Array.from({ length: 27 }, (_, index) => index - 12).map((value) => ({
                  value: String(value),
                  label: `${value >= 0 ? '+' : ''}${value} ${t('settings.hours')}`,
                }));
                selectValue(t('settings.timezone'), options, String(current.timezoneOffset), (value) =>
                  set({ timezoneOffset: Number(value) }),
                );
              }}
              chevron
            />
            <ListRow
              icon={Users}
              title={t('profiles.title')}
              subtitle={t('profiles.count', { n: activeProfiles.value.length })}
              value={activeProfile.value.name}
              onClick={() => openProfileSwitcherDialog(true)}
              chevron
            />
          </div>
        ) : null}

        {category === 'playback' ? (
          <div class="list">
            <ListRow
              icon={Magnet}
              title={t('settings.torrentPriority')}
              subtitle={t('settings.torrentPriorityDesc')}
              value={formatTorrentPriority(current.torrentEnginePriority, moduleRecords.value)}
              onClick={() => openTorrentPriorityDialog(moduleRecords.value)}
              chevron
            />
            {platformInfo().isWebOS ? (
              <ListRow
                icon={ExternalLink}
                title={t('settings.externalPlayer')}
                subtitle={t('settings.externalPlayerDesc')}
                value={
                  current.externalPlayerId === 'ask'
                    ? t('player.externalAsk')
                    : current.externalPlayerId
                      ? current.externalPlayerName || current.externalPlayerId
                      : t('player.externalBuiltin')
                }
                onClick={() =>
                  void openWebosPlayerPicker({
                    title: t('player.externalChooseTitle'),
                    selectedId: current.externalPlayerId || '__builtin__',
                    includeBuiltin: true,
                    includeAsk: true,
                    onSelect: (choice) => {
                      if (choice.id === '__builtin__') {
                        set({ externalPlayerId: '', externalPlayerName: '' });
                      } else if (choice.id === 'ask') {
                        set({ externalPlayerId: 'ask', externalPlayerName: '' });
                      } else {
                        set({ externalPlayerId: choice.id, externalPlayerName: choice.title });
                      }
                    },
                  })
                }
                chevron
              />
            ) : null}
            <ListRow
              icon={FastForward}
              title={t('settings.skipIntro')}
              subtitle={t('settings.skipIntroDesc')}
              value={<ToggleIndicator enabled={current.skipIntroEnabled} />}
              onClick={() => set({ skipIntroEnabled: !current.skipIntroEnabled })}
            />
            <ListRow
              icon={FastForward}
              title={t('settings.skipPreview')}
              subtitle={t('settings.skipPreviewDesc')}
              value={<ToggleIndicator enabled={current.skipPreviewEnabled} />}
              onClick={() => set({ skipPreviewEnabled: !current.skipPreviewEnabled })}
            />
            {current.skipIntroEnabled || current.skipPreviewEnabled ? (
              <>
                <ListRow
                  icon={Timer}
                  title={t('settings.skipCountdown')}
                  subtitle={t('settings.skipCountdownDesc')}
                  value={`${current.skipCountdownSec} ${t('common.seconds')}`}
                  onClick={() =>
                    selectValue(
                      t('settings.skipCountdown'),
                      [3, 5, 6, 8, 10, 15].map((value) => ({
                        value: String(value),
                        label: `${value} ${t('common.seconds')}`,
                      })),
                      String(current.skipCountdownSec),
                      (value) => set({ skipCountdownSec: Number(value) }),
                    )
                  }
                  chevron
                />
                <ListRow
                  icon={Clock}
                  title={t('settings.skipSeasonPremiere3x')}
                  subtitle={t('settings.skipSeasonPremiere3xDesc')}
                  value={<ToggleIndicator enabled={current.skipSeasonPremiere3x} />}
                  onClick={() => set({ skipSeasonPremiere3x: !current.skipSeasonPremiere3x })}
                />
                <ListRow
                  icon={Clock}
                  title={t('settings.skipMinIntro')}
                  subtitle={t('settings.skipMinIntroDesc')}
                  value={`${current.skipMinIntroSec} ${t('common.seconds')}`}
                  onClick={() =>
                    selectValue(
                      t('settings.skipMinIntro'),
                      [5, 8, 10, 15, 20, 30].map((value) => ({
                        value: String(value),
                        label: `${value} ${t('common.seconds')}`,
                      })),
                      String(current.skipMinIntroSec),
                      (value) => set({ skipMinIntroSec: Number(value) }),
                    )
                  }
                  chevron
                />
              </>
            ) : null}
          </div>
        ) : null}

        {category === 'interface' ? (
          <div class="list">
            <ListRow
              icon={Monitor}
              title={t('settings.uiScale')}
              subtitle={t('settings.uiScaleDesc')}
              value={`${current.uiScale}%`}
              onClick={() =>
                selectValue(
                  t('settings.uiScale'),
                  [100, 115, 130].map((value) => ({ value: String(value), label: `${value}%` })),
                  String(current.uiScale),
                  (value) => set({ uiScale: Number(value) as Settings['uiScale'] }),
                )
              }
              chevron
            />
            <ListRow
              icon={Keyboard}
              title={t('settings.nativeKeyboard')}
              subtitle={t('settings.nativeKeyboardDesc')}
              value={<ToggleIndicator enabled={current.nativeKeyboard} />}
              onClick={() => set({ nativeKeyboard: !current.nativeKeyboard })}
            />
            <ListRow
              icon={Clock}
              title={t('settings.screensaver')}
              subtitle={t('settings.screensaverDesc')}
              value={
                current.screensaverSec === 0
                  ? t('common.off')
                  : `${current.screensaverSec / 60} ${t('settings.minutesShort')}`
              }
              onClick={() =>
                selectValue(
                  t('settings.screensaver'),
                  [
                    { value: '0', label: t('common.off') },
                    { value: '60', label: `1 ${t('settings.minutesShort')}` },
                    { value: '300', label: `5 ${t('settings.minutesShort')}` },
                    { value: '600', label: `10 ${t('settings.minutesShort')}` },
                  ],
                  String(current.screensaverSec),
                  (value) => set({ screensaverSec: Number(value) }),
                )
              }
              chevron
            />
            <ListRow
              icon={Paintbrush}
              title={t('settings.skin')}
              subtitle={t('settings.skinDesc')}
              value={activeSkin.name}
              onClick={chooseSkin}
              chevron
            />
            {current.skin === 'default' ? (
            <ListRow
              icon={Palette}
              title={t('settings.accent')}
              subtitle={t('settings.accentDesc')}
              value={t(`settings.accent${current.accent.charAt(0).toUpperCase()}${current.accent.slice(1)}`)}
              onClick={() =>
                selectValue(
                  t('settings.accent'),
                  [
                    { value: 'blue', label: t('settings.accentBlue') },
                    { value: 'violet', label: t('settings.accentViolet') },
                    { value: 'green', label: t('settings.accentGreen') },
                    { value: 'amber', label: t('settings.accentAmber') },
                  ],
                  current.accent,
                  (value) => set({ accent: value as Accent }),
                )
              }
              chevron
            />
            ) : null}
            <ListRow
              icon={Sparkles}
              title={t('settings.animations')}
              subtitle={t('settings.animationsDesc')}
              value={<ToggleIndicator enabled={current.animations} />}
              onClick={() => set({ animations: !current.animations })}
            />
          </div>
        ) : null}

        {category === 'data' ? (
          <div class="list">
            <div class="settings-group-title">{t('settings.epgSection')}</div>
            <ListRow
              icon={FileText}
              title={t('settings.epgUrl')}
              subtitle={t('settings.epgUrlDesc')}
              value={epgSummary()}
              onClick={askEpg}
              chevron
            />
            <ListRow icon={RefreshCw} title={t('settings.reloadSources')} subtitle={t('settings.reloadSourcesDesc')} onClick={askReload} chevron />
            <ListRow icon={Trash2} title={t('settings.clearCache')} subtitle={t('settings.clearCacheDesc')} onClick={askClearCache} chevron />

            <ProfileSyncPanel />

            <div class="settings-group-title">{t('backup.title')}</div>
            <BackupPanel />
          </div>
        ) : null}

        {category === 'about' ? (
          <div class="list">
            <ListRow
              icon={Info}
              title={t('settings.version')}
              subtitle={t('settings.versionDesc')}
              value={`${__APP_VERSION__}`}
              onClick={() =>
                openDialog({
                  kind: 'info',
                  title: t('settings.version'),
                  text: `sergPlayer ${__APP_VERSION__}`,
                })
              }
              chevron
            />
            {!STORE_SHELL ? (
              <>
                <ListRow
                  icon={RefreshCw}
                  title={t('settings.checkUpdate')}
                  subtitle={
                    updateChecking.value
                      ? t('settings.checkingUpdate')
                      : availableUpdate.value?.hasUpdate
                        ? t('update.availableToast', { version: availableUpdate.value.version })
                        : t('settings.checkUpdateDesc')
                  }
                  value={availableUpdate.value?.hasUpdate ? `→ ${availableUpdate.value.version}` : __APP_VERSION__}
                  onClick={() => {
                    void checkForUpdates({ force: true }).then((info) => {
                      if (!info) {
                        toast(t('settings.updateCheckFailed'), 'error');
                        return;
                      }
                      if (info.hasUpdate) {
                        openUpdateDialog(info);
                      } else {
                        toast(t('settings.upToDate', { version: __APP_VERSION__ }), 'success');
                      }
                    });
                  }}
                  chevron
                />
                <ListRow
                  icon={RefreshCw}
                  title={t('settings.checkUpdateOnStart')}
                  subtitle={t('settings.checkUpdateOnStartDesc')}
                  value={<ToggleIndicator enabled={current.checkUpdatesOnStart} />}
                  onClick={() => set({ checkUpdatesOnStart: !current.checkUpdatesOnStart })}
                />
              </>
            ) : null}
            <ListRow icon={Activity} title={t('settings.diagnostics')} subtitle={t('settings.diagnosticsDesc')} onClick={() => navigate({ name: 'diagnostics' })} chevron />
            {!STORE_SHELL ? (
              <>
                <ListRow
                  icon={Send}
                  title={t('diagnostics.sendReport')}
                  subtitle={t('diagnostics.sendReportDesc')}
                  onClick={() => promptAndSendDiagnosticReport()}
                  chevron
                />
                <ListRow
                  icon={Activity}
                  title={t('diagnostics.autoReport')}
                  subtitle={t('diagnostics.autoReportDesc')}
                  value={<ToggleIndicator enabled={current.autoReportErrors} />}
                  onClick={() => set({ autoReportErrors: !current.autoReportErrors })}
                />
              </>
            ) : null}
            <ListRow icon={MessageCircle} title={t('settings.feedback')} subtitle={t('settings.feedbackDesc')} value="@sergplayer_bot" onClick={openFeedbackDialog} chevron />
            <ListRow icon={FileText} title={t('settings.licenses')} subtitle={t('settings.licensesDesc')} onClick={licenses} chevron />
            <ListRow icon={RotateCcw} title={t('settings.reset')} subtitle={t('settings.resetDesc')} onClick={askReset} chevron danger />
          </div>
        ) : null}
      </div>
    </div>
  );
}
