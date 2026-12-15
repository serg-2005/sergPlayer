# sergPlayer — итоги сессии 2026-12-05/06 и план на новый чат

Зафиксировано перед переходом в новый чат. Все пути — от `D:\test\webos`.

---

## 1. Что уже сделано и залито на ТВ (192.168.1.98, root/alpine)

### Торрент-движок `sp.torrent.local` (модуль, версии 2.26.4 → 2.26.6)
- **Вылет при просмотре (было)**: idle-таймер 3 мин убивал клиент посреди потока. Исправлено: `streamLive()` — клиент не выгружается при живом стриме; служебные запросы (`/info`, `/echo`, `stat`) не продлевают таймер (`touchIdleOnly`); диагностика не «воскрешает» клиент.
- **Буферизации (было)**: чтение хвоста MKV (cues) классифицировалось как медиа и уводило окно загрузки в конец файла. Исправлено: `TAIL_GUARD=16MB`, хвостовые чтения не двигают окно (`isTail` в streamFile, windowPos игнорирует EOF-читателей).
- **Медленный старт (было)**: движок душил сидеров (`uploads:2`). Исправлено: перехват `wire.choke()` — сидеры всегда разжаты (`keepSeedersUnchoked`).
- **Рост памяти до 340МБ → ребут ТВ (было)**: конвейер 2МБ-аллокаций через кучу Node + ленивый GC. Исправлено: чтение кусков блоками 256КБ (`STORE_READ_CHUNK`), список трекеров 36→11, автоудаление мёртвых трекеров (`watchTrackerHealth`), принудительный GC (`gcNow` через `v8`/`vm`, в сервисе добавлены в `NODE_BUILTINS`), guard с уровнями 300/340/380МБ и минимумом выборки `[pos,pos+2]` (скорость не душится).
- В zip модуля только `engine.js/main.js/manifest.json` (`src/` и `*.backpressure` исключены в `modules/build.mjs`).

### Phone-сервис `service/phone-service.js`
- DNS-таймаут 15с (`reachableLookup`) — не висит вечно.
- `pickReachable`: IPv4 первым, проверка адреса 2с (`orderAddresses`, `PROBE_TIMEOUT`).
- `/api/playlist-file` (POST/GET, RAM-хранилище): загрузка плейлиста файлом/zip; имя из содержимого (`#PLAYLIST:`, `<playlist_name>`, `playlist_name`).
- `NODE_BUILTINS` += `v8`, `vm` (для GC движка).

### Приложение (app/src, сборка в MyTVApp, деплой через tv_deploy_assets.py + kill renderer + launch)
- **История**: резюм с места остановки + контекст списка для многофайловых раздач (открытие ведёт к списку серий с фокусом). `PlaybackListContext`, `HistoryEntry.list`, intent-механизм в player.ts.
- **Поиск**: окно ввода поднято в верхнюю треть (`dialog-top`, 12vh) — не перекрывается клавиатурой; регулятор шрифта A−/A+ уже был.
- **История/Избранное**: добавлен регулятор шрифта A−/A+ (`.font-scaled-list`, `catalogFontScale`).
- Настройка «Клавиатура ввода» (webOS по умолчанию / встроенная) — `nativeKeyboard`.
- Zip-плейлист: приложение распаковывает zip (`playlistFromZip`, fflate), модульный zip даёт понятную ошибку.
- Отладочная поверхность `window.__asp` на ТВ выключена по умолчанию (`asp4.debug='1'`).
- Страница телефона `service/phone.html`: универсальное поле «Установить файл» (само определяет: плейлист/m3u/zip, модуль/скин, bundle модуль+плейлист, backup, ipk).

### Модули/парсеры
- `sp.parser.freetv` 1.2.4 и `sp.parser.liftw` 1.0.2: добавлен `autoSource` — источники создаются сами при установке.
- `sp.parser.nnmclub` 1.2.23: announce-list парсится через bdecode (не regex), без мусорного трекера.

### Распространение
- **Единственный распространяемый вариант: `com.serg4.player_4.6.1_full_all.ipk`** (все 11 модулей встроены, ставятся сами при первом запуске; демо-плейлиста нет; **NNM-Club ИСКЛЮЧЁН по решению владельца**). Обычный `_all.ipk` из инструкций убран.
- Комплект для телефона: `D:\test\webos\sergplayer-parsers-kit-2026-12-06.zip` (11 модулей, без nnmclub).
- Руководство: `D:\test\webos\aSergPlayer4\docs\sergPlayer_rukovodstvo_v4.6.1.pdf` (22 стр., 2.18МБ, скриншоты в `docs/screenshots/guide/`, JPEG-сборка через `.jpg` в build_guide.py).
- Документация обновлена: README (RU/EN), MODULES.md, PARSERS.md, PLUGINS.md/en, TORRENT-LOCAL.md.

