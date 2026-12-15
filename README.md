# sergPlayer

**English** · [Русский](#русский)

## English

A player for Smart TV (webOS, Android TV planned): IPTV playlists, FXML/JSON
catalogs, EPG and torrent playback through a local engine. The core stays
modular: catalogs and parsers are plugged in as modules.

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

### IPK package

```bash
node tools/package-variants.mjs --full
```

One distributable file: `com.serg4.player_4.6.1_full_all.ipk` — the app, the
phone service and every module built into `modules/dist/` (the freshest
archive per id), with no demo playlist. The first launch installs the embedded
modules through the normal installer, dependencies first; an id that is
already installed is skipped, so a user's version is never overwritten.
Modules can be disabled, removed or installed later from the phone page.

The script rebuilds the app with `VITE_STORE=1` and an empty
`VITE_TEST_SOURCE` (no test playlist, no demo sources) and needs `ares-package`
from the webOS CLI on `PATH`. The version in the file name comes from
`app/public/appinfo.json` (currently `4.6.1`).

The guard script is part of `npm run build:store`, not of the packaging
script: the package builds with `VITE_STORE=1`, but only `build:store` runs
the extra check.

### Installation

sergPlayer is installed as an `.ipk` in LG developer mode; it is not in the LG
Content Store.

1. **LG developer account** — sign in or register at
   https://webostv.developer.lge.com and confirm your email.
2. **Developer Mode on the TV** — install "Developer Mode" from LG Content
   Store, launch it and sign in with the same account. Turn on **Dev Mode
   Status**; the TV restarts. Open Developer Mode again and turn on **Key
   Server**.
3. **webOS Dev Manager** — install it from
   https://github.com/webosbrew/dev-manager-desktop/releases/latest and add
   the TV by IP address. If it asks for a passphrase, it is the code shown in
   the Developer Mode app on the TV. Alternatively, with the webOS CLI:
   `ares-install -d <device> com.serg4.player_4.6.1_full_all.ipk`.
4. **Install** — in Dev Manager open the TV's app list and install
   `com.serg4.player_4.6.1_full_all.ipk`; sergPlayer then appears in the TV's
   app list.
5. **Modules** — the package installs its embedded engines, parsers, torrents
   and plugins on the first launch, dependencies first. Later open "Modules" →
   "From phone" (QR code) or "Install by URL" to add or update modules; engines
   go first. The `.ipk` cannot be installed from the phone page: that page
   accepts only playlists, modules and backups.

**Developer Mode lifetime.** A developer session lasts up to 1000 hours
(about 41 days). When it expires, the TV removes sideloaded apps, including
sergPlayer. Open Developer Mode from time to time and press **EXTEND** to
restart the timer; if it has already expired, enable Developer Mode again and
reinstall the `.ipk`. One developer account works on only one TV.

**Troubleshooting.** `Unknown method "install" for category "/dev"` in Dev
Manager means Developer Mode is off or expired — enable it and retry. If the
install hangs, open Developer Mode on the TV and keep it on screen, then
install the `.ipk` again from the computer; a second attempt often succeeds.
Installing over an existing version keeps sources, settings and modules.

### Phone page

Sources → "From phone" shows a QR code for `http://<TV-IP>:<port>/?room=…`.
The "Установить файл" (install file) field detects the type by content:

| File | Detected as | What happens |
|---|---|---|
| `.m3u/.m3u8/.txt/.xml/.fxml/.json`, or a zip with one | playlist | uploaded to the TV and added as a source; the TV unpacks the zip |
| zip with `manifest.json` | module/skin | installed through the Modules channel |
| zip with `manifest.json` and a playlist file | bundle | module installed, playlist added |
| zip with `backup.json` | backup | restored in the app after confirmation |
| `.ipk` | package | message: install via LG Content Store / `ares-install` |

An empty "Name" field is filled from a plain playlist's body:
`#PLAYLIST:<name>` (M3U), `<playlist_name>` (XML/FXML) or `playlist_name`
(JSON); a manually typed name wins. A zip upload keeps the file name (the TV
unpacks the playlist inside). A module zip that reaches the playlist parser
(for example by URL) fails with a clear message: there is no playlist file in
the archive, install it through "Modules".

### Modules

A module is a zip with `manifest.json` and `main.js` (engines, parsers,
plugins) or declarative data (skins), installed in the app: "Modules" →
"Install by URL", or from the phone page. The ipk ships every module built
into `modules/dist/` and installs them on the first launch; they can be
disabled, removed or reinstalled later. Parsers with `autoSource`
create their source on install, re-enable or restore (Filmix,
Seasonvar, Dimonovich playlists, Lift); rutor does not — add
`https://rutor.info` manually. The phone kit
`sergplayer-parsers-kit-2026-12-06.zip` follows the order engines → parsers →
torrents → plugins (its `README.txt` repeats the list); install the engines
first. Settings → "Interface" → "Input keyboard" switches between the
webOS keyboard (the default) and the in-app one.

### Debugging

On a TV (`file://`) the `window.__asp` surface is off by default. It is
enabled only by `localStorage['asp4.debug'] = '1'` (see `app/src/main.tsx`);
in a dev build and on `localhost` it is always available.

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
FXML/JSON, EPG и воспроизведение торрентов через локальный движок. Ядро
модульное: каталоги и парсеры подключаются модулями.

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

### Сборка IPK

```bash
node tools/package-variants.mjs --full
```

Один распространяемый файл — `com.serg4.player_4.6.1_full_all.ipk`: приложение,
телефонный сервис и все модули, собранные в `modules/dist/` (свежайший архив
каждого id), без демо-плейлиста. При первом запуске приложение ставит
встроенные модули обычным инсталлятором, сначала зависимости; уже
установленный id пропускается, поэтому версия пользователя не перезаписывается.
Модули можно отключить, удалить или доустановить позже со страницы телефона.

Скрипт пересобирает приложение с `VITE_STORE=1` и пустым `VITE_TEST_SOURCE`
(без тестового плейлиста и демо-источников) и требует `ares-package` из webOS
CLI в `PATH`. Версия в имени файла берётся из `app/public/appinfo.json` (сейчас
`4.6.1`).

Guard-скрипт входит в `npm run build:store`, а не в упаковщик: пакет
собирается с `VITE_STORE=1`, но дополнительную проверку делает только
`build:store`.

### Установка

sergPlayer ставится файлом `.ipk` в режиме разработчика LG; в LG Content
Store приложения нет.

1. **Аккаунт разработчика LG** — войдите или зарегистрируйтесь на
   https://webostv.developer.lge.com и подтвердите почту.
2. **Developer Mode на ТВ** — установите приложение Developer Mode из LG
   Content Store, запустите и войдите тем же аккаунтом. Включите **Dev Mode
   Status** — телевизор перезагрузится. Снова откройте Developer Mode и
   включите **Key Server**.
3. **webOS Dev Manager** — установите с
   https://github.com/webosbrew/dev-manager-desktop/releases/latest и
   добавьте телевизор по IP-адресу. Если спросит passphrase, это код из
   приложения Developer Mode на ТВ. Вариант с webOS CLI:
   `ares-install -d <device> com.serg4.player_4.6.1_full_all.ipk`.
4. **Установка** — в Dev Manager откройте список приложений ТВ и установите
   `com.serg4.player_4.6.1_full_all.ipk`; после этого sergPlayer появится в
   списке приложений телевизора.
5. **Модули** — при первом запуске пакет сам ставит встроенные движки,
   парсеры, торренты и плагины, сначала зависимости. Позже модули можно
   добавить или обновить через «Модули» → «С телефона» (QR-код) либо
   «Установить по URL»; движки ставьте первыми. Сам `.ipk` со страницы
   телефона не ставится: она принимает только плейлисты, модули и резервные
   копии.

**Срок сессии разработчика.** Сессия длится до 1000 часов (около 41 дня).
Когда она истекает, ТВ удаляет установленные вручную приложения, включая
sergPlayer. Периодически открывайте Developer Mode и нажимайте **EXTEND**,
чтобы запустить таймер заново; если срок уже истёк, включите режим
разработчика снова и переустановите `.ipk`. Один аккаунт разработчика
работает только с одним телевизором.

**Если что-то пошло не так.** Ошибка `Unknown method "install" for category
"/dev"` в Dev Manager означает, что Developer Mode выключен или истёк:
включите его и повторите. Если установка зависает, откройте Developer Mode на
ТВ и держите его на экране, затем запустите установку `.ipk` с компьютера
снова — со второй попытки обычно проходит. Установка поверх существующей
версии сохраняет источники, настройки и модули.

### Телефон

В приложении «Источники → С телефона» показан QR-код на
`http://<IP-ТВ>:<port>/?room=…`. Поле **«Установить файл»** на странице само
определяет тип по содержимому:

| Файл | Определяется как | Что происходит |
|---|---|---|
| `.m3u/.m3u8/.txt/.xml/.fxml/.json` или zip с таким файлом | плейлист | загружается на ТВ и добавляется источником; zip распаковывает ТВ |
| zip с `manifest.json` | модуль/скин | ставится через канал модулей |
| zip с `manifest.json` и файлом плейлиста | bundle | модуль ставится, плейлист добавляется |
| zip с `backup.json` | резервная копия | восстанавливается в приложении после подтверждения |
| `.ipk` | пакет | сообщение: установить через LG Content Store / `ares-install` |

Пустое поле «Название» заполняется именем из содержимого текстового
плейлиста: `#PLAYLIST:<имя>` (M3U), `<playlist_name>` (XML/FXML) или
`playlist_name` (JSON); введённое вручную имя важнее. Для zip остаётся имя
файла (плейлист внутри распаковывает ТВ). Модульный zip, попавший в парсер
плейлистов (например, по URL), даёт понятную ошибку: в архиве нет файла
плейлиста, установите его через «Модули».

### Модули

Модуль — zip с `manifest.json` и `main.js` (движки, парсеры, плагины) или
декларативными данными (скины). Устанавливается в приложении: «Модули» →
«Установить по URL» — или со страницы телефона. ipk содержит все модули,
собранные в `modules/dist/`, и ставит их при первом запуске; их можно
отключить, удалить или переустановить. Парсеры с `autoSource`
создают источник при установке, повторном включении или восстановлении
(Filmix, Seasonvar, плейлисты Dimonovich, Lift); у rutor его нет —
добавьте `https://rutor.info` вручную.

Комплект для телефона `sergplayer-parsers-kit-2026-12-06.zip` идёт в порядке
движки → парсеры → торренты → плагины (`README.txt` внутри повторяет список);
движки ставьте первыми. Настройки → «Интерфейс» → «Клавиатура ввода»
переключают клавиатуру webOS (по умолчанию) и встроенную.

### Отладка

На ТВ (`file://`) поверхность `window.__asp` по умолчанию выключена. Она
включается только через `localStorage['asp4.debug'] = '1'` (см.
`app/src/main.tsx`); в dev-сборке и на `localhost` доступна всегда.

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
