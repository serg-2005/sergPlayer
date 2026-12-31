# API сторонних модулей sergPlayer (v1)

Справочник публичного контракта системы модулей `sergPlayer` (соответствует `app/src/modules/types.ts`, `MODULE_API_VERSION = 1`).

---

## 1. Формат пакета и установка

Модуль поставляется в виде **ZIP-архива** (до **5 МБ**, `MODULE_MAX_BYTES`), в корне которого находятся:
- `manifest.json` — описание, зависимости, настройки и переводы;
- `main.js` — классический JS-скрипт точки входа (без `import` / `export`);
- опционально: дополнительные файлы ресурсов (читаются через `sp.files.read(name)`) или бандл Node-движка (`nodeEngine.entry`).

**Ограничения идентификатора и версий:**
- `id`: строчные латинские буквы, цифры, `.`, `-`, `_`, длина 2–64 символа (`/^[a-z0-9][a-z0-9._-]{1,63}$/`).
- `schema`: `1`.
- `minApi`: `1`.

**Способы установки пользователем:**
- **Модули → С телефона (QR-код)** — загрузка `.zip` со смартфона/ПК в той же сети.
- **Модули → Установить по URL** — прямая ссылка на `.zip`.

Если у модуля указаны зависимости (`requires`), сначала необходимо установить их.

---

## 2. `manifest.json`

```json
{
  "schema": 1,
  "kind": "parser",
  "id": "com.example.myparser",
  "name": { "ru": "Мой источник", "en": "My Source" },
  "version": "1.0.0",
  "author": "you",
  "description": { "ru": "Описание модуля", "en": "Module description" },
  "minApi": 1,
  "entry": "main.js",
  "engine": "page",
  "requires": ["sp.engine.page"],
  "proxyHosts": ["example.com"],
  "autoSource": {
    "name": { "ru": "Мой источник", "en": "My Source" },
    "url": "https://example.com",
    "logo": "https://example.com/icon.png"
  },
  "settings": [
    { "key": "enabled", "label": { "ru": "Включить", "en": "Enabled" }, "type": "toggle", "default": true },
    { "key": "login", "label": { "ru": "Логин", "en": "Login" }, "type": "text", "section": { "ru": "Аккаунт", "en": "Account" } },
    { "key": "password", "label": { "ru": "Пароль", "en": "Password" }, "type": "password" },
    {
      "key": "quality",
      "label": { "ru": "Качество", "en": "Quality" },
      "type": "select",
      "default": "1080p",
      "options": [
        { "value": "720p", "label": "720p" },
        { "value": "1080p", "label": "1080p" }
      ]
    }
  ],
  "strings": {
    "ru": { "hello": "Привет, {name}" },
    "en": { "hello": "Hello, {name}" }
  }
}
```

### Все поля манифеста

| Поле | Тип | Обяз. | Описание |
|---|---|---|---|
| `schema` | `1` | да | Версия схемы манифеста |
| `kind` | `'engine' \| 'parser' \| 'plugin' \| 'skin'` | да | Тип модуля |
| `id` | `string` | да | Уникальный ID (`MODULE_ID_RE`) |
| `name` | `LocalizedText` | да | Строка или `{ ru, en }` |
| `version` | `string` | да | Версия (`semver`, напр. `"1.0.0"`) |
| `author` | `string` | нет | Автор |
| `description` | `LocalizedText` | нет | Короткое описание |
| `minApi` | `number` | да | Минимальная версия API хоста (`1`) |
| `entry` | `string` | для кода | Точка входа (`"main.js"`); декларативные парсеры/скины могут опускать |
| `engine` | `string` | парсеры | ID движка, под который написан парсер (напр. `"page"`) |
| `config` | `Record<string, unknown>` | нет | Произвольные декларативные данные (конфиг парсера, токены скина и т. п.) |
| `requires` | `string[]` | нет | Список ID модулей-зависимостей |
| `proxyHosts` | `string[]` | нет | Домены, разрешённые для запросов через локальный прокси фонового сервиса |
| `autoSource` | `{ name?, url, logo? }` | нет | Автоматически добавляет источник при первой активации модуля |
| `nodeEngine` | `{ entry: string }` | нет | Имя файла самодостаточного Node.js-движка внутри архива (до 5 МБ в распакованном виде, только разрешённые встроенные модули Node) |
| `settings` | `ModuleSettingDef[]` | нет | Настройки модуля (регистрируются установщиком автоматически, если код не вызвал `sp.registerSettings`) |
| `strings` | `{ ru?: Record<string, string>, en?: Record<string, string> }` | нет | Локальный словарь строк для `sp.t(key)` (приоритет выше словаря ядра) |

### Поля `ModuleSettingDef`