---

## 2. Исследование источников контента (готовые выводы)

### Тестировано и РАБОТАЕТ
- **JacRed — пул публичных серверов** (Jackett-формат `{base}/api/v2.0/indexers/all/results?Query=…`):
  живые: `jr.maxvol.pro` (лучший: полные `info.voices/languages/ffprobe/types/quality`, 0.38с), `jacred.freebie.tom.ru` (зеркало), `lampa.app` (деградировавший, без info), `jacred.su` (IP-бан при лимите), мёртвые: `jac-red.ru` (API висит), `jac.black` (decoy), `jacred.xyz`.
  Лимит ~12 запросов/мин на сервер; при 429 — лесенка пауз (1м→…→6ч), кэш, дедуп по info-hash (схема из JacCollector, GPL — берём только алгоритмы).
  Важно: запросы строго UTF-8; без запроса пусто; «категорий» нет — поиск подстрочный; поле `PublishDate`, `info.types` (movie/serial/multserial/docuserial/documovie/tvshow), `info.voices`, `languages`. RU-формула (voices≠[] ИЛИ кириллица ИЛИ тег RUS|MVO|DVO|AVO) пропускает 100% (все трекеры русские) — реальные фильтры: `info.voices`/`languages`/`types`.
- **TorrentKino** (keyless, БЕЗ Cloudflare, работает с ТВ): `torrentkino.org/films|series?sort=premiere|year|rating`, `?year=2026`, `/popular-today`, поиск `/api/search?q=` (макс 5 результатов), постеры `images/posters/{slug}.webp` (300×400), рейтинг КП в карточке, `kinopoiskId`. На странице фильма — подписанная ссылка `/api/torrents/{id}?t=<ms>.<hmac>` на реальный .torrent (трекер rutracker; токен из HTML, живёт >10 мин). ВНИМАНИЕ: невалидный параметр → HTTP 200 с 0 карточек (считать элементы!).
- **Рейтинги без ключа**: `rating.kinopoisk.ru/{kinopoiskId}.xml` → `<kp_rating>` + `<imdb_rating>` одним запросом.
- **Постеры без ключа**: cinemeta `v3-cinemeta.strem.io/meta/{type}/{imdb}.json` + `images.metahub.space/poster/{size}/{imdb}/img` (только англ. названия; поиск по русскому — транслитерация, ненадёжен).
- **Film.ru** — запасной источник метаданных (жанры/страна/три рейтинга/описание, `ld+json`), список маленький, DNS хрупкий (с ТВ работает).

### Не работает / закрыто
- Онлайн-балансиры без ключей: **Collaps/cdnvideohub** (503/404, Referer на запаркованном collaps.org), **Kinobox** (мёртв), **Kodik/Alloha** (только партнёрские токены), **Lumex** (API не существует), **Seena spider-зеркала** (чужой бэкенд, не для продакшена).
- **rutor RSS** — отдаёт старые перезаливки, не подходит для «новинок».
- TMDB — нужен бесплатный ключ (для списков); постеры image.tmdb.org — без ключа.

### Cloudflare-обход (из TorrFilm)
Схема: свои Cloudflare Workers/Supabase-шлюзы с контрактом `/?url=…&encoding=utf8|win1251`, форвардинг `X-Cookie/X-User-Agent/X-Referer`, health-check, каскад с cooldown 60с, детект challenge-страниц. Домены автора TorrFilm использовать НЕЛЬЗЯ. Если понадобится обход (например, для nnmclub) — делать свой Worker по этой схеме.

---

## 3. Идеи и планы (на новый чат)

### В РАБОТЕ (субагент мог не успеть — проверить)
- ~~Модуль `sp.parser.torrentkino` 1.0.0~~ → **1.1.0 ЗАЛИТ НА ТВ** (см. ниже).

