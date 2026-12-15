# LazyMediaDeluxe v3.486 — Справочник API, парсеров, зеркал и механизмов работы

Документ составлен по результатам статического анализа `d:\test\webos\LazyMediaDeluxe_ver3.486.apk` (`classes.dex` + `classes2.dex`, расшифровка строковых констант `io.michaelrocks.paranoid` и дополнительно зашифрованных строк `Base64 + XOR 0x4d`). Предназначен как техническая база для развития существующих и создания новых парсеров в **sergPlayer**.

---

## 1. Обзор APK и структура кода

- **Пакет:** `com.lazycatsoftware.lazymediadeluxe` (версия `3.486`).
- **Состав кода:** `classes.dex` (`8 511 384` байт) и `classes2.dex` (`6 656 512` байт), без JS-бандлов и `assets`.
- **Защита строк:**
  - `io.michaelrocks.paranoid`: 9 чанков по 8191 символ в `Lobf/od;` (`<clinit>`), декодер в `Lobf/pd;` и генератор состояний в `Lobf/qo0;`.
  - Поверх `Paranoid` часть чувствительных URL, токенов и ключей дополнительно закодирована в **Base64 поверх побайтового `XOR 0x4d`** (характерный префикс `JTk5...` → `http...` / `https...`).
- **Архитектура парсеров:**
  - В `com.lazycatsoftware.mediaservices.content.*` находятся ~35 каталожных парсеров в виде пар классов `*_ListArticles` (списки/поиск) и `*_Article` (карточка, сезоны, потоки, отзывы), работающих через `okhttp3` + `jsoup` + `gson`.
  - Имена классов контента и многие CSS-селекторы **не обфусцированы**.
  - Общая логика балансеров (поиск видео по `kp_id` — Кинопоиск ID, либо по названию) вынесена в классы `Lobf/*` и `loaders/balancers/videasy/VideasyExtractor`.

---

## 2. Реестр всех API, балансеров и каталогов

### 2.1. Балансеры по `kp_id` (Kinopoisk ID) и агрегаторы плееров

