# sergPlayer 4 — модули: устройство, сборка, распространение

Этот документ описывает, как модули устроены технически и как собираются
архивы. Руководство разработчика (API и примеры) — [docs/PLUGINS.md](PLUGINS.md).

## 1. Что входит в приложение (ipk), а что нет

**Внутри ipk** (чистое ядро для магазина LG):

- плеер, экраны, настройки, скины, EPG, телефонный сервис;
- встроенные движки форматов плейлистов: `m3u`, `fxml` (XML-каталоги),
  `json` (JSON-каталоги), `xtream`, `xmltv` (только как гид передач).
  Они зарегистрированы как `builtin` — их можно **отключить** в меню модулей,
  но нельзя удалить (вернутся после сброса).

**Снаружи ipk** (папка `modules/`, архивы в `modules/dist/`) — всё остальное:

| Модуль | id | id движка | Что делает |
|---|---|---|---|
| TorrServe | `sp.torrserve` | `torrserve` | движок torrent/magnet, обработчик magnet-ссылок, оверлей буферизации, настройки TORRSERVE_IP |
| Torrent (локально) | `sp.torrent.local` | `torrent-local` | самодостаточный torrent-движок (webtorrent, TCP + DHT), исполняется внутри phone-сервиса через generic Node-хост (`nodeEngine`) |
| Page-движок | `sp.engine.page` | `page` | машинерия каталогов сайтов (парсеры регистрируются на нём) |
| JSON-API движок | `sp.engine.jsonapi` | `jsonapi` | исполняет декларативные конфиги JSON-API парсеров (без кода), см. §8 |
| Lift | `sp.parser.liftw` | — (на `page`) | каталог api.liftw.ws |
| rutor | `sp.parser.rutor` | — (на `page`) | каталог rutor.info (+прокси-хосты в манифесте) |
| Защита (PIN) | `sp.parental` | — | гейт входа по PIN (SHA-256, без открытого хранения) |
| Вход ТВ (EIM) | `sp.eim` | — | регистрация приложения в селекторе входов ТВ |

> **id модуля ≠ id движка.** Парсеры указывают `engine: 'page'` /
> `engine: 'jsonapi'` (id движка), а `requires: ['sp.engine.page']` — id
> модуля. Зависимости проверяются при установке: «Сначала установите `<id>`».

Пользователь устанавливает их сам — с телефона или из приложения.

## 2. Структура репозитория

```
modules/
  <id>/
    manifest.json
    main.js            (код модуля, обычный JS; у декларативных парсеров/скинов его нет)
  _templates/          шаблоны для new.mjs: plugin, engine, parser, parser-json, skin
  dist/                готовые zip: <id>-<version>.zip
  new.mjs              скаффолдер: node modules/new.mjs <kind> <id> [targetDir]
  validate.mjs         валидатор: node modules/validate.mjs <dir|zip>
  build.mjs            сборщик архивов (fflate); валидирует модуль ПЕРЕД zip
tools/
  validate-skin.mjs    валидатор JSON-скина: node tools/validate-skin.mjs <file> [--en]
app/src/modules/       модульная система приложения (ядро):
  types.ts             публичный контракт (манифест, регистрации, SpApi)
  registry.ts          сигналы: engines/parsers/urlHandlers/infoProviders/gates/
                       menuItems/settingsSections/moduleRecords + выбор по URL/типу
  events.ts            шина событий (без импорт-циклов): эмиты ядра + custom/local
  storage.ts           IndexedDB: установленные модули и KV
  loader.ts            выполнение кода модуля (blob-URL + <script> + handshake)
  host-api.ts          сборка объекта sp (sp.t/sp.locale, события, настройки модулей)
  installer.ts         установка/активация/отключение/удаление модулей
  bootstrap.ts         запуск: встроенные движки + восстановление модулей
  deps.ts              зависимости хоста (диалоги, плеер, настройки)
app/src/data/engines/  встроенные движки (m3u/fxml/json/xmltv/xtream)
```

## 3. Как модуль попадает на ТВ

