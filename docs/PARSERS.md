# Парсеры и движки в sergPlayer 4

Этот документ описывает, как устроены парсеры в версии 4: что встроено,
как подключить новый каталог и как ведут себя страницы каталогов.
Общий обзор модулей и полное API — [docs/PLUGINS.md](PLUGINS.md), формат
архивов — [docs/MODULES.md](MODULES.md).

## 1. Два уровня: движки и парсеры

- **Движок (`engine`)** — машинерия для класса источников: формат файла
  (M3U, Xtream, FXML/XML, JSON), API каталога или схема URL. Движок умеет
  `matchSource()`/`detect()` (кто берёт источник) и `parse()`/`loadPage()`
  (что с ним делать).
- **Парсер (`parser`)** — конкретный каталог/сайт, зарегистрированный на
  движке (`engine: 'page'`). Парсер сам решает, какие URL его
  (`match()`), и отдаёт корень каталога (`loadRoot`) и страницы
  (`loadPage`).

> **id модуля ≠ id движка.** `sp.engine.page` — id **модуля** page-движка;
> сам движок регистрируется с id **`'page'`**. Парсеры указывают
> `engine: 'page'`, а `requires: ['sp.engine.page']`. Аналогично
> `sp.engine.jsonapi` → движок `'jsonapi'` (декларативные JSON-API конфиги,
> см. §5.5 и [docs/MODULES.md §8](MODULES.md)).

### Встроенные движки (внутри приложения, отключаются в «Модули»)

| id | Формат | Примечания |
|---|---|---|
| `m3u` | M3U/M3U8 | EXTINF/EXTGRP, `url-tvg`, catchup, одиночные HLS-потоки |
| `xtream` | Xtream Codes | `player_api.php`, live + VOD, EPG из панели |
| `fxml` | FXML/XML-каталоги | ForkPlayer-каталоги, `catalog_options` |
| `json` | JSON-каталоги | массивы/категории, в т.ч. legacy-префикс счётчика байт |
| `xmltv` | EPG | только как гид передач, источником не является |

### Внешние модули (пользователь устанавливает сам)

| Модуль | id | Версия | Что делает |
|---|---|---|---|
| page-движок | `sp.engine.page` | 1.0.0 | машинерия каталогов сайтов (движок `'page'`); парсеры регистрируются на нём |
| JSON-API движок | `sp.engine.jsonapi` | 1.0.0 | исполняет декларативные конфиги JSON-API парсеров (движок `'jsonapi'`, без кода) |
| Lift | `sp.parser.liftw` | 1.0.2 | каталог `api.liftw.ws` (JSON API + HLS из embed) |
| rutor | `sp.parser.rutor` | 1.0.13 | HTML-каталог rutor.info (magnet → локальный движок `sp.torrent.local`; TorrServe опционален) |
| NNM-Club | `sp.parser.nnmclub` | 1.2.23 | трекер nnmclub.to: разделы, поиск, magnet-ссылки |
| Filmix | `sp.parser.filmix` | 1.3.9 | каталог Filmix через открытый app-API |
| Seasonvar | `sp.parser.seasonvar` | 1.0.1 | сериалы Seasonvar: сезоны и серии с прямыми потоками |
| Бесплатное ТВ | `sp.parser.freetv` | 1.2.4 | открытый M3U-плейлист Dimonovich/TV: группы каналов, HLS-потоки |
| Torrent (локально) | `sp.torrent.local` | 2.26.6 | самодостаточный torrent-движок внутри phone-сервиса |
| TorrServe | `sp.torrserve` | 1.0.0 | опциональный внешний движок TorrServer (перехват magnet, если локальный не установлен) |

### Источники при установке (`autoSource`)

Пять парсеров объявляют в манифесте `autoSource`: при установке, включении
или восстановлении из резервной копии инсталлятор создаёт источник с этим
URL, если источника с таким URL ещё нет (тип `auto`, имя — из манифеста;
отключение модуля источник не удаляет).

