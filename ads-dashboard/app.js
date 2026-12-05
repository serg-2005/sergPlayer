/*
 * sergPlayer ads dashboard — standalone static page (no build step).
 * Edits an ads feed, previews the catalog grid, validates the JSON (mirrors
 * app/src/data/ads.ts), downloads feed.json and pushes it to the TV through
 * the phone service (/api/ads-feed?room=…). State lives in localStorage.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'asp4.adsDashboard.v1';

  var I18N = {
    ru: {
      subtitle: 'Панель рекламы',
      adsTitle: 'Объявления',
      addAd: 'Добавить',
      emptyHint: 'Пока нет объявлений. Добавьте первое.',
      defaultsTitle: 'Параметры ленты',
      everyN: 'Реклама после каждых N плиток',
      labelRu: 'Пометка (RU)',
      labelEn: 'Пометка (EN)',
      actionsTitle: 'Действия',
      validate: 'Проверить JSON',
      download: 'Скачать feed.json',
      sendTitle: 'Отправить на ТВ',
      host: 'Адрес ТВ',
      port: 'Порт',
      room: 'Room (из QR)',
      send: 'Отправить на ТВ',
      sendHint: 'Room — токен из ссылки QR-кода («С телефона» на ТВ).',
      previewTitle: 'Предпросмотр сетки',
      previewHint: 'Как это выглядит в каталоге',
      fTitle: 'Заголовок',
      fImage: 'Картинка (URL)',
      fUrl: 'Ссылка (URL)',
      fVideo: 'Видео (URL)',
      fStart: 'Начало показа',
      fEnd: 'Конец показа',
      fWeight: 'Вес (1–100)',
      remove: 'Удалить',
      channel: 'Канал',
      adBadge: 'Реклама',
      needHostRoom: 'Укажите адрес ТВ и room-токен.',
      invalidFeed: 'Некорректная лента',
      validOk: 'Лента корректна.',
      sentOk: 'Лента отправлена на ТВ. Откройте «С телефона» на ТВ, чтобы применить.',
      sentFail: 'Не удалось отправить',
      downloaded: 'feed.json скачан.',
      downloadHint: 'Именно этот feed.json кладите на хостинг — см. «Публикация для магазина» ниже.',
      publishTitle: 'Публикация для магазина',
      publishIntro: 'Все установки sergPlayer из магазина тянут рекламу с одного хостинга без настройки пользователем. Опубликуйте feed.json — этот URL уже задан в приложении по умолчанию.',
      publishStep1: 'Создайте публичный GitHub-репозиторий с именем sergplayer-ads.',
      publishStep2: 'Положите feed.json (кнопка «Скачать feed.json» выше) в корень ветки main.',
      publishStep3: 'URL ленты = https://raw.githubusercontent.com/<логин>/sergplayer-ads/main/feed.json — подставьте свой логин ниже.',
      ghUser: 'Ваш GitHub-логин',
      feedUrlLabel: 'URL ленты',
      copyUrl: 'Скопировать URL ленты',
      publishAlt: 'Альтернатива: GitHub Pages или любой статический хостинг с CORS (Access-Control-Allow-Origin: *). На хостинг кладите именно файл feed.json из «Скачать feed.json».',
      publishDefault: 'В магазинной версии лента владельца уже включена по умолчанию (DEFAULT_ADS_FEED_URL); пользователю ничего настраивать не нужно. Свой URL в настройках ТВ — только переопределение.',
      copiedUrl: 'URL ленты скопирован.',
      copyFail: 'Не удалось скопировать URL.'
    },
    en: {
      subtitle: 'Ads dashboard',
      adsTitle: 'Ads',
      addAd: 'Add',
      emptyHint: 'No ads yet. Add the first one.',
      defaultsTitle: 'Feed defaults',
      everyN: 'An ad after every N tiles',
      labelRu: 'Label (RU)',
      labelEn: 'Label (EN)',
      actionsTitle: 'Actions',
      validate: 'Validate JSON',
      download: 'Download feed.json',
      sendTitle: 'Send to TV',
      host: 'TV host',
      port: 'Port',
      room: 'Room (from QR)',
      send: 'Send to TV',
      sendHint: 'Room is the token from the QR link (“From phone” on the TV).',
      previewTitle: 'Grid preview',
      previewHint: 'How it looks in the catalog',
      fTitle: 'Title',
      fImage: 'Image (URL)',
      fUrl: 'Target (URL)',
      fVideo: 'Video (URL)',
      fStart: 'Start',
      fEnd: 'End',
      fWeight: 'Weight (1–100)',
      remove: 'Remove',
      channel: 'Channel',
      adBadge: 'Ad',
      needHostRoom: 'Set the TV host and room token.',
      invalidFeed: 'Invalid feed',
      validOk: 'Feed is valid.',
      sentOk: 'Feed sent to the TV. Open “From phone” on the TV to apply it.',
      sentFail: 'Could not send',
      downloaded: 'feed.json downloaded.',
      downloadHint: 'This is the feed.json to put on your hosting — see “Publish for the store” below.',
      publishTitle: 'Publish for the store',
      publishIntro: 'Every store installation of sergPlayer pulls ads from one hosting with no user setup. Publish feed.json — this URL is already the app default.',
      publishStep1: 'Create a public GitHub repository named sergplayer-ads.',
      publishStep2: 'Put feed.json (the “Download feed.json” button above) in the root of the main branch.',
      publishStep3: 'Feed URL = https://raw.githubusercontent.com/<login>/sergplayer-ads/main/feed.json — substitute your login below.',
      ghUser: 'Your GitHub login',
      feedUrlLabel: 'Feed URL',
      copyUrl: 'Copy feed URL',
      publishAlt: 'Alternative: GitHub Pages or any static hosting with CORS (Access-Control-Allow-Origin: *). Upload exactly the feed.json from “Download feed.json”.',
      publishDefault: 'In the store build the owner feed is already on by default (DEFAULT_ADS_FEED_URL); the user needs no setup. A custom URL in the TV settings is only an override.',
      copiedUrl: 'Feed URL copied.',
      copyFail: 'Could not copy the URL.'
    }
  };

  var state = load();

  function defaults() {
    return {
      lang: 'ru',
      ads: [],
      defaults: { everyN: 8, label: { ru: 'Реклама', en: 'Ad' } },
      tv: { host: '', port: '8977', room: '' },
      gh: { user: '' }
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults();
      var parsed = JSON.parse(raw);
      var base = defaults();
      return {
        lang: parsed.lang === 'en' ? 'en' : 'ru',
        ads: Array.isArray(parsed.ads) ? parsed.ads : [],
        defaults: {
          everyN: clampEveryN(parsed.defaults && parsed.defaults.everyN),
          label: {
            ru: (parsed.defaults && parsed.defaults.label && parsed.defaults.label.ru) || 'Реклама',
            en: (parsed.defaults && parsed.defaults.label && parsed.defaults.label.en) || 'Ad'
          }
        },
        tv: {
          host: (parsed.tv && parsed.tv.host) || '',
          port: (parsed.tv && parsed.tv.port) || '8977',
          room: (parsed.tv && parsed.tv.room) || ''
        },
        gh: { user: (parsed.gh && parsed.gh.user) || '' }
      };
    } catch (e) {
      return defaults();
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* storage may be blocked */
    }
  }

  function t(key) {
    return (I18N[state.lang] && I18N[state.lang][key]) || I18N.ru[key] || key;
  }

  function clampEveryN(value) {
    var n = Math.round(Number(value));
    if (!isFinite(n)) return 8;
    return Math.min(50, Math.max(2, n));
  }

  function newId() {
    return 'ad-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ── store publication helpers ────────────────────────────────────────── */

  var DEFAULT_FEED_REPO = 'sergplayer-ads';

  function feedUrlFor(user) {
    var login = String(user == null ? '' : user).trim();
    // GitHub logins are alphanumeric + hyphen; keep the placeholder when empty.
    var who = login ? login.replace(/[^A-Za-z0-9-]/g, '') : '<login>';
    return 'https://raw.githubusercontent.com/' + who + '/' + DEFAULT_FEED_REPO + '/main/feed.json';
  }

  function legacyCopy(text) {
    try {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  /* ── feed building & validation (mirror of app/src/data/ads.ts) ────────── */

  function toIso(local) {
    if (!local) return undefined;
    var time = Date.parse(local);
    if (!isFinite(time)) return undefined;
    return new Date(time).toISOString();
  }

  function buildFeed() {
    var ads = state.ads.map(function (ad) {
      var out = { id: String(ad.id || '').trim(), title: String(ad.title || '').trim() };
      ['image', 'url', 'video'].forEach(function (key) {
        var value = String(ad[key] || '').trim();
        if (value) out[key] = value;
      });
      var start = toIso(ad.start);
      var end = toIso(ad.end);
      if (start) out.start = start;
      if (end) out.end = end;
      if (ad.weight !== '' && ad.weight != null) out.weight = Number(ad.weight);
      return out;
    });
    var label = {};
    if (state.defaults.label.ru) label.ru = state.defaults.label.ru;
    if (state.defaults.label.en) label.en = state.defaults.label.en;
    return {
      schema: 1,
      updatedAt: Date.now(),
      defaults: { everyN: clampEveryN(state.defaults.everyN), label: label },
      ads: ads
    };
  }

  function isHttpUrl(value) {
    if (typeof value !== 'string') return false;
    var trimmed = value.trim();
    if (!/^https?:\/\//i.test(trimmed)) return false;
    try {
      new URL(trimmed);
      return true;
    } catch (e) {
      return false;
    }
  }

  function validateFeed(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'feed must be an object' };
    if (input.schema !== 1) return { ok: false, error: 'schema must be 1' };
    if (!Array.isArray(input.ads)) return { ok: false, error: 'ads must be an array' };
    if (input.ads.length > 200) return { ok: false, error: 'at most 200 ads' };
    var everyN = Number(input.defaults && input.defaults.everyN);
    if (!isFinite(everyN) || everyN < 2 || everyN > 50) return { ok: false, error: 'defaults.everyN must be 2..50' };
    var seen = {};
    for (var i = 0; i < input.ads.length; i++) {
      var ad = input.ads[i];
      if (!ad || typeof ad !== 'object') return { ok: false, error: 'each ad must be an object' };
      var id = typeof ad.id === 'string' ? ad.id.trim() : '';
      var title = typeof ad.title === 'string' ? ad.title.trim() : '';
      if (!id || id.length > 120) return { ok: false, error: 'ad needs a non-empty id (≤120)' };
      if (!title || title.length > 120) return { ok: false, error: 'ad "' + id + '" needs a non-empty title (≤120)' };
      if (seen[id]) return { ok: false, error: 'duplicate ad id: ' + id };
      seen[id] = true;
      var badUrl = ['image', 'url', 'video'].filter(function (key) {
        return ad[key] != null && ad[key] !== '' && !isHttpUrl(ad[key]);
      })[0];
      if (badUrl) return { ok: false, error: 'ad "' + id + '": ' + badUrl + ' must be http(s)' };
      var badDate = ['start', 'end'].filter(function (key) {
        return ad[key] != null && ad[key] !== '' && !isFinite(Date.parse(ad[key]));
      })[0];
      if (badDate) return { ok: false, error: 'ad "' + id + '": ' + badDate + ' is not a parseable date' };
      if (ad.weight != null && ad.weight !== '') {
        var w = Number(ad.weight);
        if (!isFinite(w) || w < 1 || w > 100) return { ok: false, error: 'ad "' + id + '": weight must be 1..100' };
      }
    }
    return { ok: true, feed: input };
  }

  /* ── weighted insertion (mirror of insertAds) ─────────────────────────── */

  function weightOf(ad) {
    var n = Math.round(Number(ad.weight));
    if (!isFinite(n)) return 1;
    return Math.min(100, Math.max(1, n));
  }

  function pickAd(ads, slot) {
    var weights = ads.map(weightOf);
    var total = weights.reduce(function (s, w) { return s + w; }, 0);
    var position = ((slot % total) + total) % total;
    for (var i = 0; i < ads.length; i++) {
      if (position < weights[i]) return ads[i];
      position -= weights[i];
    }
    return ads[ads.length - 1];
  }

  function insertAds(items, ads, everyN) {
    if (!ads.length) return items.slice();
    var step = Math.max(1, Math.floor(everyN));
    var result = [];
    var slot = 0;
    items.forEach(function (item, index) {
      result.push(item);
      if ((index + 1) % step === 0) {
        result.push({ ad: pickAd(ads, slot) });
        slot++;
      }
    });
    return result;
  }

  /* ── rendering ────────────────────────────────────────────────────────── */

  var adList = document.getElementById('ad-list');
  var emptyHint = document.getElementById('empty-hint');
  var preview = document.getElementById('preview');
  var result = document.getElementById('result');

  function field(id, field, label, type, value, placeholder) {
    return (
      '<div class="field-row">' +
      '<label>' + esc(label) + '</label>' +
      '<input data-field="' + field + '" type="' + type + '" value="' + esc(value) + '" placeholder="' + esc(placeholder || '') + '" />' +
      '</div>'
    );
  }

  function renderAdList() {
    adList.innerHTML = state.ads
      .map(function (ad) {
        return (
          '<div class="ad-card" data-id="' + esc(ad.id) + '">' +
          '<div class="ad-card-head"><span class="ad-id">' + esc(ad.id) + '</span>' +
          '<button type="button" class="btn danger" data-remove>' + esc(t('remove')) + '</button></div>' +
          field(ad.id, 'title', t('fTitle'), 'text', ad.title, '') +
          field(ad.id, 'image', t('fImage'), 'url', ad.image, 'https://…/poster.png') +
          field(ad.id, 'url', t('fUrl'), 'url', ad.url, 'https://…/landing') +
          field(ad.id, 'video', t('fVideo'), 'url', ad.video, 'https://…/clip.mp4') +
          '<div class="grid-2">' +
          field(ad.id, 'start', t('fStart'), 'datetime-local', ad.start, '') +
          field(ad.id, 'end', t('fEnd'), 'datetime-local', ad.end, '') +
          '</div>' +
          field(ad.id, 'weight', t('fWeight'), 'number', ad.weight == null ? '' : ad.weight, '1') +
          '</div>'
        );
      })
      .join('');
    emptyHint.hidden = state.ads.length > 0;
  }

  function adBadge() {
    return state.defaults.label[state.lang] || t('adBadge');
  }

  function renderPreview() {
    var everyN = clampEveryN(state.defaults.everyN);
    var count = Math.max(8, everyN * 2);
    var dummies = [];
    for (var i = 1; i <= count; i++) {
      dummies.push({ id: 'ch' + i, name: t('channel') + ' ' + i });
    }
    var feed = buildFeed();
    var mixed = insertAds(dummies, feed.ads, everyN);
    preview.innerHTML = mixed
      .map(function (entry) {
        if (entry.ad) {
          var ad = entry.ad;
          var art = ad.image
            ? '<img src="' + esc(ad.image) + '" alt="" onerror="this.style.display=\'none\'" />'
            : esc((ad.title || '?').slice(0, 2).toUpperCase());
          return (
            '<div class="ptile ad">' +
            '<div class="ptile-art">' + art + '<span class="ptile-badge">' + esc(adBadge()) + '</span></div>' +
            '<div class="ptile-body"><div class="ptile-name">' + esc(ad.title || '') + '</div>' +
            '<div class="ptile-sub">' + esc(adBadge()) + '</div></div>' +
            '</div>'
          );
        }
        return (
          '<div class="ptile">' +
          '<div class="ptile-art">' + esc(entry.name.slice(0, 2).toUpperCase()) + '</div>' +
          '<div class="ptile-body"><div class="ptile-name">' + esc(entry.name) + '</div>' +
          '<div class="ptile-sub">demo</div></div>' +
          '</div>'
        );
      })
      .join('');
  }

  function applyLang() {
    document.documentElement.lang = state.lang;
    document.querySelectorAll('[data-i18n]').forEach(function (node) {
      node.textContent = t(node.getAttribute('data-i18n'));
    });
    document.getElementById('lang-ru').classList.toggle('active', state.lang === 'ru');
    document.getElementById('lang-en').classList.toggle('active', state.lang === 'en');
    renderAdList();
    renderPreview();
  }

  function showResult(kind, text) {
    result.hidden = false;
    result.className = 'result ' + kind;
    result.textContent = text;
  }

  /* ── controls ─────────────────────────────────────────────────────────── */

  var everyNSelect = document.getElementById('every-n');
  for (var n = 2; n <= 50; n++) {
    var opt = document.createElement('option');
    opt.value = String(n);
    opt.textContent = String(n);
    everyNSelect.appendChild(opt);
  }
  everyNSelect.value = String(clampEveryN(state.defaults.everyN));
  document.getElementById('label-ru').value = state.defaults.label.ru;
  document.getElementById('label-en').value = state.defaults.label.en;
  document.getElementById('tv-host').value = state.tv.host;
  document.getElementById('tv-port').value = state.tv.port;
  document.getElementById('tv-room').value = state.tv.room;

  document.getElementById('lang-ru').addEventListener('click', function () {
    state.lang = 'ru';
    save();
    applyLang();
  });
  document.getElementById('lang-en').addEventListener('click', function () {
    state.lang = 'en';
    save();
    applyLang();
  });

  document.getElementById('add-ad').addEventListener('click', function () {
    state.ads.push({ id: newId(), title: '', image: '', url: '', video: '', start: '', end: '', weight: 1 });
    save();
    renderAdList();
    renderPreview();
  });

  adList.addEventListener('input', function (event) {
    var card = event.target.closest('.ad-card');
    if (!card) return;
    var ad = state.ads.find(function (entry) { return entry.id === card.getAttribute('data-id'); });
    if (!ad) return;
    var fieldName = event.target.getAttribute('data-field');
    ad[fieldName] = event.target.value;
    save();
    renderPreview();
  });

  adList.addEventListener('click', function (event) {
    if (!event.target.matches('[data-remove]')) return;
    var card = event.target.closest('.ad-card');
    var id = card.getAttribute('data-id');
    state.ads = state.ads.filter(function (entry) { return entry.id !== id; });
    save();
    renderAdList();
    renderPreview();
  });

  everyNSelect.addEventListener('change', function () {
    state.defaults.everyN = clampEveryN(everyNSelect.value);
    save();
    renderPreview();
  });
  document.getElementById('label-ru').addEventListener('input', function (event) {
    state.defaults.label.ru = event.target.value;
    save();
    renderPreview();
  });
  document.getElementById('label-en').addEventListener('input', function (event) {
    state.defaults.label.en = event.target.value;
    save();
    renderPreview();
  });
  ['tv-host', 'tv-port', 'tv-room'].forEach(function (id) {
    document.getElementById(id).addEventListener('input', function (event) {
      state.tv[id.replace('tv-', '')] = event.target.value;
      save();
    });
  });

  var ghUserInput = document.getElementById('gh-user');
  var feedUrlInput = document.getElementById('feed-url');
  ghUserInput.value = state.gh.user;
  function renderFeedUrl() {
    feedUrlInput.value = feedUrlFor(state.gh.user);
  }
  renderFeedUrl();
  ghUserInput.addEventListener('input', function (event) {
    state.gh.user = event.target.value;
    save();
    renderFeedUrl();
  });
  document.getElementById('copy-url').addEventListener('click', function () {
    var url = feedUrlFor(state.gh.user);
    copyText(url).then(function (ok) {
      showResult(ok ? 'ok' : 'err', ok ? t('copiedUrl') : t('copyFail'));
    });
  });

  document.getElementById('validate').addEventListener('click', function () {
    var validation = validateFeed(buildFeed());
    if (validation.ok) showResult('ok', t('validOk'));
    else showResult('err', t('invalidFeed') + ': ' + validation.error);
  });

  document.getElementById('download').addEventListener('click', function () {
    var validation = validateFeed(buildFeed());
    if (!validation.ok) {
      showResult('err', t('invalidFeed') + ': ' + validation.error);
      return;
    }
    var blob = new Blob([JSON.stringify(validation.feed, null, 2)], { type: 'application/json' });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'feed.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    showResult('ok', t('downloaded'));
  });

  document.getElementById('send').addEventListener('click', function () {
    var host = state.tv.host.trim();
    var port = String(state.tv.port || '8977').trim();
    var room = state.tv.room.trim();
    if (!host || !room) {
      showResult('err', t('needHostRoom'));
      return;
    }
    var validation = validateFeed(buildFeed());
    if (!validation.ok) {
      showResult('err', t('invalidFeed') + ': ' + validation.error);
      return;
    }
    var url = 'http://' + host + ':' + port + '/api/ads-feed?room=' + encodeURIComponent(room);
    showResult('ok', '…');
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validation.feed)
    })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (body) {
          if (response.ok && body.ok) showResult('ok', t('sentOk'));
          else showResult('err', t('sentFail') + ': ' + (body.error || 'HTTP ' + response.status));
        });
      })
      .catch(function (error) {
        showResult('err', t('sentFail') + ': ' + (error && error.message ? error.message : error));
      });
  });

  applyLang();
})();