1. `node modules/build.mjs sp.torrserve` → `modules/dist/sp.torrserve-1.0.0.zip`
   (zip уровня 6; в корне `manifest.json`). Перед сборкой build.mjs вызывает
   `validate.mjs`: манифест (schema/kind/id/name/version/minApi/entry/requires/
   proxyHosts/strings/settings/nodeEngine), наличие entry, синтаксис каждого `.js`
   (`new Function`, **без исполнения**), токены скина, `config.match`
   декларативного парсера. Для модулей с `nodeEngine` build.mjs сначала
   собирает бандл движка (`src/<entry>` → `<entry>`, см. §9) и лишь потом
   валидирует и пакует каталог целиком. Ошибка → архив не собирается. Отдельно:
   `node modules/validate.mjs <dir|zip>`, каркас — `node modules/new.mjs <kind> <id>`.
2. Установка: телефон (страница по QR → «Модули» → файл zip → `POST
   /api/module-upload`) или приложение (Настройки → Модули → URL архива).
3. ТВ-сторона: webOS-сервис принимает zip (лимит 5 МБ, сигнатура `PK`),
   приложение забирает его по опросу, `installer.installModuleZip()`:
   - `unzipSync` → `manifest.json` → валидация (схема, id, вид, entry,
     requires, minApi, strings, settings); лимит после распаковки — **25 МБ**;
   - проверка `requires`: нет зависимости → «Сначала установите `<id>`»;
   - файлы в IndexedDB (base64), запись `ModuleRecord`;
   - код (engine/plugin/parser с entry) выполняется `loader.loadModuleScript()`
     и регистрируется через `sp`;
   - декларативный парсер (config.match) или скин (config.tokens, причины
     отказа — из `validateSkin`) регистрируются самим инсталлятором;
   - `manifest.settings` автоматически регистрируется как секция настроек
     (заголовок = имя модуля), если код не зарегистрировал свою с тем же id.
4. При каждом запуске `bootstrap.initModules()` поднимает включённые модули в
   порядке зависимостей; сломавшийся модуль отключается с сообщением в
   «Модули» и в журнале.

## 4. Хранение и жизненный цикл

- БД IndexedDB `sp4`: store `modules` (ModuleRecord: manifest + файлы base64 +
  enabled/builtin) и store `kv` (настройки модулей `setting:<id>:<key>` и
  произвольные данные `module:<id>:<key>`).
- `moduleRecords` — сигнал; все реестры — сигналы: UI обновляется при
  включении/выключении модуля без перезагрузки.
- Отключение/удаление: `deregisterModule(id)` снимает все регистрации модуля
  и вызывает `onUninstall`. Отключённые встроенные движки помечаются в KV
  (`builtin:disabled:<id>`), их определения хранятся в реестре для повторного
  включения.
- Настройки модулей гидратируются из KV до события `modules:ready` — гейты
  видят сохранённые значения сразу при старте.

## 5. Прокси и whitelist хостов

`sp.http.fetchProxied()` ходит через локальный HTTP-сервис ТВ (`/api/fetch`).
Список разрешённых хостов формируется динамически из `proxyHosts` всех
**включённых** модулей и передаётся в сервис при старте и при каждой установке/
удалении модуля. По умолчанию список пуст — прокси закрыт. Требования:
запрос только с самого ТВ (loopback/LAN-IP), room-токен, редиректы
фильтруются по тому же whitelist.

## 6. Резервная копия (экспорт/импорт)

Архив `sergplayer-backup-*.zip` собирается на ТВ (fflate) и содержит:

```
backup.json         метаданные: схема, версия приложения, дата, состав
settings.json       настройки (целиком или выбранные группы)
sources.json        плейлисты (все или выбранные)
favorites.json      избранное
history.json        история
custom-skins.json   пользовательские скины
modules/<id>.json   ModuleRecord каждого выбранного модуля (manifest + файлы)
```

Скачивание — через страницу телефона (вкладка «Резервная копия»), загрузка
обратно — там же. Импорт восстанавливает модули через тот же инсталлятор.