| Поле | Тип | Описание |
|---|---|---|
| `key` | `string` | Ключ настройки |
| `label` | `LocalizedText` | Отображаемое название |
| `type` | `'toggle' \| 'text' \| 'password' \| 'auth' \| 'select' \| 'action'` | Тип элемента управления |
| `default` | `boolean \| string \| number` | Значение по умолчанию |
| `options` | `{ value: string, label: LocalizedText }[]` | Варианты для `type: 'select'` |
| `onAction` | `() => void \| Promise<void>` | Обработчик для `type: 'action'` |
| `section` | `LocalizedText` | Подзаголовок группы внутри секции настроек |
| `readonly` | `boolean` | Только отображение (редактирование отключено) |
| `hidden` | `boolean` | Скрыто из UI настроек |

---

## 3. Точка входа и жизненный цикл

Файл `main.js` выполняется как классический скрипт и обязан передать функцию регистрации в `window.__spModuleRegister`. При отключении или удалении модуля вызывается `onUninstall()`.

```js
(function () {
  'use strict';

  function register(sp) {
    // регистрация расширений...
    return {
      onUninstall: function () {
        // очистка таймеров/подписок
      },
    };
  }

  if (window.__spModuleRegister) window.__spModuleRegister(register);
})();
```

---

## 4. Регистрации расширений (`sp.register*`)

Поле `moduleId` хост подставляет автоматически.

### 4.1. `sp.registerEngine(def)` — движок источников/каталогов
- `id`: `string`
- `name`: `LocalizedText`
- `kind`: `'playlist' | 'catalog' | 'epg' | 'api'`
- `matchSource?(source: { type, url }): boolean`
- `detect?(text, url): string | null`
- `parse(ctx: EngineParseContext): Promise<LoadedPlaylist>`
- `loadPage?(ctx: EnginePageContext): Promise<ParserPage>`
- `meta?`: `{ label?, icon?, badge?, description?, catalog?, sourceType?, validateUrl?(url) }`

### 4.2. `sp.registerParser(def)` — парсер каталога
- `id`: `string`
- `name`: `string`
- `engine`: `string` (ID движка, напр. `'page'`)
- `favoriteCategory?`: `'playlists' | 'parsers'` (по умолчанию `'parsers'`)
- `match?(url): boolean`
- `loadRoot?(ctx: EngineParseContext): Promise<LoadedPlaylist>`
- `loadPage?(ctx: EnginePageContext): Promise<ParserPage>`
- `loadItemInfo?(url): Promise<ParserItemInfo | null>` — ленивая подгрузка описания, постера и качества для карточки в фокусе: `{ description?, descriptionHtml?, logo?, quality? }`
- `personUrl?(slug, name?): string` — ссылка на фильмографию актёра/персоны
- `personPhotoUrl?(slug): string` — портрет персоны
- `config?`: `Record<string, unknown>`

**Объект страницы (`ParserPage`):**
```js
{
  url,
  title,
  items,            // MediaItem[]
  groups,           // string[]
  warnings,         // string[]
  fetchedAt,        // number (timestamp ms)
  nextPageUrl?,     // пагинация
  controls?,        // кнопки/фильтры
  description?,
  descriptionHtml?,
  forceList?,       // true — открывать страницу раздачи в линейном виде
}
```

**Элемент списка (`items[]`):**
```js
{
  id,
  name,
  url,
  kind: 'page' | 'movie' | 'live',
  group?, logo?, description?, descriptionHtml?,
  size?, seeds?, leeches?,
  standalone?, directPlay?, keepInList?, forceList?
}
```

**Поведение страницы раздачи в режимах каталога:**
- **«Плитка», один файл:** страница-прокладка остаётся на экране (`directPlay: false`); запуск по OK.
- **«Плитка», несколько файлов:** страница со списком файлов (`forceList: true`).
- **«Список», один файл:** описание уже видно в панели каталога; выбор строки сразу запускает воспроизведение.
- **«Список», несколько файлов:** как в «Плитке» со списком файлов.
- **`keepInList: true`:** использовать только если странице необходимо остаться в «Списке» (например, описание больше негде показать).
- `size` / `seeds` / `leeches` отображаются на плитке.

### 4.3. `sp.registerUrlHandler(def)` — перехват схем/URL
Перехватывает воспроизведение специальных ссылок (`magnet:`, `.torrent`, пользовательских протоколов).
- `id`: `string`
- `test(url): boolean`
- `open(url, ctx: { sourceId?, sourceName?, hasFallback? }): Promise<boolean>` — вернуть `true`, если обработчик взял воспроизведение на себя.

