import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
  Activity,
  Clock,
  Database,
  FileText,
  Gauge,
  Home,
  Info,
  Keyboard,
  Languages,
  MessageCircle,
  Monitor,
  MousePointer2,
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
  Type,
} from 'lucide-preact';
import type { Accent, PlayerEngine, Settings } from '../../core/settings';
import { resetSettings, settings, updateSettings } from '../../core/settings';
import { promptAndSendDiagnosticReport } from '../../core/diagnostics-report';
import { setDiagLog } from '../../core/phone-service';
import { addTvChannelsToHome, tvChannelsSupported } from '../../core/tv-channels';
import { SUPPORTED_LANGUAGES, t } from '../../core/i18n';
import { navigate } from '../../core/router';
import { clearAllCache, clearPlaylistsCache } from '../../data/cache';
import { clearPortalCache } from '../../data/portal-service';
import { fetchText } from '../../data/fetch';
import { builtInSkins, getSkin, sanitizeSkin } from '../../core/skins';
import { forgetAllRuntimes, refreshAllPlaylists, runtimes, splitEpgUrls } from '../../store/data';
import { sources } from '../../store/sources';
import { openDialog, toast } from '../../store/ui';
import { ListRow, ScreenHeader, type IconComponent } from '../components/common';
import { openFeedbackDialog, openUpdateDialog } from '../components/Dialogs';
import { availableUpdate, checkForUpdates, updateChecking } from '../../core/updates';
import { STORE_SHELL } from '../../core/build';
import { BackupPanel } from '../components/BackupPanel';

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

function toggleValue(title: string, current: boolean, apply: (value: boolean) => void): void {
  selectValue(
    title,
    [
      { value: 'on', label: t('common.on') },
      { value: 'off', label: t('common.off') },
    ],
    current ? 'on' : 'off',
    (value) => apply(value === 'on'),
  );
}

function hoursLabel(hours: number): string {
  return `${hours} ${t('settings.hours')}`;
}

