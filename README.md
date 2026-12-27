<p align="center">
  <img src="https://github.com/serg-2005/sergPlayer/blob/main/app/public/app-icon-film-xl.jpg?raw=true" alt="sergPlayer" width="220" />
</p>

<h1 align="center">sergPlayer (WebOS)</h1>

<p align="center">
  <a href="#русский">Русский</a> · <a href="#english">English</a>
</p>

---

## Русский

Плеер для Smart TV (webOS): IPTV-плейлисты, каталоги FXML/JSON, EPG и воспроизведение торрентов через локальный движок. Ядро модульное: каталоги и парсеры подключаются модулями.
[Версия для Android](https://github.com/serg-2005/SergPlayer-android)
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

#### Установка и обновление через Homebrew Channel

Если на ТВ установлен **Homebrew Channel**, добавьте репозиторий приложения:

1. Откройте **Homebrew Channel** → **Settings** → **Add Repository**.
2. Введите URL:
   ```text
   https://raw.githubusercontent.com/serg-2005/sergPlayer/hbchannel/repo.json
   ```
   сокращённая ссылка (перед guz цифра ноль, все остальные символы - буквы) 
    ```text
   https://goo.su/ONR0guz
   ```  
3. Сохраните — `sergPlayer` появится в списке и будет получать новые версии автоматически из [Releases](https://github.com/serg-2005/sergPlayer/releases/).


## English

A player for Smart TV (webOS): IPTV playlists, FXML/JSON catalogs, EPG and torrent playback through a local engine. The core is modular: catalogs and parsers are plugged in as modules.
[Android version](https://github.com/serg-2005/SergPlayer-android)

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

👉 **[Download IPK](https://github.com/serg-2005/sergPlayer/releases/)**

#### Install & update via Homebrew Channel

If **Homebrew Channel** is installed on your TV, add the app repository:

1. Open **Homebrew Channel** → **Settings** → **Add Repository**.
2. Enter the URL:
   ```text
   https://raw.githubusercontent.com/serg-2005/sergPlayer/hbchannel/repo.json
   ```
   short link (digit zero before guz, all other characters are letters)
    ```text
   https://goo.su/ONR0guz
   ```  
3. Save — `sergPlayer` will appear in the catalog and receive new releases automatically from [Releases](https://github.com/serg-2005/sergPlayer/releases/).
