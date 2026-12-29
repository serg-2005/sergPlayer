/**
 * TorrentKino parser (modules/torrentkino) on the external page engine.
 *
 * The fixtures below are real fragments of the site's HTML (taken from a
 * verified probe): a catalog card, the film page's JSON-LD block and the
 * client-rendered release list from the Next.js flight payload, where the
 * signed `/api/torrents/{id}?t=<ms>.<hmac>` link lives. The module is installed
 * through the regular installer; requests fall back to the global fetch because
 * the local phone-service proxy is unavailable in the test environment.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { loadSourceContent } from '../../src/data/source-loader';
import { createHostDeps } from '../../src/modules/deps';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { parserForUrl } from '../../src/modules/registry';

const ENGINE_ID = 'sp.engine.page';
const MODULE_ID = 'sp.parser.torrentkino';
const MODULES_ROOT = join(process.cwd(), '..', 'modules');

function buildModuleZip(id: string): Uint8Array {
  const dir = join(MODULES_ROOT, id);
  return zipSync(
    {
      'manifest.json': new Uint8Array(readFileSync(join(dir, 'manifest.json'))),
      'main.js': new Uint8Array(readFileSync(join(dir, 'main.js'))),
    },
    { level: 6 },
  );
}

beforeAll(async () => {
  await uninstallModule(MODULE_ID);
  await uninstallModule(ENGINE_ID);
  expect((await installModuleZip(buildModuleZip('page-engine'), createHostDeps())).ok).toBe(true);
  expect((await installModuleZip(buildModuleZip('torrentkino'), createHostDeps())).ok).toBe(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function htmlResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

function jsonResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

/** A fetch stub with an explicit URL → response table; unknown URLs fail. */
function installFetch(routes: (url: string) => Response | null): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const response = routes(url);
    if (!response) throw new Error(`unexpected fetch ${url}`);
    return response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function loadPage(url: string, titleHint?: string) {
  const parser = parserForUrl(url);
  expect(parser, `parser for ${url}`).toBeDefined();
  return parser!.loadPage!({ sourceId: '', url, titleHint });
}

// ─── real catalog markup (film + series cards) ──────────────────────────────

const FILM_CARD = `<a class="block group" data-film-preview="88654" href="/films/mazerati-2026"><div data-slot="card" class="text-card-foreground flex flex-col rounded-xl border shadow-sm film-card overflow-hidden bg-card/50 border-border/50 hover:border-primary/30 h-full gap-0 py-0 transition-opacity"><div class="relative aspect-[2/3] overflow-hidden" data-film-preview-anchor="true"><img alt="Мазерати" loading="lazy" decoding="async" data-nimg="fill" class="object-cover transition-transform duration-300 group-hover:scale-105" style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent" src="/images/posters/mazerati-2026.webp"/><button data-wl-id="88654" aria-busy="false" aria-label="Буду смотреть" aria-pressed="false"></button><div class="absolute top-2 left-2 flex h-7 items-center"><span aria-label="Рейтинг 5.6" class="rounded-md px-1.5 py-1 text-xs font-bold leading-none tabular-nums bg-amber-400 text-black">5.6</span></div></div><div data-slot="card-content" class="p-2 sm:p-3 space-y-1 flex-grow"><h3 class="font-semibold text-xs sm:text-sm line-clamp-2 group-hover:text-primary transition-colors">Мазерати</h3><p class="text-xs text-muted-foreground line-clamp-1">Maserati: The Brothers</p><div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground pt-1"><span class="flex items-center gap-1 whitespace-nowrap"><svg class="lucide lucide-calendar h-3 w-3"></svg>2026</span><span class="flex items-center gap-1 whitespace-nowrap"><svg class="lucide lucide-clock h-3 w-3"></svg>1ч 32м</span></div></div></div></a>`;