### 4.4. `sp.registerInfoProvider(def)` — статистика для оверлея буферизации и окна «Инфо»
- `id`: `string`
- `test(url): boolean`
- `intervalMs?`: `number` (по умолчанию `1500`)
- `getInfo(url, signal?): Promise<StreamInfo | null>`:
  ```js
  {
    title?: string,
    status?: string,
    progress?: number, // 0..1
    detail?: string,
    rows?: [{ label: string, value: string }], // структурированные строки в окне «Инфо»
  }
  ```

### 4.5. `sp.registerCardSearcher(def)` — поиск источников на карточке фильма
- `id`: `string`
- `name`: `LocalizedText`
- `role`: `'resource' | 'balancer' | 'searcher'`
- `resourceCode?`: `string` (для `role: 'resource'`, совпадает с кодом `sc` / `resources` каталога)
- `search(query: CardQuery, signal?): Promise<MediaItem[]>`

### 4.6. `sp.registerNetworkRelay(def)` — сетевой релей
- `id`: `string`
- `imagePriority?`: `number` (по умолчанию `10`, меньше — раньше в цепочке загрузки изображений)
- `match(url): boolean`
- `fetchText(url, options?: NetworkRelayFetchOptions): Promise<string>`
  - `options`: `{ headers?, method?: 'GET' | 'POST', body?, cookies?, timeoutMs?, signal? }`
- `proxyTemplate?(): string`
- `imageUrl?(url, attempt): string | null`
- `probeGateways?(timeoutMs?): Promise<{ enabled: boolean, items: { name, ok, ms, error? }[] }>`
- `probeEndpoints?(timeoutMs?): Promise<Record<string, { ok, ms, status?, error? }> | null>`
- `submitReport?(payload, timeoutMs?): Promise<{ ok: boolean, error? }>`

### 4.7. `sp.registerSettings(def)` — секция настроек
- `id`: `string`
- `title`: `LocalizedText`
- `settings`: `ModuleSettingDef[]`

### 4.8. `sp.registerMenu(def)` — пункт меню модуля
- `id`: `string`
- `title`: `LocalizedText`
- `icon?`: `string`
- `onActivate(): void`

### 4.9. `sp.registerGate(def)` — экран проверки при запуске
Блокирует вход в приложение до возврата `true` (например, родительский PIN).
- `id`: `string`
- `title`: `LocalizedText`
- `check(ctx: { reason: 'startup' | 'relaunch' }): boolean | Promise<boolean>`

---

## 5. Сервисы хоста (`sp.*`)

### Свойства
- `sp.moduleId: string` — ID текущего модуля.
- `sp.apiVersion: number` — текущая версия API (`1`).

### HTTP (`sp.http`)
- `sp.http.fetchText(url, options?)` — обычный запрос.
- `sp.http.fetchProxied(url, options?)` — запрос через локальный прокси фонового сервиса (только для доменов из `proxyHosts` или `allowProxyHosts`).
- `sp.http.allowProxyHosts?(hosts: string[])` — динамически добавить разрешённые хосты (например, адрес сервера из настроек).

### Настройки и хранилище
- `sp.settings.get<T>(key, fallback): T`
- `sp.settings.set(key, value): Promise<void>`
- `sp.settings.changed(key, cb): () => void` — подписка на изменение ключа (возвращает функцию отписки).
- `sp.storage.get<T>(key): Promise<T | null>` — приватное key-value хранилище модуля (IndexedDB).
- `sp.storage.set(key, value): Promise<void>`
- `sp.storage.remove(key): Promise<void>`

### Интерфейс (`sp.ui`)
- `sp.ui.toast(text, tone?: 'info' | 'success' | 'error', durationMs?: number)`
- `sp.ui.confirm(title, text, options?: { danger?, okLabel? }): Promise<boolean>`
- `sp.ui.select<T>(title, options: { value: T, label: string }[], current?: T): Promise<T | null>`
- `sp.ui.openLiveSelect?(title, options, text?): LiveSelectHandle` — диалог выбора с динамическим обновлением списка (`update`, `close`, `isClosed`, `onClose`).
- `sp.ui.openQrDialog?(options: QrDialogOptions): QrDialogHandle` — диалог с крупным кодом подтверждения, инструкцией, ссылкой и QR-кодом.
- `sp.ui.openItems?(title, items, options?: { sourceId? })` — открыть переданный список как обычную страницу портала.
- `sp.ui.input(title, placeholder?, options?: { language?: 'ru' | 'en', maxLength?, password? }): Promise<string | null>`

### Воспроизведение (`sp.playback`)
- `sp.playback.open(items, index?, sourceId?, sourceName?)` — запуск плеера.
- `sp.playback.preparing?(info: StreamInfo | null, options?: { onCancel? })` — карточка подготовки/буферизации до старта потока (`null` — скрыть).

