# sergPlayer 4 — руководство по модулям (плагины, движки, парсеры, скины)

sergPlayer 4 — легальный проигрыватель плейлистов для webOS. Всё, что выходит за
рамки обычных плейлистов (TorrServe, каталоги сайтов, вход по PIN и т. п.),
вынесено в **модули**, которые пользователь устанавливает сам — через телефон
или из приложения. Модуль — это zip-архив с `manifest.json`.

> **Новичок?** Начните с [§9 «Быстрый старт за 5 минут»](#9-быстрый-старт-за-5-минут):
> `node modules/new.mjs` → `validate.mjs` → `build.mjs` → установка.
> English version: [PLUGINS.en.md](PLUGINS.en.md). Тестирование без ТВ:
> [§11](#11-тестирование-без-тв) и [docs/TESTING.md](TESTING.md).

> **id модуля ≠ id движка.** У модуля-движка есть id в манифесте
> (`sp.engine.page`, `sp.engine.jsonapi`) и **отдельный id движка**, который он
> регистрирует (`'page'`, `'jsonapi'`). Парсеры указывают `engine: 'page'` /
> `engine: 'jsonapi'` (id движка), а `requires: ['sp.engine.page']` — id
> **модуля**. Так же устроены встроенные движки: id `m3u`, `xtream`, `fxml`,
> `json`, `xmltv`.

## 1. Виды модулей

| kind | Назначение | Код? | Пример |
|---|---|---|---|
| `engine` | **Движок парсеров** — машинерия для класса источников (формат плейлиста, API сайта, каталог) | да (`entry`) | `sp.engine.page` (движок `'page'`), `sp.engine.jsonapi` (движок `'jsonapi'`), torrserve |
| `parser` | **Парсер** — конкретный каталог/сайт поверх движка | опционально | rutor, nnmclub, filmix, seasonvar, freetv, liftw на движке `'page'`; декларативные конфиги на `'jsonapi'` |
| `plugin` | **Плагин** — функции: настройки, пункты меню, обработчики URL, гейты, оверлеи плеера | да (`entry`) | torrserve-клиент, parental (PIN), eim |
| `skin` | **Скин** — оформление (только данные, без кода) | нет | пользовательские темы |

## 2. Структура архива

```
my-module.zip
├── manifest.json     ← обязателен, в корне
└── main.js           ← entry для engine/plugin/parser с кодом
```

Лимит архива — **5 МБ**, после распаковки — **25 МБ**. Сборка:
`node modules/build.mjs <id>` (берёт папку `modules/<id>/`, **валидирует её**
и кладёт zip в `modules/dist/`). Проверка без сборки:
`node modules/validate.mjs <dir|zip>`. Служебные `src/` и `*.backpressure` в
zip не попадают (их исключает сборщик): у `sp.torrent.local-2.26.6.zip`
внутри только `engine.js`, `main.js` и `manifest.json`.

### manifest.json

```json
{
  "schema": 1,
  "kind": "plugin",
  "id": "com.example.myplugin",
  "name": { "ru": "Мой плагин", "en": "My plugin" },
  "version": "1.0.0",
  "author": "me",
  "description": "Что делает плагин",
  "entry": "main.js",
  "minApi": 1,
  "requires": ["sp.engine.page"],
  "proxyHosts": ["example.com"],
  "strings": {
    "ru": { "hello": "Привет, {name}!" },
    "en": { "hello": "Hello, {name}!" }
  }
}
```

| Поле | Обязательно | Описание |
|---|---|---|
| `schema` | да | всегда `1` |
| `kind` | да | `engine` / `parser` / `plugin` / `skin` |
| `id` | да | `^[a-z0-9][a-z0-9._-]{1,63}$` (латиница в нижнем регистре) |
| `name` | да | строка или `{ ru, en }` |
| `version` | да | строка, например `1.0.0` |
| `entry` | для engine/plugin | имя файла с кодом в архиве |
| `engine` | для parser | **id движка** (`'page'`, `'jsonapi'`, …), не id модуля |
| `config` | для parser/skin | декларативная конфигурация (см. ниже) |
| `minApi` | нет | минимальная версия API хоста (сейчас `1`; больше — ошибка установки) |
| `requires` | нет | список id модулей-зависимостей; **проверяется при установке**: без зависимости — «Сначала установите `<id>`» |
| `proxyHosts` | нет | хосты, которые модуль запрашивает через локальный прокси ТВ (иначе `sp.http.fetchProxied` не работает) |
| `nodeEngine` | нет | `{ entry: "engine.js" }` — самодостаточный Node-движок модуля, исполняемый внутри phone-сервиса (см. ниже); файл `entry` должен лежать в архиве |
| `autoSource` | нет | `{ name?, url }` — при активации модуля (установка, включение, восстановление) создать источник с этим URL, если источника с таким URL ещё нет; тип `auto`, `name` — строка или `{ru,en}` (по умолчанию имя модуля); отключение модуля источник не удаляет |
| `settings` | нет | определения настроек (`{key, label, type, default?, options?, section?, hidden?, readonly?}`); `type` — `toggle`, `text`, `password`, `auth` или `select`; `hidden` убирает строку из списка, `readonly` показывает значение без редактора; инсталлятор **сам регистрирует** секцию с заголовком = имя модуля, если код не зарегистрировал свою с тем же id |
| `strings` | нет | строки модуля `{ ru?: {...}, en?: {...} }` для `sp.t(key)`; держите наборы ключей ru/en одинаковыми |

`autoSource` — одноразовое создание источника, а не декларация «этот модуль
владеет URL»: хост сверяет URL без пробелов по краям и не дублирует уже
существующий источник. Источник получает тип `auto`, поэтому его подхватывает
парсер по `match()` (или движок по `matchSource()`).

### Код модуля

Один файл на обычном JavaScript (не модуль ES, без `import`/`export`): хост
выполняет его как классический `<script>` из blob-URL (работает на webOS с
`file://`, без `eval`). В конце файла обязателен синхронный вызов:

```js
function register(sp) {
  // ... регистрация, см. раздел 4
  return { onUninstall() { /* необязательная очистка */ } };
}
if (typeof window !== 'undefined' && window.__spModuleRegister) {
  window.__spModuleRegister(register);
}
```

Требования к коду: никаких `eval`/`new Function`; сетевые запросы — только через
`sp.http`; состояние — через `sp.settings`/`sp.storage` (иначе потеряется между
перезапусками). Ошибка в коде модуля не роняет приложение: модуль помечается
нерабочим и отключается.

### Node-движок модуля (`nodeEngine`)

Для модулей, которым нужен настоящий Node (TCP/DHT, потоковая обработка и
т.п. — например `sp.torrent.local`), есть **generic Node-хост** внутри
phone-сервиса приложения (`com.serg4.player.phone`). В собранном коде при
этом нет ни строчки модуля: движок приезжает внутри zip-архива модуля и
заливается в сервис во время работы (архивы из папки `modules/` ipk ставятся
при первом запуске).

- **Манифест**: `"nodeEngine": { "entry": "engine.js" }` — файл должен быть в
  архиве; инсталлятор и `modules/validate.mjs` проверяют это как `entry`.
- **Бандл**: entry должен быть **одним самодостаточным CommonJS-файлом**
  (npm-зависимости зашиты сборщиком). `modules/build.mjs` делает это
  автоматически: исходник кладётся в `src/engine.js`, esbuild
  (`bundle:true, platform:'node', target:'node8', format:'cjs'`) собирает его
  в `engine.js` в корне модуля, который и попадает в zip.
- **Рантайм**: сервис компилирует файл
  `new Function('require', '__spNode', 'module', 'exports', code)` и вызывает
  с whitelist-require **только встроенных модулей Node**
  (http, https, net, dgram, dns, tls, crypto, events, stream, buffer, os,
  path, url, util, zlib, querystring, string_decoder, timers, fs, tty,
  constants) и `__spNode = {storage:{get,set}, log(msg), stop()}`. Движок
  возвращает `handler(req, res)` либо `{handler, stop}`.
- **HTTP-поверхность**: модуль регистрирует mount (например `/torrent`) при
  загрузке и получает все запросы под ним сырыми `req/res`; исключение
  handler не роняет сервис (→ 500).
- **API модуля**: `sp.service.start()` → `{port, token} | null` (запуск
  сервиса; `null` — не webOS или сервис недоступен), `sp.service.keepAlive(on)`
  (Luna-keepalive каждые 5 минут, пока движок активен), `sp.files.read(name)`
  (файл собственного архива, base64 → utf8). Загрузка движка — `POST
  /api/node-module` + `POST /api/node-engine-start` на
  `http://127.0.0.1:<port>?room=<token>`; повторяйте при каждом
  `sp.service.start()` — идемпотентно.
- **Ограничения**: id модуля `^[a-z0-9][a-z0-9._-]{1,63}$`, entry ≤ 80
  символов, ≤ 20 файлов, суммарно декодированных ≤ 5 МБ, все значения base64.
  Управляющие роуты (`/api/node-module`, `/api/node-engine-start`,
  `/api/node-engine-stop`) работают только с самого ТВ (isLocalRequest) и
  требуют `?room`; то же касается запросов под mount. Активный движок один;
  новый вызов останавливает предыдущий (вызовом его `stop`).
- **Доверие**: движок исполняется с теми же привилегиями, что и код модуля в
  webview (никакого root; whitelist из встроенных модулей; доступа к
  произвольным npm-пакетам нет). Как и любой модуль, ставьте только то, чему
  доверяете.

## 3. Декларативные модули без кода

### Парсер по URL (kind=parser, без entry)

```json
{
  "schema": 1, "kind": "parser", "id": "sp.parser.example",
  "name": "Example", "version": "1.0.0", "engine": "page", "minApi": 1,
  "requires": ["sp.engine.page"],
  "config": { "match": { "hosts": ["example.com"], "schemes": ["example"] } }
}
```

Хост сам зарегистрирует парсер с `match()` по этим хостам/схемам; остальную
логику (`loadRoot`/`loadPage`) должен дать движок или код в `entry`.

### JSON-API парсер без кода (движок `jsonapi`)

Для сайтов с JSON-API код не нужен вообще: модуль `sp.engine.jsonapi`
(движок `'jsonapi'`) **исполняет конфигурацию** парсера — пути к элементам и
полям, пагинацию, группы. Готовый шаблон: `modules/_templates/parser-json/`,
формат конфига и пример ответа — [docs/MODULES.md §8](MODULES.md).

```json
{
  "schema": 1, "kind": "parser", "id": "sp.parser.mysite",
  "name": "My Site", "version": "1.0.0", "minApi": 1,
  "engine": "jsonapi", "requires": ["sp.engine.jsonapi"],
  "config": {
    "match": { "hosts": ["api.mysite.com"] },
    "root": {
      "itemsPath": "data.items",
      "fields": { "id": "id", "name": "title", "url": "stream", "logo": "poster", "group": "category", "description": "plot" },
      "kind": "movie",
      "nextPagePath": "data.next"
    }
  }
}
```

### Скин (kind=skin)

`config` — это SkinDefinition (как в `docs/examples/skin-example.json`):

```json
{
  "schema": 1, "kind": "skin", "id": "skin.example", "name": "Example",
  "version": "1.0.0", "minApi": 1,
  "config": {
    "schema": 1, "id": "example", "name": "Example",
    "radius": "soft", "font": "sans", "body": "gradient",
    "tokens": { "bg0": "#03110b", "text": "#f0fff6", "accent": "#34d399" }
  }
}
```

Скин проверяется той же санитизацией, что и импорт из настроек
(`validateSkin` — причины отказа показываются при установке); id не должен
совпадать со встроенными. Подробнее — [docs/SKINS.md](SKINS.md).

## 4. API хоста (`sp`)

Модуль получает замороженный объект `sp`. Все регистрации помечаются id
модуля: отключение/удаление модуля автоматически убирает всё, что он добавил.

### Регистрации

```js
sp.registerEngine({
  id: 'myengine',                 // уникальный id ДВИЖКА (не id модуля!)
  name: { ru: 'Мой движок', en: 'My engine' },  // строка или {ru,en}
  kind: 'api',                    // 'playlist' | 'catalog' | 'epg' | 'api'
  matchSource({ type, url }) { return type === 'mytype'; },  // или detect()
  detect(text, url) { return /^#MYFORMAT/.test(text) ? 'myformat' : null; },
  async parse(ctx) { /* → LoadedPlaylist */ },
  async loadPage(ctx) { /* → ParserPage, для каталогов */ },
  meta: { label: 'My', catalog: true, sourceType: 'mytype',
          description: { ru: '…', en: '…' },
          validateUrl(url) { return null; /* или текст ошибки */ } },
});

sp.registerParser({
  id: 'mysite', engine: 'page', name: 'My Site',   // engine — id ДВИЖКА
  match(url) { return url.includes('mysite.com'); },
  async loadRoot(ctx) { /* → LoadedPlaylist */ },
  async loadPage(ctx) { /* → ParserPage */ },
  async loadItemInfo(url) { /* → { description?, descriptionHtml?, logo? } */ },
  config: {},
});

`loadItemInfo(url)` — необязательный ленивый запрос деталей карточки
каталога: ядро вызывает его только для элемента списка (`kind: 'page'`),
на котором задержался фокус (~250 мс), показывает `description` /
`descriptionHtml` / `logo` в панели описания и кэширует ответ на сессию.
`url` — это `url` элемента (например `mysite://title/42`), а не адрес сайта.
Метод должен быть одним дешёвым запросом (сигнала отмены нет), а тяжёлый
текст стоит обрезать до ~1–2 тыс. символов. Без него панель показывает
`item.description` (мета-строку). Подробнее — [docs/PARSERS.md §5.3](PARSERS.md#53-ленивое-описание-карточки-каталога-loaditeminfo).

sp.registerUrlHandler({          // перехват воспроизведения (magnet:, my:// …)
  id: 'magnet', test(url) { return url.startsWith('magnet:'); },
  async open(url, ctx) { /* запустить своё воспроизведение */ return true; },
});

sp.registerInfoProvider({        // оверлей буферизации плеера
  id: 'stats', test(url) { return url.includes('/stream/'); },
  async getInfo(url, signal) { return { title, status, progress: 0.5, detail }; },
  intervalMs: 1200,
});

sp.registerGate({                // блокировка приложения при старте (PIN)
  id: 'parental', title: { ru: 'Защита программы', en: 'Protection' },
  async check({ reason }) { /* true = пустить */ },
});

sp.registerMenu({ id: 'action', title: 'Мой пункт', icon: 'key', onActivate() {} });
sp.registerSettings({ id: 'mysect', title: 'Мой модуль', settings: [
  { key: 'enabled', label: 'Включить', type: 'toggle', default: true },
  { key: 'host', label: 'Адрес', type: 'text', default: '192.168.1.2:8090' },
  { key: 'quality', label: 'Качество', type: 'select', default: 'auto',
    options: [ { value: 'auto', label: 'Авто' }, { value: '1080', label: '1080p' } ] },
]});
```

`type: 'password'` маскирует ввод. `type: 'auth'` — одна строка авторизации:
она редактирует определения с ключами `login` и `password` этой же секции
(обычно `hidden: true`). `hidden: true` убирает строку из списка, `readonly:
true` оставляет только показ значения.

`name` движка, `meta.label`/`meta.description` и `title` гейта/меню/настроек
принимают `LocalizedText` (строка или `{ru, en}`); интерфейс выбирает язык
единым хелпером `localizeText` (`app/src/core/i18n.ts`).

### Контексты движков и парсеров

```ts
EngineParseContext {
  sourceId: string;
  url: string;
  type: SourceType;              // 'm3u' | 'xtream' | 'fxml' | 'json' | 'xmltv' | 'torrserve' | 'auto'
  source?: SourceConfig;         // сохранённый источник (username/password Xtream и т. п.)
  options: { text?, includeVod?, headers?, timeoutMs?, maxBytes?, signal?, identity? };
}
EnginePageContext { sourceId, url, titleHint?, signal?, text?, source? }
```

`source` в `EnginePageContext` необязателен: хост прокидывает его только когда
вызывающий код передал источник (параметр `source` у `loadPortalPage`).
Текущие вызовы из экранов каталога и поиска источник не передают, поэтому
`ctx.source` может быть `undefined`; проверяйте наличие и используйте
глобальные настройки при его отсутствии.

`LoadedPlaylist` / `ParserPage` / `MediaItem` — те же модели, что у встроенных
движков (см. `app/src/data/models.ts`):

- `MediaItem.kind: 'live' | 'movie' | 'page' | 'item'`; `kind:'page'` открывает
  вложенную страницу через `loadPage`; `nextPageUrl` — кнопка «Показать ещё»;
  `sorts/sort/sortParam` — серверная сортировка; `controls` — кнопки
  поиска/выбора сезона в верхней панели каталога; `audioNames`/`forceHlsjs` —
  качество и озвучка HLS; `size`/`seeds`/`leeches` — размер и сиды/личи на
  карточке раздачи.
- Страница раздачи: `forceList: true` в `ParserPage` рендерит её списком в
  обоих режимах; `MediaItem.directPlay: false` не даёт автозапустить страницу
  с одним элементом в «Плитке» (в «Списке» видео стартует сразу);
  `keepInList: true` — редкий резервный режим, оставляющий такую страницу и в
  «Списке» (обычно не нужен: при неизвестном числе файлов список играет, а
  движок сам показывает файлы); `standalone: true` играет выбранный файл без
  очереди. Полная таблица поведения и пример — [docs/PARSERS.md §5.4](PARSERS.md),
  для FXML — [docs/FXML_OPTIONS.md](FXML_OPTIONS.md).

### Данные и инструменты

```js
sp.settings.get('host', '127.0.0.1:8090');   // свои настройки (KV, переживают перезапуск)
await sp.settings.set('host', '192.168.1.9'); // persist; после этого changed()
const off = sp.settings.changed('host', (v) => { ... });  // возвращает отписку
off();

await sp.storage.set('cache', obj);           // произвольное KV (IndexedDB)
const obj = await sp.storage.get('cache');

await sp.http.fetchText(url, { identity: false, timeoutMs: 20000, maxBytes: 8*1024*1024 });
await sp.http.fetchProxied(url);              // локальный прокси ТВ (нужен proxyHosts)
// HTTP-эндпоинт фактически поддерживает options: headers, method ('GET'|'POST'),
// body (POST, ≤65536 символов), cookies; Luna-фолбэк передаёт только URL и возвращает текст.
// timeoutMs/maxBytes/identity/signal/source игнорируются: прокси сам ставит ~20 с и 8 МБ.
// Без cookies прокси возвращает тело как текст. cookies: true — не cookie-jar, а
// JSON-конверт { ok, status, location, contentType, setCookie, bodyBase64 }:
// тело декодируйте из bodyBase64, а Cookie в следующем запросе передавайте заголовком.

sp.utils.hashString / cleanLabel / resolveUrl / mediaKind / isMediaUrl;
sp.config.proxyTemplate();  sp.config.timeoutSec();
sp.sources.list();          // [{id, name, url, type}] — для авто-детекта хостов
sp.parsers.forEngine('page');                 // парсеры своего движка (по id ДВИЖКА)

sp.ui.toast('Готово', 'success', 4000);  // durationMs необязателен (по умолчанию 3200 мс)
await sp.ui.confirm('Удалить?', 'Действие необратимо', { danger: true });
await sp.ui.select('Выберите файл', [{value:'1', label:'video.mp4'}], '1');
await sp.ui.input('Введите PIN', '', { password: true, maxLength: 8 });
// Список файлов/серий — обычной страницей каталога, не модалкой:
sp.ui.openItems('Файлы торрента', files.map((f) => ({ name: f.name, url: f.url })));

sp.playback.open(items, index, sourceId, sourceName);   // запустить список в плеере
sp.log.info('hello');
```

### Локализация: `sp.t`, `sp.locale`, `manifest.strings`

Строки модуля живут в `manifest.json → strings` (ru/en). `sp.t(key, params)`
ищет сначала строки модуля на текущем языке, затем на другом языке модуля,
затем в словарях ядра, затем возвращает сам ключ. `{name}`-параметры
подставляются автоматически. `sp.locale()` возвращает текущий язык приложения
(`'ru' | 'en'`, из настроек, а не из `navigator.language`).

```js
sp.t('hello', { name: 'Мир' });   // manifest.strings.ru.hello = 'Привет, {name}!'
sp.locale();                      // 'ru' | 'en'
sp.t('nav.settings');             // ключ ядра тоже работает
```

### События

```js
const off = sp.events.on('source:added', ({ id, name, type }) => { ... });
off(); // отписка
```

| Событие | Когда эмитится | Payload |
|---|---|---|
| `modules:ready` | все модули подняты при старте | — |
| `source:added` | источник добавлен **или обновлён** (upsert) | `{ id, name, type }` |
| `source:removed` | источник удалён | `{ id }` |
| `playback:start` | плеер открывает поток (open/переключение канала) | `{ url, sourceId? }` |
| `settings:changed` | сохранены настройки приложения | — |

Ядерные события эмитит **только хост**: `sp.events.emit('source:added', …)`
из модуля игнорируется с предупреждением в консоли. Для своих событий:

```js
sp.events.emit('my-custom-event', payload);      // произвольное имя на общей шине
sp.events.emitLocal('ping', payload);            // своё событие (namespace moduleId)
const off = sp.events.onLocal('ping', (p) => {}); // подписка на своё событие
```

## 5. Движки и парсеры — как это работает

- Ядро выбирает движок: (1) парсер по URL (`parserForUrl`), (2) явный тип/`engine`
  источника, (3) `matchSource`, (4) для `auto` — скачивается текст и выбирается по
  `detect()`. После этого вызывается `parse()`/`loadRoot()`.
- Страницы каталога: `loadPage()` движка или парсера; вложенные ссылки и
  «Показать ещё» обрабатывает само ядро.
- Парсеры движка `'page'`/`'jsonapi'` включаются/выключаются вместе с движком
  (ядро игнорирует парсеры, чей движок не зарегистрирован).
- `requires` проверяется при установке, включении и восстановлении из резервной
  копии: нет зависимости — ошибка «Сначала установите `<id>`».
- Обработчики URL (`registerUrlHandler`) вызываются перед обычным
  воспроизведением любого адреса — так плагин TorrServe перехватывает
  `magnet:`/`torrent:`-ссылки.

## 6. Установка и управление

1. **С телефона**: «Источники → С телефона» (QR) → на странице телефона поле
   **«Установить файл»** (вкладка «Плейлисты»). Тип определяется по
   содержимому: плейлист (текст или zip с ним), модуль/скин (zip с
   `manifest.json`), bundle (модуль + плейлист в одном zip), резервная копия
   (`backup.json`). `.ipk` страница не ставит — он идёт через LG Content
   Store / `ares-install`. Модули также ставятся во вкладке **Модули** (по
   одному zip).
2. **Из приложения**: Настройки → категория «Модули» → «Установить модуль» →
   URL архива.
3. Включить/выключить/удалить — там же или с телефона. Встроенные движки
   (M3U, Xtream, FXML/XML, JSON, XMLTV) отключаются, но не удаляются.
4. Модули и их настройки входят в резервную копию (архив «Перенос» в
   настройках).
5. **ipk** содержит `modules/` и метку `<meta name="sp-full">`; при первом
   запуске приложение само ставит эти архивы обычным инсталлятором (сначала
   зависимости) и запоминает проход в `localStorage` (`asp4.embedded.done`).

## 7. Правила для «магазинных» приложений

Распространяемый ipk содержит все собранные модули и ставит их при первом
запуске тем же инсталлятором; пользователь может их отключить или удалить.
Новые модули доустанавливаются с телефона или по URL. Если вы пишете модуль,
который работает с
контентом или сервисами, требующими осторожности (торренты, обходы), — он
остаётся ответственностью пользователя, который его установил. Не обходите
DRM, капчи и авторизации; не используйте `eval`; для запросов к сторонним
сервисам ставьте `identity: false`, чтобы MAC/User-Agent устройства не
попадали наружу.

Контекст страницы движка (`loadPage(ctx)`) может содержать `ctx.source` с
полями `provider` (`proxyTemplate`, `deviceMac`, `deviceId`, `userAgent`,
`sendIdentity`): хост передаёт его только если вызывающий код передал источник.
Экраны каталога и поиска сейчас источник не передают, поэтому проверяйте
`ctx.source` и используйте глобальные настройки при его отсутствии.
`sp.http.*` использует глобальные настройки, если модуль не передаёт свой
контекст.

## 8. Примеры

Рабочие модули в репозитории: `modules/torrserve/` (движок + обработчик
magnet + оверлей буферизации + настройки), `modules/page-engine/`,
`modules/jsonapi/` (движок декларативных JSON-API конфигов),
`modules/torrent-local/` (локальный torrent-движок), `modules/liftw/`,
`modules/rutor/`, `modules/nnmclub/`, `modules/filmix/`, `modules/seasonvar/`,
`modules/freetv/` (парсеры каталогов), `modules/parental/` (PIN-гейт),
`modules/eim/` (регистрация во входах ТВ). Тесты модулей:
`app/tests/unit/*-module.test.ts`, `module-events/strings/jsonapi/installer-extras/modules-cli`
(установка zip → регистрации → сценарии).

Формат архивов и сборка: [docs/MODULES.md](MODULES.md).
Формат каталогов/страниц: [docs/PARSERS.md](PARSERS.md).
Скины: [docs/SKINS.md](SKINS.md). Тестирование: [docs/TESTING.md](TESTING.md).

## 9. Быстрый старт за 5 минут

Нужен только Node.js (репозиторий уже содержит `app/node_modules` после
`npm install` в `app/`).

```bash
cd D:\test\webos\aSergPlayer4

# 1. Каркас модуля (kind: plugin | engine | parser | parser-json | skin)
node modules/new.mjs plugin sp.plugin.mytool
#    → modules/sp.plugin.mytool/ с manifest.json, main.js и test.example.ts
#    Комментарии в шаблонах — RU+EN, каркас register(sp) готов к работе.

# 2. Отредактируйте manifest.json (name/description/strings) и main.js.

# 3. Проверка (манифест, entry, синтаксис JS, токены скина, match парсера)
node modules/validate.mjs modules/sp.plugin.mytool

# 4. Сборка zip (build.mjs валидирует сам; ошибка → архив не собирается)
node modules/build.mjs sp.plugin.mytool
#    → modules/dist/sp.plugin.mytool-1.0.0.zip

# 5. Установка: положите zip на любой HTTP-сервер (или отдайте с телефона)
#    ТВ: Модули → Установить модуль → URL архива.
#    Без ТВ: cd app && npm run dev → http://127.0.0.1:5173 → Модули →
#    Установить по URL → http://localhost:8000/sp.plugin.mytool-1.0.0.zip
```

Для парсера JSON-API сайта код не нужен: `node modules/new.mjs parser-json
sp.parser.mysite`, отредактируйте `config` под ответ сайта (см.
`modules/_templates/parser-json/README.md`) и установите сначала движок
`sp.engine.jsonapi` (`modules/dist/sp.engine.jsonapi-1.0.0.zip`).

## 10. Промпт для ИИ

Скопируйте этот текст в ИИ-ассистента вместе с доступом к репозиторию —
получится готовое задание на модуль:

```text
Напиши модуль для sergPlayer 4 (webOS TV-плеер, репозиторий aSergPlayer4).

Контракт API: app/src/modules/types.ts (ModuleManifest, SpApi, EngineRegistration,
ParserRegistration, MediaItem/ParserPage/LoadedPlaylist в app/src/data/models.ts).
Рабочие примеры: modules/parental (плагин), modules/page-engine + modules/jsonapi
(движки), modules/liftw + modules/rutor (парсеры с кодом),
modules/_templates/parser-json (декларативный JSON-API парсер без кода).
Шаблоны: modules/_templates/{plugin,engine,parser,parser-json,skin}.
Документация: docs/PLUGINS.md, docs/MODULES.md, docs/PARSERS.md, docs/TESTING.md.

Требования:
1. kind: <plugin|engine|parser|skin>, id: <латиница в нижнем регистре, напр. sp.plugin.mytool>,
   schema: 1, minApi: 1, version: 1.0.0. Для парсера: engine — id ДВИЖКА
   ('page' или 'jsonapi'), requires — id МОДУЛЯ движка ('sp.engine.page' /
   'sp.engine.jsonapi').
2. Код — один main.js на обычном JavaScript (без import/export, без eval и
   new Function), в конце: window.__spModuleRegister(register). Все обращения
   к приложению — только через объект sp (sp.http, sp.settings, sp.storage,
   sp.ui, sp.utils, sp.events, sp.t). Сеть к сторонним API — с identity: false.
3. Строки интерфейса — в manifest.strings (ru и en, одинаковые наборы ключей),
   в коде — sp.t(key, params) и sp.locale(); не используй navigator.language.
4. Id элементов каталога стабильны между перезапусками (история/избранное/кэш).
5. Настройки — через manifest.settings или sp.registerSettings; состояние —
   sp.settings/sp.storage. Зависимости — requires; хосты без CORS — proxyHosts
   + sp.http.fetchProxied.
6. Проверь: node modules/validate.mjs modules/<id>, затем node modules/build.mjs <id>.
   Тест: скопируй modules/_templates/plugin/test.example.ts в
   app/tests/unit/<id>.test.ts и запусти cd app && npx vitest run.
```

## 11. Тестирование без ТВ

Юнит-тесты модулей работают в jsdom: папка модуля zip-уется `fflate`,
ставится через `installModuleZip`, а код модуля исполняется тестовым хуком
`window.__spTestExec` (jsdom не умеет blob:-скрипты; хук ставит
`app/tests/setup.ts` и выполняет код через `new Function`). Рабочий паттерн —
`app/tests/unit/torrserve-module.test.ts`; готовый копируемый шаблон —
`modules/_templates/plugin/test.example.ts` (new.mjs подставляет ваш id).
Подробности и список заглушек — [docs/TESTING.md](TESTING.md).

```bash
cd app
npx vitest run tests/unit/<id>.test.ts   # один модуль
npx vitest run                           # весь набор
```

Проверка в браузере без ТВ: `npm run dev` → «Модули» → «Установить по URL» →
адрес zip на localhost (см. [docs/TESTING.md](TESTING.md)).

## 12. Таблица ошибок установки

| Сообщение | Причина | Что делать |
|---|---|---|
| `Архив не читается (нужен zip)` | файл не zip / повреждён | пересоберите `node modules/build.mjs <id>` |
| `В архиве нет manifest.json` | manifest не в корне архива | кладите `manifest.json` в корень папки модуля |
| `manifest.json не является JSON` | синтаксическая ошибка JSON | проверьте запятые/кавычки (validate.mjs подскажет) |
| `Неподдерживаемая схема манифеста (нужен schema: 1)` | `schema` ≠ 1 | поставьте `"schema": 1` |
| `Неизвестный вид модуля (kind)` | опечатка в `kind` | `engine` / `parser` / `plugin` / `skin` |
| `Некорректный id модуля…` | id не по regex | латиница в нижнем регистре, цифры, `._-`, 2–64 символа |
| `У модуля нет имени` / `У модуля нет версии` | пустые `name`/`version` | заполните оба поля |
| `Модуль требует более новую версию приложения` | `minApi` > версии API хоста | поставьте `minApi: 1` |
| `Для движка/плагина нужен entry-файл` | нет `entry` | укажите `"entry": "main.js"` |
| `Для парсера нужно указать engine` | нет `engine` | id движка: `'page'`, `'jsonapi'`, … |
| `requires должен быть списком id` | `requires` не массив строк | `"requires": ["sp.engine.page"]` |
| `Сначала установите <id>` | зависимость не установлена/выключена | установите и включите модуль-зависимость |
| `Файл <file> из entry отсутствует в архиве` | `entry` указывает на несуществующий файл | поправьте `entry` или добавьте файл |
| `Архив модуля слишком большой (лимит 5 МБ)` | zip > 5 МБ | уберите лишние файлы (ассеты — по URL) |
| `Архив модуля слишком большой после распаковки (лимит 25 МБ)` | zip-бомба / много данных | уменьшите содержимое |
| `Декларативному парсеру нужен config.match.hosts или config.match.schemes` | пустой `config.match` | заполните hosts/schemes |
| `Некорректный цвет в tokens.<key>` / `Нужен tokens.accent` | скин не прошёл `validateSkin` | цвета `#rgb/#rrggbb/rgba()/hsla()/transparent`; `accent` обязателен |
| `Id <id> занят встроенным модулем` | id совпал со встроенным | выберите свой id (не `m3u`, `xtream`, …) |
| `Модуль не вызвал __spModuleRegister` | нет handshake в конце main.js | добавьте вызов `window.__spModuleRegister(register)` |
| `Модуль не зарегистрировался за 10 с` | код завис/асинхронный handshake | регистрация должна быть синхронной |
| `Ошибка в коде модуля` / текст исключения | исключение при выполнении | смотрите консоль (`sp.log`), почините код |
| `Не удалось соединиться (проверьте адрес или CORS)` | URL архива недоступен | поднимите HTTP-сервер с CORS |
| `HTTP 404` / `HTTP …` | сервер не отдаёт файл | проверьте путь к zip |

## 13. Troubleshooting

- **Модуль установился, но помечен «ошибка».** Откройте «Модули → О модуле» —
  там текст последней ошибки активации. Полные детали — в консоли браузера/ТВ
  (`sp.log.info/debug/warn/error` пишутся с префиксом `[sp4:<id>]`).
- **Ошибки загрузчика (loader).** `Модуль не вызвал __spModuleRegister` — нет
  синхронного handshake; `Ошибка в коде модуля` — исключение при выполнении
  (текст исключения показывается целиком); `Модуль не зарегистрировался за 10 с`
  — регистрация асинхронная или код завис. Помните: код выполняется как
  классический скрипт, `import`/`export` запрещены.
- **Сайт не отдаёт CORS-заголовки.** `sp.http.fetchText` упадёт с сетевой
  ошибкой/CORS. Объявите хосты в `manifest.proxyHosts` и используйте
  `sp.http.fetchProxied(url)` — запрос пойдёт через локальный прокси
  webOS-сервиса (whitelist собирается из включённых модулей). Вне webOS прокси
  недоступен: для разработки в браузере поднимите свой CORS-релей или тестируйте
  с мок-fetch (см. `app/tests/unit/jsonapi-module.test.ts`).
- **Парсер не виден в источниках.** Проверьте: (1) движок установлен и включён
  (`requires`); (2) `engine` в манифесте — id движка (`'page'`/`'jsonapi'`),
  а не id модуля; (3) `config.match.hosts` совпадает с хостом URL (поддомены
  учитываются); (4) тип источника — «Auto» или явный тип движка.
- **Строки показываются ключами.** `sp.t` не нашёл ключ ни в `manifest.strings`,
  ни в ядре: проверьте наборы ключей ru/en и текущий язык (`sp.locale()`).
- **События не приходят.** Подписка оформлена после эмите (события не
  воспроизводятся); `source:added` приходит и при обновлении источника;
  ядерные события нельзя эмитить из модуля — используйте `emitLocal`.
- **Где смотреть логи приложения.** Настройки → «Подробный журнал» включает
  debug-вывод в консоль; на ТВ консоль доступна через DevTools/инспектор webOS,
  в браузере — обычные DevTools (F12).