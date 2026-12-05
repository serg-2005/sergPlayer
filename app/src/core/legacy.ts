import { logger } from './logger';

export type LegacyGroup = 'menu' | 'player' | 'services' | 'data' | 'ui';

export interface LegacyFeature {
  id: string;
  title: string;
  reason: string;
  /** Where the old implementation lives, for the audit trail. */
  legacyRef: string;
  group: LegacyGroup;
}

/**
 * Features of sergPlayer 2.4.9 that are broken, unreachable or depend on a
 * backend that does not exist. The beta hides and disables all of them and
 * records them in the diagnostics log, so the owner can decide what to do.
 */
export const LEGACY_FEATURES: LegacyFeature[] = [
  {
    id: 'cmdreset',
    title: '«Полный сброс» из контекстного меню',
    reason: 'Переход на несуществующий маршрут cmdreset. Сброс доступен в Настройках.',
    legacyRef: 'beta.js.php:10688-10691, 9334-9336',
    group: 'menu',
  },
  {
    id: 'closed-tab',
    title: '«Открыть закрытую вкладку»',
    reason: 'Пункт никогда не показывается: oldinset не заполняется, обработчик кладёт массив в tabs.',
    legacyRef: 'beta.js.php:3008, 8219, 10372-10406, 9188',
    group: 'menu',
  },
  {
    id: 'cmdrewrite',
    title: '«Установить с заменой»',
    reason: 'Вызывает неопределённую kjtYpr.l10l11IRJJ1I1l1llIYpr → TypeError.',
    legacyRef: 'beta.js.php:10450-10453, 9182-9185',
    group: 'menu',
  },
  {
    id: 'fullscreen-cmd',
    title: 'Полноэкранный режим из меню',
    reason: 'launchFullScreen не определена, пункт нигде не добавляется.',
    legacyRef: 'beta.js.php:9664-9665',
    group: 'menu',
  },
  {
    id: 'dead-commands',
    title: 'cmdMail / cmdOpenStart / cmdAbout / cmdHelp / cmdSetSearch',
    reason: 'Ветки без реализации либо вызов ContextMenu.play без case — тихий no-op.',
    legacyRef: 'beta.js.php:9172, 9177, 6977-6985, 9678-9680',
    group: 'menu',
  },
  {
    id: 'history-delete',
    title: 'Удаление элемента истории',
    reason: 'delete userTop без записи datas — запись возвращается после перезапуска.',
    legacyRef: 'beta.js.php:9424-9426, 10480-10484',
    group: 'menu',
  },
  {
    id: 'about-bookmarks',
    title: 'Страница about:bookmarks',
    reason: 'Маршрута нет, но выбор иконки закладки ведёт именно туда.',
    legacyRef: 'beta.js.php:11165',
    group: 'menu',
  },
  {
    id: 'adult-toggle',
    title: 'Настройка «Взрослый контент»',
    reason: 'Параметр adult нигде не читается; фильтрация зависит от passwordkey.',
    legacyRef: 'beta.js.php:14816-14833, 4454-4465',
    group: 'menu',
  },
  {
    id: 'besttop',
    title: 'Настройка besttop',
    reason: 'Устанавливается, но нигде не читается; пункт меню недостижим.',
    legacyRef: 'beta.js.php:14689-14692, 14974-14989',
    group: 'menu',
  },
  {
    id: 'profile-weather',
    title: 'Профиль, погода, рекомендации, синхронизация',
    reason: 'browseraccount/index.php — статический XML, серверного бэкенда нет.',
    legacyRef: 'beta.js.php:10209-10214, 14902-14909, 1121-1124',
    group: 'services',
  },
  {
    id: 'dev-address',
    title: 'Плитки «home» → старый dev-адрес',
    reason: 'Жёстко прописанный dev-адрес в стартовом меню; убран.',
    legacyRef: 'beta.js.php:16101-16108, 16140-16144',
    group: 'data',
  },
  {
    id: 'tomflight',
    title: 'Игра «Летящий Том»',
    reason: 'Внешний API и спрайты отсутствуют в пакете.',
    legacyRef: 'beta.js.php:16429; staticfiles/fimg/tomflight/*',
    group: 'services',
  },
  {
    id: 'fon-picker',
    title: 'Выбор фонового рисунка',
    reason: 'Путь staticfiles/fimg/fon/index.php отсутствует в пакете.',
    legacyRef: 'beta.js.php:15422-15440',
    group: 'ui',
  },
  {
    id: 'webos-exit',
    title: 'Выход приложения на webOS',
    reason: 'webOS.platformBack отсутствует в library/webOS.js; остаётся window.close().',
    legacyRef: 'beta.js.php:11394-11399; library/webOS.js',
    group: 'player',
  },
  {
    id: 'storage-cleanup',
    title: 'Аварийная очистка localStorage',
    reason: 'optimizeLocalStorageSpace обращается к неопределённой dek; ошибка глотается.',
    legacyRef: 'beta.js.php:503-511',
    group: 'data',
  },
  {
    id: 'tizen-platform',
    title: 'loader_platform="tizen" на webOS',
    reason: 'Неверная платформа уходит в телеметрию, ветки lg_webos не работают.',
    legacyRef: 'js/load.js:2; beta.js.php:1387, 11465',
    group: 'data',
  },
  {
    id: 'msx-store',
    title: 'MSX APPFXML STORE',
    reason: 'Внешний редирект, ветка «(HTML5)» недостижима.',
    legacyRef: 'beta.js.php:10244-10251, 10859-10865, 9655',
    group: 'services',
  },
  {
    id: 'browser-tabs',
    title: 'Браузерные вкладки, омнибокс, закладки',
    reason: 'Не перенесено в бету: новая архитектура — источники и каталоги, а не браузер.',
    legacyRef: 'beta.js.php:2100-3220, 14651-15964',
    group: 'ui',
  },
  {
    id: 'search-engines',
    title: 'Пользовательские поисковые системы',
    reason: 'Заменено единым поиском по загруженным источникам.',
    legacyRef: 'beta.js.php:15466-15729',
    group: 'ui',
  },
  {
    id: 'parental',
    title: 'Родительский контроль по PIN',
    reason: 'Не перенесён; в старой версии фильтр включался непустым passwordkey.',
    legacyRef: 'beta.js.php:14834-14852, 4454-4465',
    group: 'menu',
  },
  {
    id: 'usb',
    title: 'USB-медиа',
    reason: 'В старой версии только Tizen/Maple; на webOS не поддерживалось.',
    legacyRef: 'beta.js.php:7571-7576',
    group: 'data',
  },
  {
    id: 'dlna',
    title: 'DLNA / RemoteFork / HMS',
    reason: 'Внешние сервисы и локальная сеть; не перенесено.',
    legacyRef: 'beta.js.php:15183-15215, 16040-16115',
    group: 'services',
  },
  {
    id: 'torrents',
    title: 'AceStream, torrentb64, magnet без TorrServe',
    reason: 'AceStream/torrentb64 не перенесены. TorrServe поддержан отдельно.',
    legacyRef: 'beta.js.php:6992-7016, 15216-15251',
    group: 'services',
  },
  {
    id: 'udp-proxy',
    title: 'UDP-to-HTTP прокси',
    reason: 'Требует внешнего прокси; отключено.',
    legacyRef: 'beta.js.php:15252-15274',
    group: 'services',
  },
  {
    id: 'cors-proxy',
    title: 'CORS/cURL прокси и Browser agent',
    reason: 'Бэкенд не входит в пакет; новая версия ходит напрямую и сообщает об ошибке.',
    legacyRef: 'beta.js.php:15151-15282',
    group: 'services',
  },
  {
    id: 'drm',
    title: 'DRM-потоки',
    reason: 'В приложении нет EME/PlayReady/Widevine; com.ott.drm — отдельный пакет.',
    legacyRef: 'beta.js.php:18328, 18375',
    group: 'player',
  },
  {
    id: 'external-players',
    title: 'Внешние плееры: Media, Download, Vimu, MX, ext',
    reason: 'NetCast/Mobile-движки; media/download/ext — мёртвые или ломают приложение.',
    legacyRef: 'beta.js.php:1502-1514, 17833-17852, 18951-19033',
    group: 'player',
  },
  {
    id: 'jwplayer',
    title: 'JW Player 8.20.1',
    reason: 'Удалён из беты; заменён hls.js + нативный <video>.',
    legacyRef: 'beta.js.php:17559-17742; library/jwplayer_8.20.1.js',
    group: 'player',
  },
  {
    id: 'ifrhtml5',
    title: 'Iframe HTML5-плеер',
    reason: 'Проброс клавиш (keyHandlerPress) не существует — пульт теряется.',
    legacyRef: 'beta.js.php:18015-18030',
    group: 'player',
  },
  {
    id: 'volume-mute',
    title: 'Громкость и Mute в плеере',
    reason: 'plVolume не определена, VK_MUTE отсутствует на webOS.',
    legacyRef: 'beta.js.php:13525-13533, 3246-3303',
    group: 'player',
  },
  {
    id: 'exit-key',
    title: 'Клавиша Exit на webOS',
    reason: 'VK_EXIT не определён; выход только через меню. В бете — Back/Exit.',
    legacyRef: 'beta.js.php:13153-13161',
    group: 'player',
  },
  {
    id: 'ads',
    title: 'Реклама VAST',
    reason: 'adv() сразу return 0, playVast закомментирован; в бете рекламы нет.',
    legacyRef: 'beta.js.php:4741-4760, 8005',
    group: 'player',
  },
  {
    id: 'legacy-buffer',
    title: 'Настройка буфера html5',
    reason: 'Параметр buffer нигде не применяется, индикатор буфера не обновляется.',
    legacyRef: 'beta.js.php:363-364, 20323',
    group: 'player',
  },
  {
    id: 'legacy-subtitles',
    title: 'Субтитры HLS/нативные',
    reason: 'Старый код парсил только внешние VTT/SRT; в бете — hls.js/native textTracks.',
    legacyRef: 'beta.js.php:20442-20601',
    group: 'player',
  },
  {
    id: 'screensaver',
    title: 'Заставка, погода, визуализации',
    reason: 'Не перенесено в бету.',
    legacyRef: 'beta.js.php:15358-15376, 1699-1821',
    group: 'ui',
  },
];