const SERIES_CARD = `<a class="block group" data-film-preview="88644" href="/films/gordost-i-predubezhdenie-2026"><div data-slot="card" class="text-card-foreground flex flex-col rounded-xl border shadow-sm film-card overflow-hidden bg-card/50 border-border/50 h-full gap-0 py-0"><div class="relative aspect-[2/3] overflow-hidden" data-film-preview-anchor="true"><img alt="Гордость и предубеждение" loading="lazy" decoding="async" data-nimg="fill" class="object-cover" style="position:absolute" src="/images/posters/gordost-i-predubezhdenie-2026.webp"/><div class="absolute bottom-2 left-2 right-2"><span data-slot="badge" class="inline-flex items-center rounded-full bg-indigo-600/80 text-white"><svg class="lucide lucide-tv h-3 w-3"></svg><span class="truncate">1 сезон</span></span></div></div><div data-slot="card-content" class="p-2 sm:p-3 space-y-1 flex-grow"><h3 class="font-semibold text-xs sm:text-sm line-clamp-2">Гордость и предубеждение</h3><p class="text-xs text-muted-foreground line-clamp-1">Pride and Prejudice</p><div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground pt-1"><span class="flex items-center gap-1 whitespace-nowrap"><svg class="lucide lucide-calendar h-3 w-3"></svg>2026 – ...</span></div></div></div></a>`;

const NEXT_LINK =
  '<a aria-label="Следующая страница" class="inline-flex size-9" href="/films?sort=premiere&amp;page=2">next</a>';

const FILMS_HTML = `<html><body><main>
  <h1 class="text-3xl font-bold">Каталог фильмов — по дате премьеры</h1>
  <p>Найдено <span class="text-foreground font-medium">66151</span> фильм</p>
  <div class="grid grid-cols-2 gap-4">${FILM_CARD}</div>
  ${NEXT_LINK}
</main></body></html>`;

const SERIES_HTML = `<html><body><main>
  <h1 class="text-3xl font-bold">Каталог сериалов — по дате премьеры</h1>
  <div class="grid grid-cols-2 gap-4">${SERIES_CARD}</div>
  <a aria-label="Следующая страница" href="/series?sort=premiere&amp;page=2">next</a>
</main></body></html>`;

// A 200 page with no cards at all (an invalid/empty filter, not an error).
const EMPTY_HTML = `<html><body><main>
  <h1 class="text-3xl font-bold">Каталог фильмов</h1>
  <p>Некорректный параметр поиска: sort</p>
</main></body></html>`;

// ─── real search API answer (5 results max) ─────────────────────────────────

const SEARCH_JSON = `{"results":[{"kinopoiskId":"301","slug":"matritsa-1999","title":"Матрица","originalTitle":"The Matrix","posterUrl":"/images/posters/matritsa-1999.webp","year":1999,"contentType":"movie","releaseYears":[{"end":null,"start":1999}]},{"kinopoiskId":"299","slug":"matritsa-perezagruzka-2003","title":"Матрица: Перезагрузка","originalTitle":"The Matrix Reloaded","posterUrl":"/images/posters/matritsa-perezagruzka-2003.webp","year":2003,"contentType":"movie","releaseYears":[{"end":null,"start":2003}]},{"kinopoiskId":"316","slug":"matritsa-revolyutsiya-2003","title":"Матрица: Революция","originalTitle":"The Matrix Revolutions","posterUrl":"/images/posters/matritsa-revolyutsiya-2003.webp","year":2003,"contentType":"movie","releaseYears":[{"end":null,"start":2003}]},{"kinopoiskId":"1294123","slug":"matritsa-voskreshenie-2021","title":"Матрица: Воскрешение","originalTitle":"The Matrix Resurrections","posterUrl":"/images/posters/matritsa-voskreshenie-2021.webp","year":2021,"contentType":"movie","releaseYears":[{"end":null,"start":2021}]},{"kinopoiskId":"556944","slug":"matritsa-vremeni-2016","title":"Матрица времени","originalTitle":"Before I Fall","posterUrl":"/images/posters/matritsa-vremeni-2016.webp","year":2016,"contentType":"movie","releaseYears":[{"end":null,"start":2016}]}],"source":"meilisearch"}`;

// ─── real film page (JSON-LD + the flight payload's signed .torrent path) ──