### Готово во втором чате (torrentkino 1.1.0)- **Список всех раздач**: модуль парсит полный массив `sources[]` из flight-payload страницы фильма (не первый торрент). >1 раздач → строки по одной (`standalone`, `forceList: true`, группа «Торренты»); 1 раздача → прежняя строка «Смотреть» (`directPlay: false`).
- **Онлайн-плеер (вскрыта вся цепочка)**: у фильмов с онлайн-копией в payload есть `https://{slug}.kinoduo.org/{slug}` → страница содержит iframe `kurolesya.link/balancer-api/iframe?movie_id=&token=` (JWT) → `GET https://kurolesya.link/balancer-api/proxy/playlists/catalog-api/episodes?content-id=` с заголовком **`DLE-API-TOKEN`** → JSON эпизодов с прямыми m3u8 (`episodeVariants[].filepath` / `m3u8MasterFilePath`, поле `streamQuality`, `title`=студия, `duration` сек). m3u8 отдаётся без заголовков, проверено вживую.
- **Механика**: торренты отдаются сразу; онлайн-строки дописываются через штатный `nextPageUrl` → `torrentkino://film/{slug}/online` (ядро грузит продолжение при фокусе у конца списка — это и есть «фоновый поиск»; API мутации открытой страницы в ядре НЕТ). Фильм: варианты `standalone: true`; сериал: `S01E01…` без standalone (авто-переход). Одиночная раздача с онлайном получает `keepInList: true` (иначе в «Списке» автоплей сожрёт страницу).
- **phone-service**: `PROXY_HEADER_ALLOWLIST` += `dle-api-token`; залит на ТВ (путь `/media/developer/apps/usr/palm/services/com.serg4.player.phone/phone-service.js`, рестарт через `pkill -x com.serg4.player.phone` — ls-hubd респавнит по вызову приложения; ОСТОРОЖНО: `pkill -f com.serg4.player.phone` убивает саму ssh-команду).
- manifest: `proxyHosts` += `kinoduo.org`, `kurolesya.link`; версия 1.1.0; zip `modules/dist/sp.parser.torrentkino-1.1.0.zip` (12.7КБ).
- Тесты 21/21; полный прогон: 624 зелёных + 2 предсуществующих падения `default-sources.test.ts`.
- **1.1.1 (правка по отзыву владельца)**: многораздачная страница БЕЗ `forceList` (постер+описание видны в плитке; у строк добавлены `logo`+`descriptionHtml`), приписки в именах: торренты «· торрент», онлайн «· live». Исключение внесено в AGENTS.md. Залито на ТВ.
- **1.1.2**: онлайн-строкам добавлен `logo` = постер фильма (был битый плейсхолдер в плитке). Диагностика на ТВ через CDP: `localStorage.asp4.debug='1'` → `__asp.navigate({name:'portal', sourceId, url, title})`; скриншот CDP Page.captureScreenshot; дамп экрана `document.body.innerText` + `document.querySelectorAll('img')` (naturalWidth). Залито на ТВ, debug-флаг снят.
- **1.1.3 (финальное поведение по ТЗ владельца)**: раздача ВСЕГДА `forceList: true` — из плитки каталога переход в линейный вид (слева список, справа панель `DescriptionPanel` с постером+описанием; панель работает, т.к. строки несут `logo`+`descriptionHtml`). Одиночная «Смотреть» — `keepInList: true` всегда. Проверено на ТВ (`.portal-list[data-view=list]` + постер в `.portal-detail-body`). Залито, debug-флаг снят.
- **1.2.0**: «Смотреть» → «Смотреть · торрент»; `groups: []` у раздачи и онлайн-страницы (убран фильтр «Все/Раздача/Онлайн» — чипы рендерятся при >2 групп). Онлайн-плеер ДВУХ типов: kurolesya (прямые m3u8 — работает) и vibix/kinescope (`kinoduo.org/vibix-embed.html#p=…&t=…&id=…` → iframe `river-3-329.kinescopecdn.net/{publisher}/embed/{id}`): токен у vibix передаётся postMessage'ом из SDK `graphicslab.io/sdk/v2/rendex-sdk.min.js` и привязан к IP+домену (JWS, 12ч) — прямые ссылки НЕ достать. Для vibix модуль возвращает предупреждение «Онлайн-плеер не отдаёт прямые ссылки — смотрите через торрент». Залито на ТВ (22/22 тестов).
- **1.2.1 + ядро 4.6.1+**: (а) рейтинг на плитках каталога: поле `MediaItem.rating`, чип в гриде Portal (badge: rating → searchOn → swarm), модуль ставит `КП {n}` на карточки; (б) `DescriptionPanel` больше не показывает URL для `kind: 'movie'` (торрент/m3u8-ссылка — шум); (в) одиночная раздача: имя «Экранка (TS) · Дублированный · торрент» (CAM/TS → «Экранка (…)» через `qualityDisplay`), `size`/`seeds` полями → панель показывает «1.46 ГБ · ↑22»; (г) `ParserPage` дотипизирован (logo/description/descriptionHtml). Деплой ядра: `tar czf MyTVApp.tgz -C MyTVApp .` → sftp /tmp → `tar xzf` в `/media/developer/apps/usr/palm/applications/com.serg4.player` → relaunch. Проверено на ТВ: чипы «КП 5.6…», строка «Экранка (TS)…», urlLine=false, swarm «1.46 ГБ · ↑22».
- **1.2.2**: «Экранка»/качество на плитках каталога. В каталоге качества НЕТ (проверено в payload) — модуль учит качество со страниц фильмов: кэш slug→quality (память + `localStorage['torrentkino.quality.v1']`, ≤300 записей), пополняется при открытии раздачи и предзагрузкой первых 6 карточек каталога (Promise.allSettled + бюджет 3с, промахи молча). Чип: «КП 5.6 · Экранка» / «WEB-DLRip» (неэкранные показывают ярлык качества). Проверено на ТВ (первые 6 плиток).
- **1.2.3**: по ТЗ владельца — рейтинг-чип остался как был («КП 5.6»), качество ушло ВНИЗ постера (`MediaItem.quality` + `Tile.mark` → `.tile-mark`, CSS уже был в theme.css) и только для экранок (неэкранные качества не показываются); «Экранка» добавлена в `description` карточки. Проверено на ТВ (badges «КП …», marks «Экранка» внизу).
- **Ядро (тот же деплой)**: рейтинг+качество на постере В ЛИНЕЙНОМ режиме — `DescriptionPanel` оборачивает постер в `.portal-detail-poster-box` (position:relative) и рисует `.tile-badge`/`.tile-mark` поверх; CSS постера переехал на box. Проверено: чип в панели рендерится; метка — то же поле `item.quality`, что и на плитках.
- **1.2.4**: удалены корневые разделы «Премьеры фильмов/сериалов» (осталось: Фильмы, Сериалы, Популярное сегодня, По годам); «Фильмы»/«Сериалы» открываются с сортировкой «По премьере» по умолчанию (`sort: sortKey(...) || 'premiere'` в internalPage и directSitePage), фильтр сортировки на месте.
- **Ядро**: анимация фокуса плитки глобально — `.tile.focused` `translateY(-0.35rem) scale(1.05)` (было -0.25rem/1.03), и для classic-скина добавлен такой же transform (там было `transform:none`, анимация не работала; у владельца скин classic).
- **Ядро (клип верхнего ряда)**: `.portal-results-scroll` получил `padding-top: 0.8rem` — поднятая плитка верхнего ряда больше не обрезается скролл-вьюпортом вместе с чипом рейтинга. Позже (07.12) дополнено: `.portal-results-scroll.for-grid` — масштаб-зависимые отступы `calc(0.5rem + 1% * var(--tile-scale))` сверху и `calc(0.3rem + 0.7% * var(--tile-scale))` слева/справа (var задаётся на :root из settings.tileScale) — при крупных плитках первый ряд и боковые колонки не режутся.
- **ФИНАЛЬНЫЙ фикс клипа (07.12)**: причина — фокус ядра `el.focus({preventScroll:true})` + `scrollIntoView('nearest')` не скроллит полностью видимую строку у края, а scroll-margin браузер применяет только при реальной прокрутке → подъём плитки клипался при прокрученном списке. Решение: в `focus.ts` после scrollIntoView — детерминированный «досдвиг» (`nudgeIntoView`): для каждого скроллируемого предка, если элемент ближе к краю, чем его scroll-margin (getComputedStyle) — подкручиваем scrollTop/scrollLeft. Плиткам задан `scroll-margin: 2.4rem 0.9rem` (`.grid .tile`), карточкам источников `scroll-margin: 0.6rem 0.45rem` (`.sources-grid .source-card`). Владелец подтвердил: работает, тесты не нужны.
- **Постеры источников**: эмблемы сайтов в `app/public/source-logos/*.png` (rutor=лого cdnbunny.org, nnmclub/torrentkino/seasonvar/liftw=favicon сайта, filmix=сгенерированная текстовая, т.к. лого только CSS-текстом); `Sources.tsx` — карта host→постер (`sourcePoster(url)`, подставляется в `SourceCard` через spread). Покрывает и плейлисты, и zip-установку (источник по URL). Проверено на ТВ: 6 постеров в гриде «Источники».
  - **Правка качества**: `.source-cover img` → `object-fit: contain` + `width/height 68%` по центру (эмблема целиком, без обрезки и без раздувания до блюра); эмблемы перегенерированы до 512px (LANCZOS; nnm — только 192-пикс. исходник, svg-растеризатор без cairo не работает — svglib/renderPM требует rlPyCairo).
