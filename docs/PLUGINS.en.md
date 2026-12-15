# sergPlayer 4 — module guide (plugins, engines, parsers, skins)

sergPlayer 4 is a legal playlist player for webOS. Everything beyond plain
playlists (TorrServe, site catalogs, PIN login, etc.) lives in **modules** the
user installs themselves — from a phone or from the app. A module is a zip
archive with a `manifest.json`.

> **New here?** Start with [§9 "5-minute quick start"](#9-5-minute-quick-start):
> `node modules/new.mjs` → `validate.mjs` → `build.mjs` → install.
> Русская версия: [PLUGINS.md](PLUGINS.md). Testing without a TV:
> [§11](#11-testing-without-a-tv) and [docs/TESTING.md](TESTING.md).

> **Module id ≠ engine id.** An engine module has a manifest id
> (`sp.engine.page`, `sp.engine.jsonapi`) and a **separate engine id** it
> registers (`'page'`, `'jsonapi'`). Parsers declare `engine: 'page'` /
> `engine: 'jsonapi'` (the engine id), while `requires: ['sp.engine.page']`
> lists the **module** id. Built-in engines work the same way: ids `m3u`,
> `xtream`, `fxml`, `json`, `xmltv`.

## 1. Module kinds

| kind | Purpose | Code? | Example |
|---|---|---|---|
| `engine` | **Parser engine** — machinery for a class of sources (playlist format, site API, catalog) | yes (`entry`) | `sp.engine.page` (engine `'page'`), `sp.engine.jsonapi` (engine `'jsonapi'`), torrserve |
| `parser` | **Parser** — a concrete catalog/site on top of an engine | optional | rutor, nnmclub, filmix, seasonvar, freetv, liftw on engine `'page'`; declarative configs on `'jsonapi'` |
| `plugin` | **Plugin** — features: settings, menu items, URL handlers, gates, player overlays | yes (`entry`) | torrserve client, parental (PIN), eim |
| `skin` | **Skin** — appearance (data only, no code) | no | user themes |

## 2. Archive layout

```
my-module.zip
├── manifest.json     ← required, at the root
└── main.js           ← entry for engine/plugin/code parser
```

Archive limit — **5 MB**, unpacked — **25 MB**. Build:
`node modules/build.mjs <id>` (takes `modules/<id>/`, **validates it** and
writes the zip to `modules/dist/`). Check without building:
`node modules/validate.mjs <dir|zip>`. Service folders and files (`src/`,
`*.backpressure`) never reach the zip: the builder skips them, so
`sp.torrent.local-2.26.6.zip` contains exactly `engine.js`, `main.js` and
`manifest.json`.

### manifest.json

```json
{
  "schema": 1,
  "kind": "plugin",
  "id": "com.example.myplugin",
  "name": { "ru": "Мой плагин", "en": "My plugin" },
  "version": "1.0.0",
  "author": "me",
  "description": "What the plugin does",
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

| Field | Required | Description |
|---|---|---|
| `schema` | yes | always `1` |
| `kind` | yes | `engine` / `parser` / `plugin` / `skin` |
| `id` | yes | `^[a-z0-9][a-z0-9._-]{1,63}$` (lowercase latin) |
| `name` | yes | string or `{ ru, en }` |
| `version` | yes | string, e.g. `1.0.0` |
| `entry` | engine/plugin | code file name inside the archive |
| `engine` | parser | **engine id** (`'page'`, `'jsonapi'`, …), not the module id |
| `config` | parser/skin | declarative payload (see below) |
| `minApi` | no | minimum host API version (currently `1`; higher — install error) |
| `requires` | no | dependency module ids; **checked at install time**: missing dependency → "Install `<id>` first" |
| `proxyHosts` | no | hosts the module fetches through the local TV proxy (otherwise `sp.http.fetchProxied` does not work) |
| `nodeEngine` | no | `{ entry: "engine.js" }` — a self-contained Node engine for the module, executed inside the phone service (see below); the `entry` file must be in the archive |
| `autoSource` | no | `{ name?, url }` — on module activation (install, enable, restore) create a source with this URL unless a source with the same URL already exists; type `auto`, `name` is a string or `{ru,en}` (module name by default); disabling the module does not remove the source |
| `settings` | no | setting definitions (`{key, label, type, default?, options?, section?, hidden?, readonly?}`); `type` is `toggle`, `text`, `password`, `auth` or `select`; `hidden` removes the row from the list, `readonly` shows the value without an editor; the installer **registers a section automatically** titled with the module name, unless the code registered its own with the same id |
| `strings` | no | module strings `{ ru?: {...}, en?: {...} }` for `sp.t(key)`; keep the ru/en key sets in parity |

`autoSource` is a one-shot source creation, not a declaration that the module
owns the URL: the host compares trimmed URLs and does not duplicate an existing
source. The created source has type `auto`, so a parser `match()` (or an engine
`matchSource()`) picks it up.

### Module code

One plain JavaScript file (not an ES module: no `import`/`export`): the host
runs it as a classic `<script>` from a blob URL (works on webOS from `file://`,
no `eval`). The synchronous call at the end is mandatory:

```js
function register(sp) {
  // ... registrations, see section 4
  return { onUninstall() { /* optional cleanup */ } };
}
if (typeof window !== 'undefined' && window.__spModuleRegister) {
  window.__spModuleRegister(register);
}
```

Code rules: no `eval`/`new Function`; network only via `sp.http`; state via
`sp.settings`/`sp.storage` (otherwise it is lost between restarts). A module
crash never takes the app down: the module is marked broken and disabled.

### Module Node engine (`nodeEngine`)

For modules that need real Node (TCP/DHT, stream processing, etc. — e.g.
`sp.torrent.local`), the app's phone service (`com.serg4.player.phone`)
provides a **generic Node host**. The built code has no module code at all:
the engine arrives inside the module's zip and is uploaded into the service at
runtime (archives in the ipk's `modules/` folder are installed on the first
launch).

- **Manifest**: `"nodeEngine": { "entry": "engine.js" }` — the file must be in
  the archive; the installer and `modules/validate.mjs` check it like `entry`.
- **Bundle**: the entry must be **one self-contained CommonJS file** (npm
  dependencies bundled in). `modules/build.mjs` does this automatically: put
  the source in `src/engine.js`, esbuild
  (`bundle:true, platform:'node', target:'node8', format:'cjs'`) writes the
  bundle to `engine.js` in the module root, which goes into the zip.
- **Runtime**: the service compiles the file with
  `new Function('require', '__spNode', 'module', 'exports', code)` and calls
  it with a whitelist `require` of **Node builtins only** (http, https, net,
  dgram, dns, tls, crypto, events, stream, buffer, os, path, url, util, zlib,
  querystring, string_decoder, timers, fs, tty, constants) and
  `__spNode = {storage:{get,set}, log(msg), stop()}`. The engine returns
  `handler(req, res)` or `{handler, stop}`.
- **HTTP surface**: the module registers a mount path (e.g. `/torrent`) at
  upload time and receives all requests under it as raw `req/res`; a handler
  exception never crashes the service (→ 500).
- **Module API**: `sp.service.start()` → `{port, token} | null` (starts the
  service; `null` — not webOS or unavailable), `sp.service.keepAlive(on)`
  (Luna keepalive every 5 minutes while the engine runs),
  `sp.files.read(name)` (own archive file, base64 → utf8). Engine upload:
  `POST /api/node-module` + `POST /api/node-engine-start` on
  `http://127.0.0.1:<port>?room=<token>`; repeat on every
  `sp.service.start()` — idempotent.
- **Limits**: module id `^[a-z0-9][a-z0-9._-]{1,63}$`, entry ≤ 80 chars,
  ≤ 20 files, ≤ 5 MB decoded total, all values base64. The control routes
  (`/api/node-module`, `/api/node-engine-start`, `/api/node-engine-stop`)
  and mount requests accept only local (TV-side) requests and require
  `?room`. One active engine at a time; a new start stops the previous one
  (calling its `stop`).
- **Trust**: the engine runs with the same privileges as module code in the
  webview (no root; builtin whitelist; no arbitrary npm packages). As with any
  module, only install what you trust.

## 3. Declarative modules (no code)

### URL parser (kind=parser, no entry)

```json
{
  "schema": 1, "kind": "parser", "id": "sp.parser.example",
  "name": "Example", "version": "1.0.0", "engine": "page", "minApi": 1,
  "requires": ["sp.engine.page"],
  "config": { "match": { "hosts": ["example.com"], "schemes": ["example"] } }
}
```

The host registers the parser with a `match()` built from these hosts/schemes;
the rest (`loadRoot`/`loadPage`) must come from the engine or from `entry` code.

### JSON API parser without code (the `jsonapi` engine)

For JSON API sites no code is needed at all: the `sp.engine.jsonapi` module
(engine `'jsonapi'`) **executes the parser's configuration** — item/field paths,
pagination, groups. Ready template: `modules/_templates/parser-json/`; config
format and a sample response — [docs/MODULES.md §8](MODULES.md).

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

### Skin (kind=skin)

`config` is a SkinDefinition (like `docs/examples/skin-example.json`):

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

Skins pass the same sanitisation as the settings import (`validateSkin` —
rejection reasons are shown at install time); the id must not collide with
built-ins. Details — [docs/SKINS.md](SKINS.md).

## 4. Host API (`sp`)

The module receives a frozen `sp` object. Every registration is tagged with the
module id: disabling/uninstalling removes exactly what the module added.

### Registrations

```js
sp.registerEngine({
  id: 'myengine',                 // unique ENGINE id (not the module id!)
  name: { ru: 'Мой движок', en: 'My engine' },  // string or {ru,en}
  kind: 'api',                    // 'playlist' | 'catalog' | 'epg' | 'api'
  matchSource({ type, url }) { return type === 'mytype'; },  // or detect()
  detect(text, url) { return /^#MYFORMAT/.test(text) ? 'myformat' : null; },
  async parse(ctx) { /* → LoadedPlaylist */ },
  async loadPage(ctx) { /* → ParserPage, for catalogs */ },
  meta: { label: 'My', catalog: true, sourceType: 'mytype',
          description: { ru: '…', en: '…' },
          validateUrl(url) { return null; /* or an error text */ } },
});

sp.registerParser({
  id: 'mysite', engine: 'page', name: 'My Site',   // engine — the ENGINE id
  match(url) { return url.includes('mysite.com'); },
  async loadRoot(ctx) { /* → LoadedPlaylist */ },
  async loadPage(ctx) { /* → ParserPage */ },
  async loadItemInfo(url) { /* → { description?, descriptionHtml?, logo? } */ },
  config: {},
});

`loadItemInfo(url)` is an optional lazy detail call for a catalog card: the
host invokes it only for the focused list item (`kind: 'page'`) after ~250 ms,
renders `description` / `descriptionHtml` / `logo` in the description panel and
caches the answer for the session. `url` is the ITEM url (e.g.
`mysite://title/42`), not the site page. Keep it to one cheap request (no
abort signal is passed) and clip long text to ~1–2k characters. Without it the
panel falls back to `item.description` (the meta line). See
[docs/PARSERS.md §5.3](PARSERS.md#53-ленивое-описание-карточки-каталога-loaditeminfo)
(Russian).

sp.registerUrlHandler({          // intercept playback (magnet:, my:// …)
  id: 'magnet', test(url) { return url.startsWith('magnet:'); },
  async open(url, ctx) { /* start your own playback */ return true; },
});

sp.registerInfoProvider({        // player buffering overlay
  id: 'stats', test(url) { return url.includes('/stream/'); },
  async getInfo(url, signal) { return { title, status, progress: 0.5, detail }; },
  intervalMs: 1200,
});

sp.registerGate({                // block the app at startup (PIN)
  id: 'parental', title: { ru: 'Защита программы', en: 'Protection' },
  async check({ reason }) { /* true = let the user in */ },
});

sp.registerMenu({ id: 'action', title: 'My item', icon: 'key', onActivate() {} });
sp.registerSettings({ id: 'mysect', title: 'My module', settings: [
  { key: 'enabled', label: 'Enable', type: 'toggle', default: true },
  { key: 'host', label: 'Address', type: 'text', default: '192.168.1.2:8090' },
  { key: 'quality', label: 'Quality', type: 'select', default: 'auto',
    options: [ { value: 'auto', label: 'Auto' }, { value: '1080', label: '1080p' } ] },
]});
```

`type: 'password'` masks the input. `type: 'auth'` is one authorization row:
it edits the definitions with keys `login` and `password` in the same section
(usually `hidden: true`). `hidden: true` removes the row from the list;
`readonly: true` only displays the value.

Engine `name`, `meta.label`/`meta.description` and gate/menu/settings `title`
accept `LocalizedText` (a string or `{ru, en}`); the UI picks the language via
the single `localizeText` helper (`app/src/core/i18n.ts`).

### Engine and parser contexts

```ts
EngineParseContext {
  sourceId: string;
  url: string;
  type: SourceType;              // 'm3u' | 'xtream' | 'fxml' | 'json' | 'xmltv' | 'torrserve' | 'auto'
  source?: SourceConfig;         // the saved source (Xtream username/password etc.)
  options: { text?, includeVod?, headers?, timeoutMs?, maxBytes?, signal?, identity? };
}
EnginePageContext { sourceId, url, titleHint?, signal?, text?, source? }
```

`source` in `EnginePageContext` is optional: the host forwards it only when the
caller supplied a source (the `source` option of `loadPortalPage`). Current
catalog and search screen calls do not pass a source, so `ctx.source` may be
`undefined`; check for it and fall back to the global settings.

`LoadedPlaylist` / `ParserPage` / `MediaItem` are the same models the built-in
engines use (see `app/src/data/models.ts`):

- `MediaItem.kind: 'live' | 'movie' | 'page' | 'item'`; `kind:'page'` opens a
  nested page via `loadPage`; `nextPageUrl` powers "Show more";
  `sorts/sort/sortParam` — server-side sorting; `controls` — search/season
  buttons in the catalog header; `audioNames`/`forceHlsjs` — HLS quality and
  audio tracks; `size`/`seeds`/`leeches` — release size and seed/leech counts
  on the release card.
- Release pages: `forceList: true` on `ParserPage` keeps the page in list form
  in both catalog views; `MediaItem.directPlay: false` stops a one-item page
  from auto-playing in the tile view (the list view still plays it at once);
  `keepInList: true` is a rare fallback that keeps such a page in the list view
  too (usually unnecessary: with an unknown file count the list plays and the
  engine shows the files); `standalone: true` plays the chosen file without a
  queue. See [docs/PARSERS.md §5.4](PARSERS.md) for code parsers and
  [docs/FXML_OPTIONS.md](FXML_OPTIONS.md) for FXML/JSON playlists.

### Data and tools

```js
sp.settings.get('host', '127.0.0.1:8090');   // own settings (KV, survive restarts)
await sp.settings.set('host', '192.168.1.9'); // persist; then changed() fires
const off = sp.settings.changed('host', (v) => { ... });  // returns unsubscribe
off();

await sp.storage.set('cache', obj);           // arbitrary KV (IndexedDB)
const obj = await sp.storage.get('cache');

await sp.http.fetchText(url, { identity: false, timeoutMs: 20000, maxBytes: 8*1024*1024 });
await sp.http.fetchProxied(url);              // local TV proxy (needs proxyHosts)
// The HTTP endpoint actually supports: headers, method ('GET'|'POST'), body
// (POST, ≤65536 chars), cookies; the Luna fallback sends only the URL and returns text.
// timeoutMs/maxBytes/identity/signal/source are ignored: the proxy itself uses ~20 s and 8 MB.
// Without cookies the proxy returns the body as text. cookies: true is not a cookie jar;
// it returns a JSON envelope { ok, status, location, contentType, setCookie, bodyBase64 }:
// decode the body from bodyBase64 and send Cookie back as a request header.

sp.utils.hashString / cleanLabel / resolveUrl / mediaKind / isMediaUrl;
sp.config.proxyTemplate();  sp.config.timeoutSec();
sp.sources.list();          // [{id, name, url, type}] — for host auto-detection
sp.parsers.forEngine('page');                 // this engine's parsers (by ENGINE id)

sp.ui.toast('Done', 'success', 4000);  // durationMs is optional (default 3200 ms)
await sp.ui.confirm('Delete?', 'This cannot be undone', { danger: true });
await sp.ui.select('Pick a file', [{value:'1', label:'video.mp4'}], '1');
await sp.ui.input('Enter PIN', '', { password: true, maxLength: 8 });
// A file/episode list as a normal catalog page, not a modal:
sp.ui.openItems('Torrent files', files.map((f) => ({ name: f.name, url: f.url })));

sp.playback.open(items, index, sourceId, sourceName);   // play a list
sp.log.info('hello');
```

### Localization: `sp.t`, `sp.locale`, `manifest.strings`

Module strings live in `manifest.json → strings` (ru/en). `sp.t(key, params)`
looks up the module strings in the current language first, then the other
module language, then the core dictionaries, then returns the key itself.
`{name}` params are interpolated automatically. `sp.locale()` returns the
current app language (`'ru' | 'en'`, from settings — not `navigator.language`).

```js
sp.t('hello', { name: 'World' });  // manifest.strings.en.hello = 'Hello, {name}!'
sp.locale();                       // 'ru' | 'en'
sp.t('nav.settings');              // core keys work too
```

### Events

```js
const off = sp.events.on('source:added', ({ id, name, type }) => { ... });
off(); // unsubscribe
```

| Event | Emitted when | Payload |
|---|---|---|
| `modules:ready` | all modules are up at boot | — |
| `source:added` | a source is added **or updated** (upsert) | `{ id, name, type }` |
| `source:removed` | a source is removed | `{ id }` |
| `playback:start` | the player opens a stream (open/channel zap) | `{ url, sourceId? }` |
| `settings:changed` | app settings were saved | — |

Core events are emitted by the **host only**: `sp.events.emit('source:added', …)`
from a module is ignored with a console warning. For your own events:

```js
sp.events.emit('my-custom-event', payload);      // arbitrary name on the shared bus
sp.events.emitLocal('ping', payload);            // module-scoped (moduleId namespace)
const off = sp.events.onLocal('ping', (p) => {}); // subscribe to your own event
```

## 5. Engines and parsers — how it works

- The core picks an engine: (1) a parser claiming the URL (`parserForUrl`),
  (2) the source's explicit type/`engine`, (3) `matchSource`, (4) for `auto` —
  the payload is downloaded and sniffed via `detect()`. Then `parse()`/`loadRoot()` runs.
- Catalog pages: the engine's or parser's `loadPage()`; nested links and
  "Show more" are handled by the core itself.
- Parsers of the `'page'`/`'jsonapi'` engines enable/disable together with the
  engine (the core ignores parsers whose engine is not registered).
- `requires` is checked at install, enable and backup-restore time: a missing
  dependency → "Install `<id>` first".
- URL handlers (`registerUrlHandler`) run before normal playback of any address
  — that is how the TorrServe plugin intercepts `magnet:`/`torrent:` links.

## 6. Installation and management

1. **From a phone**: "Sources → From phone" (QR) → the phone page's
   **"Установить файл"** (install file) field on the Playlists tab. The type
   is detected from the content: playlist (text or a zip containing one),
   module/skin (zip with `manifest.json`), bundle (module + playlist in one
   zip), backup (`backup.json`). An `.ipk` is not installed from this page:
   it goes through LG Content Store / `ares-install`. Modules can also be
   installed one zip at a time on the **Modules** tab.
2. **From the app**: Settings → "Modules" category → "Install module" → archive URL.
3. Enable/disable/delete — there or from the phone. Built-in engines
   (M3U, Xtream, FXML/XML, JSON, XMLTV) can be disabled but not deleted.
4. Modules and their settings are part of the backup archive ("Transfer" in
   settings).
5. **The ipk** carries `modules/` and the `<meta name="sp-full">` marker; on
   the first launch the app installs those archives through the normal
   installer (dependencies first) and remembers the pass in `localStorage`
   (`asp4.embedded.done`).

## 7. Rules for "store" apps

The distributed ipk carries every built module and installs them on the first
launch through the same installer; the user can still disable or remove them.
New modules are installed from the phone or by URL. If you write a module that
deals with content or
services requiring caution (torrents, bypasses), it remains the responsibility
of the user who installed it. Do not bypass DRM, captchas or authorization; do
not use `eval`; set `identity: false` for third-party requests so the device
MAC/User-Agent never leaks.

Engine page context (`loadPage(ctx)`) may carry `ctx.source` with a `provider`
block (`proxyTemplate`, `deviceMac`, `deviceId`, `userAgent`, `sendIdentity`):
the host forwards it only when the caller supplied a source. Catalog and search
screen calls currently do not, so check `ctx.source` and fall back to the global
settings when it is absent. `sp.http.*` uses the global settings unless the
module passes its own context.

## 8. Examples

Working modules in the repository: `modules/torrserve/` (engine + magnet
handler + buffering overlay + settings), `modules/page-engine/`,
`modules/jsonapi/` (engine for declarative JSON API configs),
`modules/torrent-local/` (local torrent engine), `modules/liftw/`,
`modules/rutor/`, `modules/nnmclub/`, `modules/filmix/`, `modules/seasonvar/`,
`modules/freetv/` (catalog parsers), `modules/parental/` (PIN gate),
`modules/eim/` (TV input registration). Module tests:
`app/tests/unit/*-module.test.ts`, `module-events/strings/jsonapi/installer-extras/modules-cli`
(zip install → registrations → scenarios).

Archive format and build: [docs/MODULES.md](MODULES.md).
Catalog/page formats: [docs/PARSERS.md](PARSERS.md).
Skins: [docs/SKINS.md](SKINS.md). Testing: [docs/TESTING.md](TESTING.md).

## 9. 5-minute quick start

Only Node.js is needed (the repository already has `app/node_modules` after
`npm install` inside `app/`).

```bash
cd D:\test\webos\aSergPlayer4

# 1. Scaffold a module (kind: plugin | engine | parser | parser-json | skin)
node modules/new.mjs plugin sp.plugin.mytool
#    → modules/sp.plugin.mytool/ with manifest.json, main.js and test.example.ts
#    Template comments are RU+EN; the register(sp) skeleton is ready to run.

# 2. Edit manifest.json (name/description/strings) and main.js.

# 3. Validate (manifest, entry, JS syntax, skin tokens, parser match)
node modules/validate.mjs modules/sp.plugin.mytool

# 4. Build the zip (build.mjs validates itself; an error → no archive)
node modules/build.mjs sp.plugin.mytool
#    → modules/dist/sp.plugin.mytool-1.0.0.zip

# 5. Install: put the zip on any HTTP server (or serve it from the phone)
#    TV: Modules → Install module → archive URL.
#    Without a TV: cd app && npm run dev → http://127.0.0.1:5173 → Modules →
#    Install from URL → http://localhost:8000/sp.plugin.mytool-1.0.0.zip
```

For a JSON API site parser no code is needed: `node modules/new.mjs parser-json
sp.parser.mysite`, edit `config` to match the site's response (see
`modules/_templates/parser-json/README.md`) and install the
`sp.engine.jsonapi` engine first (`modules/dist/sp.engine.jsonapi-1.0.0.zip`).

## 10. Prompt for an AI assistant

Copy this text into an AI assistant with repository access — it is a complete
module assignment:

```text
Write a module for sergPlayer 4 (webOS TV player, repository aSergPlayer4).

API contract: app/src/modules/types.ts (ModuleManifest, SpApi, EngineRegistration,
ParserRegistration; MediaItem/ParserPage/LoadedPlaylist in app/src/data/models.ts).
Working examples: modules/parental (plugin), modules/page-engine + modules/jsonapi
(engines), modules/liftw + modules/rutor (code parsers),
modules/_templates/parser-json (declarative JSON API parser, no code).
Templates: modules/_templates/{plugin,engine,parser,parser-json,skin}.
Docs: docs/PLUGINS.en.md, docs/MODULES.md, docs/PARSERS.md, docs/TESTING.md.

Requirements:
1. kind: <plugin|engine|parser|skin>, id: <lowercase latin, e.g. sp.plugin.mytool>,
   schema: 1, minApi: 1, version: 1.0.0. For a parser: engine is the ENGINE id
   ('page' or 'jsonapi'), requires lists the engine MODULE id
   ('sp.engine.page' / 'sp.engine.jsonapi').
2. Code — one main.js in plain JavaScript (no import/export, no eval or
   new Function), ending with window.__spModuleRegister(register). All app
   access goes through the sp object only (sp.http, sp.settings, sp.storage,
   sp.ui, sp.utils, sp.events, sp.t). Third-party API requests use identity: false.
3. UI strings live in manifest.strings (ru and en, identical key sets); code
   uses sp.t(key, params) and sp.locale(); never use navigator.language.
4. Catalog item ids are stable across restarts (history/favorites/cache).
5. Settings via manifest.settings or sp.registerSettings; state via
   sp.settings/sp.storage. Dependencies via requires; hosts without CORS via
   proxyHosts + sp.http.fetchProxied.
6. Verify: node modules/validate.mjs modules/<id>, then node modules/build.mjs <id>.
   Test: copy modules/_templates/plugin/test.example.ts to
   app/tests/unit/<id>.test.ts and run cd app && npx vitest run.
```

## 11. Testing without a TV

Module unit tests run in jsdom: the module folder is zipped with `fflate`,
installed via `installModuleZip`, and the module code executes through the
`window.__spTestExec` test hook (jsdom cannot run blob: scripts; the hook is
installed by `app/tests/setup.ts` and runs the code via `new Function`). The
proven pattern is `app/tests/unit/torrserve-module.test.ts`; a ready copyable
template is `modules/_templates/plugin/test.example.ts` (new.mjs substitutes
your id). Details and the stub list — [docs/TESTING.md](TESTING.md).

```bash
cd app
npx vitest run tests/unit/<id>.test.ts   # one module
npx vitest run                           # the whole suite
```

Browser check without a TV: `npm run dev` → "Modules" → "Install from URL" →
a zip URL on localhost (see [docs/TESTING.md](TESTING.md)).

## 12. Installation error table

| Message (ru UI) | Cause | Fix |
|---|---|---|
| `Архив не читается (нужен zip)` | not a zip / corrupted | rebuild with `node modules/build.mjs <id>` |
| `В архиве нет manifest.json` | manifest not at the archive root | keep `manifest.json` at the module folder root |
| `manifest.json не является JSON` | JSON syntax error | check commas/quotes (validate.mjs reports it) |
| `Неподдерживаемая схема манифеста (нужен schema: 1)` | `schema` ≠ 1 | set `"schema": 1` |
| `Неизвестный вид модуля (kind)` | typo in `kind` | `engine` / `parser` / `plugin` / `skin` |
| `Некорректный id модуля…` | id fails the regex | lowercase latin, digits, `._-`, 2–64 chars |
| `У модуля нет имени` / `У модуля нет версии` | empty `name`/`version` | fill both fields |
| `Модуль требует более новую версию приложения` | `minApi` > host API version | set `minApi: 1` |
| `Для движка/плагина нужен entry-файл` | no `entry` | add `"entry": "main.js"` |
| `Для парсера нужно указать engine` | no `engine` | engine id: `'page'`, `'jsonapi'`, … |
| `requires должен быть списком id` | `requires` not a string array | `"requires": ["sp.engine.page"]` |
| `Сначала установите <id>` | dependency not installed/enabled | install and enable the dependency module |
| `Файл <file> из entry отсутствует в архиве` | `entry` points to a missing file | fix `entry` or add the file |
| `Архив модуля слишком большой (лимит 5 МБ)` | zip > 5 MB | remove extra files (serve assets by URL) |
| `Архив модуля слишком большой после распаковки (лимит 25 МБ)` | zip bomb / too much data | shrink the content |
| `Декларативному парсеру нужен config.match.hosts или config.match.schemes` | empty `config.match` | fill hosts/schemes |
| `Некорректный цвет в tokens.<key>` / `Нужен tokens.accent` | skin failed `validateSkin` | colors `#rgb/#rrggbb/rgba()/hsla()/transparent`; `accent` required |
| `Id <id> занят встроенным модулем` | id collides with a built-in | pick your own id (not `m3u`, `xtream`, …) |
| `Модуль не вызвал __spModuleRegister` | no handshake at the end of main.js | add `window.__spModuleRegister(register)` |
| `Модуль не зарегистрировался за 10 с` | hung/async handshake | registration must be synchronous |
| `Ошибка в коде модуля` / exception text | exception while executing | check the console (`sp.log`), fix the code |
| `Не удалось соединиться (проверьте адрес или CORS)` | archive URL unreachable | run an HTTP server with CORS |
| `HTTP 404` / `HTTP …` | server does not serve the file | check the zip path |

## 13. Troubleshooting

- **The module installed but shows "error".** Open "Modules → About" — it shows
  the last activation error. Full details are in the browser/TV console
  (`sp.log.info/debug/warn/error` print with the `[sp4:<id>]` prefix).
- **Loader errors.** `Модуль не вызвал __spModuleRegister` — the synchronous
  handshake is missing; `Ошибка в коде модуля` — an exception while executing
  (the exception text is shown in full); `Модуль не зарегистрировался за 10 с`
  — async registration or hung code. Remember: the code runs as a classic
  script, `import`/`export` are forbidden.
- **The site sends no CORS headers.** `sp.http.fetchText` fails with a
  network/CORS error. Declare the hosts in `manifest.proxyHosts` and use
  `sp.http.fetchProxied(url)` — the request goes through the local webOS
  service proxy (the whitelist is collected from enabled modules). Outside
  webOS the proxy is unavailable: for browser development run your own CORS
  relay or test with a mock fetch (see `app/tests/unit/jsonapi-module.test.ts`).
- **The parser does not appear for a source.** Check: (1) the engine is
  installed and enabled (`requires`); (2) the manifest `engine` is the engine
  id (`'page'`/`'jsonapi'`), not the module id; (3) `config.match.hosts` matches
  the URL host (subdomains count); (4) the source type is "Auto" or the
  engine's explicit type.
- **Strings show up as keys.** `sp.t` found the key neither in
  `manifest.strings` nor in the core: check the ru/en key sets and the current
  language (`sp.locale()`).
- **Events do not arrive.** The subscription was made after the emit (events
  are not replayed); `source:added` also fires on source updates; core events
  cannot be emitted from a module — use `emitLocal`.
- **Where to read app logs.** Settings → "Verbose log" enables debug output in
  the console; on a TV the console is available via webOS DevTools/inspector,
  in a browser — regular DevTools (F12).