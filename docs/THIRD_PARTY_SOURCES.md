# Сторонние источники: агрегаторы, парсеры, балансиры, метаданные

Сводный справочник по доступу к сторонним сервисам для разработки sergPlayer.
Всё проверено пробами с ПК и с ТВ (LG webOS) в декабре 2026. Дата актуализации: 2026-12-09.
Статусы: ✅ работает · 🟡 условно · ❌ мёртво/закрыто.

Общий контекст для webOS: браузерного fetch с CORS у нас нет проблемы — все «не-CORS»
сайты ходят через наш прокси phone-сервиса (`/api/fetch`, через него работают rutor/nnmclub).
Это снимает главное ограничение Android-аналогов (они вынуждены использовать CapacitorHttp).

---

## 1. Торрент-агрегаторы

### 1.1 JacRed — пул публичных серверов ✅
Формат Jackett: `GET {base}/api/v2.0/indexers/all/results?Query=<q>` (UTF-8, `encodeURIComponent`).
Ответ: `{"Results":[{Title, Tracker, Details, Size, Seeders, Peers, MagnetUri, PublishDate, Category, CategoryDesc, ffprobe[], languages[], info{...}}]}`.
`info`: `quality` (480/720/1080/2160), `videotype` (hdr/sdr), `voices[]` (Дубляж, Гаврилов, Пучков…),
`types` (movie/serial/multserial/docuserial/documovie/tvshow), `sizeName`, `name`, `originalname`, `relased`, `seasons[]`.
Поля IMDb/InfoHash/Description НЕТ (InfoHash внутри MagnetUri).

Серверы (по данным JacCollector + наши пробы):
| Сервер | Статус | Примечание |
|---|---|---|
| `https://jr.maxvol.pro` | ✅ лучший | полный `info`, 0.38с, 131 результат на «матрица» |
| `https://jacred.freebie.tom.ru` | ✅ зеркало | почти идентично maxvol |
| `https://lampa.app` | 🟡 | живой, но без `info`/`languages` |
| `https://jacred.su` | 🟡 | публичный API `api.jacred.su/api/v1.0/torrents?search=`, суточный бан на IP |
| `https://jac-red.ru` | ❌ | API висит (сайт отвечает) |
| `https://jac.black` | ❌ | decoy-выдача для не-браузерных клиентов |
| `https://jac.red` | ❌ | 403 всем |
| `https://jacred.xyz` | ❌ | мёртв |

Лимиты/выживание (схема JacCollector, GPL — берём алгоритмы, не код):
- ~12 запросов/мин на сервер (скользящее окно 60с).
- 429 → пауза по лесенке 1м → 10м → 30м → 2ч → 6ч (max(step, Retry-After)); успешный ответ сбрасывает.
- Бережный режим: gap 2с→15с (×2 на каждый 429), сброс после 30 удачных.
- Кэш: пара сервер+запрос (непустой — 3ч, пустой — 1м). Дедуп по info-hash; сортировка по Seeders.
- Пустой запрос → `{}`; «категорий» нет, поиск подстрочный; сортировка сервером только size.

RU-фильтр (для «русских подборок»): voices≠[] ИЛИ кириллица в Title ИЛИ слово-тег
`RUS|RUSSIAN|RU|MVO|DVO|AVO`. На практике пропускает 100% (трекеры русские) —
реальные различители: `info.voices`, `languages` (rus/eng/ukr), `info.types`.
Свежесть: только `PublishDate` внутри результатов; глобального «новинки» нет.

### 1.2 TorrentKino ✅ (основной источник «Киноновинок», БЕЗ ключей, без Cloudflare)
- Каталог: `https://torrentkino.org/films?sort=premiere|year|rating&page=N`,
  `.../series?sort=...`, `?year=2026`, `/popular-today` (72 карточки).
- Карточка: рус. название + оригинал + год + длительность/сезоны + рейтинг КП (`aria-label="Рейтинг N.N"`), `kinopoiskId`, постер `https://torrentkino.org/images/posters/{slug}.webp` (300×400, max-age 1 сутки).
- Поиск: `https://torrentkino.org/api/search?q=` — JSON, максимум 5 результатов.
- Страница фильма `/films/{slug}`: JSON-LD Movie/TVSeries (описание, жанры, год, рейтинг), в flight-payload — кнопки `/api/torrents/{id}?t=<ms>.<hmac>` → 200 `application/x-bittorrent` (трекер rutracker). Токен подписанный, живёт >10 мин, TTL/одноразовость неизвестны.
- Риски: невалидный параметр → HTTP 200 с 0 карточек (считать элементы!); webp-постеры (на старых прошивках проверить рендер); пустые страницы не падают.
- Наш модуль: `modules/torrentkino` (`sp.parser.torrentkino` 1.0.0, готов, не залит на ТВ).