- **rutor 1.0.14**: добавлен `autoSource` (name rutor.info, url https://rutor.info) — парсер и источник ставятся одним zip. Проверено на ТВ: источник создался при установке. Руководство `build_guide.py` отредактировано (2 места + версия 1.0.14), PDF пересобран (`python -X utf8 docs/build_guide.py` → docs/sergPlayer_rukovodstvo_v4.6.1.pdf).
- **full-ipk 4.6.2** (07.12): версия поднята (app/public/appinfo.json + app/package.json → 4.6.2); снято исключение nnmclub (`tools/package-variants.mjs` EXCLUDE=[] — решение владельца «все модули»); все zip пересобраны; `node tools/package-variants.mjs --full` → `com.serg4.player_4.6.2_full_all.ipk` (5.85МБ, 13 модулей).
- **Два варианта ipk (07.12)**: `package-variants.mjs` поддерживает `--full` (чистый: VITE_STORE=1, БЕЗ nnmclub, БЕЗ демо — 12 модулей) и `--home` (dev-сборка: все 13 модулей включая nnmclub + демо-плейлист из `.env.production` VITE_TEST_SOURCE=192.168.1.82/test.xml). Артефакты: `com.serg4.player_4.6.2_full_all.ipk`, `com.serg4.player_4.6.2_home_all.ipk`; комплект всех модулей `D:\test\webos\sergplayer-modules-kit-2026-12-07.zip` (13 zip, README.txt внутри).
- **ТВ владельца (07.12)**: TorrServe-модуль ВЫКЛЮЧЕН (решение владельца — «свой движок»), приложение torrserv.matrix.app остановлено (pkill); локальный движок sp.torrent.local включён и проверен диагностикой (✓ сервис 8977, ✓ загрузка движка, ✓ echo v1.61, node v16; «DHT-» в простое — норма, DHT поднимается при добавлении торрента). Внимание: движок грузится ЛЕНИВО — статус «starting» после запуска приложения нормален, заливка при первом воспроизведении/диагностике.
- **torrentkino 1.2.5**: строки торрентов теперь отдают движку MAGNET (`/api/sources/{id}`, keyless, бюджет 3.5с, фолбэк на подписанный .torrent) — движок сам добавляет публичные трекеры к магнитам + DHT; это чинит рутрекер-раздачи (их .torrent без passkey, announce мёртвый, private-флаг отсутствует → DHT работает). Рутрекер-файлы: announce `bt*.t-ru.org/ann` без `uk=`, пиров не отдают — только DHT/публичные трекеры.
- **torrentkino 1.2.6**: метка «Экранка» на плитке — ТОЛЬКО если ВСЕ раздачи экранки (`catalogQuality`: `list.every(isScreen)`), иначе постер чистый; кэш качества поднят до `torrentkino.quality.v2` (старые записи от логики «первая раздача» инвалидированы). Покрыто тестами (mixed TS+WEB-DL → без метки; single TS → метка).
- **torrentkino 1.2.7-1.2.9 (метки на плитках)**: параллельная предзагрузка качества с бюджетом 3с не успевала и теряла карточки → последовательная (первые видимые карточки вперёд), окно 6→10 карточек, бюджет 8с, per-item кап 3.5с; БАГ кэша: писали массив, читали как объект (Object.entries) — записи не переживали перезапуск → кэш v3 в формате объекта (Object.fromEntries, хвост 300). Проверено на ТВ: «Клифф Бут» [Экранка], «Билли» [Экранка], «Херши» [Экранка]; смешанные/обычные — без метки.
- **torrentkino 1.3.0 + ядро (новый алгоритм меток)**: Карточки каталога отдаются БЕЗ logo → ядро фоново резолвит каждую плитку через `loadItemInfo` (до 60, по 2 параллельно, кэш posterCache) и пашет НЕ только logo, но и `quality` (новое поле `ParserItemInfo.quality`); `posterCache` хранит {logo, quality}; `DescriptionPanel` читает `details.quality` для метки в панели. Модуль: `loadItemInfo` возвращает `quality: catalogQuality(...)`, кэш/предзагрузка качества удалены из модуля. Метки теперь на ЛЮБОЙ позиции каталога (проверено на ТВ до 24-й плитки, «Скрудж» #18 [Экранка]); каталог грузится мгновенно, постеры+метки приходят прогрессивно. Кэш качества в localStorage больше не нужен (постер-кэш ядра + повторный fetch).
- **torrent-local 2.26.7**: ветка «готовой» TORRSERVE_IP-ссылки в `open()` больше не играет сразу — резолвит список файлов (m3u) как magnet-ветка: 1 файл → играть, >1 → `sp.ui.openItems` (список файлов). Это чинит TorrentKino-баг «многофайловый торрент запускал первый файл». Из URL берётся `link`-параметр (сам placeholder движку не отдаётся).
- **Фикс встроенной установки**: флаг `asp4.embedded.done` → `.v2` и пишется ТОЛЬКО при прогрессе (installed>0 || skipped>0); раньше писался безусловно и блокировал повтор после неудачного прохода. Проверено агентом на ТВ ДВАЖДЫ чистыми циклами: `luna dev/remove` (не чистит данные webview!), очистка данных origin `file://com.serg4.player-webos` (IndexedDB `/var/lib/wam/Default/IndexedDB/file_com.serg4.player-webos_0.indexeddb.*` + CDP `Storage.clearDataForOrigin`), затем `luna://com.webos.appInstallService/dev/install '{"id":"com.serg4.player","ipkUrl":"/tmp/….ipk","subscribe":true}'` (ipk по sftp в /tmp) → первый запуск ставит 13/13 модулей (~2с). ВАЖНО: переустановка ipk поверх старых данных НЕ перезапускает автоустановку (флаг) — для чистого теста чистить origin.

### Не проверено / риски (torrentkino 1.1.0)
- Экран ТВ не проверялся (только IndexedDB+рестарт+ping сервиса). Проверить с пульта: фильм с «Смотреть онлайн» на сайте (есть: «Жестокая ночь 2», slug `zhestokaya-noch-2-2026`; НЕТ: «Мазерати»).
- Подписанные ссылки протухают: `.torrent` с рендера страницы и `pl=` у m3u8 kurolesya — переоткрыть страницу, если смотреть через часы.
- m3u8 играется нативным HLS ТВ — если будут проблемы, попробовать `forceHlsjs: true` (прецедент liftw).

### Кандидаты на реализацию
1. **Модуль `sp.parser.jacred`** — агрегатор по пулу серверов (maxvol+freebie+lampa), RU-фильтр по `info.voices`/`languages`, кэш, лесенка 429, дедуп по info-hash, сортировка по сидам. Поиск по всем трекерам одним запросом. (API протестирован, оценка 2-3 дня.)
2. **Поиск «везде»**: из карточки TorrentKino/Film.ru — «найти раздачу» через JacRed + установленные парсеры (по названию+году).
3. **Рейтинги КП/IMDb** для карточек: `rating.kinopoisk.ru/{id}.xml` (id из TorrentKino — уже есть `kinopoiskId`).
4. При желании — свой Cloudflare Worker для nnmclub (схема из TorrFilm).

### Долги/риски
- Полный unit-прогон имеет 2 падения в `default-sources.test.ts` (пустой `VITE_TEST_SOURCE`) — предсуществующие, не чинили.
- e2e helpers засевают принятие EULA (`asp4.terms.accepted`).
- full-ipk на ТВ установкой НЕ проверялся (только состав/контрольные суммы).
- JacRed с общего IP до ~20:00 МСК 07.12 в бане (счётчик перезапускался кем-то в сети).

## 4. Артефакты (пути)
- `D:\test\webos\aSergPlayer4\com.serg4.player_4.6.1_full_all.ipk`
- `D:\test\webos\aSergPlayer4\com.serg4.player_4.6.1_all.ipk` (не распространяется)
- `D:\test\webos\sergplayer-parsers-kit-2026-12-06.zip`
- `D:\test\webos\aSergPlayer4\docs\sergPlayer_rukovodstvo_v4.6.1.pdf`
- Пробы: `%TEMP%\rucat\`, `%TEMP%\jacpool\`, `%TEMP%\svprobe\`, `%TEMP%\reshala_apk\`, `%TEMP%\seena_apk\`
- APK для анализа: `D:\test\webos\reshala-tv-0.12.276-armeabi-v7a.apk`, `D:\test\webos\Seena-1.9.10.apk`
- Монитор ТВ: `D:\test\webos\scripts\tv_monitor.py` → `tv_monitor.log` (фоном, PID может умереть после сессии — поднимать заново).
