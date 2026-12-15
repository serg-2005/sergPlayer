# Локальный torrent-движок на ТВ (модуль sp.torrent.local)

sergPlayer может проигрывать magnet/torrent-ссылки **без внешнего TorrServer**:
torrent-движок работает прямо на телевизоре. Вся torrent-логика находится
**в обычном модуле** `sp.torrent.local` — магазинный ipk приложения остаётся
чистым, а движок исполняется внутри уже существующего phone-сервиса через его
generic Node-хост.

## Архитектура: один магазинный ipk + модуль

```
┌────────────────────────── TV (webOS) ───────────────────────────┐
│                                                                  │
│  Приложение com.serg4.player (МАГАЗИННЫЙ ipk: app + phone-сервис)│
│    └─ модуль sp.torrent.local (modules/torrent-local, zip)       │
│         • main.js — плагин: registerEngine / registerUrlHandler /│
│           registerInfoProvider / registerSettings                │
│         • engine.js — БАНДЛ: весь torrent-движок одним файлом    │
│           (webtorrent 1.9.7, TCP + DHT, чистый JS)               │
│         │  sp.service.start() → {port, token}                    │
│         │  POST /api/node-module (engine.js, base64)             │
│         │  POST /api/node-engine-start                           │
│         ▼                                                        │
│  Phone-сервис com.serg4.player.phone (generic Node-хост)         │
│    └─ new Function(whitelist-require, __spNode, code)            │
│         • /torrent/echo, /torrent/stream?m3u,                    │
│           /torrent/stream/<file>?play|stat, /torrent/cache       │
│         • один WebTorrent-клиент, кэш по infoHash (5),           │
│           memory chunk store, idle 10 мин                        │
└──────────────────────────────────────────────────────────────────┘
```

- **В ipk нет torrent-кода.** Phone-сервис (`service/phone-service.js`) — это
  generic рантайм: он принимает файлы движка через HTTP/Luna
  (`/api/node-module`, `/api/node-engine-start`, `/api/node-engine-stop`),
  компилирует их `new Function('require', '__spNode', 'module', 'exports',
  code)` и отдаёт движку сырые HTTP-запросы под зарегистрированным им mount
  (`/torrent`). Whitelist из встроенных модулей Node (http, https, net, dgram,
  dns, tls, crypto, events, stream, buffer, os, path, url, util, zlib,
  querystring, string_decoder, timers, fs, tty, constants) — произвольный
  `require` npm-пакетов невозможен. Управляющие роуты доступны только с
  самого ТВ (isLocalRequest) и требуют `?room`-токен.
- **Модуль** (`modules/torrent-local/main.js`) — обычный JS-модуль. При старте
  вызывает `sp.service.start()` (запуск phone-сервиса, возвращает
  `{port, token}`), читает `engine.js` через `sp.files.read`, заливает его в
  хост и стартует движок; проверяет `GET /torrent/echo`. Загрузка идемпотентна
  и повторяется при каждом старте сервиса (сервис мог перезапуститься и
  забыть модуль). Пока движок активен, модуль держит keepalive
  (`sp.service.keepAlive` — Luna-вызов каждые 5 минут, сбрасывает
  activity-timer webOS). Если сервиса нет (не webOS, сломанный ipk) или движок
  не поднялся — модуль **не ломает приложение**: статус `unavailable`, его
  `test`/`matchSource` возвращают `false`, и torrent-ссылки естественно
  перехватывает внешний `sp.torrserve` (если установлен).
- **Движок** (`modules/torrent-local/src/engine.js` → собирается esbuild в
  один файл `engine.js`): чистый JS `webtorrent@1.9.7` (MIT, TCP + DHT, без
  нативных аддонов). Кэш торрентов по infoHash (лимит 5, LRU-вытеснение),
  чанки хранятся в памяти (memory chunk store, без записи на диск), клиент
  уничтожается после 10 минут простоя и создаётся заново по требованию.

### Сборка модуля

```bash
cd app && npm install          # esbuild + webtorrent/bittorrent-tracker (dev, для бандла и тестов)
cd .. && node modules/build.mjs sp.torrent.local
# → modules/dist/sp.torrent.local-2.0.0.zip (engine.js внутри, ~270 КБ в zip)
```

`build.mjs` видит `manifest.nodeEngine.entry` и вызывает esbuild
(`bundle:true, platform:'node', target:'node8', format:'cjs'`): npm-зависимости
(webtorrent и его дерево) зашиваются в один файл, `require("http")` и прочие
встроенные модули Node остаются вызовами — их обслуживает whitelist-require
хоста. Размер engine.js ≈ 1.3 МБ (лимит модуля — 5 МБ).

