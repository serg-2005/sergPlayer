#!/usr/bin/env node
/**
 * Captures fresh 1600x900 Russian UI screenshots of the v4.7.0 --full build
 * (all embedded modules active) for the user documentation docx & pdf.
 */
import http from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const BUILT_DIR = join(ROOT, 'MyTVApp');
const MODULES_DIR = join(ROOT, 'modules');
const MODULES_DIST = join(MODULES_DIR, 'dist');
const PUBLIC_DIR = join(ROOT, 'app', 'public');
const OUT_DIR = join(ROOT, 'docs', 'screenshots', 'guide-v4.7.0');
mkdirSync(OUT_DIR, { recursive: true });

const MOCK_ASSET_MAP = {
  'player-still.jpg': ['classic-background.jpg', 'skin-ocean.jpg'],
  'poster1.jpg': ['skin-ocean.jpg', 'poster-placeholder.jpg'],
  'poster2.jpg': ['skin-forest.jpg', 'poster-placeholder.jpg'],
  'poster3.jpg': ['skin-graphite.jpg', 'poster-placeholder.jpg'],
  'poster4.jpg': ['skin-neon.jpg', 'poster-placeholder.jpg'],
  'poster5.jpg': ['skin-wine.jpg', 'poster-placeholder.jpg'],
  'poster6.jpg': ['skin-sand.jpg', 'poster-placeholder.jpg'],
  'poster7.jpg': ['skin-midnight.jpg', 'poster-placeholder.jpg'],
  'poster8.jpg': ['skin-ocean.jpg', 'poster-placeholder.jpg'],
};

function resolvePublicAsset(fname) {
  const candidates = MOCK_ASSET_MAP[fname] || [fname, 'poster-placeholder.jpg'];
  for (const name of candidates) {
    const full = join(PUBLIC_DIR, name);
    if (existsSync(full)) return full;
  }
  return '';
}

const requireApp = createRequire(join(ROOT, 'app', 'package.json'));
const { chromium } = requireApp('playwright');
const { unzipSync, zipSync, strFromU8, strToU8 } = requireApp('fflate');
const FULL_CATALOG_URL = 'https://sergplayer-catalog.alconet.workers.dev/';

function patchNovinkiZipForFull(zipBuffer) {
  const files = unzipSync(new Uint8Array(zipBuffer));
  if (files['manifest.json']) {
    const manifest = JSON.parse(strFromU8(files['manifest.json']));
    if (Array.isArray(manifest.settings)) {
      for (const s of manifest.settings) {
        if (s && s.key === 'catalogUrl') s.default = FULL_CATALOG_URL;
      }
    }
    const cfHost = new URL(FULL_CATALOG_URL).hostname;
    const hosts = Array.isArray(manifest.proxyHosts) ? manifest.proxyHosts : [];
    if (!hosts.includes(cfHost)) hosts.push(cfHost);
    manifest.proxyHosts = hosts;
    files['manifest.json'] = strToU8(`${JSON.stringify(manifest, null, 2)}\n`);
  }
  if (files['main.js']) {
    const updatedJs = strFromU8(files['main.js']).replaceAll('http://192.168.1.82/catalog/', FULL_CATALOG_URL);
    files['main.js'] = strToU8(updatedJs);
  }
  return Buffer.from(zipSync(files, { level: 6 }));
}

const EXCLUDE = ['sp.parser.nnmclub'];
const VERSIONED_ZIP_RE = /^(.+)-(\d+\.\d+\.\d+)\.zip$/;

function compareVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function fullModuleFiles() {
  const picked = new Map();
  for (const name of readdirSync(MODULES_DIST)) {
    const m = VERSIONED_ZIP_RE.exec(name);
    if (!m) continue;
    const [, id, ver] = m;
    if (EXCLUDE.includes(id)) continue;
    if (!statSync(join(MODULES_DIST, name)).isFile()) continue;
    const cur = picked.get(id);
    if (!cur || compareVersions(ver, cur.version) > 0) {
      picked.set(id, { file: name, version: ver });
    }
  }
  const requires = new Map();
  for (const entry of readdirSync(MODULES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'dist' || entry.name.startsWith('_')) continue;
    try {
      const mf = JSON.parse(readFileSync(join(MODULES_DIR, entry.name, 'manifest.json'), 'utf8'));
      if (typeof mf.id === 'string') requires.set(mf.id, Array.isArray(mf.requires) ? mf.requires : []);
    } catch { /* ignore */ }
  }
  const order = [];
  const state = new Map();
  const visit = (id) => {
    const st = state.get(id);
    if (st === 'done' || st === 'visiting') return;
    state.set(id, 'visiting');
    for (const dep of requires.get(id) ?? []) {
      if (picked.has(dep)) visit(dep);
    }
    state.set(id, 'done');
    order.push(id);
  };
  for (const id of picked.keys()) visit(id);
  return order.map((id) => picked.get(id).file);
}

