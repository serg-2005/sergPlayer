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

#### Внешний торрент-движок Seedpipe

Помимо встроенного торрент-движка, `sergPlayer` поддерживает работу с внешним сервером **[Seedpipe](https://github.com/lieranderl/seedpipe)** (приложение на ТВ или сервер в локальной сети). Это необязательная альтернатива — подробная инструкция по установке есть у [автора Seedpipe](https://github.com/lieranderl/seedpipe), либо приложение можно поставить прямо из репозитория `sergPlayer` в Homebrew Channel.

<details>
<summary><b>Подробная инструкция: установка, запуск и подключение Seedpipe</b></summary>

**1. Установка**
- **Из репозитория sergPlayer (проще всего):** если репозиторий уже добавлен в **Homebrew Channel** (см. выше), откройте его, найдите **Seedpipe** в списке приложений и нажмите **Install**.
- **По инструкции автора:** альтернативный способ установки и документация доступны в репозитории [github.com/lieranderl/seedpipe](https://github.com/lieranderl/seedpipe).

**2. Запуск**
- **На телевизоре:** после установки запустите приложение **Seedpipe** один раз с главного экрана ТВ (либо позже через пункт **«Запустить Seedpipe»** в меню модуля). После перезагрузки телевизора Seedpipe сам не стартует, но при включённой опции **«Автозапуск Seedpipe»** `sergPlayer` автоматически запустит его в фоне при открытии торрента и вернётся к просмотру.
- **На ПК или NAS в локальной сети:** запустите `seedpipe serve` (порт по умолчанию — `7373`) согласно инструкции автора.

**3. Подключение в sergPlayer**
1. Откройте **Модули → Управление модулями → Управление торрент-движками → Seedpipe**.
2. Проверьте **Адрес сервера Seedpipe**:
   - для Seedpipe на этом же ТВ — оставьте `http://127.0.0.1:7373`;
   - для сервера в локальной сети — укажите `http://<IP>:7373`.
3. Сразу под адресом нажмите **«Подключить Seedpipe»**.
4. На экране появится **крупное жёлтое число-подтверждение** и **QR-код** (а также ссылка вида `http://<IP_ТВ>:7373/ui`). Откройте её на телефоне или компьютере в той же Wi-Fi сети, либо отсканируйте QR-код.
5. В веб-интерфейсе Seedpipe сверьте число и **разрешите доступ `sergPlayer`**.
6. Токен сохранится автоматически, переключатель **«Включить Seedpipe»** перейдёт в положение **Включено**, а статус обновится на **«Готов (v…)»**.

> **Совет:** порядок выбора между Seedpipe, встроенным движком и TorrServe настраивается в разделе **Модули → Управление модулями → Управление торрент-движками → Приоритет торрент-движков** (кнопками ↑ / ↓).

</details>

#### Внешний торрент-движок TorrServe

`sergPlayer` поддерживает воспроизведение торрентов через внешний сервер **TorrServe** (оригинальный проект — **[YouROK/TorrServer](https://github.com/YouROK/TorrServer)** для ПК, NAS, роутеров и Android, а также порт для LG webOS — **[6ebeng/torrserver-webos](https://github.com/6ebeng/torrserver-webos)**, который можно установить прямо из репозитория `sergPlayer` в Homebrew Channel).

<details>
<summary><b>Подробная инструкция: установка, запуск и подключение TorrServe</b></summary>

**1. Установка**
- **На телевизор из репозитория sergPlayer (проще всего):** если репозиторий уже добавлен в **Homebrew Channel** (см. выше), откройте его, найдите **TorrServer** в списке приложений и нажмите **Install**.
- **На телевизор по инструкции автора:** релизы `.ipk` и документация порта доступны в репозитории [github.com/6ebeng/torrserver-webos](https://github.com/6ebeng/torrserver-webos).
- **На ПК, NAS, роутер или Android:** используйте официальные сборки [github.com/YouROK/TorrServer](https://github.com/YouROK/TorrServer).

**2. Запуск**
- **На телевизоре:** откройте приложение **TorrServer** и нажмите **Start**. На экране в строке **Web UI login** появятся логин (по умолчанию `torrserver`) и пароль — они понадобятся для подключения в `sergPlayer` (в версии для webOS авторизация HTTP Basic Auth включена по умолчанию). При наличии root в приложении можно включить автозапуск вместе с ТВ.
- **На ПК / NAS / роутере:** запустите TorrServer (порт по умолчанию — `8090`).

**3. Подключение в sergPlayer**
1. Откройте **Модули → Управление модулями → Управление торрент-движками → TorrServe**.
2. Включите переключатель **«Включить TorrServe»**.
3. Укажите **Адрес сервера (TORRSERVE_IP)**:
   - для TorrServer на этом же ТВ — оставьте `127.0.0.1:8090`;
   - для сервера в локальной сети — укажите `<IP>:8090`.
4. Если на сервере включена авторизация (обязательно для `torrserver-webos`), введите **Логин** и **Пароль** из строки **Web UI login**. Для сервера без пароля оставьте эти поля пустыми.
5. При необходимости настройте порядок выбора движков в разделе **Модули → Управление модулями → Управление торрент-движками → Приоритет торрент-движков** (кнопками ↑ / ↓).

</details>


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

#### External torrent engine: Seedpipe

In addition to the built-in torrent engine, `sergPlayer` supports an external **[Seedpipe](https://github.com/lieranderl/seedpipe)** server (either the TV app or a LAN server). This is optional — official installation instructions are available from the [Seedpipe author](https://github.com/lieranderl/seedpipe), or you can install it directly from the `sergPlayer` Homebrew Channel repository.

<details>
<summary><b>Detailed guide: installing, starting and connecting Seedpipe</b></summary>

**1. Installation**
- **From the sergPlayer repository (easiest):** if you already added the repository to **Homebrew Channel** (see above), open it, find **Seedpipe** in the list and press **Install**.
- **From the author's instructions:** alternative installation steps and documentation are available at [github.com/lieranderl/seedpipe](https://github.com/lieranderl/seedpipe).

**2. Starting**
- **On the TV:** after installation, launch the **Seedpipe** app once from the TV launcher (or later via **Start Seedpipe** in the module menu). Seedpipe does not auto-start after a TV reboot, but with **Auto-start Seedpipe** enabled, `sergPlayer` starts it automatically in the background when you open a torrent and returns to playback.
- **On a PC or NAS in LAN:** start `seedpipe serve` (default port `7373`) following the author's guide.

**3. Connecting in sergPlayer**
1. Go to **Modules → Module management → Torrent engines → Seedpipe**.
2. Check **Seedpipe server address**:
   - for Seedpipe on the same TV — keep `http://127.0.0.1:7373`;
   - for a LAN server — enter `http://<IP>:7373`.
3. Right below the address, select **Connect Seedpipe**.
4. A dialog will show a **large yellow confirmation code** and a **QR code** (along with a link like `http://<TV_IP>:7373/ui`). Scan the QR code or open the link from a phone or PC on the same Wi-Fi network.
5. In the Seedpipe web UI, verify the code and **allow access for `sergPlayer`**.
6. The token is saved automatically, **Enable Seedpipe** switches to **Enabled**, and the status updates to **Ready (v…)**.

> **Tip:** you can configure engine priority (Seedpipe, built-in engine, TorrServe) under **Modules → Module management → Torrent engines → Torrent engine priority** using the ↑ / ↓ buttons.

</details>

#### External torrent engine: TorrServe

`sergPlayer` supports torrent playback via an external **TorrServe** server (the upstream project **[YouROK/TorrServer](https://github.com/YouROK/TorrServer)** for PC, NAS, routers and Android, as well as the LG webOS port **[6ebeng/torrserver-webos](https://github.com/6ebeng/torrserver-webos)**, which can be installed directly from the `sergPlayer` Homebrew Channel repository).

<details>
<summary><b>Detailed guide: installing, starting and connecting TorrServe</b></summary>

**1. Installation**
- **On the TV from the sergPlayer repository (easiest):** if you already added the repository to **Homebrew Channel** (see above), open it, find **TorrServer** in the list and press **Install**.
- **On the TV from the author's instructions:** `.ipk` releases and documentation for the webOS port are available at [github.com/6ebeng/torrserver-webos](https://github.com/6ebeng/torrserver-webos).
- **On a PC, NAS, router or Android:** use the official builds from [github.com/YouROK/TorrServer](https://github.com/YouROK/TorrServer).

**2. Starting**
- **On the TV:** open the **TorrServer** app and press **Start**. Note the username (default `torrserver`) and password shown in the **Web UI login** row — you will need them in `sergPlayer` (the webOS port enables HTTP Basic Auth by default). On rooted TVs you can also enable boot autostart.
- **On a PC / NAS / router:** start TorrServer (default port `8090`).

**3. Connecting in sergPlayer**
1. Go to **Modules → Module management → Torrent engines → TorrServe**.
2. Turn on **Enable TorrServe**.
3. Set **Server address (TORRSERVE_IP)**:
   - for TorrServer on the same TV — keep `127.0.0.1:8090`;
   - for a LAN server — enter `<IP>:8090`.
4. If authentication is enabled on the server (required for `torrserver-webos`), enter the **Username** and **Password** shown in **Web UI login**. Leave them empty for a password-less server.
5. Optionally adjust engine priority under **Modules → Module management → Torrent engines → Torrent engine priority** using the ↑ / ↓ buttons.

</details>
