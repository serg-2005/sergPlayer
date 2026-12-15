<p align="center">
  <img src="https://github.com/serg-2005/sergPlayer/blob/main/app/public/app-icon-film-xl.jpg?raw=true" alt="sergPlayer" width="220" />
</p>

<h1 align="center">sergPlayer</h1>

<p align="center">
  <a href="#русский">Русский</a> · <a href="#english">English</a>
</p>

---

## Русский

Плеер для Smart TV (webOS, планируется Android TV): IPTV-плейлисты, каталоги FXML/JSON, EPG и воспроизведение торрентов через локальный движок. Ядро модульное: каталоги и парсеры подключаются модулями.

### Установка

`sergPlayer` ставится файлом `.ipk` в режиме разработчика LG; в LG Content Store приложения нет.

1. **Аккаунт разработчика LG** — войдите или зарегистрируйтесь на https://webostv.developer.lge.com и подтвердите почту.
2. **Developer Mode на ТВ** — установите приложение **Developer Mode** из LG Content Store, запустите и войдите тем же аккаунтом. Включите **Dev Mode Status** — телевизор перезагрузится. Снова откройте Developer Mode и включите **Key Server**.
3. **webOS Dev Manager** — установите с https://github.com/webosbrew/dev-manager-desktop/releases/latest и добавьте телевизор по IP-адресу. Если спросит `passphrase`, это код из приложения Developer Mode на ТВ.
   Вариант с webOS CLI:
   ```bash
   ares-install -d <device> com.serg4.player.ipk
   ```
4. **Установка** — в Dev Manager откройте список приложений ТВ и установите `com.serg4.player.ipk`; после этого `sergPlayer` появится в списке приложений телевизора.
5. **Модули** — при первом запуске пакет сам ставит встроенные движки, парсеры, торренты и плагины, сначала зависимости. Позже модули можно добавить или обновить через **«Модули» → «С телефона»** (QR-код) либо **«Установить по URL»**; движки ставьте первыми. Сам `.ipk` со страницы телефона не ставится: она принимает только плейлисты, модули и резервные копии.

👉 **[Скачать IPK](https://github.com/serg-2005/sergPlayer/releases/)**

---

## English

A player for Smart TV (webOS, Android TV planned): IPTV playlists, FXML/JSON catalogs, EPG and torrent playback through a local engine. The core is modular: catalogs and parsers are plugged in as modules.

### Installation

`sergPlayer` is installed as an `.ipk` file in LG Developer Mode; it is not available in the LG Content Store.

1. **LG Developer Account** — sign in or register at https://webostv.developer.lge.com and confirm your email.
2. **Developer Mode on TV** — install **Developer Mode** from the LG Content Store, launch it and sign in with the same account. Enable **Dev Mode Status** — the TV will reboot. Open Developer Mode again and enable **Key Server**.
3. **webOS Dev Manager** — install it from https://github.com/webosbrew/dev-manager-desktop/releases/latest and add your TV by its IP address. If it asks for a `passphrase`, enter the code shown in the Developer Mode app on the TV.
   Alternative with webOS CLI:
   ```bash
   ares-install -d <device> com.serg4.player.ipk
   ```
4. **Install** — in Dev Manager open the TV's app list and install `com.serg4.player.ipk`; `sergPlayer` will appear in the TV's app list.
5. **Modules** — on first launch the package automatically installs its built-in engines, parsers, torrent engine and plugins, dependencies first. Later you can add or update modules via **Modules → From phone** (QR code) or **Install by URL**; install engines first. The `.ipk` itself cannot be installed from the phone page: it only accepts playlists, modules and backups.

<<<<<<< HEAD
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




=======
👉 **[Download IPK](https://github.com/serg-2005/sergPlayer/releases/)**
>>>>>>> c2d1282 (chore: sync clean)