const MOVIE_LD = `{"@context":"https://schema.org","@type":"Movie","name":"Матрица","alternateName":"The Matrix","description":"Мир вокруг — лишь цифровая иллюзия, созданная машинами для контроля над человечеством. Днем Томас Андерсон трудится в офисе, а ночью взламывает сети под псевдонимом Нео. Встреча с загадочным Морфиусом открывает хакеру глаза на страшную правду: люди превращены в живые батарейки. Теперь герою предстоит возглавить восстание в этом культовом киберпанк-боевике. Узнайте, как глубока кроличья нора.","image":"/images/posters/matritsa-1999.webp","url":"https://torrentkino.org/films/matritsa-1999","datePublished":"1999","duration":"PT136M","contentRating":"18+","aggregateRating":{"@type":"AggregateRating","ratingValue":8.499,"bestRating":10,"ratingCount":820815},"genre":["фантастика","боевик"],"countryOfOrigin":["США","Австралия"],"actor":[{"@type":"Person","name":"Киану Ривз"}],"director":[{"@type":"Person","name":"Лана Вачовски"}]}`;

// Escaped exactly as it arrives inside self.__next_f.push([1,"..."]).
const SOURCES_RSC = String.raw`\"sources\":[{\"id\":19623416,\"quality\":\"4K\",\"qualityLabel\":\"WEB-DL 2160p\",\"size\":\"18.45 ГБ\",\"seeds\":482,\"peers\":83,\"translation\":\"Дублированный\",\"seasonStart\":null,\"seasonEnd\":null,\"episodeStart\":null,\"episodeEnd\":null,\"episodesTotal\":null,\"sortedStudios\":[],\"torrentPath\":\"/api/torrents/19623416?t=1796583842660.450c74dbe0ba20293a322869c746833fbb1605d523891fcffff1f02a65735132\"},{\"id\":20288382,\"quality\":\"480p\",\"qualityLabel\":\"HDTVRip\",\"size\":\"2.94 ГБ\",\"seeds\":272,\"peers\":19,\"translation\":\"Дублированный\",\"seasonStart\":null,\"seasonEnd\":null,\"episodeStart\":null,\"episodeEnd\":null,\"episodesTotal\":null,\"sortedStudios\":[],\"torrentPath\":\"/api/torrents/20288382?t=1796583842660.892e46659fd188a67f01d1ed3bdca39dc71472ecaf020afdc322b7ebcb34efa6\"}]`;

// One release only (like the real «Мазерати» page).
const SINGLE_SOURCE_RSC = String.raw`\"sources\":[{\"id\":671141111,\"quality\":\"CAM\",\"qualityLabel\":\"TS\",\"size\":\"1.46 ГБ\",\"seeds\":22,\"peers\":3,\"translation\":\"Дублированный\",\"seasonStart\":null,\"seasonEnd\":null,\"episodeStart\":null,\"episodeEnd\":null,\"episodesTotal\":null,\"sortedStudios\":[],\"torrentPath\":\"/api/torrents/671141111?t=1796586447853.f2c59ab8496a655ae32d6e1fa3e36052dbc998852411acd1c3a5fc5801b1d7f7\"}]`;

// A screener next to a normal release (like the real «Одиссея» page): the
// poster must stay unmarked.
const MIXED_SOURCES_RSC = String.raw`\"sources\":[{\"id\":671141111,\"quality\":\"CAM\",\"qualityLabel\":\"TS\",\"size\":\"1.46 ГБ\",\"seeds\":22,\"torrentPath\":\"/api/torrents/671141111?t=x.y\"},{\"id\":19623416,\"quality\":\"4K\",\"qualityLabel\":\"WEB-DL 2160p\",\"size\":\"18.45 ГБ\",\"seeds\":482,\"torrentPath\":\"/api/torrents/19623416?t=x.z\"}]`;

// The «Смотреть онлайн» link the server bakes in only when the film has an
// online copy (real flight fragment from the verified probe).
const KINODUO_RSC = String.raw`[\"$\",\"$L46\",null,{\"url\":\"https://matritsa-1999.kinoduo.org/matritsa-1999\",\"filmId\":88645}]`;

const FILM_HTML = `<html><head>
  <title>Матрица (1999) скачать торрент | TorrentKino</title>
  <script type="application/ld+json">${MOVIE_LD}</script>
</head><body><main><article>
  <img alt="Матрица" src="/images/posters/matritsa-1999.webp"/>
  <h1 class="text-2xl lg:text-4xl font-bold">Матрица<!-- --> <span class="whitespace-nowrap">(<!-- -->1999<!-- -->)</span></h1>
  <p class="mt-1 lg:mt-2 text-sm lg:text-xl text-muted-foreground">The Matrix</p>
  <h2>Скачать торрент</h2>
  <script>self.__next_f.push([1,"${SOURCES_RSC}"])</script>
</article></main></body></html>`;