## 7. Тестирование модулей

- Юнит-тесты ставят zip из `modules/<id>/` через `installModuleZip` (исполнение
  кода — через тестовый хук `window.__spTestExec`, jsdom не исполняет
  blob-скрипты): `app/tests/unit/*-module.test.ts`. Копируемый шаблон автора —
  `modules/_templates/plugin/test.example.ts`, подробности —
  [docs/TESTING.md](TESTING.md).
- E2E: `window.__asp.installModuleForTest(base64)` + хелпер
  `buildModuleZipBytes(id)` в `app/tests/e2e/helpers.ts`.
- Сервис телефона: standalone-режим `node service/phone-service.js`,
  эндпоинты покрыты в `app/tests/unit/phone-service*.test.ts`.

## 8. JSON-API движок и декларативные парсеры (`jsonapi`)

Модуль `sp.engine.jsonapi` (id движка **`jsonapi`**, код —
`modules/jsonapi/main.js`) позволяет подключать сайты с JSON-API **без
написания кода**: парсер-модуль содержит только `manifest.json` с `config`,
а движок сам скачивает ответ, маппит его в `MediaItem`/`ParserPage`/
`LoadedPlaylist` (через `sp.utils`) и листает страницы.

Парсер: `kind: 'parser'`, `engine: 'jsonapi'`, `requires:
['sp.engine.jsonapi']`, **без `entry`**. Инсталлятор регистрирует его
`match()` по `config.match` (хосты/схемы, поддомены учитываются); движок
исполняет конфиг, только пока он включён (как и у `page`).

### Формат config

```jsonc
{
  "match": { "hosts": ["api.example.com"], "schemes": ["myapi"] },
  "root": {                          // загрузка корня источника (parse)
    "url": "https://api.example.com/v1/catalog?src={url}&page={page}",
    "itemsPath": "data.items",       // dot/bracket путь к массиву элементов
    "fields": {                      // пути ВНУТРИ каждого элемента
      "id": "id", "name": "title", "url": "stream",
      "logo": "poster", "group": "category", "description": "plot"
    },
    "kind": "movie",                 // 'movie' | 'live' | 'page'; иначе по URL
    "nextPagePath": "data.next",     // URL (строка) или номер страницы
    "groupsPath": "data.groups"      // массив строк или {name|title|id}
  },
  "page": { /* то же для вложенных страниц; по умолчанию = root */ }
}
```

Правила / rules:

- `url` — необязательный шаблон запроса. `{url}` → URL-кодированный адрес
  источника, `{page}` → номер страницы (с 1). Без `url` скачивается сам адрес
  источника. Пример без шаблона: источник `https://api.example.com/v1/catalog`.
- Пути — dot/bracket нотация: `data.items`, `result[0].entries`, `a.b[2].c`.
- `fields.id` отсутствует → стабильный хеш от url/name (`sp.utils.hashString`).
  Относительные `url`/`logo` разрешаются от адреса запроса (`sp.utils.resolveUrl`).
- Пагинация: `nextPagePath` (URL или номер) имеет приоритет; пустое значение
  останавливает её. Без `nextPagePath` листает шаблон `{page}` (номер
  восстанавливается из URL предыдущей страницы). Пустой массив элементов
  тоже останавливает пагинацию.
- Запросы идут с `identity: false` и таймаутом из настроек; ошибки понятные:
  «ответ не является JSON (…)», «в ответе нет массива элементов по пути …».