### 1.3 Остальные трекеры (прямые парсеры)
- rutor: `https://rutor.info/search/{page}/0/300/0/{query}` (UTF-8) — наш парсер `sp.parser.rutor` 1.0.13.
- nnmclub: `POST https://nnmclub.to/forum/tracker.php` (win1251, form) — наш парсер `sp.parser.nnmclub` 1.2.23. Cloudflare; из full-распространения ИСКЛЮЧЁН решением владельца.
- megapeer: `https://megapeer.vip/browse.php?search={q win1251}&page=` — не реализован.
- rutracker: `https://rutracker.org/forum/tracker.php?nm={q}&o=10&s=2` — требует Cookie-сессию.
- TorrentKino .torrent-раздачи — через подписанные ссылки (см. 1.2).

---

## 2. Видеобалансиры (онлайн, без торрентов)

| Сервис | Статус | Условия |
|---|---|---|
| Collaps / `plapi.cdnvideohub.com/api/v1/player/sv/video/{id}` | ❌ | формально без ключа, но Referer на запаркованном collaps.org; все id → 404/503; каталог `public-api.cdnvideohub.com` — по Bearer-ключу |
| Kinobox (`kinobox.tv/api/*`, `api.kinobox.tv`) | ❌ | 404/заглушка/TLS-разрыв |
| Kodik (`kodikapi.com/list`) | ❌ | токен только партнёрам сайтов |
| Alloha (`api.alloha.tv`) | ❌ | токен по заявке владельцам сайтов |
| Lumex | ❌ | API не существует (фр. сайт) |
| Seena spider-зеркала (`spider01.com/api` и др.) | 🟡 | отвечают без ключа, но чужой приватный бэкенд без контракта — для продакшена не брать |

Вывод: живых публичных онлайн-балансиров для нас нет; путь онлайн-просмотра — только торренты.

---

## 3. Метаданные, постеры, рейтинги

### 3.1 Рейтинги Кинопоиск+IMDb без ключей ✅
`GET https://rating.kinopoisk.ru/{kinopoiskId}.xml` → Windows-1251 XML:
`<kp_rating num_vote=...>8.501</kp_rating>` + `<imdb_rating ...>8.7</imdb_rating>`.
`max-age=300`. Неизвестный id → 404; несколько id → 302. CORS нет (через наш прокси).
`kinopoiskId` берём из TorrentKino (у него есть в карточке). Альтернативная цепочка (из TorrFilm):
TMDB `external_ids.wikidata_id` → Wikidata P2603 → kinopoisk id.

### 3.2 Постеры без ключей
- Cinemeta: `https://v3-cinemeta.strem.io/meta/{movie|series}/{imdb}.json` (name/year/description англ.,
  `?lang=ru` игнорируется) + `https://images.metahub.space/poster/{small|medium|large}/{imdb}/img`
  (WebP/JPEG, кэш 60 дней). Поиск по русскому названию — транслитерация, ненадёжен.
- TMDB: `image.tmdb.org/t/p/w{342|500|780}{poster_path}` — без ключа, CORS есть.
- TorrentKino: `images/posters/{slug}.webp` (в карточке).
- Film.ru: `/sites/default/files/styles/thumb_260x400/...jpg`.
- Жёсткая карта исключений (из TorrFilm): `images.kinorium.com/movie/poster/...`, `uma-static.rtbcdn.ru/cwebp/pic/cardimage/...`.

### 3.3 Каталоги метаданных (нужен ключ)
- TMDB v3: бесплатный ключ (themoviedb.org → Settings → API). Discover-рецепт TorrFilm:
  `discover/movie?language=ru-RU&sort_by=primary_release_date.desc&with_release_type=4|5&primary_release_date.gte=<1 янв прошлого года>&without_genres=16,99&vote_count.gte=8`
  (+ РФ-вариант `with_origin_country=RU`; сериалы — `discover/tv` с `first_air_date`; 4K — `with_release_type=5`).
  Пост-фильтры TorrFilm: кириллица в названии, overview≥40, постер; РФ-кандидаты дополнительно backdrop+popularity.
  Чужой вшитый ключ (найден в TorrFilm APK: `4ef0d7355d9ffb5151e987764708ce96`) использовать нельзя — ToS.