const FILM_HTML_SINGLE = FILM_HTML.replace(SOURCES_RSC, SINGLE_SOURCE_RSC);

const FILM_HTML_ONLINE = `<html><head>
  <script type="application/ld+json">${MOVIE_LD}</script>
</head><body><main><article>
  <img alt="Матрица" src="/images/posters/matritsa-1999.webp"/>
  <h1>Матрица (1999)</h1>
  <h2>Скачать торрент</h2>
  <script>self.__next_f.push([1,"${SINGLE_SOURCE_RSC}"])</script>
  <script>self.__next_f.push([1,"${KINODUO_RSC}"])</script>
</article></main></body></html>`;

// ─── online player chain fixtures (kinoduo page → kurolesya balancer) ──────

const KINODUO_HTML = `<html><body>
  <iframe src="https://kurolesya.link/balancer-api/iframe?movie_id=170669&amp;token=JWT.abc.def"></iframe>
</body></html>`;

// The real balancer answer for one movie: one episode, per-quality variants.
const EPISODES_MOVIE_JSON = `[{"id":8053918,"title":null,"m3u8MasterFilePath":null,"order":0,"season":{"id":1066003,"order":0},"episodeVariants":[{"id":7718909,"episodeId":8053918,"duration":6373,"filepath":"https://kurolesya.link/content-router/r/1796594164/pixVwCjVwuj4H4E8BJHVhA/anon/50fbe6c8-23a2-44bb-b5f3-0012acc1f920/movies/files/episodes/114359_114359/114359_114359__master.m3u8?pl=p5RAKG8uW98qNH1EhWfyWekVPdDG2MWzkrmRAox82JX3LC8UMTqCDb5HRBEQ42w9ssoaAE6","title":"Dragon Money Studio","streamQuality":"WEB_DL"}]}]`;

const EPISODES_SERIES_JSON = `[{"id":1,"order":0,"season":{"order":0},"episodeVariants":[{"id":11,"filepath":"https://kurolesya.link/content-router/r/1/aa/anon/x/ep1.m3u8","streamQuality":"HD"}]},{"id":2,"order":1,"season":{"order":0},"episodeVariants":[{"id":22,"filepath":"https://kurolesya.link/content-router/r/1/aa/anon/x/ep2.m3u8","streamQuality":"HD"}]}]`;

// Some pages have no aggregateRating in JSON-LD; the header's Kinopoisk badge
// is the fallback.
const MOVIE_LD_NO_RATING = MOVIE_LD.replace(/,"aggregateRating":\{[^}]*\}/, '');
const FILM_BADGE_HTML = `<html><head>
  <script type="application/ld+json">${MOVIE_LD_NO_RATING}</script>
</head><body><main><article>
  <img alt="Матрица" src="/images/posters/matritsa-1999.webp"/>
  <h1>Матрица (1999)</h1>
  <a href="https://www.kinopoisk.ru/film/301/"><span class="font-bold text-green-500">8.5</span><span>820K</span></a>
  <h2>Скачать торрент</h2>
  <script>self.__next_f.push([1,"${SOURCES_RSC}"])</script>
</article></main></body></html>`;

// Same JSON-LD but the release list is empty: the page must stay readable.
const NO_TORRENT_HTML = `<html><head>
  <script type="application/ld+json">${MOVIE_LD}</script>
</head><body><main><article>
  <img alt="Матрица" src="/images/posters/matritsa-1999.webp"/>
  <h1>Матрица (1999)</h1>
  <h2>Скачать торрент</h2>
  <script>self.__next_f.push([1,"\"sources\":[]"])</script>
</article></main></body></html>`;