| Балансер / Агрегатор | Класс(ы) | Эндпоинты и параметры | Заголовки / Токены / Особенности декодирования |
|---|---|---|---|
| **WebPlayers aggregator** | `Lobf/r7;` | `https://p.linkpp.ink/api/players?kinopoisk={s}` | Агрегатор ссылок на плееры по `kp_id` (`webplayers_api`). Строка URL зашифрована XOR `0x4d`. |
| **Lumex** | `Lobf/r7;` | `https://portal.lumex.host/api/short?api_token=681da58c485e716fdb21f6a1b7e238f3&kinopoisk_id={s}` | Встроенный `api_token`. |
| **HDVB** | `Lobf/r7;`, `Lobf/ss;` | `https://apivb.com/api/videos.json?id_kp={s}&token=9ef2ece79ba88d8a774b24230c1dbd52`<br>`/api/playlist.json?token={t}&key={k}&hash={h}&method=getkey`<br>`/api/playlist.json?token={t}&key={k}&hash={h}&key2={k2}`<br>`/api_system/getfile.php?token={t}&key={k}&hash={h}&method=getkey&{suf}` | Поля ответа: `title_ru`, `quality`, `translator`, `iframe_url`, `serial_episodes`, `season_number`, `s=&e=`. Заголовки: `Referer: https://kinolordfilm.com` (или `http://google.com`), `User-Agent`. Итоговый формат: `hls • auto`. |
| **Alloha** | `Lobf/zh;` | `https://api.alloha.tv/?token=04941a9a3ca3ac16e2b4327347bbc1&kp={s}` | Строка URL с токеном зашифрована XOR `0x4d`. |
| **Kodik** | `Lobf/zy;` | `https://kodik-api.com/search?token={t}&strict=true&kinopoisk_id={s}`<br>`https://kodik-api.com/search?token={t}&strict=true&title={s}`<br>Плеер/резолвер: `https://kodikplayer.com/ftor` | Дефолтный токен: `f8cb57307cf4a3da8d32de08e0938cbe`. Со страницы плеера вытаскивает `domain`, `d_sign`, `pd`, `pd_sign`, `ref`, `ref_sign`, `vInfo.type`, `vInfo.hash`, `vInfo.id`, `bad_user=false`, `hash2`. Ссылки `links[].src` декодируются подстановочным шифром со сдвигом алфавита (ROT-18 для `[A-Za-z]`, цифры `0-9` без сдвига). |
| **Videoseed** | `Lobf/r7;` | `https://videoseed.tv/apiv2.php?item=movie&token=a82f44b1b020395e7677d9c9132116d6&kp={s}` | Встроенный `token`. |
| **CDNVideoHub** | `Lobf/sb;` | `https://plapi.cdnvideohub.com/api/v1/player/sv/playlist?pub=1&aggr=kp&id={s}`<br>`https://plapi.cdnvideohub.com/api/v1/player/sv/video/{s}?vt={vt}` | `Referer: https://reyoho.ru/` |
| **Zombie / Variyt** | `Lobf/ei1;`, `SEASONVAR_ZONE_Article` | `https://api.variyt.ws` | `Origin: https://kinokrad.my`, браузерные `sec-ch-ua` (Chrome 142) / `sec-fetch-*`. Декодирование строк: подстановочный алфавит `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz` → `DlChEXitLONYRkFjAsnBbymWzSHMqKPgQZpvwerofJTVdIuUcxaG`. Парсит `hls:`, `dash:`, `seasons:`, `cc: [{url:...}]`, `qualityByWidth:`. |
| **Allegro / Veo** | `Lobf/l81;` | `https://tazaromikaz.link/balancer-api/proxy/playlists/catalog-api/`<br>`/contents/{s}`<br>`/contents/{s}/seasons`<br>`/episodes?content-id={s}` | Заголовок `'DLE-API-TOKEN'`. При необходимости проксируется через `https://proxy-production-5464.up.railway.app/{s}` (XOR `0x4d`). Поля: `hasMultipleEpisodes`, `episodeVariants`, `filepath`, `originalTitle`. |
| **Ashdi / Tortuga (UA)** | `Lobf/oO0OO00;` | `https://base.ashdi.vip/api/product/read_api.php?kinopoisk={s}`<br>`https://ashdi.vip/vod/{s}`<br>Fallback поиск: `https://kinoukr.tv/main/` и `/engine/lazydev/dle_search/ajax.php?story={s}&dle_hash={h}&thisUrl=/main/` | Для `kinoukr.tv`: вытаскивает `dle_login_hash`, отправляет `X-Requested-With: XMLHttpRequest`, `Origin: https://kinoukr.tv/main/`, `Cookie: onlyforkinoukr=1;`, далее парсит `iframe[src*=ashdi]`, `file:'...'`, `subtitle:"..."`. Также использует поиск `themoviedb.org/search/trending?language=uk-UA&query={s}`. |
| **LostFilm / Zeflix** | `Lobf/u00;` | `https://zeflix.online/iplayer/videodb.php?kp={s}` | `Referer: https://zeflix.online/`. Парсит `result.seasons[].episodes[]` или `file:"..."` / `file:[...]`. |
| **Collaps** | `Lobf/u5;` | Ифрейм-плеер Collaps | Парсинг `playlist:`, `hls: "..."`, `?hls=native`. |
| **Vidnest / Videasy** | `VideasyExtractor`, `Lobf/zh;` | `https://vidnest.pro/api/stream/v1/` (и `/subtitles/`)<br>Доп. домены: `https://videasy.xyz/embed/`, `https://player.cinezo.live`, `https://ghostflix.st`, `https://vidbolt.st/` | `User-Agent`: Chrome 131, `Referer: https://vidnest.pro/`, заголовок `x-player-key: 3a67e8866ae1d2bb9e81fe7f73315a56eb3bdf5e3e755c7554c8be6910aa6b13`. Ответ расшифровывается `AES/CTR/NoPadding` ключом `79f8dd4e6917a0b9de2574f99db9d06ccbc18d2b7dc1bf1f3ca91c056987b4cf`. |

**Прочие эндпоинты и домены балансеров/метаданных из APK:**
- `https://stormo.online/api_player.php?kp_id={s}`
- `https://cinemar.cc/api/playlist/load`
- `https://api.kinogram.best/`
- `https://api.synchroncode.com`
- `https://api7ge.armadyne.xyz/v1/` (`https://emblix.xyz/`)
- `https://api.cdngig.net/api/`
- `https://api.twemd.ws` (XOR `0x4d`)
- `http://api.kinosha.se/getplay`
- `http://farsihd.info/serial/{s1}/iframe?t={s2}&d=octopushome.org`
- `https://kinomix.web.app/`
- `https://kinopoiskapiunofficial.tech/api/v2.2/`
- `https://tomion.org/gt/{s}` (XOR `0x4d`)
- `https://zseek.ru` (XOR `0x4d`)