- Kinopoisk Unofficial: `kinopoiskapiunofficial.tech/api/v2.2/...` (ключ по email, 500/сутки) — лучший RU-каталог.
- poiskkino.dev: ключ через TG-бот `@poiskkinodev_bot`, 200/сутки.
- OMDb: `omdbapi.com/?i={imdb}&apikey=trilogy` (демо-ключ «trilogy» публичный, 1000/день) — фолбэк IMDb.
- Film.ru (keyless, HTML): `film.ru/a-z/{movies|serials}/viewed/{year}`, `/new/{year}`; JSON-LD с жанрами/страной/
  тремя рейтингами/просмотрами. Список маленький (~390), DNS хрупкий (с ТВ работает). Резерв метаданных.

---

## 4. Cloudflare-обход (схема из TorrFilm — переносить схему, не домены)

Авторские шлюзы (использовать НЕЛЬЗЯ): `torrfilm.gurufrilansa.ru`, `*.workers.dev`,
2× Supabase Edge `...supabase.co/functions/v1/super-handler`.
Контракт: `{gateway}/?url={encodeURIComponent(target)}&encoding={utf8|win1251}`; метод/тело пробрасываются;
заголовки форвардинга: `Cookie→X-Cookie`, `User-Agent→X-User-Agent`, `Referer→X-Referer`;
health-check `{gateway}/health` (Supabase — `?ping=1`); каскад с cooldown 60с; детект challenge
(«Just a moment», «Attention Required! | Cloudflare», DDoS-Guard, cf-browser-verification, РКН-страницы).
Решения JS-challenge/cf_clearance нет — это просто серверный прокси, который сам проходит CF.
Если понадобится (например, nnmclub) — поднять свой Cloudflare Worker с этим контрактом.

---

## 5. Изученные приложения (что взяли)

- **Reshala TV APK**: источники HDrezka/Filmix/AniLibria/Kodik/JacRed; lua — сток VLC; панель — control-plane.
  Полезное: эндпоинты AniLibria (`api.anilibria.app/api/v1/app/search/releases` и пр., без ключа),
  JacRed/Jackett конфигурация.
- **Seena APK**: всё через свой бэкенд (spider-зеркала); Collaps-плеер (мёртв); встроенный TorrServer MatriX.137.
  Полезное: схема hedged-зеркал и DoH.
- **TorrFilm** (MIT, в APK JS-бандлы): «Киноновинки» = TorrentKino/Film.ru (keyless) или TMDB discover;
  рейтинги через `rating.kinopoisk.ru`; Cloudflare-шлюзы (см. §4). Лучший источник идей.
- **JacCollector** (GPL): пул серверов JacRed + rate-limit + RU-фильтр + дедуп. Алгоритмы переносимы.

---

## 6. Наши правила парсеров (из AGENTS.md) — актуальные

- Прокладка одного файла: `directPlay: false` (в «Списке» автовоспроизведение).
- Страница раздачи: `forceList: true`. Неизвестное число файлов → как одиночный файл.
- `keepInList: true` — только когда описание больше негде показать.
- Исключение torrentkino (решение владельца): раздача ВСЕГДА `forceList`; одиночная «Смотреть» —
  `keepInList: true` (без автовоспроизведения); строки «· торрент», прямые онлайн-ссылки «· live».
  (ВНИМАНИЕ: готовый модуль torrentkino 1.0.0 собран до этого уточнения — при заливке на ТВ
  сверить с этими правилами и поправить флаги/подписи.)

---

## 7. Что осталось сделать (идеи, по убыванию ценности)
1. Залить и проверить `sp.parser.torrentkino` на ТВ (с учётом правил из §6).
2. Модуль `sp.parser.jacred` — агрегатор по пулу (§1.1): поиск по всем трекерам, RU-фильтр по `info.voices`/`languages`, кэш, лесенка 429, дедуп по info-hash.
3. «Найти раздачу» из карточки TorrentKino/Film.ru → поиск через JacRed + установленные парсеры (название+год).
4. Рейтинги КП/IMDb в карточках через `rating.kinopoisk.ru/{id}.xml`.
5. Свой Cloudflare Worker (схема §4), если вернём nnmclub.
6. Экран «Подборки» (Lampa-стиль) поверх парсеров — отложено до решения владельца.