| Парсер | URL |
|---|---|
| NNM-Club | `https://nnmclub.to` |
| Filmix | `https://filmix.gg` |
| Seasonvar | `https://seasonvar.ru` |
| Бесплатное ТВ | `https://raw.githubusercontent.com/Dimonovich/TV/Dimonovich/FREE/TV` |
| Lift | `https://liftw.ws` |

У `sp.parser.rutor` поля `autoSource` **нет**: после установки добавьте
источник вручную — URL `https://rutor.info`, тип «Auto» (или `rutor://`).

## 2. Как ядро выбирает движок

1. Если URL источника совпал с `match()` какого-либо парсера
   (например `rutor://`, `https://rutor.info/`) — вызывается `loadRoot()`
   этого парсера. Парсеры без включённого движка игнорируются.
2. Иначе — движок по явному типу/`engine` источника или по `matchSource()`.
3. Для типа «Auto» страница скачивается и формат определяется
   `detect()` движков (M3U/XMLTV/FXML/JSON).
4. Затем вызывается `parse()` движка.

Страницы каталога открываются через `loadPage()`: ядро само обрабатывает
вложенные ссылки (`kind: 'page'`), «Показать ещё» (`nextPageUrl`),
сортировки и контролы верхней панели.

## 3. Модели страниц

`ParserPage` и `MediaItem` — общие для всех движков
(`app/src/data/models.ts`):

```ts
interface MediaItem {
  id: string;                  // стабильный id внутри источника
  name: string;
  url: string;                 // поток или внутренняя ссылка на страницу
  kind: 'live' | 'movie' | 'page' | 'item';
  group?: string;
  logo?: string;
  description?: string;
  descriptionHtml?: string;    // HTML, будет очищен DOMPurify
  headers?: Record<string, string>;
  size?: string;               // размер раздачи как в каталоге («3.85 ГБ»)
  seeds?: number;              // сиды/личи для карточки торрента
  leeches?: number;
  audioNames?: string[];       // подписи аудиодорожек HLS
  forceHlsjs?: boolean;        // меню качества/озвучки на ТВ
  directPlay?: boolean;        // false: не автозапускать страницу с 1 элементом
  keepInList?: boolean;        // оставить такую страницу и в режиме «Список»
  standalone?: boolean;        // играть выбранный элемент без очереди
}

interface ParserPage {
  url: string;
  title: string;
  items: MediaItem[];
  groups: string[];
  warnings: string[];
  fetchedAt: number;
  nextPageUrl?: string;        // кнопка «Показать ещё»
  sorts?: { value: string; label: string }[];  // серверная сортировка
  sort?: string;
  sortParam?: string;          // query-параметр сортировки (по умолчанию sort)
  controls?: PortalControl[];  // кнопки поиска/выбора сезона
  forceList?: boolean;         // страница раздачи рендерится только списком
}
```

## 4. FXML-каталоги (`catalog_options`)

Движок `fxml` поддерживает декларативные контролы без кода — сортировка,
поиск и сезоны в верхней панели каталога:
[docs/FXML_OPTIONS.md](FXML_OPTIONS.md).

## 5. Как добавить новый каталог

### 5.1. Декларативно (без кода) — если сайт отдаёт готовый список

Формат файла (M3U/JSON/FXML) определяется движком автоматически — модуль не
нужен, просто добавьте источник URL в приложении.

### 5.2. Парсер на page-движке (свой API/HTML)

1. Создайте каркас: `node modules/new.mjs parser sp.parser.mysite` (или
   вручную папку `modules/sp.parser.mysite/` с `manifest.json`: kind
   `parser`, **engine `page`** (id движка), **requires `['sp.engine.page']`**
   (id модуля) и `main.js`).
2. В `main.js` зарегистрируйте парсер (см. пример `modules/liftw/main.js`
   и `modules/rutor/main.js`):