export interface LegacyFix {
  id: string;
  title: string;
  detail: string;
}

/** Problems of 2.4.9 that the new beta deliberately fixes or removes. */
export const LEGACY_FIXES: LegacyFix[] = [
  {
    id: 'killswitch',
    title: 'Скрытый редирект на forkplayer.tv',
    detail: 'Удалён обработчик Object.defineProperty/Image, который уводил приложение на сайт вендора при открытой консоли.',
  },
  {
    id: 'eval',
    title: 'Удалённое исполнение кода',
    detail: 'Удалены eval для javascript:-ссылок, game:// и XMLTV-скриптов; страницы источников больше не исполняют код.',
  },
  {
    id: 'remote-js',
    title: 'Загрузка jtv.js по HTTP',
    detail: 'Новая версия не подключает сторонние скрипты; EPG парсится локально.',
  },
  {
    id: 'xhrremote',
    title: 'Устройство как прокси-узел',
    detail: 'Удалён xhrremote: ТВ больше не выполняет задания стороннего сервиса.',
  },
  {
    id: 'fingerprint',
    title: 'Контроль MAC/ID и токенов',
    detail: 'MAC/User-Agent передаются только в запросах плейлистов и отключаются настройкой; cookies и VK-токены не передаются.',
  },
  {
    id: 'hardcoded',
    title: 'Захардкоженные токены и dev-адреса',
    detail: 'Убраны token, ipG, jwplayer.key и жёсткий тестовый плейлист.',
  },
  {
    id: 'browseraccount',
    title: 'Фиктивный облачный бэкенд',
    detail: 'Профиль/погода/рекомендации выключены: browseraccount был статическим XML.',
  },
  {
    id: 'm3u-parser',
    title: 'Ошибки M3U-парсера',
    detail: 'Новый парсер читает атрибуты без кавычек, переживает EXTINF без длительности, поддерживает EXTVLCOPT/EXTGRP и HLS-плейлисты.',
  },
  {
    id: 'xtream',
    title: 'Поддержка Xtream Codes',
    detail: 'Добавлен player_api.php: категории, live, VOD и EPG. В старой версии Xtream не поддерживался.',
  },
  {
    id: 'xmltv',
    title: 'Локальный XMLTV',
    detail: 'Гид передач парсится в приложении, без внешнего epg.php и исполнения JS.',
  },
  {
    id: 'player',
    title: 'Современный плеер',
    detail: 'hls.js и нативный <video> вместо JW Player/NetCast/media/download; работают буфер, качество, аудио и субтитры.',
  },
  {
    id: 'input',
    title: 'Пульт и клавиатура',
    detail: 'Back/Exit/CH±/цветные кнопки обрабатываются; виртуальная клавиатура понимает физический ввод и не теряет символы.',
  },
  {
    id: 'focus',
    title: 'Фокус и аэромышь',
    detail: 'Единый фокус-менеджер, наведение мышью, скрытие курсора; интерфейс полностью управляется пультом.',
  },
];

export function logLegacyFeatures(): void {
  logger.info('legacy', `Отключено в бете: ${LEGACY_FEATURES.length} функций; исправлено: ${LEGACY_FIXES.length}`, {
    ids: LEGACY_FEATURES.map((feature) => feature.id),
  });
  for (const feature of LEGACY_FEATURES) {
    logger.debug('legacy', `disabled: ${feature.title}`, {
      reason: feature.reason,
      ref: feature.legacyRef,
    });
  }
}

export function legacyByGroup(): Record<LegacyGroup, LegacyFeature[]> {
  return LEGACY_FEATURES.reduce(
    (accumulator, feature) => {
      accumulator[feature.group].push(feature);
      return accumulator;
    },
    { menu: [], player: [], services: [], data: [], ui: [] } as Record<LegacyGroup, LegacyFeature[]>,
  );
}