describe('torrentkino parser matching', () => {
  it('claims its own host and internal scheme', () => {
    expect(parserForUrl('https://torrentkino.org/films')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://www.torrentkino.org/')?.id).toBe(MODULE_ID);
    expect(parserForUrl('torrentkino://films?sort=premiere')?.id).toBe(MODULE_ID);
    expect(parserForUrl('https://torrentkino.org.example.com/')).toBeUndefined();
    expect(parserForUrl('https://example.com/')).toBeUndefined();
  });
});

describe('torrentkino root', () => {
  it('returns the catalog sections without a network request', async () => {
    const source = await loadSourceContent('source-tk', 'https://torrentkino.org/', 'auto');
    expect(source.sourceId).toBe('source-tk');
    expect(source.type).toBe('fxml');
    expect(source.title).toBe('TorrentKino');
    expect(source.items.map((item) => item.name)).toEqual([
      'Фильмы',
      'Сериалы',
      'Популярное сегодня',
      'По годам',
    ]);
    expect(source.items[0]).toMatchObject({
      id: 'tk:section:films',
      url: 'torrentkino://films?sort=premiere',
      kind: 'page',
    });
    expect(source.items[3].url).toBe('torrentkino://years');
  });

  it('lists years for the "По годам" section', async () => {
    const page = await loadPage('torrentkino://years');
    expect(page.items.length).toBeGreaterThan(10);
    expect(page.items[0]).toMatchObject({ name: String(new Date().getFullYear()) });
    expect(page.items[0].url).toBe(`torrentkino://films?year=${new Date().getFullYear()}`);
  });
});

describe('torrentkino catalog', () => {
  it('parses film cards: title, subtitle, poster, KP badge and next page', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films?sort=premiere&page=2'
        ? htmlResponse(FILMS_HTML.replace(NEXT_LINK, ''))
        : url === 'https://torrentkino.org/films?sort=premiere'
          ? htmlResponse(FILMS_HTML)
          : null,
    );
    const page = await loadPage('torrentkino://films?sort=premiere');
    expect(page.title).toBe('Каталог фильмов — по дате премьеры');
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: 'tk:88654',
      name: 'Мазерати',
      url: 'torrentkino://film/mazerati-2026',
      kind: 'page',
      group: 'Фильмы',
      description: 'Maserati: The Brothers · 2026 · 1ч 32м · КП 5.6',
      rating: 'КП 5.6',
    });
    // Posters resolve in the background through loadItemInfo.
    expect(page.items[0].logo).toBeUndefined();
    expect(page.nextPageUrl).toBe('torrentkino://films?sort=premiere&page=2');
    expect(page.sorts?.map((sort) => sort.value)).toEqual(['premiere', 'year', 'rating']);
    expect(page.sort).toBe('premiere');
    expect(page.sortParam).toBe('sort');
    expect(page.controls?.[0]).toMatchObject({ type: 'search', param: 'q' });
  });

  it('parses series cards with the season badge', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/series?sort=premiere' ? htmlResponse(SERIES_HTML) : null,
    );
    const page = await loadPage('torrentkino://series?sort=premiere');
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: 'tk:88644',
      name: 'Гордость и предубеждение',
      url: 'torrentkino://film/gordost-i-predubezhdenie-2026',
      description: 'Pride and Prejudice · 2026 · 1 сезон',
    });
    expect(page.nextPageUrl).toBe('torrentkino://series?sort=premiere&page=2');
  });

  it('returns an empty list with a warning for an empty 200 page', async () => {
    const fetchMock = installFetch((url) =>
      url === 'https://torrentkino.org/films?sort=premiere&yearFrom=1901&yearTo=1901'
        ? htmlResponse(EMPTY_HTML)
        : null,
    );
    const page = await loadPage('torrentkino://films?year=1901');
    expect(fetchMock).toHaveBeenCalled();
    expect(page.items).toEqual([]);
    expect(page.nextPageUrl).toBeUndefined();
    expect(page.warnings[0]).toContain('нет карточек');
  });

  it('uses yearFrom/yearTo for a year page and keeps the filter in the next URL', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films?sort=premiere&yearFrom=2026&yearTo=2026'
        ? htmlResponse(FILMS_HTML)
        : null,
    );
    const page = await loadPage('torrentkino://films?year=2026');
    expect(page.title).toBe('Фильмы · 2026');
    expect(page.nextPageUrl).toBe('torrentkino://films?sort=premiere&year=2026&page=2');
  });

  it('opens the categories in the «По премьере» sort by default', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films?sort=premiere' ? htmlResponse(FILMS_HTML) : null,
    );
    const page = await loadPage('torrentkino://films');
    expect(page.sort).toBe('premiere');
    expect(page.nextPageUrl).toBe('torrentkino://films?sort=premiere&page=2');
  });

  it('reports the exact low-quality tag (TS) through loadItemInfo', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999' ? htmlResponse(FILM_HTML_SINGLE) : null,
    );
    const info = await parserForUrl('torrentkino://film/matritsa-1999')!.loadItemInfo!(
      'torrentkino://film/matritsa-1999',
    );
    expect(info?.quality).toBe('TS');
  });

  it('parses catalog cards with /series/ hrefs', async () => {
    const seriesHtml = `<a data-film-preview href="/series/test-show-2026"><h3>Тест-сериал (2026)</h3></a>`;
    installFetch((url) => (url.startsWith('https://torrentkino.org/series') ? htmlResponse(seriesHtml) : null));
    const page = await loadPage('torrentkino://series');
    expect(page.items.map((i) => i.url)).toContain('torrentkino://film/test-show-2026');
  });

  it('reports no quality when a normal release sits next to the screener', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999'
        ? htmlResponse(FILM_HTML.replace(SOURCES_RSC, MIXED_SOURCES_RSC))
        : null,
    );
    const info = await parserForUrl('torrentkino://film/matritsa-1999')!.loadItemInfo!(
      'torrentkino://film/matritsa-1999',
    );
    expect(info?.quality).toBeUndefined();
  });
});