```js
function register(sp) {
  sp.registerParser({
    id: 'sp.parser.mysite',
    name: 'My Site',
    engine: 'page',                 // id ДВИЖКА, не id модуля
    match: (url) => /mysite\.com|^mysite:\/\//.test(url),
    async loadRoot(ctx) { /* → LoadedPlaylist: разделы каталога */ },
    async loadPage(ctx) { /* → ParserPage: список/карточка/серии */ },
    async loadItemInfo(url) { /* → { description, descriptionHtml?, logo? } */ },
  });
}
if (typeof window !== 'undefined' && window.__spModuleRegister) {
  window.__spModuleRegister(register);
}
```

3. Проверьте и соберите: `node modules/validate.mjs modules/sp.parser.mysite`,
   `node modules/build.mjs sp.parser.mysite` → zip в `modules/dist/`.
   Установите сначала движок `sp.engine.page`, затем парсер — через телефон
   («Модули» на странице по QR) или «Модули → Установить по URL».
4. Источник: если в манифесте есть `autoSource`, он создастся сам при
   установке/включении модуля. Иначе «Источники → Добавить» → вставьте URL
   сайта, тип можно оставить «Auto» — парсер подхватит по `match()`
   (так устроен rutor: `autoSource` у него нет).

### 5.3. Ленивое описание карточки каталога (`loadItemInfo`)

В списке каталога у карточки обычно есть только строка мета-данных
(год/качество/рейтинги или дата/размер/пиры): полного описания в листинге
нет, а тянуть его для всех 40–100 карточек сразу слишком дорого.

Необязательный метод `loadItemInfo(itemUrl)` решает это: ядро вызывает его
**только для карточки, на которой задержался фокус** (`kind: 'page'`),
показывает возвращённые поля в панели описания и запоминает результат на
сессию.

```js
async loadItemInfo(itemUrl) {
  const id = /^mysite:\/\/title\/(\d+)/.exec(itemUrl)?.[1];
  if (!id) return null;
  const info = await sp.http.fetchText(`https://api.mysite.com/info/${id}`, {
    identity: false, timeoutMs: 20000, maxBytes: 2 * 1024 * 1024,
  });
  const data = JSON.parse(info);
  return {
    description: data.description,        // обычный текст
    // descriptionHtml: data.html,        // если нужен HTML (будет очищен)
    logo: data.poster,                    // опционально: постер/обложка
  };
}
```

Правила:

- `itemUrl` — это `url` элемента списка (например `mysite://title/42`),
  а не страница сайта; парсите id сами.
- Верните `null`, если деталей нет — панель останется на `item.description`.
- Ядро вызывает метод с задержкой ~250 мс после остановки фокуса и кэширует
  ответ по URL: при листании не бывает «веера» параллельных запросов.
- `AbortSignal` не передаётся — сделайте метод **одним дешёвым запросом**;
  тяжёлые страницы обрезайте до ~1–2 тыс. символов (см. `modules/rutor/main.js`,
  `detailsText()`), JSON-API — как в `modules/liftw/main.js`.
- `descriptionHtml` проходит через очистку, как и остальной HTML описаний.

Примеры: `modules/liftw/main.js` (JSON `/info`), `modules/rutor/main.js`
(HTML-страница раздачи + извлечение секции «О фильме»).

### 5.4. Страница раздачи: прокладка и список файлов

Для каталогов с раздачами строка каталога должна быть `kind: 'page'` на
страницу раздачи, а не сразу play-ссылкой. Дальше страница решает сама:

| Режим каталога | Один файл | Несколько файлов |
|---|---|---|
| Плитка | прокладка: постер, описание, «Смотреть» по OK | список файлов |
| Список | сразу воспроизведение, без лишнего экрана | список файлов |

Разметка страницы:

