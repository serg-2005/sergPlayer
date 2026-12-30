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

#### Сравнение торрент-движков на LG webOS

<details>
<summary><b>Результаты замеров на ТВ: Seedpipe (Rust) vs TorrServer (Go) vs встроенный движок (Node.js)</b></summary>

Замеры проведены LLM-агентом напрямую на телевизоре LG webOS (1.7 ГБ ОЗУ, ~590 МБ свободно) на **трёх одинаковых реальных раздачах** с очисткой торрента между запусками. Все движки тестировались с настройками по умолчанию.

**Условия и конфигурация**

| Движок | Язык / рантайм | Кэш | Сеть / особенности |
|---|---|---|---|
| **Seedpipe v1.8.0** | **Rust** (нативный, без GC) | 32 МБ RAM (`profile: tv`) | DHT + PEX + LSD + UPnP + публичные трекеры |
| **TorrServer MatriX.153** | **Go** (нативный) | 64 МБ RAM (`UseDisk: false`) | На тестовом ТВ в `settings.json` были отключены DHT / PEX / uTP / UPnP (только трекеры) |
| **Встроенный движок sergPlayer v1.70** | **Node.js v16** (V8) | 80 МБ `/tmp` (`tmpfs` = ОЗУ) | DHT + публичные трекеры + **MSE/PE RC4** |

**Тест 1: 1080p фильм — популярная раздача (9.5 ГБ, ~2550 сидов)**

| Метрика | Seedpipe (Rust) | TorrServer (Go) | Встроенный (Node.js) |
|---|---|---|---|
| Метаданные (список файлов) | **2.56 с** | 5.62 с | 2.76 с |
| Старт видео (до первых 4 МБ) | **2.05 с** | 18.27 с | 10.93 с |
| Скорость потока (после старта) | **9.32 МБ/с** | 9.07 МБ/с | 6.81 МБ/с |
| Передано за тестовое окно | **168 МБ** (20 с) | 16 МБ (20 с) | 96 МБ (25 с) |
| Перемотка на 50% (до 4 МБ) | **1.02 с** | 6.36 с | 6.53 с |
| Пиры / сидеры (пик) | **24 / 21** | 8 / 7 | 8 / 7 (RC4: 8) |
| Нагрузка CPU (1 ядро = 100%) | **~63%** | 14.3% | 100.1% |
| **Итого ОЗУ на ТВ (пик)** | **~51 МБ** | **87 МБ** | **202 МБ** (114 RSS + 88 tmpfs) |

**Тест 2: 4K 2160p HDR — тяжёлая раздача (16.8 ГБ, серия 9.38 ГБ, ~1487 сидов)**

| Метрика | Seedpipe (Rust) | TorrServer (Go) | Встроенный (Node.js) |
|---|---|---|---|
| Метаданные | **0.26 с** | > 40 с (таймаут*) | 3.40 с |
| Старт видео (до первых 4 МБ) | **5.40 с** | — | 5.60 с |
| Скорость потока (после старта) | **7.11 МБ/с** | — | 5.77 МБ/с |
| Передано за тестовое окно | 104 МБ (20 с) | — | 112 МБ (25 с) |
| Перемотка на 50% (до 4 МБ) | 5.59 с | — | **5.51 с** |
| Пиры / сидеры (пик) | **13 / 9** | — | 11 / 11 (RC4: 8) |
| Нагрузка CPU | **~63%** | — | 127.9% |
| **Итого ОЗУ на ТВ (пик)** | **~51 МБ** | — | **254 МБ** (214 RSS + 40 tmpfs) |

*\*Таймаут у TorrServer связан с отключёнными DHT/PEX в его настройках на тестовом ТВ.*

**Тест 3: 1080p сериал — мало сидов (10 ГБ, серия 2.5 ГБ)**

| Метрика | Seedpipe (Rust) | TorrServer (Go) | Встроенный (Node.js) |
|---|---|---|---|
| Метаданные | **3.78 с** | 5.56 с | 5.44 с |
| Старт видео (до первых 4 МБ) | **2.52 с** | > 20 с (не набрал 4 МБ) | 4.74 с |
| Скорость потока (после старта) | **4.14 МБ/с** | 0.39 МБ/с | 1.05 МБ/с |
| Передано за тестовое окно | **76 МБ** (20 с) | 1 МБ (20 с) | 22 МБ (25 с) |
| Перемотка на 50% (до 4 МБ) | **1.97 с** | > 20 с | 7.44 с |
| Пиры / сидеры (пик) | **7 / 5** | 1 / 1 | 2 / 1 (RC4: 2) |
| Нагрузка CPU | ~30–60% | 3.2% | 26.6% |
| **Итого ОЗУ на ТВ (пик)** | **~51 МБ** | **55 МБ** | **220 МБ** (217 RSS + 3 tmpfs) |