## Три причины, почему движок живёт в модуле, а не в ipk

1. **Магазинная политика.** Встроенный torrent-клиент нарушает правила LG
   Content Store (содействие пиратству — это business call владельца). Модуль
   ставит сам пользователь, как и любой другой модуль.
2. **Размер и аудит.** Бандл webtorrent с десятками транзитивных зависимостей
   (~1.3 МБ) не раздувает ipk и не проходит магазинный аудит; модуль
   распространяется через обычный канал модулей.
3. **Один артефакт.** Раньше было три варианта ipk (store/full/companion) и
   отдельный сервис `com.serg4.player.torrent.engine`. Теперь вариант один:
   `node tools/package-variants.mjs --full` (`ares-package MyTVApp service -o .`), а
   torrent-возможность добавляется установкой модуля — без root, без второго
   ipk, без внешнего TorrServer.

> Оговорка о модерации: установка модуля `sp.torrent.local` — это явный выбор
> пользователя, но torrent-клиент может использоваться и для нелегального
> контента. Распространяя этот модуль, убедитесь, что это допустимо в вашей
> юрисдикции и для вашего канала дистрибуции.

## Приоритет и fallback при двух плагинах

Реестр (`app/src/modules/registry.ts`) берёт **первый** совпавший
движок/обработчик в порядке регистрации (= порядке установки). Поэтому:

- `test`/`matchSource` плагина `sp.torrent.local` возвращают `true` только
  когда `enabled && preferLocal && ready`. Если локальный движок недоступен —
  срабатывает внешний `sp.torrserve` (естественный fallback).
- Если установлены **оба** плагина и оба готовы, ставьте `sp.torrent.local`
  **первым** (или отключите внешний TorrServe), чтобы локальный выигрывал.
  Настройка `preferLocal` (по умолчанию `true`) управляет приоритетом.

## Риск версии Node на webOS

Node в сервисном рантайме webOS старый (зависит от прошивки). Бандл собирается
с `target:'node8'`; `webtorrent@1.9.7` — чистый JS (TCP + DHT), нативные аддоны
не нужны (`utp-native`, `bufferutil`, `utf-8-validate` опциональны и безопасно
пропускаются). Если что-то всё же не загрузится на очень старом Node — движок
просто не стартует, модуль помечает себя недоступным и уходит на внешний
TorrServer; приложение не падает.

## Как проверить на ТВ

1. Собрать ipk: `node tools/package-variants.mjs` → `com.serg4.player_<version>_all.ipk`.
2. Установить ipk на ТВ (`ares-install` или через Developer Mode).
3. Собрать модуль (`node modules/build.mjs sp.torrent.local`) и установить
   `modules/dist/sp.torrent.local-2.0.0.zip` через страницу телефона или
   установщик модулей в приложении.
4. В «Настройки → Torrent (локально)»: `enabled` включён, статус `ready`,
   в поле порта — фактический порт сервиса.
5. Открыть magnet-ссылку (например из RUTOR или обычного M3U): должен
   появиться выбор файла, затем воспроизведение с карточкой буферизации
   (процент, скорость, пиры/сидеры). Внешний TorrServer при этом не нужен.
6. Проверить движок напрямую с ТВ (если есть shell): открыть страницу
   телефона («Источники → С телефона»), узнать порт/токен и выполнить
   `curl "http://127.0.0.1:<port>/torrent/echo?room=<token>"` →
   `sergPlayer-local/1.0`.

Локально (desktop) движок проверяется интеграционным тестом:
`cd app && npm run test:torrent` (реальные байты, Range 206, stat, cache).

## API движка (совместимый subset TorrServer, под mount /torrent)

- `GET /torrent/echo` → текст `sergPlayer-local/1.0`
- `GET /torrent/stream?m3u&link=<magnet|http .torrent>` → M3U список файлов
  (`#EXTINF` + `http://<host>/torrent/stream/<name>?link=..&index=i&play&room=..`).
- `GET /torrent/stream/<name>?link=..&index=i&play` → байты файла с HTTP Range
  (`206`, `Content-Range`, `Accept-Ranges`, `Content-Type` по расширению).
- `GET /torrent/stream/<name>?link=..&index=i&stat` → JSON
  `{hash, active_peers, total_peers, connected_seeders, download_speed,
  bytes_read, file_stats:[{Id, Path, Length, PreloadBytes, PreloadSize, Peers,
  Seeders, DownloadSpeed}]}`.