### 2.2. Каталожные JSON API

| Сервис | Класс(ы) | Базовые URL и эндпоинты | Заголовки / Примечания |
|---|---|---|---|
| **AniLibria / AniLiberty** | `Lobf/o0O00oO0;`, `ANILIBRIA_V1_*`, `ANILIBRIA_V3_*` | `https://api.anilibria.app/api/v1/app/search/releases?query={s}`<br>`https://api.anilibria.app/api/v1/anime/releases/{s}`<br>`https://api.anilibria.tv/v3`<br>`https://aniliberty.top`<br>`https://wwnd.space/public/api/index.php` | По `anime/releases/{id}` напрямую отдаёт массив `episodes[]` с полями `hls_480`, `hls_720`, `hls_1080` — идеальный кандидат для нового модуля под `sp.engine.jsonapi`. |
| **Zona (Android API)** | `ZONA_ListArticles`, `ZONA_Article` | `https://android1.mzona.net/api/v1/`<br>`https://zona.mobi/` / `https://zonafilm.ru` | `User-Agent: Zona/1.10.2 (...)`. |
| **Zombie-Film** | `Lobf/gv;`, `Services` | `https://zombie-film.com/?[C]&sortBy=[O]&page=[P]&per-page=42&ref=https:%2F%2Fzombie-film.com&_format=json`<br>`https://api.zombie-film.live/v2/franchise` | JSON-выдача каталога при `_format=json`. |
| **Filmix Partner API** | `Lobf/ti;` | `http://185.200.198.11/partner_api/` (`list`, `film/{id}/details`, `video_links/{id}`, `film/{id}/torrents`, `request-token`, `profile/login`) | Заголовок `X-FX-Token` (подробно в разделе 3). |

### 2.3. HTML-каталоги и торрент-трекеры

- **Онлайн-кинотеатры (Jsoup-парсеры):**
  - **HDRezka** (`rezka.ag`, `hdrezka.ag`, `rezka.si`, `rezka.fi`, `rezka-ua.org`, `hdrzk.org`, `http://hdrezka-fly.net`): использует заголовки `X-Hdrezka-Android-App`, `X-Hdrezka-Android-App-Version`, куки `dle_user_token`, комментарии через `/ajax/get_comments/?t={t}&news_id={id}&cstart=1&type=0&comment_id=0&skin=hdrezka`.
  - **KinoGo** (`https://kinogo.baby`, `https://kinogo.online/`).
  - **LordFilm** (`https://kinolordfilm.com`), **LostFilm** (`http://lostfilmaa.net`), **Zetflix** (`https://go.zet-flix.online`), **Eneyida** (`https://eneyida.tv`), **KinoKong** (`https://kinokong.org`), **KinoBase** (`http://kinobase.org`), **BigFilm** (`https://bigfilm.tv`), **Filmozavr** (`http://filmozavr.com`), **KinoVod** (`https://kinovod.net`, `https://kinovod.pro/search?query={s}`), **FanSerials** (`https://1fanserials.org`), **KinoVibe** (`https://kinovibe.cc/?do=search&subaction=search&titleonly=3&story={s}`), **KinoLive** (`http://212.113.38.100/hls/`, `http://ghtfplayer.online`), **Seasonvar** (`https://seasonvar.ru`).
- **Торрент-трекеры и агрегаторы из APK:**
  - `rutor.info` / `rutor.is` / `rutor.org` (`Lobf/mo0;`)
  - `nnmclub.to` (`Lobf/na0;`)
  - `torrentkino.org` (`Lobf/ky0;`)
  - `megapeer.vip` (`Lobf/x00;`)
  - `fasttorents.net` (`/engine/modules/search-torrents/search.php?fraza={s}&id={id}&search_ok=go_search`, `Lobf/s61;`)
  - `searchtor.to` (`Lobf/mr0;`)
  - `bt4gprx.com` (`Lobf/O0000000;`)
  - `piratebay.live` / `tpb.party` (`Lobf/df0;`)
  - `tragtorr.in` (`http://tragtorr.in/pars/rt/action.php?search={s}&cod={c}`, `http://tragtorr.in/search/{s}`, `Lobf/no0;` — прокси поиска RuTracker).

---

## 3. Разбор Filmix и сравнение с `sp.parser.filmix`