export function SettingsScreen(): JSX.Element {
  const [category, setCategory] = useState<Category>('general');
  const current: Settings = settings.value;

  const set = (patch: Partial<Settings>): void => {
    updateSettings(patch);
    toast(t('toast.settingsSaved'), 'success', 1400);
  };

  const activeSkin = getSkin(current.skin, current.customSkins);
  const androidTvChannels = tvChannelsSupported();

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
              icon={Home}
              title={t('settings.startScreen')}
              subtitle={t('settings.startScreenDesc')}
              value={current.startScreen === 'sources' ? t('settings.startSources') : t('settings.startPlaylist')}
              onClick={() =>
                selectValue(
                  t('settings.startScreen'),
                  [
                    { value: 'playlist', label: t('settings.startPlaylist') },
                    { value: 'sources', label: t('settings.startSources') },
                  ],
                  current.startScreen,
                  (value) => set({ startScreen: value as Settings['startScreen'] }),
                )
              }
              chevron
            />
            {androidTvChannels ? (
              <ListRow
                icon={Monitor}
                title={t('settings.tvChannels')}
                subtitle={t('settings.tvChannelsDesc')}
                onClick={() => void addTvChannelsToHome()}
                chevron
              />
            ) : null}
          </div>
        ) : null}

        {category === 'playback' ? (
          <div class="list">
            <ListRow
              icon={Play}
              title={t('settings.engine')}
              subtitle={t('settings.engineDesc')}
              value={t(
                current.playerEngine === 'auto'
                  ? 'settings.engineAuto'
                  : current.playerEngine === 'native'
                    ? 'settings.engineNative'
                    : current.playerEngine === 'mse'
                      ? 'settings.engineMse'
                      : 'settings.engineHls',
              )}
              onClick={() =>
                selectValue(
                  t('settings.engine'),
                  [
                    { value: 'auto', label: t('settings.engineAuto') },
                    { value: 'native', label: t('settings.engineNative') },
                    { value: 'hlsjs', label: t('settings.engineHls') },
                    { value: 'mse', label: t('settings.engineMse') },
                  ],
                  current.playerEngine,
                  (value) => set({ playerEngine: value as PlayerEngine }),
                )
              }
              chevron
            />
            <ListRow
              icon={SlidersHorizontal}
              title={t('settings.udpxy')}
              subtitle={t('settings.udpxyDesc')}
              value={current.udpxyUrl || t('common.off')}
              onClick={() =>
                openDialog({
                  kind: 'input',
                  title: t('settings.udpxy'),
                  label: t('settings.udpxyDesc'),
                  value: current.udpxyUrl,
                  language: 'en',
                  placeholder: 'http://192.168.1.1:4022',
                  onApply: (value) => set({ udpxyUrl: value.trim().replace(/\/+$/, '') }),
                })
              }
              chevron
            />
            <ListRow
              icon={Gauge}
              title={t('settings.quality')}
              subtitle={t('settings.qualityDesc')}
              value={current.quality === 'auto' ? t('common.auto') : `${current.quality}p`}
              onClick={() =>
                selectValue(
                  t('settings.quality'),
                  [
                    { value: 'auto', label: t('settings.qualityAuto') },
                    { value: '1080', label: '1080p' },
                    { value: '720', label: '720p' },
                    { value: '480', label: '480p' },
                  ],
                  current.quality,
                  (value) => set({ quality: value as Settings['quality'] }),
                )
              }
              chevron
            />
            <ListRow
              icon={Timer}
              title={t('settings.buffer')}
              subtitle={t('settings.bufferDesc')}
              value={`${current.bufferSec} ${t('common.seconds')}`}
              onClick={() =>
                selectValue(
                  t('settings.buffer'),
                  [10, 20, 30, 45, 60].map((value) => ({ value: String(value), label: `${value} ${t('common.seconds')}` })),
                  String(current.bufferSec),
                  (value) => set({ bufferSec: Number(value) }),
                )
              }
              chevron
            />
            <ListRow
              icon={Clock}
              title={t('settings.timeout')}
              subtitle={t('settings.timeoutDesc')}
              value={`${current.timeoutSec} ${t('common.seconds')}`}
              onClick={() =>
                selectValue(
                  t('settings.timeout'),
                  [10, 20, 30, 45, 60, 90].map((value) => ({ value: String(value), label: `${value} ${t('common.seconds')}` })),
                  String(current.timeoutSec),
                  (value) => set({ timeoutSec: Number(value) }),
                )
              }
              chevron
            />
            <ListRow
              icon={Sparkles}
              title={t('settings.autoplay')}
              subtitle={t('settings.autoplayDesc')}
              value={current.autoplay ? t('common.on') : t('common.off')}
              onClick={() => toggleValue(t('settings.autoplay'), current.autoplay, (value) => set({ autoplay: value }))}
              chevron
            />
            <ListRow
              icon={Database}
              title={t('settings.vod')}
              subtitle={t('settings.vodDesc')}
              value={current.includeVod ? t('common.on') : t('common.off')}
              onClick={() =>
                toggleValue(t('settings.vod'), current.includeVod, (value) => {
                  set({ includeVod: value });
                  void clearPlaylistsCache();
                  forgetAllRuntimes();
                })
              }
              chevron
            />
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
              icon={Type}
              title={t('settings.descriptionFontControls')}
              subtitle={t('settings.descriptionFontControlsDesc')}
              value={current.descriptionFontControls ? t('common.on') : t('common.off')}
              onClick={() =>
                toggleValue(t('settings.descriptionFontControls'), current.descriptionFontControls, (value) =>
                  set({ descriptionFontControls: value }),
                )
              }
              chevron
            />
            <ListRow
              icon={Keyboard}
              title={t('settings.nativeKeyboard')}
              subtitle={t('settings.nativeKeyboardDesc')}
              value={current.nativeKeyboard ? t('settings.nativeKeyboardWebos') : t('settings.nativeKeyboardBuiltin')}
              onClick={() =>
                toggleValue(t('settings.nativeKeyboard'), current.nativeKeyboard, (value) =>
                  set({ nativeKeyboard: value }),
                )
              }
              chevron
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
              value={current.animations ? t('common.on') : t('common.off')}
              onClick={() => toggleValue(t('settings.animations'), current.animations, (value) => set({ animations: value }))}
              chevron
            />
            <ListRow
              icon={MousePointer2}
              title={t('settings.hideCursor')}
              subtitle={t('settings.hideCursorDesc')}
              value={current.hideCursor ? t('common.on') : t('common.off')}
              onClick={() => toggleValue(t('settings.hideCursor'), current.hideCursor, (value) => set({ hideCursor: value }))}
              chevron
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
            <ListRow
              icon={RefreshCw}
              title={t('settings.refresh')}
              subtitle={t('settings.refreshDesc')}
              value={hoursLabel(current.refreshHours)}
              onClick={() =>
                selectValue(
                  t('settings.refresh'),
                  [1, 3, 6, 12, 24, 48, 72].map((value) => ({ value: String(value), label: hoursLabel(value) })),
                  String(current.refreshHours),
                  (value) => set({ refreshHours: Number(value) }),
                )
              }
              chevron
            />
            <ListRow icon={RefreshCw} title={t('settings.reloadSources')} subtitle={t('settings.reloadSourcesDesc')} onClick={askReload} chevron />
            <ListRow icon={Trash2} title={t('settings.clearCache')} subtitle={t('settings.clearCacheDesc')} onClick={askClearCache} chevron />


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
                  value={current.checkUpdatesOnStart ? t('common.on') : t('common.off')}
                  onClick={() =>
                    toggleValue(t('settings.checkUpdateOnStart'), current.checkUpdatesOnStart, (value) => {
                      set({ checkUpdatesOnStart: value });
                    })
                  }
                  chevron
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
                  value={current.autoReportErrors ? t('common.on') : t('common.off')}
                  onClick={() =>
                    toggleValue(t('diagnostics.autoReport'), current.autoReportErrors, (value) => {
                      set({ autoReportErrors: value });
                    })
                  }
                  chevron
                />
              </>
            ) : null}
            <ListRow
              icon={Activity}
              title={t('settings.diagLog')}
              subtitle={t('settings.diagLogDesc')}
              value={current.diagLog ? t('common.on') : t('common.off')}
              onClick={() =>
                toggleValue(t('settings.diagLog'), current.diagLog, (value) => {
                  set({ diagLog: value });
                  void setDiagLog(value);
                })
              }
              chevron
            />
            <ListRow icon={MessageCircle} title={t('settings.feedback')} subtitle={t('settings.feedbackDesc')} value="@sergplayer_bot" onClick={openFeedbackDialog} chevron />
            <ListRow icon={FileText} title={t('settings.licenses')} subtitle={t('settings.licensesDesc')} onClick={licenses} chevron />
            <ListRow icon={RotateCcw} title={t('settings.reset')} subtitle={t('settings.resetDesc')} onClick={askReset} chevron danger />
          </div>
        ) : null}
      </div>
    </div>
  );
}
