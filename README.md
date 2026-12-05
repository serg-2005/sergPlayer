# sergPlayer

**English** · [Русский](#русский)

## English

A player for Smart TV (webOS, Android TV planned): IPTV playlists, FXML/JSON
catalogs, EPG and torrent playback through a local engine. The core is a
"clean" shell: catalogs and parsers are plugged in as modules that the user
installs.

### What's in the repository

- `app/` — web application sources (Preact + TypeScript, Vite).
- `service/` — on-TV service: the "from phone" page, local proxy, host for Node
  engines (the torrent engine runs in it).
- `docs/` — architecture: modules, plugins, FXML, skins, torrent engine.
- `PLUGIN_API.md` — plugin and parser API.
- `AI_PROMPT.md` — a ready-made prompt for an AI agent that writes a plugin.
- `EULA.md` — end-user license agreement.
- `demo/` — demo playlist with legal content (CC BY and public domain), see
  `demo/NOTICE.txt`.

### Building

```bash
cd app
npm install
npm run build        # development build (with a test playlist)
npm run build:store  # store build: empty shell, no parsers, no demo
```

The output goes to `MyTVApp/`. The store build is additionally checked by a
guard script (`app/scripts/check-store.mjs`): it must contain no test addresses
and no mentions of parsers.

### Plugins

A plugin is a zip with `manifest.json` and `main.js`, installed inside the app:
"Modules" → "Install by URL". Full API — [PLUGIN_API.md](PLUGIN_API.md),
AI instructions (English only) — [AI_PROMPT.md](AI_PROMPT.md).

Plugins are meant only for sources the user may legally access: their own
server, their own IPTV provider, open catalogs and archives. Bypassing DRM,
paywalls, captchas and protections (including Cloudflare) is not supported.

### Demo

In the app: "Home" → "Demo from GitHub" (no sources needed). The
`demo/demo.m3u` playlist links to the official Blender Foundation and Internet
Archive archives; the files themselves are not in the repository.

### Legal

The application is provided "as is". User parsers, plugins and playlists are
created by the user; the application owner does not host or support them.
Terms — [EULA.md](EULA.md).

© sergPlayer. All rights to the source code belong to the author; no license
for reuse is granted.

## Русский

Плеер для Smart TV (webOS, планируется Android TV): IPTV-плейлисты, каталоги
FXML/JSON, EPG и воспроизведение торрентов через локальный движок. Ядро —
«чистая» оболочка: каталоги и парсеры подключаются модулями, которые
пользователь устанавливает сам.

### Что в репозитории

- `app/` — исходники веб-приложения (Preact + TypeScript, Vite).
- `service/` — сервис на телевизоре: страница «с телефона», локальный прокси,
  хост Node-движков (в нём работает торрент-движок).
- `docs/` — архитектура: модули, плагины, FXML, скины, торрент-движок.
- `PLUGIN_API.md` — API плагинов и парсеров.
- `AI_PROMPT.md` — готовый промпт для ИИ-агента, который пишет плагин
  (на английском).
- `EULA.md` — пользовательское соглашение.
- `demo/` — демонстрационный плейлист с легальным контентом (CC BY и
  общественное достояние), см. `demo/NOTICE.txt`.

### Сборка

```bash
cd app
npm install
npm run build        # сборка для разработки (с тестовым плейлистом)
npm run build:store  # магазинная сборка: пустая оболочка без парсеров и демо
```

Результат — `MyTVApp/`. Магазинная сборка дополнительно проверяется guard-скриптом
(`app/scripts/check-store.mjs`): она не должна содержать ни тестовых адресов,
ни упоминаний парсеров.

### Плагины

Плагин — zip с `manifest.json` и `main.js`, устанавливается в приложении:
«Модули» → «Установить по URL». Полное API — [PLUGIN_API.md](PLUGIN_API.md),
инструкция для ИИ (только на английском) — [AI_PROMPT.md](AI_PROMPT.md).

Плагины предназначены только для источников, доступ к которым у пользователя
законный: свой сервер, свой IPTV-провайдер, открытые каталоги и архивы.
Обход DRM, платных стен, капч и защит (включая Cloudflare) не поддерживается.

### Демо

В приложении: «Главная» → «Демо с GitHub» (пустой запуск). Плейлист
`demo/demo.m3u` ссылается на официальные архивы Blender Foundation и Internet
Archive; файлы в репозиторий не входят.

### Правовое

Приложение предоставляется «как есть». Пользовательские парсеры, плагины и
плейлисты создаются пользователем; владелец приложения их не размещает и не
поддерживает. Условия — [EULA.md](EULA.md).

© sergPlayer. Все права на исходный код принадлежат автору; лицензия на
переиспользование не предоставляется.