### Как работает наш `modules/filmix/main.js` сейчас
1. Каталог, разделы и поиск берутся анонимно с `http://filmixapp.cyou/api/v2/` (`User-Agent: okhttp/3.12.0`, `user_dev_name=forkplayer`).
2. Для получения видеопотоков парсер логинится через веб-форму `POST https://filmix.gg/` (сохраняя `dle_user_id` cookie), открывает страницу поста и шлёт `POST https://filmix.gg/api/movies/player-data?t=...`.
3. Из-за жёсткого rate-limit веб-сайта в модуле стоят принудительные паузы `pace()` по 1.5 сек, но даже с ними веб-эндпоинт регулярно отвечает **HTTP 429**.

### Как работает Filmix в LazyMediaDeluxe (`Lobf/ti;` + fallback `FILMIX_*_SITE`)
В APK используется **два контура**:

1. **Основной — Partner API по прямому IP:**
   - **Базовый URL** (XOR `0x4d`): `http://185.200.198.11/partner_api/`
   - **Заголовок авторизации:** `X-FX-Token`
   - **Встроенные ключи/токены** (расшифрованы XOR `0x4d`):
     - `38a8432b32821eab153d7ffe9a6d88a0`
     - `RrHeXvfBkRs8wPkeE7cgeJ9AYD42E6wseg4L7E3f4va6w6W8`
     - `e0f133fb6bf87d6c12685cc7c317cec4`
   - **Методы Partner API:**
     - `request-token?user_name={login}&user_passw={pass}&key={key}&token={token}` — авторизация по логину/паролю.
     - `profile/login` — проверка профиля (`status: "ok"`, `login`, `is_pro`, `is_pro_plus`, `pro_date`).
     - `list?{params}` — списки/фильтрация (поддерживается категория `s87` и др.).
     - `film/{id}/details` — метаданные (`original_title`, `short_story`, `genres`, `actors`, `directors`, `countries`, `year`, `duration`, `ratingImdb`, `ratingKinopoisk`, `idKinopoisk`).
     - `film/{id}/images` — кадры/изображения.
     - `video_links/{id}` — прямые ссылки на видеопотоки (`seasons[].episodes[]` и/или `files[].url` / `quality`), без веб-сессии DLE и без `429` с HTML-фронта.
     - `film/{id}/torrents` — раздачи торрентов с готовыми `magnet_link`, `dl_link`, `quality`, `size`!
     - `video_links/my_ip` — проверка IP для привязки потока.
   - **Постеры:** `https://filmix.moe/uploads/posters/thumbs/w220/{id}.jpg` (`jpeg`/`jpg`).

2. **Резервный — HTML-скрапинг сайта (`FILMIX_Article_SITE` / `FILMIX_ListArticles_SIITE`):**
   - Используется как запасной вариант (поддерживает качество `x424`, парсинг кадров `div.frame`, похожих `li.slider-item` и комментариев `div.comment-box`).

### Что можно улучшить в нашем `sp.parser.filmix`
1. **Проверить и подключить Partner API (`http://185.200.198.11/partner_api/` / `video_links/{id}`)** в качестве основного или приоритетного источника потоков — это избавит от веб-логина на `filmix.gg`, от ошибок `HTTP 429` и искусственных пауз по 1.5 сек (нужно предварительно проверить живой отклик эндпоинта).
2. **Добавить раздел/режим торрентов через `film/{id}/torrents`**, отдавая `magnet_link` напрямую в движок `sp.torrent.local` / TorrServe — на Filmix для многих релизов доступны 1080p/4K-раздачи без ограничений веб-плеера.
3. **Расширить список зеркал** (`filmix.gg`, `filmix.fm`, `filmix.my`, `filmix.moe`, `filmix.lat`) и вытягивать `idKinopoisk` для опционального fallback на другие балансеры.

---

## 4. Разбор Seasonvar и сравнение с `sp.parser.seasonvar`

### Как работает наш `modules/seasonvar/main.js` сейчас
1. Загружает HTML `https://seasonvar.ru/` (обновления по датам) и `/search?q=...` (`.pgs-search-wrap`) через `sp.http.fetchProxied`.
2. На странице `/serial-...` извлекает:
   - ссылки на другие сезоны (`.pgs-seaslist a`),
   - переменные плейлистов `var pl = {'0': "..."}` и `pl[id] = "..."`,
   - переводы (`li[data-click="translate"][data-translate]`).
3. Загружает JSON плейлиста и декодирует `entry.file` (`#2` + удаление `//...=` + base64 + `or`).