**Потребление ОЗУ на ТВ (всего 1.7 ГБ)**

| Состояние | Seedpipe (Rust) | TorrServer (Go) | Встроенный (Node.js + `tmpfs`) |
|---|---|---|---|
| В простое (idle) | **15.7 МБ** | 36.5 МБ | 55.6 МБ |
| Пик под нагрузкой (1080p / 4K) | **51.4 МБ** | 54.6 – 87.3 МБ | **202 – 254 МБ** |
| Через 2 с после закрытия торрента | **27.1 МБ** | ~37 МБ | **159 – 215 МБ** (куча V8) |

**Выводы**

1. **Память (ОЗУ) — главное преимущество Seedpipe (Rust):** благодаря нативному коду без сборщика мусора (GC) он укладывается в **15.7 МБ** в простое и **~51 МБ** на пике, а после остановки сразу освобождает память до **27 МБ**. Это в **4–5 раз экономичнее** встроенного Node.js-движка (**202–254 МБ** с учётом `tmpfs`-кэша и кучи V8) и компактнее TorrServer на Go (**37–87 МБ**). Для ТВ LG webOS с 1.5–2 ГБ ОЗУ это критически снижает риск вылетов по нехватке памяти на тяжёлых 4K-раздачах.
2. **Нагрузка на процессор почти вдвое ниже:** Seedpipe держит **~63%** одного ядра на `6–9 МБ/с`, тогда как встроенный Node.js-движок (JS BitTorrent/RC4 + сборщик мусора V8) загружает CPU на **100–128%**.
3. **Быстрый старт и перемотка, особенно на слабых раздачах:** на сериале с малым числом сидов Seedpipe нашёл **5 сидов** (против 1–2 у конкурентов), выдал **4.14 МБ/с** против **1.05 МБ/с** у встроенного и перемотал на 50% за **1.97 с** против **7.44 с**. На популярном 1080p-фильме старт занял **2.05 с**, перемотка — **1.02 с** (против `10.9 с / 6.5 с` у встроенного).
4. **Примечание по TorrServer:** его отставание в скорости старта и таймаут на 4K вызваны отключёнными `DHT/PEX/uTP` в настройках тестового ТВ — с включённым DHT/PEX по скорости он приблизится к Seedpipe, но по расходу ОЗУ Seedpipe (Rust) всё равно выигрывает.
5. **Плюсы встроенного движка sergPlayer:** не требует установки и автозапуска отдельного приложения (работает сразу «из коробки») и имеет встроенное **MSE/PE RC4-шифрование соединений**, полезное при ограничениях торрент-трафика провайдером.

> **Рекомендуемый приоритет движков на webOS:** `1. Seedpipe → 2. Встроенный движок (резерв)`.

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

#### Torrent engine benchmark on LG webOS

<details>
<summary><b>Live TV benchmark: Seedpipe (Rust) vs TorrServer (Go) vs built-in engine (Node.js)</b></summary>

Measured by an LLM agent directly on an LG webOS TV (1.7 GB RAM, ~590 MB available) across **three identical real-world torrents**, removing each torrent between runs. All engines were tested with their default settings.

**Test environment & configuration**

| Engine | Stack / runtime | Cache | Network / notes |
|---|---|---|---|
| **Seedpipe v1.8.0** | **Rust** (native, no GC) | 32 MB RAM (`profile: tv`) | DHT + PEX + LSD + UPnP + public trackers |
| **TorrServer MatriX.153** | **Go** (native) | 64 MB RAM (`UseDisk: false`) | DHT / PEX / uTP / UPnP were disabled in the test TV's `settings.json` (trackers only) |
| **sergPlayer built-in v1.70** | **Node.js v16** (V8) | 80 MB `/tmp` (`tmpfs` = RAM) | DHT + public trackers + **MSE/PE RC4** |

**Test 1: 1080p movie — popular swarm (9.5 GB, ~2,550 seeders)**

| Metric | Seedpipe (Rust) | TorrServer (Go) | Built-in (Node.js) |
|---|---|---|---|
| Metadata (file list) | **2.56 s** | 5.62 s | 2.76 s |
| Video start (first 4 MB) | **2.05 s** | 18.27 s | 10.93 s |
| Stream throughput (after start) | **9.32 MB/s** | 9.07 MB/s | 6.81 MB/s |
| Delivered in window | **168 MB** (20 s) | 16 MB (20 s) | 96 MB (25 s) |
| Seek to 50% (first 4 MB) | **1.02 s** | 6.36 s | 6.53 s |
| Peak peers / seeders | **24 / 21** | 8 / 7 | 8 / 7 (RC4: 8) |
| CPU usage (1 core = 100%) | **~63%** | 14.3% | 100.1% |
| **Total TV RAM (peak)** | **~51 MB** | **87 MB** | **202 MB** (114 RSS + 88 tmpfs) |