describe('torrentkino search', () => {
  it('returns at most five API results with absolute posters', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/api/search?q=%D0%BC%D0%B0%D1%82%D1%80%D0%B8%D1%86%D0%B0'
        ? jsonResponse(SEARCH_JSON)
        : null,
    );
    const page = await loadPage('torrentkino://search?q=матрица');
    expect(page.title).toBe('Поиск: матрица');
    expect(page.items).toHaveLength(5);
    expect(page.items[0]).toMatchObject({
      id: 'tk:kp:301',
      name: 'Матрица',
      url: 'torrentkino://film/matritsa-1999',
      kind: 'page',
      group: 'Поиск',
      logo: 'https://torrentkino.org/images/posters/matritsa-1999.webp',
      description: 'The Matrix · 1999 · Фильм',
    });
    expect(page.items[4].name).toBe('Матрица времени');
  });

  it('searches from a catalog page through the top search box', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/api/search?q=%D0%BC%D0%B0%D1%82%D1%80%D0%B8%D1%86%D0%B0'
        ? jsonResponse(SEARCH_JSON)
        : null,
    );
    const page = await loadPage('torrentkino://films?sort=premiere&q=матрица');
    expect(page.title).toBe('Поиск: матрица');
    expect(page.items).toHaveLength(5);
  });

  it('falls back to the catalog search when the API is empty', async () => {
    installFetch((url) => {
      if (url === 'https://torrentkino.org/api/search?q=zzz') return jsonResponse('{"results":[],"source":"meilisearch"}');
      if (url === 'https://torrentkino.org/search?q=zzz') return htmlResponse(FILMS_HTML);
      return null;
    });
    const page = await loadPage('torrentkino://search?q=zzz');
    expect(page.items).toHaveLength(1);
    expect(page.items[0].name).toBe('Мазерати');
    expect(page.items[0].group).toBe('Поиск');
  });

  it('reports nothing found instead of failing', async () => {
    installFetch((url) => {
      if (url === 'https://torrentkino.org/api/search?q=zzz') return jsonResponse('{"results":[]}');
      if (url === 'https://torrentkino.org/search?q=zzz') return htmlResponse(EMPTY_HTML);
      return null;
    });
    const page = await loadPage('torrentkino://search?q=zzz');
    expect(page.items).toEqual([]);
    expect(page.warnings[0]).toContain('ничего не найдено');
  });
});

