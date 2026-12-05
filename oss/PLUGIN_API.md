# API плагинов sergPlayer

Плагин — zip-архив с `manifest.json` и точкой входа (`main.js`).
Плагины ставятся пользователем: «Модули» → «Установить по URL» (или из файла).

## Manifest

```json
{
  "schema": 1,
  "kind": "parser",
  "id": "com.example.myparser",
  "name": "My Source",
  "version": "1.0.0",
  "author": "you",
  "description": { "ru": "…", "en": "…" },
  "minApi": 1,
  "engine": "page",
  "requires": ["sp.engine.page"],
  "proxyHosts": ["example.com"],
  "entry": "main.js",
  "autoSource": { "name": "My Source", "url": "https://example.com" },
  "settings": [
    { "key": "login", "label": { "ru": "Логин" }, "type": "text" },
    { "key": "password", "label": { "ru": "Пароль" }, "type": "password" }
  ]
}
```

- `kind`: `engine` | `parser` | `plugin` | `skin`.
- `engine: "page"` — страничный парсер (каталоги, поиск, темы).
- `proxyHosts` — домены, к которым плагину разрешено ходить через локальный прокси.
- `autoSource` — источник, который добавится автоматически при установке.
- `settings[].type`: `toggle` | `text` | `password` | `select` | `auth`.

## Точка входа

```js
function register(sp) {
  sp.registerParser({
    id: 'com.example.myparser',
    name: 'My Source',
    engine: 'page',
    match: (url) => /^https?:\/\/example\.com\//i.test(url),
    loadRoot: (ctx) => rootPage(sp, ctx),
    loadPage: (ctx) => page(sp, ctx),
    loadItemInfo: (url) => info(sp, url),
  });
  return { onUninstall() {} };
}
if (window.__spModuleRegister) window.__spModuleRegister(register);
```

Методы возвращают объект страницы:

```js
{
  url, title, items, groups, warnings, fetchedAt,
  nextPageUrl?, controls?, description?, descriptionHtml?
}
```

Элемент каталога (`items[]`):

```js
{
  id, name, url, kind: 'page' | 'movie' | 'live',
  group?, logo?, description?, descriptionHtml?,
  size?, seeds?, leeches?, standalone?, directPlay?, keepInList?
}
```

- `kind: 'page'` — переход на следующую страницу.
- `kind: 'movie'` — воспроизведение (`url` — http(s)/magnet/TorrServe-ссылка).
- `directPlay: false` + `keepInList: true` — страница-прокладка с описанием.
- `size`/`seeds`/`leeches` — показываются на плитке (↑ зелёные, ↓ красные).

## sp API (кратко)

- `sp.http.fetchProxied(url, options)` — запрос через локальный прокси.
- `sp.http.fetchText(url, options)` — обычный fetch.
- `sp.settings.get/set/changed` — настройки модуля.
- `sp.storage.get/set` — приватное хранилище.
- `sp.ui.openItems(title, items)` — показать список.
- `sp.ui.toast(text)` — уведомление.
- `sp.playback.open(items, index, sourceId, sourceName)` — запуск.
- `sp.utils.cleanLabel`, `sp.utils.mediaKind`, `sp.t`, `sp.locale`.

## Правила

1. Только источники, доступ к которым у вас законный.
2. Никакого обхода DRM, платных стен, капч и защит от ботов.
3. Не храните чужие логины/пароли в коде; используйте настройки модуля.
4. Не создавайте страниц с единственной кнопкой «Смотреть»: один файл — плеер
   сразу, несколько — список файлов.