### Фоновый сервис и файлы модуля
- `sp.service.start(): Promise<{ port: number, token: string, ips?: string[] } | null>` — запуск локального сервиса (на webOS).
- `sp.service.keepAlive(on: boolean)` — удержание сервиса активным, пока работает движок.
- `sp.service.launchApp?(appId, params?): Promise<boolean>` — запуск другого приложения webOS.
- `sp.service.wakeCompanionApp?({ appId, returnAppId?, port, path?, timeoutMs? }): Promise<{ ready, launched?, alreadyRunning? } | null>` — фоновый запуск companion-приложения с ожиданием health-пробы и возвратом.
- `sp.files.read(name): Promise<string | null>` — чтение файла из архива текущего модуля (текст).

### События (`sp.events`)
- `sp.events.on(event, cb): () => void` — подписка на события ядра:
  - `'modules:ready'` — `void`
  - `'source:added'` — `{ id, name, type }` (также при обновлении)
  - `'source:removed'` — `{ id }`
  - `'playback:start'` — `{ url, sourceId? }`
  - `'settings:changed'` — `void`
- `sp.events.emit(event, payload?)` — отправить пользовательское событие в общую шину (события ядра доступны только хосту).
- `sp.events.emitLocal(name, payload?)` — локальное событие модуля.
- `sp.events.onLocal(name, cb): () => void` — подписка на локальные события модуля.

### Интроспекция, утилиты и локализация
- `sp.sources.list(): { id, name, url, type }[]`
- `sp.modules?.list(): InstalledModuleSummary[]`
- `sp.modules?.installFromUrl(url): Promise<{ ok: true, id, version } | { ok: false, error }>`
- `sp.cardSearchers?.list(): { id, name, role, resourceCode? }[]`
- `sp.parsers.forEngine(engineId)` — список парсеров, подключённых к движку.
- `sp.config.proxyTemplate(): string`, `sp.config.timeoutSec(): number`
- `sp.utils`: `hashString`, `cleanLabel`, `resolveUrl`, `mediaKind`, `isMediaUrl`, `classifyLowQuality?`, `isForeignLatin?`, `normTitleKey?`
- `sp.log`: `debug`, `info`, `warn`, `error`
- `sp.t(key, params?)` — перевод с подстановкой `{name}` (сначала `manifest.strings`, затем словарь ядра).
- `sp.locale(): 'ru' | 'en'`

---

## 6. Минимальный пример

```js
(function () {
  'use strict';

  function register(sp) {
    sp.registerParser({
      id: 'com.example.demo',
      name: 'Demo Source',
      engine: 'page',
      match: function (url) {
        return /^https?:\/\/example\.com\//i.test(url);
      },
      loadRoot: async function (ctx) {
        return {
          url: ctx.url,
          title: 'Demo',
          items: [
            { id: '1', name: 'Sample stream', url: 'https://example.com/video.m3u8', kind: 'movie' },
          ],
          groups: [],
          warnings: [],
          fetchedAt: Date.now(),
        };
      },
      loadPage: async function (ctx) {
        var html = await sp.http.fetchProxied(ctx.url, { signal: ctx.signal });
        return {
          url: ctx.url,
          title: sp.utils.cleanLabel(ctx.titleHint || 'Demo'),
          items: [],
          groups: [],
          warnings: html ? [] : ['Empty page'],
          fetchedAt: Date.now(),
        };
      },
    });

    sp.registerUrlHandler({
      id: 'com.example.demo.handler',
      test: function (url) {
        return /^myproto:\/\//i.test(url);
      },
      open: async function (url, ctx) {
        sp.ui.toast(sp.t('hello', { name: url }), 'info');
        sp.playback.open([{ id: url, name: 'Demo', url: url.replace(/^myproto:/, 'https:'), kind: 'movie' }], 0, ctx.sourceId, ctx.sourceName);
        return true;
      },
    });

    return { onUninstall: function () {} };
  }

  if (window.__spModuleRegister) window.__spModuleRegister(register);
})();
```

---

## 7. Правила и рекомендации

1. Все пользовательские строки выносите в `manifest.strings` (с паритетом ключей `ru` и `en`) и читайте через `sp.t(...)`.
2. Не храните в коде чужие логины, пароли или токены — используйте `settings` модуля.
3. Соблюдайте поведение страниц раздачи для режимов «Плитка» / «Список» (`directPlay`, `forceList`, `keepInList`).
4. Используйте `sp.http.fetchProxied` только для доменов, заявленных в `proxyHosts` / `allowProxyHosts`.
5. Подключайте только источники, к которым имеете законный доступ; без обхода DRM, платных стен и защит от ботов.
6. Для тяжёлых фоновых задач и собственных HTTP-движков на webOS используйте `nodeEngine` с `sp.service.start()` и `sp.service.keepAlive(true)`.
