<p align="center">
  <img src="https://github.com/serg-2005/sergPlayer/blob/main/app/public/app-icon-film-xl.jpg?raw=true" alt="sergPlayer" width="220" />
</p>

<h1 align="center">sergPlayer (WebOS)</h1>

<p align="center">
  <a href="#русский">Русский</a> · <a href="#english">English</a>
</p>

---

## Русский

Плеер для Smart TV (webOS): IPTV-плейлисты, каталоги FXML/JSON, EPG и воспроизведение торрентов через встроенный движок **serg** (а также внешние Seedpipe и TorrServe). Ядро модульное: каталоги и парсеры подключаются модулями.
[Версия для Android](https://github.com/serg-2005/SergPlayer-android)

### Возможности

- **Семейные профили и облачная синхронизация** — отдельные профили с аватарками прямо в верхней панели меню, выбор профиля при запуске, синхронизация «Избранного», «Вы смотрели», прогресса серий и собственных таймкодов между телевизорами (подключение по 4-значному коду).
- **Детский режим (16+) и PIN-защита** — фильтрация витрины и поиска от взрослого контента, PIN-код входа в профиль и защита от отключения детского режима.
- **Торренты без внешнего сервера** — встроенный движок **serg v1.91** (MSE/PE RC4-шифрование, адаптивный кэш `40–80 МБ` по объёму ОЗУ ТВ, защита от зависаний) плюс поддержка внешних **Seedpipe** и **TorrServe** с настройкой приоритета.
- **Продвинутый плеер** — детальное меню аудиодорожек (язык, озвучка, каналы, кодек) с автовыбором русской дорожки, настраиваемые субтитры с предпросмотром, главы, умный пропуск заставок/превью и ручной редактор таймкодов, двухколоночная панель информации, стабильная сетка буферизации и запуск во внешних плеерах (**Media Player**, **Pylon**, **Kodi**).
- **Витрина, поиск, IPTV и DLNA** — обновляемая витрина новинок с трейлерами, сквозной поиск по каталогам и **JacRed / Jackett**, плейлисты **M3U / Xtream** с программой передач (EPG), локальные серверы **DLNA**, а также управление и резервные копии с телефона по QR-коду.
- **Поддержка старых и новых LG webOS** — совместимость с webOS 3.5+ (Chrome 53+), 10 тем оформления, OLED-заставка, навигация обычным пультом и Magic Remote (аэромышь и голос).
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

#### Встроенный торрент-движок serg

**`serg`** — собственный встроенный торрент-движок `sergPlayer` (модуль `sp.torrent.local`), работающий прямо внутри фонового сервиса приложения: без отдельного `.ipk`, без root и без внешнего сервера.

<details>
<summary><b>Возможности движка serg, HTTP API и лицензия</b></summary>

**Основные возможности**
- **Работает «из коробки»:** запускается автоматически при открытии торрента, не требует установки сторонних приложений.
- **Потоковое воспроизведение и перемотка:** поддержка HTTP `Range` (`206 Partial Content`), приоритизация запрашиваемых кусков и предзагрузка хвоста MP4 (`moov`).
- **Скользящее окно кэша и контроль памяти:** на LG webOS используется адаптивное окно `40–80 МБ` в `/tmp` (`tmpfs`, автоматически `40 МБ` на ТВ с ОЗУ до 1.4 ГБ), на Android — в RAM; встроенный GC-страж следит за RSS и вовремя освобождает память.
- **Поиск пиров и метаданных:** DHT (BEP-43 read-only), PEX, LSD, проверенный список публичных и RU-ретрекеров, кэш `.torrent`-метаданных.
- **Шифрование соединений (MSE/PE RC4):** включено по умолчанию — помогает при ограничениях торрент-трафика провайдером.
- **Частичная совместимость с API TorrServer:** упрощает переключение и резервную работу в связке с Seedpipe и TorrServe.
- **Защита от зависаний:** пакетная отправка запросов, BEP-6 `REJECT` backpressure, мониторинг задержек цикла событий.

**HTTP API (под префиксом `/torrent`, доступ по `http://127.0.0.1:<port>`, параметр `?room=<token>`)**

| Метод и путь | Назначение |
|---|---|
| `GET /torrent/echo` | Проверка доступности и версии (`serg/1.91`) |
| `GET /torrent/info` | Диагностика: версия, Node runtime, пиры, трекеры, DHT, память/кэш, активные потоки |
| `POST /torrent/mse?on=1\|0` | Включение/выключение MSE/PE RC4-шифрования для новых соединений |
| `GET /torrent/stream?m3u&link=<magnet\|.torrent>` | Получение M3U-плейлиста файлов раздачи |
| `GET /torrent/stream/<file>?link=...&index=<i>&play` | Потоковое воспроизведение файла (`Range` / `206`) |
| `GET /torrent/stream/<file>?link=...&index=<i>&stat` | JSON-статистика по раздаче, файлам, пирам, RC4, скорости и кэшу |
| `POST /torrent/cache` | Управление кэшем (например, `{"action":"get","hash":"..."}`) |
| `GET /torrent/metafetch?hash=<40hex>` | Диагностика загрузки метаданных по info-hash |
| `GET /torrent/peer?link=...&peer=<ip:port>` | Диагностическое ручное добавление пира |

**Лицензия**
- Движок **`serg`** распространяется под лицензией **Apache License, Version 2.0** с файлом уведомлений **`NOTICE`**: [LICENSE](modules/torrent-local/LICENSE) · [NOTICE](modules/torrent-local/NOTICE).
- Включённые сторонние библиотеки (`webtorrent`, `bittorrent-protocol`, `bittorrent-dht`, `k-rpc`, `fs-chunk-store`, `torrent-piece`, `parse-torrent`) сохраняют свои оригинальные лицензии (MIT).

</details>

#### Внешний торрент-движок Seedpipe

Помимо встроенного торрент-движка **serg**, `sergPlayer` поддерживает работу с внешним сервером **[Seedpipe](https://github.com/lieranderl/seedpipe)** (приложение на ТВ или сервер в локальной сети). Это необязательная альтернатива — подробная инструкция по установке есть у [автора Seedpipe](https://github.com/lieranderl/seedpipe), либо приложение можно поставить прямо из репозитория `sergPlayer` в Homebrew Channel.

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

> **Совет:** порядок выбора между Seedpipe, движком **serg** и TorrServe настраивается в разделе **Модули → Управление модулями → Управление торрент-движками → Приоритет торрент-движков** (кнопками ↑ / ↓).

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

#### Воспроизведение во внешних плеерах

На телевизорах LG webOS видео можно открывать не только во встроенном плеере `sergPlayer`, но и в других установленных проигрывателях ТВ.

<details>
<summary><b>Как выбрать и использовать внешний плеер</b></summary>

- **Выбор плеера по умолчанию:** откройте **Настройки → Воспроизведение → Проигрыватель**. Можно оставить встроенный плеер, выбрать режим **«Спрашивать каждый раз»** или сразу задать нужное приложение.
- **Разовый запуск:** во время просмотра или при ошибке воспроизведения нажмите кнопку **«Внешний плеер»** на нижней панели плеера (или на экране ошибки).
- **Поддерживаемые плееры:**
  - системный **Media Player** LG (подходит для большинства видео);
  - **Pylon** (устанавливается отдельно через Homebrew Channel — хорошо справляется с тяжёлыми файлами и сложными дорожками/субтитрами);
  - **Kodi** (если установлен и включено удалённое управление);
  - **Web Browser** (браузер ТВ).
- **Возврат в приложение:** после закрытия внешнего плеера `sergPlayer` автоматически возвращается на экран через пару секунд (если вы не переключились в другое приложение вручную).

</details>

#### Семейные профили и облачная синхронизация

В `sergPlayer` можно создать отдельные профили для каждого члена семьи (с аватарками, детским режимом 16+ и PIN-кодом) и объединить несколько телевизоров в одну семейную группу с синхронизацией «Избранного», «Вы смотрели», прогресса серий и собственных таймкодов.

<details>
<summary><b>Подробная инструкция: создание профилей и подключение других ТВ в семейную группу</b></summary>

**1. Создание и настройка профиля**
1. В верхней панели меню (справа, рядом с часами) нажмите на иконку текущего профиля.
2. Выберите **«Добавить профиль»** и введите имя — сразу откроется окно **«Редактировать профиль»** (для настройки уже существующего профиля нажмите **«Редактировать профиль»**).
3. Настройте параметры:
   - **Имя** и **Иконка** (выбор аватара);
   - **Детский профиль** — скрывает контент 16+ на витрине, в каталогах и поиске;
   - **PIN входа в профиль** — 4-значный код для входа в этот профиль;
   - **PIN защиты от изменений** (раздел **«Безопасность»**) — защищает настройки и отключение детского режима;
   - **Профиль при запуске** — **«Спрашивать»**, **«Последний выбранный»** или конкретный профиль.

**2. Включение семейного облака на первом ТВ**
1. Откройте **Профиль → Редактировать профиль → Облачная синхронизация**.
2. Нажмите **«Подключить облачную синхронизацию» → «Создать новое облако»**.
3. В разделе **«Что синхронизировать»** отметьте нужные пункты: **Избранное**, **История и таймкоды**, **Пропуски интро**, **Дорожки и субтитры**, **Витрина и порядок категорий**.
4. При желании нажмите **«Показать код восстановления»** и сохраните 16-символьный код (пригодится после переустановки приложения или для подключения удалённого ТВ).

**3. Подключение другого ТВ в семейную группу**
- **По 4-значному коду (быстрое подключение):**
  1. На **первом ТВ** откройте **Профиль → Редактировать профиль → Облачная синхронизация** и нажмите **«Создать код привязки»** — на экране появится одноразовый 4-значный код (3 попытки, сгорает после подключения).
  2. На **втором ТВ** откройте **Профиль → Редактировать профиль → Облачная синхронизация → «Подключить облачную синхронизацию» → «Подключиться к облаку по быстрому подключению»**.
  3. Введите 4-значный код — второй ТВ присоединится к семейной группе и загрузит профили и данные.
- **По коду восстановления (16 символов, для удалённого ТВ или после переустановки):**
  1. На **втором ТВ** выберите **«Подключить облачную синхронизацию» → «Подключиться к облаку по коду восстановления»** и введите сохранённый код.
- Список всех привязанных ТВ и их отключение доступны в разделе **«Подключённые устройства»** в редакторе профиля.

</details>

#### Сравнение торрент-движков на LG webOS

<details>
<summary><b>Результаты замеров на ТВ: Seedpipe 1.9.0 (Rust) vs TorrServer MatriX.136 (Go) vs serg v1.91 (Node.js)</b></summary>

Замеры проведены LLM-агентом напрямую на телевизоре LG webOS 10.1 (`43UA73006LA`, 1.7 ГБ ОЗУ, ~630 МБ доступно, 4 ядра) на **трёх одинаковых реальных раздачах**. Все движки тестировались с настройками по умолчанию, по одному за раз, с окном стриминга 15 с после первых 4 МБ.

**Условия и конфигурация**

| Движок | Язык / рантайм | Кэш | Сеть / особенности |
|---|---|---|---|
| **Seedpipe v1.9.0** | **Rust** (нативный, без GC) | 32 МБ RAM (`profile: tv`, `cache_burst: off`) | DHT + PEX + LSD + UPnP + публичные трекеры |
| **TorrServer MatriX.136** | **Go** (нативный) | 64 МБ RAM (`UseDisk: false`) | DHT + PEX + uTP + UPnP включены (`ConnectionsLimit: 25`) |
| **serg v1.91** *(встроенный)* | **Node.js v16** (V8) | 80 МБ `/tmp` (`tmpfs` = ОЗУ) | DHT (BEP-43) + публичные/RU трекеры + **MSE/PE RC4** |

**Тест 1: 4K 2160p HDR — тяжёлая раздача (16.8 ГБ, серия 9.38 ГБ)**

| Метрика | Seedpipe 1.9.0 (Rust) | TorrServer MatriX.136 (Go) | serg v1.91 (Node.js) |
|---|---|---|---|
| Метаданные (список файлов) | **1.00 с** | 9.00 с | 0.01 с\* |
| Старт видео (до первых 4 МБ) | **1.86 с** | > 25 с (таймаут) | 0.09 с\* |
| Скорость потока (окно 15 с) | 2.28 МБ/с | — | **5.30 МБ/с** |
| Передано за тестовое окно | 40.2 МБ | — | **88.2 МБ** |
| Перемотка на 50% (до 4 МБ) | **1.72 с** | 3.21 с | 2.70 с |
| Пиры / сидеры | 11 / 8 | 520 / 17 | **40 / 38** (RC4: 29) |
| Нагрузка на CPU ТВ (4 ядра) | **7.7%** | — | 26.7% |
| **Итого ОЗУ на ТВ (пик)** | **42.4 МБ** | **108.9 МБ** | **190.9 МБ** (110.9 RSS + 80.0 tmpfs) |

*\*Метаданные/кэш этой раздачи сохранились после предыдущего прогона — «холодный» старт будет выше.*

**Тест 2: 1080p сериал — активный рой (12.9 ГБ, серия 1.95 ГБ)**

| Метрика | Seedpipe 1.9.0 (Rust) | TorrServer MatriX.136 (Go) | serg v1.91 (Node.js) |
|---|---|---|---|
| Метаданные | 0.84 с | 2.86 с | **0.23 с** |
| Старт видео (до первых 4 МБ) | 5.47 с | 6.68 с | **2.62 с** |
| Скорость потока (окно 15 с) | 2.94 МБ/с | **7.99 МБ/с** | 2.56 МБ/с |
| Передано за тестовое окно | 48.2 МБ | **128.2 МБ** | 44.2 МБ |
| Перемотка на 50% (до 4 МБ) | 2.09 с | **2.03 с** | 4.13 с |
| Пиры / сидеры | 40 / 40 | 528 / 16 | 33 / 28 (RC4: 26) |
| Нагрузка на CPU ТВ (4 ядра) | **7.0%** | 30.7% | 20.1% |
| **Итого ОЗУ на ТВ (пик)** | **50.4 МБ** | **166.0 МБ** | **148.5 МБ** (92.5 RSS + 56.0 tmpfs) |

**Тест 3: 1080p фильм — мало сидов (3.54 ГБ, 2–3 сида)**

| Метрика | Seedpipe 1.9.0 (Rust) | TorrServer MatriX.136 (Go) | serg v1.91 (Node.js) |
|---|---|---|---|
| Метаданные | > 40 с (таймаут) | 15.25 с | **0.23 с** |
| Старт видео (до первых 4 МБ) | — | 10.42 с | **1.64 с** |
| Скорость потока (окно 15 с) | — | 2.13 МБ/с | **3.54 МБ/с** |
| Передано за тестовое окно | — | 36.2 МБ | **59.2 МБ** |
| Перемотка на 50% (до 4 МБ) | — | **1.35 с** | 1.44 с |
| Пиры / сидеры | — | 3 / 3 | 2 / 2 (RC4: 2) |
| Нагрузка на CPU ТВ (4 ядра) | — | **10.1%** | 26.1% |
| **Итого ОЗУ на ТВ (пик)** | — | **124.9 МБ** | **158.4 МБ** (89.4 RSS + 69.0 tmpfs) |

**Потребление ОЗУ на ТВ (всего 1.7 ГБ)**

| Состояние | Seedpipe 1.9.0 (Rust) | TorrServer MatriX.136 (Go) | serg v1.91 (Node.js + `tmpfs`) |
|---|---|---|---|
| В простое (idle) | **5.3 МБ** | 30.6 МБ | 44.6 МБ |
| Пик под нагрузкой (1080p / 4K) | **42.4 – 50.4 МБ** | 108.9 – 166.0 МБ | **148.5 – 190.9 МБ** |
| Через 2 с после закрытия торрента | **17.4 – 25.9 МБ** | 40.4 – 91.5 МБ | 89.4 – 93.1 МБ RSS (+ `tmpfs` до вытеснения) |

**Почему в TorrServer по умолчанию отключён ряд функций**

В готовых сборках TorrServer (особенно в портах для LG webOS и ТВ с 1.5–2 ГБ ОЗУ) такие опции, как **DHT, PEX, uTP, UPnP и кэш на диске**, нередко отключают по умолчанию. Это сделано намеренно:
- **Экономия ОЗУ и CPU:** DHT и PEX поддерживают большие таблицы пиров и активно расходуют память и процессорное время, что на слабых ТВ повышает риск вылетов при просмотре 4K.
- **Меньше нагрузка на домашний роутер:** массовые UDP-запросы (DHT/uTP) и UPnP могут перегружать дешёвые роутеры и сбрасывать соединения.
- **Защита флеш-памяти ТВ:** отключение дискового кэша (`UseDisk: false`) бережёт встроенный накопитель телевизора от лишних циклов перезаписи.

Обратная сторона таких настроек — на раздачах без живых трекеров или с малым числом сидов TorrServer может долго искать пиров и не отдавать метаданные. В таблице выше TorrServer тестировался уже с **включёнными** DHT, PEX, uTP и UPnP.

**Выводы**

1. **Память и CPU — лидер Seedpipe 1.9.0 (Rust):** нативный код без GC держится в **5.3 МБ** в простое и **42–50 МБ** на пике (**7–8% CPU**), что в **3–4 раза экономичнее** конкурентов по ОЗУ и снижает риск вылетов на тяжёлых 4K-раздачах.
2. **serg v1.91 стал заметно лучше прежней версии v1.70:** пик RSS снизился с `114–217 МБ` до **`89–111 МБ`** (`148–191 МБ` вместе с `tmpfs`), перемотка ускорилась до **`1.4–4.1 с`**, а **MSE/PE RC4-шифрование** и встроенные RU-ретрекеры позволили уверенно вытянуть малосидовый фильм (`3.54 МБ/с`, старт `1.64 с`), на котором Seedpipe не получил метаданные за 40 с.
3. **TorrServer MatriX.136 (Go)** с включёнными DHT/PEX/uTP показал самую высокую пиковую скорость на активном 1080p-сериале (**`7.99 МБ/с`**, перемотка `2.03 с`), но потребляет **`109–166 МБ`** ОЗУ и **`~31% CPU`** под полной нагрузкой.

> **Рекомендуемый приоритет движков на webOS:** `1. Seedpipe → 2. serg v1.91 (резерв с RC4)`.

</details>


#### Разработка сторонних модулей

Полное описание API для создания сторонних парсеров, плагинов, поисковиков, движков и тем оформления: **[PLUGIN_API.md](PLUGIN_API.md)**.

## English

A player for Smart TV (webOS): IPTV playlists, FXML/JSON catalogs, EPG and torrent playback through the built-in **serg** engine (plus external Seedpipe and TorrServe). The core is modular: catalogs and parsers are plugged in as modules.
[Android version](https://github.com/serg-2005/SergPlayer-android)

### Features

- **Family profiles & cloud sync** — multiple profiles with avatars right in the top menu bar, startup profile selector, and cloud synchronization of Favorites, Watch History, episode progress and custom skip timecodes across TVs (pair by 4-digit code).
- **Kids mode (16+) & PIN protection** — filters mature 16+ content from catalogs and search, with optional profile login PIN and protection against disabling kids mode.
- **Built-in & external torrent engines** — built-in **serg v1.91** engine (MSE/PE RC4 encryption, adaptive `40–80 MB` cache cap for low-RAM TVs, freeze protection) plus external **Seedpipe** and **TorrServe** with configurable priority.
- **Advanced player** — detailed audio track picker (language, dubbing, channels, codec) with automatic Russian track preference, customizable subtitles with live preview, chapters, smart intro/recap skip and manual timecode editor, two-column info panel, jitter-free buffering stats grid, and external player launch (**Media Player**, **Pylon**, **Kodi**).
- **Catalogs, universal search, IPTV & DLNA** — curated showcase with trailers, cross-source search via **JacRed / Jackett**, **M3U / Xtream** playlists with EPG, local **DLNA** media servers, plus phone companion & backup via QR code.
- **Wide LG webOS compatibility** — works on webOS 3.5+ (Chrome 53+), includes 10 themes, OLED screensaver, and full D-pad / Magic Remote (pointer & voice) navigation.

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

#### Built-in torrent engine: serg

**`serg`** is `sergPlayer`'s own built-in torrent engine (`sp.torrent.local`), running directly inside the app's background service: no extra `.ipk`, no root, and no external server required.

<details>
<summary><b>serg engine features, HTTP API and license</b></summary>

**Key features**
- **Works out of the box:** starts automatically when opening a torrent, with no extra apps to install.
- **Streaming & seeking:** HTTP `Range` (`206 Partial Content`), requested-piece prioritization and MP4 tail (`moov`) prefetch.
- **Sliding cache window & memory guard:** adaptive `40–80 MB` window in `/tmp` (`tmpfs`, automatically `40 MB` on TVs with ≤ 1.4 GB RAM) on LG webOS (RAM on Android), paired with a GC guard that monitors RSS and releases memory proactively.
- **Peer & metadata discovery:** DHT (BEP-43 read-only), PEX, LSD, curated public and RU retrackers, plus `.torrent` metadata caching.
- **Connection encryption (MSE/PE RC4):** enabled by default to help with ISP BitTorrent throttling.
- **Partial TorrServer API compatibility:** simplifies switching and fallback alongside Seedpipe and TorrServe.
- **Freeze protection:** corked request batching, BEP-6 `REJECT` backpressure and event-loop stall monitoring.

**HTTP API (mounted under `/torrent` on `http://127.0.0.1:<port>`, with `?room=<token>`)**

| Method & path | Description |
|---|---|
| `GET /torrent/echo` | Health and version check (`serg/1.91`) |
| `GET /torrent/info` | Diagnostics: version, Node runtime, peers, trackers, DHT, memory/cache, active streams |
| `POST /torrent/mse?on=1\|0` | Toggle MSE/PE RC4 encryption for subsequent peer wires |
| `GET /torrent/stream?m3u&link=<magnet\|.torrent>` | Return an M3U playlist of files in the torrent |
| `GET /torrent/stream/<file>?link=...&index=<i>&play` | Stream a file (`Range` / `206`) |
| `GET /torrent/stream/<file>?link=...&index=<i>&stat` | JSON stats for the torrent, files, peers, RC4, speed and cache |
| `POST /torrent/cache` | Cache inspection/control (e.g. `{"action":"get","hash":"..."}`) |
| `GET /torrent/metafetch?hash=<40hex>` | Diagnostic metadata lookup by info-hash |
| `GET /torrent/peer?link=...&peer=<ip:port>` | Diagnostic manual peer attachment |

**License**
- The **`serg`** engine is licensed under the **Apache License, Version 2.0** with a **`NOTICE`** file: [LICENSE](modules/torrent-local/LICENSE) · [NOTICE](modules/torrent-local/NOTICE).
- Bundled third-party libraries (`webtorrent`, `bittorrent-protocol`, `bittorrent-dht`, `k-rpc`, `fs-chunk-store`, `torrent-piece`, `parse-torrent`) remain under their original MIT licenses.

</details>

#### External torrent engine: Seedpipe

In addition to the built-in **serg** torrent engine, `sergPlayer` supports an external **[Seedpipe](https://github.com/lieranderl/seedpipe)** server (either the TV app or a LAN server). This is optional — official installation instructions are available from the [Seedpipe author](https://github.com/lieranderl/seedpipe), or you can install it directly from the `sergPlayer` Homebrew Channel repository.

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

> **Tip:** you can configure engine priority (Seedpipe, **serg**, TorrServe) under **Modules → Module management → Torrent engines → Torrent engine priority** using the ↑ / ↓ buttons.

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

#### External video players

On LG webOS TVs you can open videos not only in the built-in `sergPlayer` player, but also in other player apps installed on the TV.

<details>
<summary><b>How to choose and use an external player</b></summary>

- **Default player:** go to **Settings → Playback → Player**. You can keep the built-in player, choose **Ask every time**, or pick a specific app.
- **One-time launch:** during playback or on a playback error, select **External player** on the player toolbar (or on the error screen).
- **Supported players:**
  - built-in LG **Media Player** (works for most video streams);
  - **Pylon** (installed separately via Homebrew Channel — great for heavy files, audio tracks and subtitles);
  - **Kodi** (when installed with remote control enabled);
  - **Web Browser**.
- **Automatic return:** after you close the external player, `sergPlayer` automatically returns to the foreground within a couple of seconds (unless you switched to another app yourself).

</details>

#### Family profiles & cloud sync

`sergPlayer` lets you create separate profiles for each family member (with avatars, 16+ kids mode and PIN) and link multiple TVs into one family group to sync Favorites, Watch History, episode progress and custom skip timecodes.

<details>
<summary><b>Detailed guide: creating profiles and linking other TVs to a family group</b></summary>

**1. Creating and configuring a profile**
1. In the top menu bar (on the right, next to the clock), select the current profile icon.
2. Select **Add profile** and enter a name — the **Edit profile** dialog opens automatically (to edit an existing profile, choose **Edit profile**).
3. Configure the profile options:
   - **Name** and **Icon** (avatar picker);
   - **Kids profile** — filters mature 16+ content from the showcase, catalogs and search;
   - **Profile login PIN** — 4-digit PIN required to enter this profile;
   - **Change-protection PIN** (under **Security**) — protects profile settings and disabling kids mode;
   - **Startup profile** — **Ask**, **Last used**, or a specific profile.

**2. Enabling family cloud sync on the first TV**
1. Open **Profile → Edit profile → Cloud sync**.
2. Select **Enable cloud sync → Create new cloud**.
3. Under **What to sync**, choose which items to sync for the profile: **Favorites**, **History & timecodes**, **Intro skips**, **Audio & subtitles**, **Showcase & category order**.
4. Optionally select **Show recovery code** and save the 16-character code (useful after reinstalling the app or linking a remote TV).

**3. Linking another TV to the family group**
- **With a 4-digit quick pairing code:**
  1. On the **first TV**, open **Profile → Edit profile → Cloud sync** and select **Create pairing code** — a one-time 4-digit code will appear (3 attempts, expires right after pairing).
  2. On the **second TV**, open **Profile → Edit profile → Cloud sync → Enable cloud sync → Connect via quick pairing**.
  3. Enter the 4-digit code — the second TV joins the family group and syncs all profiles and data.
- **With the 16-character recovery code (remote TV or after reinstall):**
  1. On the **second TV**, select **Enable cloud sync → Connect with recovery code** and enter your saved code.
- You can view and remove linked TVs under **Connected devices** in the profile editor.

</details>

#### Torrent engine benchmark on LG webOS

<details>
<summary><b>Live TV benchmark: Seedpipe 1.9.0 (Rust) vs TorrServer MatriX.136 (Go) vs serg v1.91 (Node.js)</b></summary>

Measured by an LLM agent directly on an LG webOS 10.1 TV (`43UA73006LA`, 1.7 GB RAM, ~630 MB available, 4 cores) across **three identical real-world torrents**. All engines ran with default settings, one at a time, using a 15 s streaming window after the first 4 MB.

**Test environment & configuration**

| Engine | Stack / runtime | Cache | Network / notes |
|---|---|---|---|
| **Seedpipe v1.9.0** | **Rust** (native, no GC) | 32 MB RAM (`profile: tv`, `cache_burst: off`) | DHT + PEX + LSD + UPnP + public trackers |
| **TorrServer MatriX.136** | **Go** (native) | 64 MB RAM (`UseDisk: false`) | DHT + PEX + uTP + UPnP enabled (`ConnectionsLimit: 25`) |
| **serg v1.91** *(built-in)* | **Node.js v16** (V8) | 80 MB `/tmp` (`tmpfs` = RAM) | DHT (BEP-43) + public/RU trackers + **MSE/PE RC4** |

**Test 1: 4K 2160p HDR — heavy release (16.8 GB, 9.38 GB episode)**

| Metric | Seedpipe 1.9.0 (Rust) | TorrServer MatriX.136 (Go) | serg v1.91 (Node.js) |
|---|---|---|---|
| Metadata (file list) | **1.00 s** | 9.00 s | 0.01 s\* |
| Video start (first 4 MB) | **1.86 s** | > 25 s (timeout) | 0.09 s\* |
| Stream throughput (15 s window) | 2.28 MB/s | — | **5.30 MB/s** |
| Delivered in window | 40.2 MB | — | **88.2 MB** |
| Seek to 50% (first 4 MB) | **1.72 s** | 3.21 s | 2.70 s |
| Peers / seeders | 11 / 8 | 520 / 17 | **40 / 38** (RC4: 29) |
| Total TV CPU usage (4 cores) | **7.7%** | — | 26.7% |
| **Total TV RAM (peak)** | **42.4 MB** | **108.9 MB** | **190.9 MB** (110.9 RSS + 80.0 tmpfs) |

*\*Metadata/cache for this torrent remained warm from an earlier run — cold startup takes longer.*

**Test 2: 1080p series — active swarm (12.9 GB, 1.95 GB episode)**

| Metric | Seedpipe 1.9.0 (Rust) | TorrServer MatriX.136 (Go) | serg v1.91 (Node.js) |
|---|---|---|---|
| Metadata | 0.84 s | 2.86 s | **0.23 s** |
| Video start (first 4 MB) | 5.47 s | 6.68 s | **2.62 s** |
| Stream throughput (15 s window) | 2.94 MB/s | **7.99 MB/s** | 2.56 MB/s |
| Delivered in window | 48.2 MB | **128.2 MB** | 44.2 MB |
| Seek to 50% (first 4 MB) | 2.09 s | **2.03 s** | 4.13 s |
| Peers / seeders | 40 / 40 | 528 / 16 | 33 / 28 (RC4: 26) |
| Total TV CPU usage (4 cores) | **7.0%** | 30.7% | 20.1% |
| **Total TV RAM (peak)** | **50.4 MB** | **166.0 MB** | **148.5 MB** (92.5 RSS + 56.0 tmpfs) |

**Test 3: 1080p movie — low-seed swarm (3.54 GB, 2–3 seeders)**

| Metric | Seedpipe 1.9.0 (Rust) | TorrServer MatriX.136 (Go) | serg v1.91 (Node.js) |
|---|---|---|---|
| Metadata | > 40 s (timeout) | 15.25 s | **0.23 s** |
| Video start (first 4 MB) | — | 10.42 s | **1.64 s** |
| Stream throughput (15 s window) | — | 2.13 MB/s | **3.54 MB/s** |
| Delivered in window | — | 36.2 MB | **59.2 MB** |
| Seek to 50% (first 4 MB) | — | **1.35 s** | 1.44 s |
| Peers / seeders | — | 3 / 3 | 2 / 2 (RC4: 2) |
| Total TV CPU usage (4 cores) | — | **10.1%** | 26.1% |
| **Total TV RAM (peak)** | — | **124.9 MB** | **158.4 MB** (89.4 RSS + 69.0 tmpfs) |

**TV RAM footprint (1.7 GB total TV RAM)**

| State | Seedpipe 1.9.0 (Rust) | TorrServer MatriX.136 (Go) | serg v1.91 (Node.js + `tmpfs`) |
|---|---|---|---|
| Idle | **5.3 MB** | 30.6 MB | 44.6 MB |
| Peak under load (1080p / 4K) | **42.4 – 50.4 MB** | 108.9 – 166.0 MB | **148.5 – 190.9 MB** |
| 2 s after stopping torrent | **17.4 – 25.9 MB** | 40.4 – 91.5 MB | 89.4 – 93.1 MB RSS (+ `tmpfs` until eviction) |

**Why TorrServer disables several features by default**

Prebuilt TorrServer packages (especially LG webOS ports targeting 1.5–2 GB TVs) often disable **DHT, PEX, uTP, UPnP and disk caching** by default on purpose:
- **Lower RAM & CPU footprint:** DHT and PEX maintain large peer tables that increase memory and CPU usage, raising OOM risk during 4K playback on low-RAM TVs.
- **Less stress on home routers:** heavy UDP traffic (DHT/uTP) and UPnP can overwhelm budget routers and drop connections.
- **Flash storage wear protection:** keeping `UseDisk: false` avoids continuous write wear on the TV's internal flash storage.

The trade-off is slower or failing peer discovery on tracker-less or low-seed torrents. In the benchmark above, TorrServer was tested with DHT, PEX, uTP and UPnP **enabled**.

**Takeaways**

1. **RAM & CPU — Seedpipe 1.9.0 (Rust) leads:** native code without a GC stays at **5.3 MB** idle and **42–50 MB** peak (**7–8% CPU**), **3–4× leaner** on memory than competitors and ideal for avoiding OOM crashes on heavy 4K releases.
2. **serg v1.91 improved substantially over v1.70:** peak RSS dropped from `114–217 MB` to **`89–111 MB`** (`148–191 MB` including `tmpfs`), seeking sped up to **`1.4–4.1 s`**, and **MSE/PE RC4 encryption** plus built-in RU retrackers cleanly streamed the low-seed movie (`3.54 MB/s`, `1.64 s` start) where Seedpipe timed out fetching metadata.
3. **TorrServer MatriX.136 (Go)** with DHT/PEX/uTP enabled reached the highest peak throughput on the active 1080p series (**`7.99 MB/s`**, `2.03 s` seek), at the cost of **`109–166 MB`** RAM and **`~31% CPU`** under full load.

> **Recommended engine priority on webOS:** `1. Seedpipe → 2. serg v1.91 (RC4 fallback)`.

</details>

#### Third-party module API

Full API reference for building third-party parsers, plugins, searchers, engines and themes: **[PLUGIN_API.md](PLUGIN_API.md)**.