- `POST /torrent/cache {"action":"get","hash":"<infoHash>"}` → `{Capacity, Filled}`.

Все запросы требуют `?room`-токен и приходят только с самого ТВ (как и
остальные `/api/*` роуты сервиса). Ограничения: максимум 5 одновременных
торрентов (LRU); таймаут метаданных 90 с с повторным раундом (для магнитов
автоматически добавляются публичные трекеры); idle-уничтожение клиента
10 мин; чанки в памяти (не пишутся на диск).

Память и кэш. Куски торрента хранятся **на диске** (скользящее окно
~160 МБ в каталоге `os.tmpdir()/sergplayer-torrent`), а не в RAM — поэтому
воспроизведение и перемотка не исчерпывают память сервиса, а перемотка назад
читается из кэша мгновенно в пределах окна. Если дисковый путь недоступен
(tmpfs или свободно < 1 ГБ), движок автоматически откатывается на кэш в
памяти с LRU-лимитом 96 МБ (из-за политики «не вытеснять forward-буфер»
равновесный размер — ~130 МБ, это проверено на ТВ: MemAvailable не ниже
~260 МБ, OOM нет).
Качаются **только диапазоны, запрошенные плеером** (после получения
метаданных общая выборка webtorrent снимается). Поток отдаётся **целиком по
одному непрерывному соединению** — нативному плееру ТВ нужен непрерывный
прогрессивный поток для правильной длительности и перемотки (окно с
закрытием соединения после N байт плеер воспринимал как конец медиа:
ползунок улетал в конец, воспроизведение замирало). Чтобы webview не
буферизовал весь фильм в RAM (OOM-падение), выдача **ограничена по скорости**
(~8 МБ/с): соединение непрерывное, но данные поступают дозированно, что
ограничивает и буфер плеера, и скорость наполнения кэша. Вызов
`torrent.critical()` не используется (ломал перемотку). Активные торренты
ограничены 5 (LRU), простаивающий клиент уничтожается через 10 мин вместе с
файлами кэша. RAM сервиса минимизирован: `storeCacheSlots: 0`, `maxConns: 15`.
Размер кэша виден в `GET /torrent/info` → `memory` (`disk:true`) и в
индикаторе поверх плеера («Кэш N/512 МБ»).

## Известные ограничения (проверено на webOS)

- Перемотка **назад** работает только в пределах кэш-окна (160 МБ на диске,
  96 МБ в RAM-фолбэке). Для позиции вне окна нужные опорные кадры уже
  вытеснены, а повторная докачка с пиров ненадёжна (SCAN timeout) —
  плеер показывает ошибку/зависание. Перемотка назад на любое расстояние
  требует неограниченного кэша на диске (модель TorrServer с полным файлом).
- Потолок скачивания ~8 МБ/с (~64 Мбит/с): при битрейте выше ~50 Мбит/с
  возможны периодические паузы на буферизацию.

## Generic Node-хост phone-сервиса (для разработчиков модулей)

См. docs/PLUGINS.md → «Node-движок модуля (nodeEngine)». Кратко:

- `POST /api/node-module` — `{moduleId, entry, files:{name:base64}, mount?}`:
  id по `^[a-z0-9][a-z0-9._-]{1,63}$`, entry ≤ 80 символов, ≤ 20 файлов,
  суммарно декодированных ≤ 5 МБ; перезапись по moduleId.
- `POST /api/node-engine-start` — `{moduleId}`: компиляция `files[entry]`
  (`new Function('require','__spNode','module','exports', code)`), вызов с
  whitelist-require и `__spNode = {storage:{get,set}, log(msg), stop()}`.
  Движок возвращает `handler(req,res)` либо `{handler, stop}`.
- `POST /api/node-engine-stop` — остановка активного движка.
- Пока движок активен, все запросы под его mount отдаются ему напрямую
  (сырые req/res); исключение handler не роняет сервис (→ 500).
- Дубли Luna: `putNodeModule`, `startNodeEngine`, `stopNodeEngine`.

## Лицензия

Код модуля (main.js, engine.js) — MIT. `webtorrent` и его зависимости —
MIT/ISC/BSD (см. `THIRD_PARTY_NOTICES.md`); они находятся **в модуле**, а не в
ipk. Нативные аддоны (`wrtc`, `utp-native`) не используются: движок работает
на чистом JS `webtorrent` (TCP + DHT).