describe('torrentkino film page', () => {
  it('lists every release from the flight payload as its own torrent row', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999' ? htmlResponse(FILM_HTML) : null,
    );
    const page = await loadPage('torrentkino://film/matritsa-1999');
    expect(page.title).toBe('Матрица (1999)');
    expect(page.logo).toBe('https://torrentkino.org/images/posters/matritsa-1999.webp');
    expect(page.description).toContain('цифровая иллюзия');
    expect(page.descriptionHtml).toContain('КП 8.5');
    // Several releases: one row per torrent, no auto-play. The release page
    // always renders as a list (rows left, poster/description right) and the
    // online continuation is absent (no «Смотреть онлайн» in the payload).
    expect(page.forceList).toBe(true);
    expect(page.nextPageUrl).toBeUndefined();
    expect(page.items).toHaveLength(2);
    // No filter tabs for a single title's page.
    expect(page.groups).toEqual([]);

    expect(page.items[0]).toMatchObject({
      id: 'tk:matritsa-1999:torrent:19623416',
      name: 'WEB-DL 2160p · торрент',
      kind: 'movie',
      standalone: true,
      group: 'Торренты',
      description: '18.45 ГБ · ↑ 482 · Дублированный',
      size: '18.45 ГБ',
      seeds: 482,
      logo: 'https://torrentkino.org/images/posters/matritsa-1999.webp',
    });
    expect(page.items[0].descriptionHtml).toContain('КП 8.5');
    expect(page.items[0].directPlay).toBeUndefined();
    expect(page.items[0].url.startsWith('http://TORRSERVE_IP:8090/stream/')).toBe(true);
    expect(decodeURIComponent(/[?&]link=([^&]*)/.exec(page.items[0].url)![1])).toBe(
      'https://torrentkino.org/api/torrents/19623416?t=1796583842660.450c74dbe0ba20293a322869c746833fbb1605d523891fcffff1f02a65735132',
    );
    expect(page.items[0].url).toContain('&play');
    expect(page.items[0].headers?.Referer).toBe('https://torrentkino.org/films/matritsa-1999');
    expect(page.items[1]).toMatchObject({
      id: 'tk:matritsa-1999:torrent:20288382',
      name: 'HDTVRip · торрент',
      description: '2.94 ГБ · ↑ 272 · Дублированный',
    });
  });

  it('keeps a single release as the one "Смотреть" row', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999' ? htmlResponse(FILM_HTML_SINGLE) : null,
    );
    const page = await loadPage('torrentkino://film/matritsa-1999');
    expect(page.forceList).toBe(true);
    expect(page.nextPageUrl).toBeUndefined();
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: 'tk:matritsa-1999:play',
      name: 'Экранка (TS) · Дублированный · торрент',
      kind: 'movie',
      standalone: true,
      directPlay: false,
      group: 'Раздача',
      description: '1.46 ГБ · ↑ 22',
      size: '1.46 ГБ',
      seeds: 22,
    });
    // The page stays in the list view (no auto-play into the engine).
    expect(page.items[0].keepInList).toBe(true);
  });

  it('pins the single-release page and appends the online continuation when the film has an online copy', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999' ? htmlResponse(FILM_HTML_ONLINE) : null,
    );
    const page = await loadPage('torrentkino://film/matritsa-1999');
    expect(page.items).toHaveLength(1);
    expect(page.items[0].keepInList).toBe(true);
    expect(page.nextPageUrl).toBe('torrentkino://film/matritsa-1999/online');
  });

  it('prefers the magnet from the sources API for torrent rows', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999'
        ? htmlResponse(FILM_HTML)
        : url === 'https://torrentkino.org/api/sources/19623416'
          ? jsonResponse('{"magnetUrl":"magnet:?xt=urn:btih:AAA"}')
          : null,
    );
    const page = await loadPage('torrentkino://film/matritsa-1999');
    const link = decodeURIComponent(/[?&]link=([^&]*)/.exec(page.items[0].url)![1]);
    expect(link).toBe('magnet:?xt=urn:btih:AAA');
    // The row without a magnet keeps the signed .torrent link.
    expect(page.items[1].url).toContain('api%2Ftorrents%2F20288382');
  });

  it('falls back to the Kinopoisk badge when JSON-LD has no rating', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999' ? htmlResponse(FILM_BADGE_HTML) : null,
    );
    const page = await loadPage('torrentkino://film/matritsa-1999');
    expect(page.descriptionHtml).toContain('КП 8.5');
  });

  it('keeps the page readable when there is no release link', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999' ? htmlResponse(NO_TORRENT_HTML) : null,
    );
    const page = await loadPage('torrentkino://film/matritsa-1999');
    expect(page.items).toEqual([]);
    expect(page.warnings[0]).toContain('нет раздачи');
    expect(page.title).toBe('Матрица (1999)');
  });

  it('gives the focused catalog card its synopsis and poster', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999' ? htmlResponse(FILM_HTML) : null,
    );
    const info = await parserForUrl('torrentkino://film/matritsa-1999')!.loadItemInfo!(
      'torrentkino://film/matritsa-1999',
    );
    expect(info?.logo).toBe('https://torrentkino.org/images/posters/matritsa-1999.webp');
    expect(info?.description).toContain('цифровая иллюзия');
    expect(info?.descriptionHtml).toContain('1999');
  });
});