```js
async loadPage(ctx) {
  const files = await torrentFiles(ctx.url);        // .torrent или API
  if (files.length > 1) {
    return {
      url: ctx.url, title, forceList: true,         // страница только списком
      items: files.map((file, i) => ({
        id: `mysite:${id}:file:${i}`,
        name: file.name,
        url: file.playUrl,                          // с index для локального движка (формат совместим с TorrServe)
        kind: 'movie',
        standalone: true,
        logo,                                       // постер на каждом файле
        descriptionHtml,                            // синопсис в панели
      })),
    };
  }
  return {
    url: ctx.url, title, forceList: true,
    items: [{
      id: `mysite:${id}:play`,
      name: 'Смотреть',
      url: magnetOrPlayUrl,
      kind: 'movie',
      standalone: true,
      directPlay: false,                            // плитка: остаться на странице
      keepInList: files.length ? undefined : true,  // файлов нет: остаться и в списке
      logo,
      descriptionHtml,
    }],
  };
}
```

Ядро автоматически открывает страницу с единственным playable-элементом.
`directPlay: false` это отменяет только в «Плитке»; в «Списке» видео всё
равно стартует сразу, потому что описание уже видели в панели каталога.
Если число файлов неизвестно, ведите себя как с одиночным файлом: плитка
останется прокладкой, список запустит видео, а движок сам покажет список
файлов. `keepInList: true` — редкий резервный режим для страницы, которая
обязана остаться в «Списке»; для раздач его обычно не ставьте.
`forceList: true` убирает переключатель «Плитка» на самой странице раздачи.

Полный пример — `modules/rutor/main.js` (`loadTorrentPage`) и
`modules/nnmclub/main.js` (`topicPage`).

### 5.5. JSON-API парсер без кода (движок `jsonapi`)

Если сайт отдаёт JSON-API, код не нужен: `node modules/new.mjs parser-json
sp.parser.mysite` создаёт манифест с `config` (пути к элементам/полям,
пагинация, группы), который исполняет движок `sp.engine.jsonapi`
(id движка `'jsonapi'`). Формат конфига, пример ответа и правила —
[docs/MODULES.md §8](MODULES.md) и `modules/_templates/parser-json/README.md`.

## 6. Правила, которые стоит повторить

- **Никакого `eval`** ни в ядре, ни в модулях. JSON из embed-страниц
  извлекайте сканером и `JSON.parse`, а не выполнением чужого JS.
- **Только публичные запросы**: не обходите DRM, капчу и авторизации.
- **`identity: false` для чужих API** — MAC/User-Agent устройства не должны
  попадать в запросы к сторонним сервисам.
- **Контекст плейлиста**: `loadPage(ctx)` может получить `ctx.source.provider`
  (MAC/UA/ID/прокси этого плейлиста) — только если вызывающий код передал
  источник. Проверяйте `ctx.source` и при его отсутствии используйте
  глобальные настройки.
- **Стабильные id** (`mysite:94190`, `mysite:94190:s1:e2`) — история,
  избранное и кэш не должны путаться между перезапусками.
- **Сортировка только серверная**: передавайте `sort` в API и возвращайте
  `sorts`/`sort`; `nextPageUrl` обязан сохранять сортировку.
- **Таймаут и лимит размера**: `sp.http.fetchText(url, { timeoutMs,
  maxBytes })`.
- **Понятные ошибки**: пользователь должен увидеть «нет потока», «сервер не
  ответил», а не `undefined`.
- Если сайт не отдаёт CORS-заголовки — укажите его хосты в `proxyHosts`
  манифеста и используйте `sp.http.fetchProxied()` (поддерживаемые options и
  JSON-конверт `cookies` — PLUGINS.md §4, 7).

## 7. Проверка без телевизора

Модульные тесты ставят zip модуля и гоняют сценарии с mock `fetch`:

```bash
cd app
npx vitest run tests/unit/liftw.test.ts
npx playwright test tests/e2e/liftw.spec.ts
```

Образцы: `app/tests/unit/rutor.test.ts`, `app/tests/e2e/rutor.spec.ts`,
`app/tests/unit/jsonapi-module.test.ts` (декларативные конфиги). Копируемый
шаблон теста автора и сценарий dev-сервера — [docs/TESTING.md](TESTING.md).