### Что есть в LazyMediaDeluxe (`SEASONVAR_*` и `SEASONVAR_ZONE_*`)
1. **`SEASONVAR_ListArticles` / `SEASONVAR_Article`** работает практически по **тем же селекторам и формату** (`div.pgs-search-wrap`, `div.pgs-seaslist a`, `var pl = {`, `ul.pgs-trans li[data-translate]`, `#2`, `//...=`).
   - Отличие №1: парсит поле **`subtitle`** из JSON-плейлиста (в дополнение к `file`) для загрузки внешних субтитров.
   - Отличие №2: извлекает отзывы пользователей (`div.pgs-review-post`, `a[data-nick=true]`, `div.pgs-review-date`) и дополнительный `ul.pgs-trans script`.
2. **Альтернативный вариант — `SEASONVAR_ZONE_ListArticles` / `SEASONVAR_ZONE_Article`:**
   - Поиск через `div[id=dle-content] div.pgs-search`.
   - На странице сериала ищет `iframe[src*=api.]` и обращается к балансеру **`https://api.variyt.ws`** (`Referer` / `Origin` + `zombie_ref`), получая JSON/JS с `seasons:`, `episodes`, потоками **`hls`** и **`dash`** (а также `hls • auto` / `dash • auto`).

### Что можно улучшить в нашем `sp.parser.seasonvar`
1. **Субтитры:** в `modules/seasonvar/main.js` добавить разбор поля `entry.subtitle` (если присутствует в JSON-ответе) и пробрасывать его в `MediaItem`.
2. **Резервное получение серий (`api.variyt.ws`):** если на `seasonvar.ru` плеер закрыт/пуст (`var pl` не найден), можно сделать fallback через зеркало типа `seasonvar.zone` + `api.variyt.ws` (или искать по названию в другом балансере, например Kodik/HDVB).
3. Кардинальной смены архитектуры парсер `Seasonvar` не требует — наш `modules/seasonvar/main.js` уже реализует ту же базовую схему без лишнего HTML-мусора.

---

## 5. Механизм получения и проверки зеркал (образцы для `sergPlayer`)

В APK обновление доменов для заблокированных сайтов устроено в два шага: `BaseUrlWork` (скачивание списков зеркал) + `CheckerUrlWork` (проверка доступности).

### Источники списков зеркал в APK
1. **Удалённые JSON-конфиги (`BaseUrlWork`, `ActivityStart`):**
   - `https://lazycatsoftware.com/lazymediadeluxe/urls_lmd.json`
   - `https://lmdupdate.mooo.com/urls_lmd.json`
   - `https://update.lmdai.xyz/urls_lmd.json`
   - (рядом лежат файлы обновлений `update_lmd.json` на тех же доменах).
2. **Текстовые резервы на GitHub Raw и Pastebin:**
   - `https://raw.githubusercontent.com/nemoy-mirror/data/main/p.txt` (ссылка на параметры/зеркала в `BaseUrlWork`)
   - `https://raw.githubusercontent.com/MrIkso/hdrezka-fetcher/main/mirror.txt` (зеркала HDRezka в `HDREZKA_ListArticles`)
   - `https://pastebin.com/raw/YK4yMd3z`
   - `https://pastebin.com/raw/maZFszTh`
3. **Зашитые в код списки резервных зеркал (`Lobf/gv;`, `Lobf/mo0;`, `Lobf/df0;`):**
   - **HDRezka:** `https://rezka.si`, `https://rezka.fi`, `https://rezka.ag`, `https://hdrezka.ag`, `https://rezka-ua.org`, `https://hdrzk.org`, `http://hdrezka-fly.net`.
   - **Rutor:** `http://rutor.info`, `http://rutor.is`, `http://rutor.org`.
   - **ThePirateBay:** `https://piratebay.live`, `https://tpb.party`.

### Как работает проверка (`CheckerUrlWork`)
- При старте (или по расписанию `period_min`) приложение перебирает список зеркал `mirrors` для каждого активного сервиса (`services`).
- Делает короткий сетевой запрос с таймаутом через `OkHttp`; первый домен, ответивший без таймаута и без блокировки/ошибки, сохраняется как `active` / `baseurl` в локальных настройках.