- Парсер с кодом (`entry` + `sp.registerParser({engine:'jsonapi', …})`) тоже
  работает: движок делегирует ему `loadRoot`/`loadPage`. Декларативным
  (без `entry`) конфигам `loadItemInfo` недоступен — ленивое описание
  карточки реализуется только кодом парсера (см.
  [docs/PARSERS.md §5.3](PARSERS.md#53-ленивое-описание-карточки-каталога-loaditeminfo)).

Готовый пример для вымышленного API: `modules/_templates/parser-json/`
(_manifest + README с примером ответа_). Скаффолдер:
`node modules/new.mjs parser-json sp.parser.mysite`. Тесты:
`app/tests/unit/jsonapi-module.test.ts` (root/page, оба вида пагинации,
битый JSON, отключение движка, requires).

Скины как модули и лимиты (20 своих скинов, 25 МБ распаковки) —
[docs/SKINS.md](SKINS.md).

## 9. Node-движок модуля (`nodeEngine`)

Модулям, которым нужен настоящий Node (TCP/DHT, стриминг — пример:
`sp.torrent.local`), phone-сервис приложения предоставляет **generic Node-хост**.
В ipk при этом нет ни строчки кода модуля: движок приезжает внутри zip-архива
модуля и заливается в сервис во время работы.

- **Манифест**: `"nodeEngine": { "entry": "engine.js" }` — файл должен быть в
  архиве (проверяется как `entry` — инсталлятором и `validate.mjs`).
- **Бандл**: entry — один самодостаточный CommonJS-файл. Исходник кладётся в
  `src/engine.js`; `modules/build.mjs` (через `modules/build-engine.mjs`, esbuild
  `bundle:true, platform:'node', target:'node8', format:'cjs'`) собирает его в
  `engine.js` в корне модуля, который попадает в zip. npm-зависимости
  (webtorrent) зашиваются внутрь, `require("http")` и прочие встроенные модули
  Node остаются вызовами — их обслуживает whitelist-require хоста. Размер
  бандла проверяется (< 4 МБ при лимите модуля 5 МБ).
- **Рантайм (service/phone-service.js, ES5, generic — без единого слова про
  torrent)**:
  - `POST /api/node-module` `{moduleId, entry, files:{name:base64}, mount?}` —
    id `^[a-z0-9][a-z0-9._-]{1,63}$`, entry ≤ 80, ≤ 20 файлов, суммарно
    декодированных ≤ 5 МБ, все значения — строгий base64; перезапись по id.
  - `POST /api/node-engine-start` `{moduleId}` — `new Function('require',
    '__spNode', 'module', 'exports', code)`, вызов с whitelist-require
    встроенных модулей Node (http, https, net, dgram, dns, tls, crypto,
    events, stream, buffer, os, path, url, util, zlib, querystring,
    string_decoder, timers, fs, tty, constants) и
    `__spNode = {storage:{get,set}, log(msg), stop()}`. Движок возвращает
    `handler(req,res)` либо `{handler, stop}`; предыдущий активный движок
    останавливается.
  - `POST /api/node-engine-stop` — остановка активного движка.
  - Все запросы под mount активного движка отдаются ему сырыми `req/res`
    (сервис их не буферизирует); исключение handler → 500, сервис жив.
  - Роуты требуют `?room` и принимаются только с самого ТВ (isLocalRequest) —
    движок нельзя поднять с чужого устройства. Дубли Luna: `putNodeModule`,
    `startNodeEngine`, `stopNodeEngine`.
- **API хоста для модуля**: `sp.service.start()` → `{port, token} | null`
  (запуск сервиса через Luna; `null` — не webOS или сервис недоступен),
  `sp.service.keepAlive(on)` (Luna-keepalive каждые 5 минут — сбрасывает
  activity-timer webOS), `sp.files.read(name)` (файл собственного архива,
  base64 → utf8). Идемпотентность: после каждого `sp.service.start()` модуль
  заново пушит движок — сервис мог перезапуститься и забыть его.
- **Доверие** — как к любому web-модулю: никакого root; whitelist из
  встроенных модулей Node; хранилище движка — Map в RAM сервиса; один активный
  движок на сервис. Ставьте только модули, которым доверяете.

Тесты: `app/tests/unit/phone-service-endpoints.test.ts` (роуты хоста),
`app/tests/unit/host-api-service.test.ts` (`sp.service`/`sp.files`,
валидация `nodeEngine`), интеграционный `app/tests/integration/torrent-node.test.mjs`
(`npm run test:torrent` — реальный движок через хост: tracker + сид 2 МБ →
echo/m3u/Range-206/SHA-256/stat/cache/stop).