**Test 2: 4K 2160p HDR — heavy release (16.8 GB, 9.38 GB episode, ~1,487 seeders)**

| Metric | Seedpipe (Rust) | TorrServer (Go) | Built-in (Node.js) |
|---|---|---|---|
| Metadata | **0.26 s** | > 40 s (timeout*) | 3.40 s |
| Video start (first 4 MB) | **5.40 s** | — | 5.60 s |
| Stream throughput (after start) | **7.11 MB/s** | — | 5.77 MB/s |
| Delivered in window | 104 MB (20 s) | — | 112 MB (25 s) |
| Seek to 50% (first 4 MB) | 5.59 s | — | **5.51 s** |
| Peak peers / seeders | **13 / 9** | — | 11 / 11 (RC4: 8) |
| CPU usage | **~63%** | — | 127.9% |
| **Total TV RAM (peak)** | **~51 MB** | — | **254 MB** (214 RSS + 40 tmpfs) |

*\*TorrServer timed out because DHT/PEX were disabled in its config on the test TV.*

**Test 3: 1080p series — low-seed swarm (10 GB, 2.5 GB episode)**

| Metric | Seedpipe (Rust) | TorrServer (Go) | Built-in (Node.js) |
|---|---|---|---|
| Metadata | **3.78 s** | 5.56 s | 5.44 s |
| Video start (first 4 MB) | **2.52 s** | > 20 s (< 4 MB) | 4.74 s |
| Stream throughput (after start) | **4.14 MB/s** | 0.39 MB/s | 1.05 MB/s |
| Delivered in window | **76 MB** (20 s) | 1 MB (20 s) | 22 MB (25 s) |
| Seek to 50% (first 4 MB) | **1.97 s** | > 20 s | 7.44 s |
| Peak peers / seeders | **7 / 5** | 1 / 1 | 2 / 1 (RC4: 2) |
| CPU usage | ~30–60% | 3.2% | 26.6% |
| **Total TV RAM (peak)** | **~51 MB** | **55 MB** | **220 MB** (217 RSS + 3 tmpfs) |

**TV RAM footprint (1.7 GB total TV RAM)**

| State | Seedpipe (Rust) | TorrServer (Go) | Built-in (Node.js + `tmpfs`) |
|---|---|---|---|
| Idle | **15.7 MB** | 36.5 MB | 55.6 MB |
| Peak under load (1080p / 4K) | **51.4 MB** | 54.6 – 87.3 MB | **202 – 254 MB** |
| 2 s after stopping torrent | **27.1 MB** | ~37 MB | **159 – 215 MB** (V8 heap) |

**Takeaways**

1. **RAM usage — Seedpipe's (Rust) biggest advantage:** with native code and no garbage collector, it stays at **15.7 MB** idle and **~51 MB** peak, dropping back to **27 MB** right after stopping. That is **4–5× less RAM** than the built-in Node.js engine (**202–254 MB** including `tmpfs` cache and V8 heap) and leaner than Go-based TorrServer (**37–87 MB**). On 1.5–2 GB LG webOS TVs this dramatically lowers OOM crash risk on heavy 4K releases.
2. **Nearly half the CPU load:** Seedpipe averages **~63%** of one core at `6–9 MB/s`, whereas the built-in Node.js engine (JS BitTorrent/RC4 + V8 GC) saturates **100–128%** CPU.
3. **Faster startup & seeking, especially on weak swarms:** on the low-seed series Seedpipe found **5 seeders** (vs 1–2), delivered **4.14 MB/s** vs **1.05 MB/s**, and seeked to 50% in **1.97 s** vs **7.44 s**. On the popular 1080p movie, start took **2.05 s** and seek **1.02 s** (vs `10.9 s / 6.5 s`).
4. **Note on TorrServer:** its slower starts and 4K timeout were caused by `DHT/PEX/uTP` being disabled on the test TV; with DHT/PEX enabled its speed gets close to Seedpipe, though Seedpipe (Rust) still uses noticeably less RAM.
5. **Built-in engine strengths:** works completely out of the box (no separate app to install or auto-start) and includes **MSE/PE RC4 encryption**, helpful when an ISP throttles BitTorrent traffic.

> **Recommended engine priority on webOS:** `1. Seedpipe → 2. Built-in engine (fallback)`.

</details>