function xmltvStamp(offsetHours) {
  const d = new Date(Date.now() + offsetHours * 3600_000);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())} +0000`;
}

function buildMockCatalog(base) {
  const mkItem = (id, title, origTitle, poster, ratingKp, ratingImdb, quality, desc, extra = {}) => ({
    id,
    kind: extra.kind || 'movie',
    ru: extra.ru ?? false,
    title,
    origTitle,
    year: extra.year || '2026',
    badge: extra.badge || quality,
    quality,
    poster: `${base}/assets/${poster}`,
    description: desc,
    ratingKp,
    ratingImdb,
    country: extra.country || 'США, Великобритания',
    genres: extra.genres || 'Триллер, драма, криминал',
    duration: extra.duration || 118,
    actors: ['Алексей Петров', 'Елена Миронова', 'Дмитрий Соколов', 'Ольга Кузнецова'],
    actorProfiles: [
      { name: 'Алексей Петров', photo: `${base}/assets/actor1.jpg` },
      { name: 'Елена Миронова', photo: `${base}/assets/actor2.jpg` },
      { name: 'Дмитрий Соколов', photo: `${base}/assets/actor3.jpg` },
      { name: 'Ольга Кузнецова', photo: `${base}/assets/actor4.jpg` },
    ],
    directors: ['Сергей Орлов'],
    translation: 'Дубляж, HDRezka Studio',
    kpId: extra.kpId || '538101',
    sc: ['rt', 'tk', 'fx'],
    torrents: extra.torrents || [
      {
        rawTitle: `${title} (${extra.year || '2026'}) WEB-DL [1080p] [H.264 / Дубляж + Субтитры]`,
        quality: '1080p',
        size: '4.82 ГБ',
        seeds: 412,
        date: '15.12.2026',
        magnet: `magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa${id}`,
      },
      {
        rawTitle: `${title} (${extra.year || '2026'}) 4K UHD HDR10 [2160p] [HEVC / 60fps]`,
        quality: '4K',
        size: '14.60 ГБ',
        seeds: 185,
        date: '14.12.2026',
        magnet: `magnet:?xt=urn:btih:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb${id}`,
      },
      {
        rawTitle: `${title} (${extra.year || '2026'}) BDRip [720p] [AC3 / MVO]`,
        quality: '720p',
        size: '2.15 ГБ',
        seeds: 96,
        date: '13.12.2026',
        magnet: `magnet:?xt=urn:btih:ccccccccccccccccccccccccccccccccccccccc${id}`,
      },
    ],
  });

  const movies = [
    mkItem(
      '1',
      'Ночной рейс',
      'Night Flight',
      'poster1.jpg',
      7.9,
      7.6,
      '4K',
      'Опытный авиадиспетчер во время штормовой смены перехватывает зашифрованный сигнал с борта грузового лайнера. Чтобы спасти пассажиров соседнего рейса и не допустить катастрофы в небе над городом, у него остаётся всего сорок минут до посадки.',
      { country: 'США', genres: 'Триллер, трилогия, детектив', duration: 124 },
    ),
    mkItem(
      '2',
      'Северный рубеж',
      'Northern Frontier',
      'poster2.jpg',
      7.4,
      7.1,
      '1080p',
      'Экспедиция полярных спасателей отправляется к обесточенной арктической станции после потери связи. В условиях полярной ночи команде предстоит выяснить причину аварии и вернуться на базу до начала бури.',
      { ru: true, country: 'Россия', genres: 'Боевик, приключения', duration: 112 },
    ),
    mkItem(
      '3',
      'Город теней',
      'City of Shadows',
      'poster3.jpg',
      8.1,
      8.0,
      '1080p',
      'Следователь возвращается к нераскрытому делу десятилетней давности после появления новой улики на старой плёнке. Каждый свидетель хранит собственную версию событий той осени.',
      { genres: 'Детектив, триллер', duration: 131 },
    ),
    mkItem(
      '4',
      'Горизонт событий',
      'Event Horizon II',
      'poster4.jpg',
      7.7,
      7.5,
      '4K',
      'Орбитальная обсерватория фиксирует повторяющийся импульс из соседней звёздной системы. Инженеры миссии должны расшифровать сигнал до того, как солнечная вспышка оборвёт канал связи.',
      { genres: 'Фантастика, триллер', duration: 138 },
    ),
    mkItem(
      '5',
      'Второй шанс',
      'Second Chance',
      'poster5.jpg',
      7.3,
      7.2,
      '1080p',
      'Музыкант возвращается в родной приморский город, чтобы помочь старой школе искусств подготовить юбилейный концерт и восстановить отношения с семьёй.',
      { ru: true, country: 'Россия', genres: 'Драма, музыка', duration: 105 },
    ),
    mkItem(
      '6',
      'Зимний экспресс',
      'Winter Express',
      'poster6.jpg',
      7.6,
      7.4,
      '1080p',
      'Пассажиры ночного скорого поезда оказываются отрезанными снежным заносом в горах. Объединившись, они находят неожиданный способ добраться до станции.',
      { genres: 'Приключения, драма', duration: 116 },
    ),
    mkItem(
      '7',
      'Тихая гавань',
      'Quiet Harbor',
      'poster7.jpg',
      8.2,
      8.1,
      '1080p',
      'Небольшой прибрежный городок живёт размеренной жизнью, пока шторм не приносит к причалу старый сундук с документами.',
      { kind: 'series', badge: 'S02E08', genres: 'Сериал, детектив, драма', duration: 52 },
    ),
    mkItem(
      '8',
      'Мастер кода',
      'Code Master',
      'poster8.jpg',
      7.5,
      7.3,
      '1080p',
      'Комедия о команде молодых разработчиков, которая за выходные пытается запустить умный медиацентр для телевизоров всего города.',
      { ru: true, country: 'Россия', genres: 'Комедия', duration: 98 },
    ),
  ];

  return {
    schema: 2,
    generatedAt: new Date().toISOString(),
    resources: ['rt', 'tk', 'fx'],
    items: movies,
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.zip': 'application/zip',
  '.m3u': 'audio/x-mpegurl; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function startServer(fullZips) {
  return new Promise((resolveStart) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(u.pathname);
      const base = `http://127.0.0.1:${server.address().port}`;

      if (pathname === '/modules/modules-manifest.json') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify(fullZips));
        return;
      }
      if (pathname.startsWith('/modules/')) {
        const fname = pathname.slice('/modules/'.length);
        const fpath = join(MODULES_DIST, fname);
        if (fullZips.includes(fname) && existsSync(fpath)) {
          const payload = fname.startsWith('sp.parser.novinki-')
            ? patchNovinkiZipForFull(readFileSync(fpath))
            : readFileSync(fpath);
          res.writeHead(200, { 'Content-Type': 'application/zip', 'Access-Control-Allow-Origin': '*' });
          res.end(payload);
          return;
        }
      }
      if (pathname.startsWith('/assets/mock/') || pathname.startsWith('/mock-assets/')) {
        const prefix = pathname.startsWith('/assets/mock/') ? '/assets/mock/' : '/mock-assets/';
        const fname = pathname.slice(prefix.length);
        const fpath = resolvePublicAsset(fname);
        if (fpath) {
          res.writeHead(200, { 'Content-Type': MIME[extname(fpath).toLowerCase()] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' });
          res.end(readFileSync(fpath));
          return;
        }
      }
      if (pathname.startsWith('/mock-catalog/')) {
        const cat = buildMockCatalog(base.replace(base, `${base}`));
        const fixItem = (it) => ({
          ...it,
          poster: it.poster.replace('/assets/', '/mock-assets/'),
          actorProfiles: it.actorProfiles.map((a) => ({ ...a, photo: a.photo.replace('/assets/', '/mock-assets/') })),
        });
        const fixed = { ...cat, items: cat.items.map(fixItem) };
        if (pathname === '/mock-catalog/all.json' || pathname === '/mock-catalog/movies.json' || pathname === '/mock-catalog/top_rated.json' || pathname === '/mock-catalog/watching.json' || pathname === '/mock-catalog/uhd.json') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(fixed));
          return;
        }
        if (pathname === '/mock-catalog/series.json' || pathname === '/mock-catalog/series_ru.json' || pathname === '/mock-catalog/series_int.json' || pathname === '/mock-catalog/cartoons.json' || pathname === '/mock-catalog/anime.json' || pathname === '/mock-catalog/tvshows.json' || pathname === '/mock-catalog/humor.json') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ ...fixed, items: fixed.items.slice(0, 4) }));
          return;
        }
      }
      if (pathname === '/mock-iptv/channels.m3u') {
        const m3u = [
          `#EXTM3U url-tvg="${base}/mock-iptv/epg.xml"`,
          `#EXTINF:-1 tvg-id="ch1" tvg-logo="${base}/mock-assets/poster1.jpg" group-title="Кино",КиноПремьера HD`,
          `http://127.0.0.1:9999/live/ch1.m3u8`,
          `#EXTINF:-1 tvg-id="ch2" tvg-logo="${base}/mock-assets/poster3.jpg" group-title="Кино",Детектив ТВ`,
          `http://127.0.0.1:9999/live/ch2.m3u8`,
          `#EXTINF:-1 tvg-id="ch3" tvg-logo="${base}/mock-assets/poster4.jpg" group-title="Кино",Фантастика 4K`,
          `http://127.0.0.1:9999/live/ch3.m3u8`,
          `#EXTINF:-1 tvg-id="ch4" tvg-logo="${base}/mock-assets/poster2.jpg" group-title="Новости",Новости 24`,
          `http://127.0.0.1:9999/live/ch4.m3u8`,
          `#EXTINF:-1 tvg-id="ch5" tvg-logo="${base}/mock-assets/poster6.jpg" group-title="Спорт",Спорт Арена HD`,
          `http://127.0.0.1:9999/live/ch5.m3u8`,
          `#EXTINF:-1 tvg-id="ch6" tvg-logo="${base}/mock-assets/poster5.jpg" group-title="Детские",Мультфильмы HD`,
          `http://127.0.0.1:9999/live/ch6.m3u8`,
        ].join('\n');
        res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(m3u);
        return;
      }
      if (pathname === '/mock-iptv/epg.xml') {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<tv>
  <channel id="ch1"><display-name>КиноПремьера HD</display-name></channel>
  <channel id="ch2"><display-name>Детектив ТВ</display-name></channel>
  <channel id="ch3"><display-name>Фантастика 4K</display-name></channel>
  <programme start="${xmltvStamp(-1)}" stop="${xmltvStamp(1)}" channel="ch1">
    <title>Ночной рейс (16+)</title>
    <desc>Триллер · Опытный авиадиспетчер перехватывает сигнал с грузового борта во время шторма.</desc>
  </programme>
  <programme start="${xmltvStamp(1)}" stop="${xmltvStamp(3)}" channel="ch1">
    <title>Северный рубеж</title>
  </programme>
  <programme start="${xmltvStamp(-1)}" stop="${xmltvStamp(2)}" channel="ch2">
    <title>Город теней</title>
    <desc>Классический детектив о возвращении к делу десятилетней давности.</desc>
  </programme>
  <programme start="${xmltvStamp(2)}" stop="${xmltvStamp(4)}" channel="ch2">
    <title>След в архиве</title>
  </programme>
  <programme start="${xmltvStamp(-1)}" stop="${xmltvStamp(2)}" channel="ch3">
    <title>Горизонт событий</title>
    <desc>Научно-фантастический фильм о первом сигнале с орбиты далёкой звезды.</desc>
  </programme>
</tv>`;
        res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(xml);
        return;
      }

      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const fpath = join(BUILT_DIR, rel);
      if (existsSync(fpath) && statSync(fpath).isFile()) {
        if (rel === 'index.html') {
          let html = readFileSync(fpath, 'utf8');
          if (!html.includes('name="sp-full"')) {
            html = html.replace(/<head>/i, '<head>\n    <meta name="sp-full" content="1" />');
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(html);
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[extname(fpath).toLowerCase()] || 'application/octet-stream' });
        res.end(readFileSync(fpath));
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => resolveStart(server));
  });
}

async function shot(page, name) {
  await page.waitForTimeout(350);
  const target = join(OUT_DIR, name);
  await page.screenshot({ path: target, type: 'jpeg', quality: 92 });
  console.log(`captured ${name} (${Math.round(statSync(target).size / 1024)} KB)`);
}

async function waitForVisibleImages(page, minLoaded = 1, timeoutMs = 12_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const stat = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
        if (!img.getAttribute('src')) return false;
        if (img.style.display === 'none') return false;
        const rect = img.getBoundingClientRect();
        return rect.width > 4 && rect.height > 4 && rect.bottom > 0 && rect.top < window.innerHeight;
      });
      const pending = imgs.filter((img) => !img.complete);
      const loaded = imgs.filter((img) => img.complete && img.naturalWidth > 0);
      return { total: imgs.length, pending: pending.length, loaded: loaded.length };
    });
    if (stat.loaded >= minLoaded && stat.pending === 0) break;
    await page.waitForTimeout(250);
  }
}

async function main() {
  const fullZips = fullModuleFiles();
  console.log('Full embedded zips:', fullZips.length);
  const server = await startServer(fullZips);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();

    // Allow LIVE Cloudflare catalog & real poster/actor image hosts; block noisy background tracker sites
    await page.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      if (
        reqUrl.startsWith(base) ||
        reqUrl.startsWith(FULL_CATALOG_URL) ||
        reqUrl.startsWith('data:') ||
        reqUrl.startsWith('blob:') ||
        /^https?:\/\/(?:[^/]*\.)?(?:tmdb\.org|yandex\.net|kp\.yandex\.net|kinopoiskapiunofficial\.tech|filmixapp\.cyou|svstat\.net)/i.test(reqUrl)
      ) {
        return route.continue();
      }
      if (/^https?:\/\/(?:rutor\.is|filmixapp\.cyou|torrentkino\.org|liftw\.ws|seasonvar\.ru|raw\.githubusercontent\.com|dimonovich)/i.test(reqUrl)) {
        return route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: '' });
      }
      if (reqUrl.startsWith('http://127.0.0.1:9999/')) {
        return route.fulfill({ status: 404, body: '' });
      }
      return route.abort();
    });

    await page.addInitScript(() => {
      try {
        localStorage.setItem('asp4.terms.v1', 'accepted');
        localStorage.setItem('asp4.debug', '1');
      } catch { /* ignore */ }
    });

    await page.goto(`${base}/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__asp), { timeout: 15_000 });
    await page.waitForTimeout(1000);

    // Dismiss TermsGate if visible
    const acceptBtn = page.locator('.terms-gate .btn.primary');
    if (await acceptBtn.count()) {
      await acceptBtn.click();
      await page.waitForTimeout(400);
    }

    // 0. Home screen ("Главная" — LIVE catalog with real posters)
    await page.waitForSelector('.tile', { timeout: 20_000 });
    await page.waitForFunction(
      () => !document.querySelector('.boot-preloader, .cat-preloader, [data-preloader]'),
      null,
      { timeout: 10_000 },
    ).catch(() => {});
    await waitForVisibleImages(page, 6, 15_000);
    await page.waitForTimeout(800);
    await shot(page, 'home.jpg');

    const sampleTitle = await page.evaluate(() => {
      const el = document.querySelector('.tile .tile-title, .tile [aria-label]');
      const txt = (el?.textContent || document.querySelector('.tile')?.getAttribute('aria-label') || '').trim();
      const words = txt.split(/[\s,·\[\]()]+/).filter((w) => w.length >= 4 && !/^\d+$/.test(w));
      return words[0] || 'Старик';
    });

    // Add a clean IPTV playlist
    await page.evaluate((srvBase) => {
      window.__asp.addSource({
        name: 'Домашнее ТВ',
        type: 'm3u',
        url: `${srvBase}/mock-iptv/channels.m3u`,
        epgUrl: `${srvBase}/mock-iptv/epg.xml`,
      });
    }, base);
    await page.waitForTimeout(600);

    // 1. Sources screen & Add source dialog
    await page.evaluate(() => window.__asp.navigate({ name: 'sources' }, { replace: true }));
    await page.waitForTimeout(600);
    await shot(page, 'sources.jpg');

    await page.locator('.screen-actions .btn.primary').first().click();
    await page.waitForSelector('.dialog', { timeout: 5000 });
    await shot(page, 'add-source.jpg');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // 2. Live Catalog grid in Новинки -> Новинки кино (with real posters)
    const novinkiSourceId = await page.evaluate(() => {
      const s = window.__asp.sources.value.find((x) => /новинки/i.test(x.name) || x.url.startsWith('novinki://'));
      return s ? s.id : '';
    });
    if (novinkiSourceId) {
      await page.evaluate((sid) => window.__asp.navigate({ name: 'portal', sourceId: sid, url: 'novinki://feed/movies', title: 'Новинки кино' }), novinkiSourceId);
      await page.waitForSelector('.tile:visible', { timeout: 15_000 });
      await waitForVisibleImages(page, 6, 15_000);
      await shot(page, 'catalog-grid.jpg');

      // 3. Open live film card detail (real poster + real actor photos + release list)
      await page.locator('.tile:visible').first().click();
      await page.waitForSelector('.detail-panel, .portal-detail', { timeout: 15_000 });
      await waitForVisibleImages(page, 3, 15_000);
      await shot(page, 'catalog-detail.jpg');
    }

    // 5. IPTV folders & EPG list
    const iptvSource = await page.evaluate(() => {
      const s = window.__asp.sources.value.find((x) => x.name === 'Домашнее ТВ');
      return s ? { id: s.id, url: s.url, name: s.name } : null;
    });
    if (iptvSource) {
      await page.evaluate((src) => window.__asp.navigate({ name: 'portal', sourceId: src.id, url: src.url, title: src.name }), iptvSource);
      await page.waitForSelector('.tile:visible, .portal-row:visible', { timeout: 10_000 });
      await page.waitForTimeout(500);
      await shot(page, 'catalog-folders.jpg');

      // Switch to list view so EPG 50/50 split panel is visible inside the folder
      const listToggle = page.locator('.screen-actions button svg.lucide-list').locator('..');
      if (await listToggle.count()) {
        await listToggle.first().click();
        await page.waitForTimeout(350);
      }
      await page.locator('.portal-row:visible, .tile:visible').first().click();
      await page.waitForSelector('.portal-row:visible', { timeout: 10_000 });
      await page.waitForTimeout(700);
      await shot(page, 'catalog-split.jpg');
    }

    // 6. Search screen using live query word + wait for results
    await page.evaluate((q) => window.__asp.navigate({ name: 'search', query: q }), sampleTitle);
    await page.waitForSelector('.portal-row:visible, .list-row:visible, .tile:visible', { timeout: 10_000 }).catch(() => {});
    await page.waitForFunction(
      () => !document.querySelector('.search-progress-box'),
      null,
      { timeout: 10_000 },
    ).catch(() => {});
    await waitForVisibleImages(page, 1, 8_000);
    await page.waitForTimeout(500);
    await shot(page, 'search.jpg');

    // 7. Modules screen (root v4.7.0 nested layout)
    await page.evaluate(() => window.__asp.navigate({ name: 'modules' }));
    await page.waitForSelector('.screen:visible', { timeout: 8000 });
    await page.waitForTimeout(450);
    await shot(page, 'modules.jpg');

    // 8. Nested "Управление модулями" and JacRed settings page
    await page.evaluate(() => window.__asp.navigate({ name: 'modules', section: 'manage' }));
    await page.waitForSelector('.list-row:visible', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    await shot(page, 'modules-manage.jpg');

    await page.evaluate(() => window.__asp.navigate({ name: 'modules', moduleId: 'sp.searcher.jacred' }));
    await page.waitForSelector('.list-row:visible, .screen:visible', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(450);
    await shot(page, 'modules-jacred.jpg');

    // 9. Settings screen — Воспроизведение (smart skip 1-click toggles) & Интерфейс (animations off)
    await page.evaluate(() => window.__asp.navigate({ name: 'settings' }));
    await page.waitForTimeout(450);

    const playbackTab = page.locator('button.tab', { hasText: /Воспроизведение/i }).first();
    if (await playbackTab.count()) {
      await playbackTab.click();
      await page.waitForTimeout(350);
      await shot(page, 'settings-playback.jpg');
    }

    const ifaceTab = page.locator('button.tab', { hasText: /Интерфейс/i }).first();
    if (await ifaceTab.count()) {
      await ifaceTab.click();
      await page.waitForTimeout(350);
      await shot(page, 'settings.jpg');
    }

    // 10. Feedback dialog (under О приложении tab)
    const aboutTab = page.locator('button.tab', { hasText: /О приложении/i }).first();
    if (await aboutTab.count()) {
      await aboutTab.click();
      await page.waitForTimeout(300);
      const fbRow = page.locator('.list-row', { hasText: /Обратная связь/i }).first();
      if (await fbRow.count()) {
        await fbRow.click();
        await page.waitForSelector('.dialog', { timeout: 5000 });
        await page.waitForTimeout(300);
        await shot(page, 'feedback.jpg');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
    }

    // 11. Player + Audio dialog + Subtitles dialog + Sub settings + Chapters + Intro editor
    await page.evaluate((srvBase) => {
      window.__asp.playerController.open(
        [
          {
            id: 'demo-ep-2',
            name: 'Тихая гавань S02E02 (2026) WEB-DL 1080p',
            url: `${srvBase}/mock-assets/player-still.jpg`,
            kind: 'movie',
          },
          {
            id: 'demo-ep-3',
            name: 'Тихая гавань S02E03 (2026) WEB-DL 1080p',
            url: `${srvBase}/mock-assets/player-still.jpg`,
            kind: 'movie',
          },
          {
            id: 'demo-ep-4',
            name: 'Тихая гавань S02E04 (2026) WEB-DL 1080p',
            url: `${srvBase}/mock-assets/player-still.jpg`,
            kind: 'movie',
          },
        ],
        1,
        'demo',
        'Torrent',
      );
      const v = document.querySelector('.player-video');
      if (v) {
        v.removeAttribute('src');
        try { v.load(); } catch { /* ignore */ }
        v.setAttribute('poster', `${srvBase}/mock-assets/player-still.jpg`);
        v.style.background = `url("${srvBase}/mock-assets/player-still.jpg") center / cover no-repeat`;
      }
    }, base);
    await page.waitForSelector('.player-layer', { timeout: 8000 });
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.__asp.player.value = {
        ...window.__asp.player.value,
        status: 'playing',
        error: undefined,
        controls: true,
        sourceName: 'Torrent',
        width: 1920,
        height: 1080,
        duration: 3120,
        currentTime: 842,
        buffered: 240,
        videoCodec: 'H.264 / AVC',
        audioCodec: 'AC3 5.1',
        subtitleText: '— Мы нашли записи с маяка, они всё объясняют.',
        chapters: [
          { startSec: 0, endSec: 42, title: 'Ранее в сериале' },
          { startSec: 42, endSec: 124, title: 'Заставка' },
          { startSec: 124, endSec: 2980, title: 'Основная часть' },
          { startSec: 2980, endSec: 3120, title: 'Титры' },
        ],
        audioIndex: 0,
        audioTracks: [
          { id: 0, name: '1. Русский · Дубляж (Flarrow Films)', detail: 'AC3 · 5.1 (6 кан.) · 48 кГц · по умолчанию' },
          { id: 1, name: '2. Русский · MVO (HDRezka Studio)', detail: 'E-AC3 · 5.1 (6 кан.) · 48 кГц' },
          { id: 2, name: '3. English · Original', detail: 'DTS · 5.1 (6 кан.) · 48 кГц' },
        ],
        subtitleIndex: 2,
        subtitleTracks: [
          { id: 0, name: 'Русский · Надписи · Forced', detail: 'ASS · форсированные (только надписи) · по умолчанию' },
          { id: 1, name: 'Русский · Полные (Flarrow)', detail: 'SRT' },
          { id: 2, name: 'Русский · Полные #2', detail: 'SRT' },
          { id: 3, name: 'English · SDH', detail: 'ASS' },
        ],
      };
    });
    await page.waitForTimeout(450);
    await shot(page, 'player.jpg');

    const audioBtn = page.locator('.player-bottom .pbutton[aria-label*="Аудио"], .player-bottom .pbutton[aria-label*="Audio"]').first();
    if (await audioBtn.count()) {
      await audioBtn.click();
      await page.waitForSelector('.dialog', { timeout: 5000 });
      await page.waitForTimeout(300);
      await shot(page, 'player-audio-dialog.jpg');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }

    const subBtn = page.locator('.player-bottom .pbutton[aria-label*="Субтитр"], .player-bottom .pbutton[aria-label*="Subtitle"]').first();
    if (await subBtn.count()) {
      await subBtn.click();
      await page.waitForSelector('.dialog', { timeout: 5000 });
      await page.waitForTimeout(300);
      await shot(page, 'player-subtitles-dialog.jpg');

      const subSettingsOpt = page.locator('.dialog button', { hasText: /Настройки субтитров/i }).first();
      if (await subSettingsOpt.count()) {
        await subSettingsOpt.click();
        await page.waitForSelector('.sub-settings-panel', { timeout: 5000 });
        await page.waitForTimeout(350);
        await shot(page, 'player-sub-settings.jpg');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      } else {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
    }

    const chapBtn = page.locator('.player-bottom .pbutton', { hasText: /Главы/i }).first();
    if (await chapBtn.count()) {
      await page.evaluate(() => {
        window.__asp.player.value = { ...window.__asp.player.value, controls: true };
      });
      await page.waitForTimeout(150);
      await chapBtn.click();
      await page.waitForTimeout(350);
      await shot(page, 'player-chapters.jpg');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }

    const introBtn = page.locator('.player-bottom .pbutton', { hasText: /Заставка/i }).first();
    if (await introBtn.count()) {
      await page.evaluate(() => {
        window.__asp.player.value = { ...window.__asp.player.value, controls: true, subtitleText: '' };
      });
      await page.waitForTimeout(150);
      await introBtn.click();
      await page.waitForSelector('.intro-editor-panel', { timeout: 5000 });
      await page.waitForTimeout(350);
      await shot(page, 'player-intro-editor.jpg');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }

    await page.evaluate(() => window.__asp.playerController.close());
    await page.waitForTimeout(200);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