### Образец паттерна авто-зеркал для модулей `sergPlayer`
В парсерах `sergPlayer` это легко реализовать без фоновых воркеров через `sp.settings` + `sp.http.fetchProxied`:
```js
const MIRRORS = ['https://site-main.org', 'https://site-mirror1.org', 'https://site-mirror2.net'];

async function resolveBaseUrl() {
  const saved = String(sp.settings.get('mirror', '')).trim();
  const candidates = [saved, ...MIRRORS].filter(Boolean);
  for (const base of new Set(candidates)) {
    try {
      const html = await sp.http.fetchProxied(`${base}/`, { timeoutMs: 8000 });
      if (html && !/Just a moment|cf-browser-verification/i.test(html)) {
        if (base !== saved) await sp.settings.set('mirror', base);
        return base;
      }
    } catch { /* пробуем следующее зеркало */ }
  }
  return MIRRORS[0];
}
```
> **Важно для `sergPlayer`:** так как TV-прокси ограничивает хосты по `manifest.json` → `proxyHosts`, в манифесте модуля нужно либо заранее перечислить все резервные домены (или маску, если поддерживается), либо использовать внешний прокси-хост.

---

## 6. KinoGo и Cloudflare — как LMD «обходит» защиту

### Главный вывод
В `LazyMediaDeluxe_ver3.486.apk` **нет алгоритмического обхода Cloudflare**:
- Нет интеграции с FlareSolverr / Playwright / Puppeteer.
- Нет решения JS/Turnstile-челленджей или подбора `cf_clearance` через скрытый `WebView` для `KINOGO_*` (встроенный `WebView` используется только для рекламных SDK и `TvWebView` веб-плеера; куки в коде парсеров встречаются только у `FILMIX` — `dle_user_id`/`COOKIE_FILMIXNET`, и `HDREZKA` — `dle_user_token`/`mHdrezkaCookie`).

### За счёт чего KinoGo работает внутри LMD
1. **Использование зеркал без жёсткого Cloudflare:**
   - В коде `KINOGO_Article` и `Lobf/gv;` прописаны `https://kinogo.baby` и `https://kinogo.online/`, а актуальное живое зеркало подтягивается через `urls_lmd.json` / `BaseUrlWork`.
   - Запросы отправляются со стандартным набором браузерных заголовков (`accept`, `accept-language: ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7`, `User-Agent`, `Referer: https://kinogo.baby`), чего достаточно для зеркал без активного UAM/Turnstile.
2. **Вынос сетевых запросов на внешний CORS/релей-прокси (`Lobf/de0;`):**
   - В настройках LMD есть опция проксирования онлайн-источников (`online_proxy`, `cors`, `cors_tor`, а также пользовательский HTTP-прокси `proxy_host` / `proxy_port`).
   - Расшифрованные (XOR `0x4d`) прокси-релеи из APK:
     - `https://wp-base.mooo.com/{s}` (`Lobf/de0;`)
     - `https://proxy-production-5464.up.railway.app/{s}` (`Lobf/l81;`)
   - Если серверный прокси стоит на IP-адресе / ASN, не попадающем под региональный или Cloudflare-фильтр сайта (или кэширует отдачу), сайт отдаёт HTML даже тогда, когда с домашнего IP ТВ срабатывает блок.
3. **Получение видео в обход самого KinoGo (`kp_id=`):**
   - `KINOGO_Article.parseContent` вытаскивает с открытой страницы только **`kp_id=`** (ID Кинопоиска) — а если он найден, воспроизведение идёт через внешние балансеры (**Lumex, HDVB, Alloha, Kodik, CDNVideoHub, Variyt** и т.п.), которым защита самого сайта KinoGo уже не препятствует.
   - При наличии прямой строки в плеере (`mp4`, `[480p]... or [720p]...`) парсер отдаёт поток с заголовками `Referer: https://kinogo.baby` и `User-Agent`.

### Что это значит для `sergPlayer`
- На webOS-телевизоре локально пройти Cloudflare Turnstile / Managed Challenge из JS-модуля **невозможно**.
- Если целевое зеркало KinoGo прикрыто Cloudflare, для `sergPlayer` есть только 3 рабочих пути:
  1. Находить и подключать **незащищённое CF зеркало** (или зеркало со встроенным автоперебором).
  2. Использовать **собственный внешний релей/FlareSolverr-прокси** на домашнем сервере/VPS (на стороне ТВ модуль будет ходить уже на него).
  3. Для каталога/поиска опираться на **открытые JSON API** без CF (`Zombie-Film`, `Zona Android API`, `AniLibria`, `Filmix API`), а сами потоки добирать по `kp_id` через прямые API балансеров (раздел 2.1).