describe('torrentkino online player', () => {
  const ONLINE_URL = 'torrentkino://film/matritsa-1999/online';
  const EPISODES_URL =
    'https://kurolesya.link/balancer-api/proxy/playlists/catalog-api/episodes?content-id=170669';

  it('resolves the kinoduo → kurolesya chain into direct m3u8 rows', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999'
        ? htmlResponse(FILM_HTML_ONLINE)
        : url === 'https://matritsa-1999.kinoduo.org/matritsa-1999'
          ? htmlResponse(KINODUO_HTML)
          : url === EPISODES_URL
            ? jsonResponse(EPISODES_MOVIE_JSON)
            : null,
    );
    const page = await loadPage(ONLINE_URL);
    expect(page.items).toHaveLength(1);
    expect(page.groups).toEqual([]);
    expect(page.items[0]).toMatchObject({
      id: 'tk:matritsa-1999:online:8053918:7718909',
      name: 'WEB_DL · live',
      kind: 'movie',
      standalone: true,
      group: 'Онлайн',
      logo: 'https://torrentkino.org/images/posters/matritsa-1999.webp',
      description: 'Dragon Money Studio · 1 ч 46 мин',
    });
    expect(page.items[0].descriptionHtml).toContain('цифровая иллюзия');
    expect(page.items[0].url).toContain('https://kurolesya.link/content-router/');
    expect(page.items[0].url).toContain('_master.m3u8');
  });

  it('names series episodes and lets them auto-advance', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999'
        ? htmlResponse(FILM_HTML_ONLINE)
        : url === 'https://matritsa-1999.kinoduo.org/matritsa-1999'
          ? htmlResponse(KINODUO_HTML)
          : url === EPISODES_URL
            ? jsonResponse(EPISODES_SERIES_JSON)
            : null,
    );
    const page = await loadPage(ONLINE_URL);
    expect(page.items.map((item) => item.name)).toEqual(['S01E01 · HD · live', 'S01E02 · HD · live']);
    expect(page.items[0].standalone).toBeUndefined();
  });

  it('reports no online player when the film page has no kinoduo link', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999' ? htmlResponse(FILM_HTML) : null,
    );
    const page = await loadPage(ONLINE_URL);
    expect(page.items).toEqual([]);
    expect(page.warnings[0]).toContain('нет онлайн-плеера');
  });

  it('reports a protected player for vibix/kinescope embeds instead of failing silently', async () => {
    const vibixDuo = `<html><body><iframe src="https://kinoduo.org/vibix-embed.html#p=678431199&amp;t=movie&amp;id=390998"></iframe></body></html>`;
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999'
        ? htmlResponse(FILM_HTML_ONLINE)
        : url === 'https://matritsa-1999.kinoduo.org/matritsa-1999'
          ? htmlResponse(vibixDuo)
          : null,
    );
    const page = await loadPage(ONLINE_URL);
    expect(page.items).toEqual([]);
    expect(page.warnings[0]).toContain('не отдаёт прямые ссылки');
  });

  it('degrades to a warning when the player chain fails', async () => {
    installFetch((url) =>
      url === 'https://torrentkino.org/films/matritsa-1999'
        ? htmlResponse(FILM_HTML_ONLINE)
        : null, // kinoduo host unknown → the cascade fails
    );
    const page = await loadPage(ONLINE_URL);
    expect(page.items).toEqual([]);
    expect(page.warnings[0]).toContain('Онлайн-плеер недоступен');
  });
});
