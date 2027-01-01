/*
 * sergPlayer — TV-side phone page.
 *
 * Starts a small HTTP server on the TV, serves a mobile form and receives one
 * playlist link. The app talks to this service over Luna (start/pending/stop),
 * so no external relay or cloud account is involved.
 *
 * The webOS service runtime is old: ES5 only, no const/let/arrow functions.
 */

/* Keep libuv's threadpool wide enough that slow getaddrinfo() lookups never
 * starve local file/tmpfs I/O or concurrent network resolvers. */
if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = '16';

var http = require('http');
var https = require('https');
var url = require('url');
var os = require('os');
var crypto = require('crypto');
var fs = require('fs');
var zlib = require('zlib');
var dns = require('dns');
var net = require('net');
var tls = require('tls');
var dgram = require('dgram');

var ISRG_ROOT = '';
try {
  ISRG_ROOT = fs.readFileSync(__dirname + '/isrg-root-x1.pem', 'utf8');
} catch (ignore) {
  /* older service packages had no bundled root; the TLS fallback still works */
}
var TLS_CA = null;
if (ISRG_ROOT) {
  if (tls && Array.isArray(tls.rootCertificates) && tls.rootCertificates.length) {
    TLS_CA = tls.rootCertificates.concat([ISRG_ROOT]);
  } else {
    TLS_CA = ISRG_ROOT;
  }
}

var Service = null;
try {
  Service = require('webos-service');
} catch (ignore) {
  Service = null;
}

var DIAG_FILE = require('path').join(__dirname, 'diag.log');
var FETCH_LOG = require('path').join(__dirname, 'fetch.log');
var FETCH_LOG_MAX = 1024 * 1024;
var fetchLogWrites = 0;

function fetchNote(text) {
  if (!diagTimer) return;
  try {
    fetchLogWrites += 1;
    if (fetchLogWrites % 25 === 1) {
      try {
        if (fs.statSync(FETCH_LOG).size >= FETCH_LOG_MAX) {
          try {
            fs.renameSync(FETCH_LOG, FETCH_LOG + '.old');
          } catch (rotateErr) {
            fs.writeFileSync(FETCH_LOG, '');
          }
        }
      } catch (statErr) {
        /* log file does not exist yet */
      }
    }
    fs.appendFileSync(FETCH_LOG, new Date().toISOString() + ' ' + text + '\n');
  } catch (error) {
    /* ignore */
  }
}

/**
 * Diagnostic sampler (Settings → «Диагностические логи»). Writes memory and
 * load every 5 s to the service directory, which lives on eMMC: /tmp and even
 * the webview do not survive the reboot a stuck player causes.
 */
var diagTimer = null;

function diagNumberAfter(text, label) {
  var at = text.indexOf(label);
  if (at < 0) return -1;
  var rest = text.slice(at + label.length + 1);
  var i = 0;
  while (i < rest.length && (rest[i] === ' ' || rest[i] === '	')) i++;
  var j = i;
  while (j < rest.length && rest[j] >= '0' && rest[j] <= '9') j++;
  return j > i ? Number(rest.slice(i, j)) : -1;
}

var cachedAppPid = '';
var cachedAppPidAt = 0;

function readAppRssMb() {
  var now = Date.now();
  if (cachedAppPid && now - cachedAppPidAt < 60000) {
    try {
      var cachedStatus = fs.readFileSync('/proc/' + cachedAppPid + '/status', 'utf8');
      var cachedRss = diagNumberAfter(cachedStatus, 'VmRSS:');
      if (cachedRss > 0) return Math.round(cachedRss / 1024);
    } catch (ignore) {
      cachedAppPid = '';
    }
  }
  var appRss = null;
  try {
    var entries = fs.readdirSync('/proc');
    for (var i = 0; i < entries.length; i++) {
      if (!/^[0-9]+$/.test(entries[i])) continue;
      var base = '/proc/' + entries[i];
      var cmd = '';
      try {
        cmd = fs.readFileSync(base + '/cmdline', 'utf8');
      } catch (error) {
        continue;
      }
      if (cmd.indexOf('com.serg4.player') < 0 || cmd.indexOf('player.phone') >= 0) continue;
      var status = fs.readFileSync(base + '/status', 'utf8');
      var rss = diagNumberAfter(status, 'VmRSS:');
      if (rss > 0) {
        cachedAppPid = entries[i];
        cachedAppPidAt = now;
        appRss = Math.round(rss / 1024);
        break;
      }
    }
  } catch (error) {
    /* process scan is best-effort */
  }
  return appRss;
}

function readMemoryInfo() {
  var memTotalMb = null;
  var memFreeMb = null;
  var memUsedMb = null;
  try {
    var mem = fs.readFileSync('/proc/meminfo', 'utf8');
    var totalKb = diagNumberAfter(mem, 'MemTotal:');
    var availKb = diagNumberAfter(mem, 'MemAvailable:');
    if (availKb < 0) {
      var freeKb = Math.max(0, diagNumberAfter(mem, 'MemFree:'));
      var buffersKb = Math.max(0, diagNumberAfter(mem, 'Buffers:'));
      var cachedKb = Math.max(0, diagNumberAfter(mem, 'Cached:'));
      if (freeKb + buffersKb + cachedKb > 0) availKb = freeKb + buffersKb + cachedKb;
    }
    if (totalKb > 0 && availKb >= 0) {
      memTotalMb = Math.round(totalKb / 1024);
      memFreeMb = Math.round(availKb / 1024);
      memUsedMb = Math.max(0, memTotalMb - memFreeMb);
    }
  } catch (ignore) {
    /* /proc/meminfo unavailable outside Linux */
  }
  if (memTotalMb === null || memFreeMb === null) {
    try {
      var osMod = require('os');
      var totalBytes = osMod.totalmem();
      var freeBytes = osMod.freemem();
      if (totalBytes > 0) {
        memTotalMb = Math.round(totalBytes / 1024 / 1024);
        memFreeMb = Math.round(freeBytes / 1024 / 1024);
        memUsedMb = Math.max(0, memTotalMb - memFreeMb);
      }
    } catch (ignore) {
      /* ignore */
    }
  }
  return {
    memTotalMb: memTotalMb,
    memUsedMb: memUsedMb,
    memFreeMb: memFreeMb,
    appRssMb: readAppRssMb(),
    svcRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024)
  };
}

function diagSample() {
  try {
    var mem = fs.readFileSync('/proc/meminfo', 'utf8');
    var load = fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' ');
    var detectedAppRss = readAppRssMb();
    var appRss = detectedAppRss != null ? detectedAppRss : -1;
    var line =
      [
        new Date().toISOString(),
        'load=' + load,
        'memFree=' + Math.round(diagNumberAfter(mem, 'MemFree:') / 1024),
        'avail=' + Math.round(diagNumberAfter(mem, 'MemAvailable:') / 1024),
        'cached=' + Math.round(diagNumberAfter(mem, 'Cached:') / 1024),
        'swapFree=' + Math.round(diagNumberAfter(mem, 'SwapFree:') / 1024),
        'appRss=' + appRss,
        'svcRss=' + Math.round(process.memoryUsage().rss / 1024 / 1024),
      ].join(' ') + '\n';
    var size = 0;
    try {
      size = fs.statSync(DIAG_FILE).size;
    } catch (error) {
      size = 0;
    }
    if (size > 4 * 1024 * 1024) {
      try {
        fs.renameSync(DIAG_FILE, DIAG_FILE + '.1');
      } catch (error) {
        /* keep appending */
      }
    }
    fs.appendFileSync(DIAG_FILE, line);
  } catch (error) {
    /* diagnostics must never break the service */
  }
}

function diagStart() {
  if (diagTimer) return;
  diagSample();
  diagTimer = setInterval(diagSample, 5000);
}

function diagStop() {
  if (!diagTimer) return;
  clearInterval(diagTimer);
  diagTimer = null;
}

var SERVICE_NAME = 'com.serg4.player.phone';
var FIRST_PORT = 8977;
var LAST_PORT = 8999;
var PAGE = fs.readFileSync(__dirname + '/phone.html', 'utf8');

function detectLang(parsed, request) {
  var qLang = parsed && parsed.query && typeof parsed.query.lang === 'string'
    ? parsed.query.lang.toLowerCase()
    : '';
  if (qLang === 'en' || qLang === 'ru') return qLang;
  var accept = request && request.headers && typeof request.headers['accept-language'] === 'string'
    ? request.headers['accept-language'].toLowerCase()
    : '';
  if (accept) {
    var ruAt = accept.search(/\bru\b/);
    var enAt = accept.search(/\ben\b/);
    if (ruAt !== -1 && (enAt === -1 || ruAt < enAt)) return 'ru';
    return 'en';
  }
  return 'ru';
}

function svcMsg(lang, ru, en) {
  return lang === 'en' ? en : ru;
}

function expiredHtml(lang) {
  var isEn = lang === 'en';
  var title = isEn ? 'Link expired' : 'Ссылка устарела';
  var text = isEn
    ? 'Open "Sources" on your TV and tap "From phone" again — a new QR code will appear.'
    : 'Откройте на телевизоре «Источники» и снова нажмите «С телефона» — появится новый QR-код.';
  return (
    '<!DOCTYPE html><html lang="' + (isEn ? 'en' : 'ru') + '"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<body style="margin:0;background:#080d1b;color:#eff4ff;font:16px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif">' +
    '<div style="max-width:560px;margin:48px auto;padding:24px">' +
    '<h1 style="font-size:26px">' + title + '</h1>' +
    '<p style="color:#93a4c8">' + text + '</p>' +
    '</div></body></html>'
  );
}

var server = null;
var serverPort = 0;
var token = '';
var pending = null;
var sources = [];
var actions = [];
var actionSeq = 0;
/* Module management (F2): the TV pushes its installed-module list, the phone
 * uploads zips and toggles modules, and both sides exchange a single backup
 * archive. All of it lives in RAM, exactly like playlists and actions. */
var modules = [];
var pendingModules = [];
var moduleActions = [];
var backup = null;
var pendingImport = null;
/* Playlist files uploaded from the phone page (plain or zip). RAM-only, a
 * handful of slots: each one may be up to 16 MB and TV memory is tight. */
var playlistFiles = {};
var PLAYLIST_FILES_MAX = 4;
var PLAYLIST_FILE_TTL_MS = 30 * 60 * 1000;
var BACKUP_TTL_MS = 30 * 60 * 1000;
var NODE_STORAGE_MAX_KEYS = 200;

function prunePlaylistFiles(now) {
  var tNow = now || Date.now();
  var ids = Object.keys(playlistFiles);
  for (var i = 0; i < ids.length; i++) {
    var entry = playlistFiles[ids[i]];
    if (entry && tNow - entry.at > PLAYLIST_FILE_TTL_MS) {
      delete playlistFiles[ids[i]];
    }
  }
}

function getLiveBackup() {
  if (!backup) return null;
  if (Date.now() - backup.createdAt > BACKUP_TTL_MS) {
    backup = null;
    return null;
  }
  return backup;
}
/** Search query typed on the phone page, taken once by the TV. */
var pendingSearch = null;
var starting = false;
var startWaiters = [];
/* Hosts the /api/fetch proxy is allowed to reach (subdomains included).
 * Pushed by the app from installed modules' `proxyHosts` (Luna setProxyHosts);
 * an empty list disables the proxy entirely. */
var proxyHosts = [];

/* Generic Node engine host: modules upload self-contained JavaScript engine
 * bundles that run INSIDE this service process. A whitelist of Node builtins
 * is exposed through the `require` parameter; the engine answers raw HTTP
 * requests under the mount path it registered. Everything lives in RAM and is
 * per-module (overwrite by module id). */
var nodeModules = {}; /* moduleId -> { entry, files: {name: base64}, mount } */
var activeNodeEngine = null; /* { moduleId, mount, handler, stop } */
var nodeStorage = {}; /* engine state: key -> value (RAM only) */

/* Zip-bomb guard for the proxy: decompressed responses are capped at 16 MB.
 * zlib raises an error past maxOutputLength, which surfaces as the usual 502. */
var MAX_OUTPUT = 16 * 1024 * 1024;

var service = Service ? new Service(SERVICE_NAME) : null;
if (service && service.activityManager) {
  try {
    service.activityManager.idleTimeout = 10 * 60 * 1000;
  } catch (ignore) {
    /* old webOS */
  }
}

var streamActivity = null;
var streamActivityTimer = null;
var STREAM_ACTIVITY_TTL = 12 * 60 * 1000;

function releaseStreamActivity() {
  if (streamActivityTimer) {
    clearTimeout(streamActivityTimer);
    streamActivityTimer = null;
  }
  if (streamActivity && service && service.activityManager) {
    try { service.activityManager.complete(streamActivity); } catch (ignore) {}
  }
  streamActivity = null;
}

function touchStreamActivity() {
  if (!service || !service.activityManager || typeof service.activityManager.create !== 'function') return;
  if (!streamActivity) {
    try {
      service.activityManager.create('externalStream', function (act) {
        streamActivity = act || null;
      });
    } catch (ignore) {}
  }
  if (streamActivityTimer) clearTimeout(streamActivityTimer);
  streamActivityTimer = setTimeout(releaseStreamActivity, STREAM_ACTIVITY_TTL);
  if (streamActivityTimer && streamActivityTimer.unref) streamActivityTimer.unref();
}

function randomToken() {
  try {
    return crypto.randomBytes(12).toString('hex');
  } catch (ignore) {
    var value = '';
    for (var i = 0; i < 24; i++) value += Math.floor(Math.random() * 16).toString(16);
    return value;
  }
}

function randomId() {
  try {
    return crypto.randomBytes(16).toString('hex');
  } catch (ignore) {
    var value = '';
    for (var i = 0; i < 32; i++) value += Math.floor(Math.random() * 16).toString(16);
    return value;
  }
}

function ipRank(ip) {
  if (/^192\.168\./.test(ip)) return 0;
  if (/^10\./.test(ip)) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  return 3;
}

function lanIps() {
  var result = [];
  var interfaces;
  try {
    interfaces = os.networkInterfaces();
  } catch (ignore) {
    return result;
  }
  for (var name in interfaces) {
    if (!Object.prototype.hasOwnProperty.call(interfaces, name)) continue;
    var list = interfaces[name] || [];
    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      if (!entry || entry.internal) continue;
      if (entry.family !== 'IPv4' && entry.family !== 4) continue;
      var ip = entry.address || '';
      if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) continue;
      if (ip.indexOf('127.') === 0 || ip.indexOf('169.254.') === 0) continue;
      if (result.indexOf(ip) === -1) result.push(ip);
    }
  }
  result.sort(function (a, b) {
    return ipRank(a) - ipRank(b);
  });
  return result;
}

function send(response, status, type, body) {
  response.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Range, X-Requested-With'
  });
  response.end(body);
}

function sendJson(response, status, value) {
  send(response, status, 'application/json; charset=utf-8', JSON.stringify(value));
}

function validUrl(value) {
  /* Playlist links accepted from the phone page. The store-ipk runtime stays
   * feature-neutral: legacy custom schemes live in the app's module layer. */
  return /^(https?:\/\/|magnet:\?|torrserve:)/i.test(value);
}

function cleanItem(payload) {
  if (!payload || typeof payload !== 'object') return null;
  var value = payload;
  var playlistUrl = typeof value.url === 'string' ? value.url.replace(/^\s+|\s+$/g, '') : '';
  if (!playlistUrl || playlistUrl.length > 4096 || !validUrl(playlistUrl)) return null;
  var types = ['auto', 'm3u', 'xtream', 'fxml', 'json', 'torrserve'];
  var type = typeof value.type === 'string' ? value.type : 'auto';
  if (types.indexOf(type) === -1) type = 'auto';
  var name = typeof value.name === 'string' ? value.name.replace(/^\s+|\s+$/g, '').substr(0, 120) : '';
  var epgUrl = typeof value.epgUrl === 'string' ? value.epgUrl.replace(/^\s+|\s+$/g, '').substr(0, 2000) : '';
  if (!/^https?:\/\//i.test(epgUrl)) epgUrl = '';
  var username = typeof value.username === 'string' ? value.username.replace(/^\s+|\s+$/g, '').substr(0, 120) : '';
  var password = typeof value.password === 'string' ? value.password.substr(0, 120) : '';
  return {
    url: playlistUrl,
    type: type,
    name: name,
    epgUrl: epgUrl,
    username: username,
    password: password,
    receivedAt: Date.now()
  };
}

/* Reads a JSON body up to `maxBytes` (default 20 KB). The optional-limit form
 * keeps every existing caller working unchanged. */
function readBody(request, maxBytes, done) {
  if (typeof maxBytes === 'function') {
    done = maxBytes;
    maxBytes = 20000;
  }
  if (!maxBytes) maxBytes = 20000;
  var chunks = [];
  var total = 0;
  var tooBig = false;
  request.on('data', function (chunk) {
    if (tooBig) return;
    total += chunk.length;
    if (total > maxBytes) {
      tooBig = true;
      chunks = [];
      return;
    }
    chunks.push(chunk);
  });
  request.on('end', function () {
    var lang = request._spLang || 'ru';
    if (tooBig) {
      done(svcMsg(lang, 'Слишком большой запрос', 'Request too large'), null);
      return;
    }
    var parsed = null;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch (ignore) {
      parsed = null;
    }
    if (!parsed) {
      done(svcMsg(lang, 'Некорректный JSON', 'Invalid JSON'), null);
      return;
    }
    done(null, parsed);
  });
  request.on('error', function () {
    done(svcMsg(request._spLang || 'ru', 'Ошибка соединения', 'Connection error'), null);
  });
}

/* Reads a raw binary body (module zip, backup archive) up to `maxBytes`. */
function readBuffer(request, maxBytes, done) {
  var chunks = [];
  var total = 0;
  var tooBig = false;
  request.on('data', function (chunk) {
    if (tooBig) return;
    total += chunk.length;
    if (total > maxBytes) {
      tooBig = true;
      chunks = [];
      return;
    }
    chunks.push(chunk);
  });
  request.on('end', function () {
    var lang = request._spLang || 'ru';
    if (tooBig) {
      done(svcMsg(lang, 'Слишком большой запрос', 'Request too large'), null);
      return;
    }
    done(null, Buffer.concat(chunks));
  });
  request.on('error', function () {
    done(svcMsg(request._spLang || 'ru', 'Ошибка соединения', 'Connection error'), null);
  });
}

function cleanType(value) {
  var types = ['auto', 'm3u', 'xtream', 'fxml', 'json', 'xmltv', 'torrserve'];
  return types.indexOf(value) === -1 ? 'auto' : value;
}

/* Content-Type for a downloaded playlist file: the app decodes text by
 * extension, while the zip keeps the generic binary type. */
function playlistContentType(name) {
  var match = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  var ext = match ? match[1] : '';
  if (ext === 'm3u' || ext === 'm3u8') return 'audio/x-mpegurl';
  if (ext === 'xml' || ext === 'fxml') return 'application/xml';
  if (ext === 'json') return 'application/json';
  if (ext === 'txt') return 'text/plain';
  return 'application/octet-stream';
}

/* The display name a playlist carries inside itself: `#PLAYLIST:<name>` in
 * M3U-like files, `<playlist_name>` in XML/FXML, "playlist_name" in JSON. */
function playlistNameFromBody(bytes) {
  var text = '';
  try {
    text = bytes.toString('utf8');
  } catch (error) {
    return '';
  }
  if (text.charCodeAt(0) === 0xFEFF) text = text.substr(1);
  var lines = text.split(/\r\n|\r|\n/);
  for (var i = 0; i < lines.length; i++) {
    var match = /^\s*#PLAYLIST\s*:\s*(.*)$/i.exec(lines[i]);
    if (match) {
      var directName = match[1].replace(/^\s+|\s+$/g, '').substr(0, 120);
      if (directName) return directName;
    }
  }
  var xml = /<playlist_name(?:\s[^>]*)?>([\s\S]*?)<\/playlist_name>/i.exec(text);
  if (xml) {
    var xmlName = xml[1];
    if (/^<!\[CDATA\[/.test(xmlName) && /\]\]>$/.test(xmlName)) {
      xmlName = xmlName.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '');
    }
    xmlName = xmlName.replace(/^\s+|\s+$/g, '').substr(0, 120);
    if (xmlName) return xmlName;
  }
  try {
    var parsed = JSON.parse(text);
    if (parsed && typeof parsed.playlist_name === 'string') {
      var jsonName = parsed.playlist_name.replace(/^\s+|\s+$/g, '').substr(0, 120);
      if (jsonName) return jsonName;
    }
  } catch (error) {
    /* not JSON */
  }
  return '';
}

/* Stores the upload under the file's own name (the extension drives the
 * Content-Type) and reports the playlist's own name for the phone page. */
function storePlaylistFile(name, bytes) {
  var now = Date.now();
  prunePlaylistFiles(now);
  var id = randomId();
  playlistFiles[id] = { name: name, bytes: bytes, at: now };
  var ids = Object.keys(playlistFiles);
  if (ids.length > PLAYLIST_FILES_MAX) {
    ids.sort(function (a, b) {
      return playlistFiles[a].at - playlistFiles[b].at;
    });
    while (ids.length > PLAYLIST_FILES_MAX) delete playlistFiles[ids.shift()];
  }
  return { id: id, name: playlistNameFromBody(bytes) || name };
}

function cleanSummary(raw) {
  if (!raw || typeof raw !== 'object') return null;
  var id = typeof raw.id === 'string' ? raw.id.substr(0, 80) : '';
  var name = typeof raw.name === 'string' ? raw.name.replace(/^\s+|\s+$/g, '').substr(0, 120) : '';
  var playlistUrl = typeof raw.url === 'string' ? raw.url.replace(/^\s+|\s+$/g, '').substr(0, 4096) : '';
  if (!id || !name || !playlistUrl) return null;
  var epgUrl = typeof raw.epgUrl === 'string' ? raw.epgUrl.replace(/^\s+|\s+$/g, '').substr(0, 2000) : '';
  if (!/^https?:\/\//i.test(epgUrl)) epgUrl = '';
  return {
    id: id,
    name: name,
    type: cleanType(raw.type),
    url: playlistUrl,
    epgUrl: epgUrl,
    username: typeof raw.username === 'string' ? raw.username.substr(0, 120) : '',
    hasPassword: raw.hasPassword === true
  };
}

function cleanSources(list) {
  var result = [];
  if (!Array.isArray(list)) return result;
  for (var i = 0; i < list.length && result.length < 200; i++) {
    var entry = cleanSummary(list[i]);
    if (entry) result.push(entry);
  }
  return result;
}

function cleanAction(payload) {
  if (!payload || typeof payload !== 'object') return null;
  var action = payload.action;
  if (action === 'delete') {
    var deleteId = typeof payload.source === 'object' && payload.source && typeof payload.source.id === 'string'
      ? payload.source.id.substr(0, 80)
      : typeof payload.id === 'string' ? payload.id.substr(0, 80) : '';
    if (!deleteId) return null;
    return { id: 'a' + (++actionSeq), action: 'delete', source: { id: deleteId }, at: Date.now() };
  }
  if (action !== 'update' || !payload.source || typeof payload.source !== 'object') return null;
  var source = payload.source;
  var summary = cleanSummary(source);
  if (!summary) return null;
  summary.password = typeof source.password === 'string' ? source.password.substr(0, 120) : '';
  summary.username = typeof source.username === 'string' ? source.username.substr(0, 120) : '';
  return { id: 'a' + (++actionSeq), action: 'update', source: summary, at: Date.now() };
}

function queueAction(payload) {
  var action = cleanAction(payload);
  if (!action) return false;
  if (actions.length > 30) actions.shift();
  actions.push(action);
  return true;
}

function ackActions(ids) {
  if (!Array.isArray(ids)) return;
  var remove = {};
  for (var i = 0; i < ids.length; i++) remove[String(ids[i])] = true;
  var kept = [];
  for (var j = 0; j < actions.length; j++) {
    if (!remove[actions[j].id]) kept.push(actions[j]);
  }
  actions = kept;
}

/* ── module management (F2) ─────────────────────────────────────────────── */

var MODULE_KINDS = ['engine', 'parser', 'plugin', 'skin'];
var MODULE_ACTION_TYPES = ['enable', 'disable', 'delete'];
/* Same shape as the app's MODULE_ID_RE: lowercase, dots/dashes/underscores. */
var MODULE_ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;

function cleanModuleInfo(raw) {
  if (!raw || typeof raw !== 'object') return null;
  var id = typeof raw.id === 'string' ? raw.id.replace(/^\s+|\s+$/g, '').substr(0, 64) : '';
  var name = typeof raw.name === 'string' ? raw.name.replace(/^\s+|\s+$/g, '').substr(0, 120) : '';
  var kind = typeof raw.kind === 'string' ? raw.kind : '';
  var version = typeof raw.version === 'string' ? raw.version.replace(/^\s+|\s+$/g, '').substr(0, 32) : '';
  if (!id || !name || MODULE_KINDS.indexOf(kind) === -1) return null;
  if (typeof raw.enabled !== 'boolean' || typeof raw.builtin !== 'boolean') return null;
  return {
    id: id,
    name: name,
    kind: kind,
    version: version,
    enabled: raw.enabled,
    builtin: raw.builtin
  };
}

function cleanModules(list) {
  var result = [];
  if (!Array.isArray(list)) return result;
  for (var i = 0; i < list.length && result.length < 100; i++) {
    var entry = cleanModuleInfo(list[i]);
    if (entry) result.push(entry);
  }
  return result;
}

function ackModules(ids) {
  if (!Array.isArray(ids)) return;
  var remove = {};
  for (var i = 0; i < ids.length; i++) remove[String(ids[i])] = true;
  var kept = [];
  for (var j = 0; j < pendingModules.length; j++) {
    if (!remove[pendingModules[j].id]) kept.push(pendingModules[j]);
  }
  pendingModules = kept;
}

function pendingModuleItems() {
  var items = [];
  for (var i = 0; i < pendingModules.length; i++) {
    items.push({
      id: pendingModules[i].id,
      name: pendingModules[i].name,
      bytesBase64: pendingModules[i].bytesBase64
    });
  }
  return items;
}

function cleanModuleAction(payload) {
  if (!payload || typeof payload !== 'object') return null;
  var action = payload.action;
  if (MODULE_ACTION_TYPES.indexOf(action) === -1) return null;
  var moduleId = typeof payload.moduleId === 'string'
    ? payload.moduleId.replace(/^\s+|\s+$/g, '').substr(0, 64)
    : '';
  if (!moduleId || !MODULE_ID_RE.test(moduleId)) return null;
  return { id: randomId(), moduleId: moduleId, action: action, at: Date.now() };
}

function queueModuleAction(payload) {
  var action = cleanModuleAction(payload);
  if (!action) return false;
  if (moduleActions.length >= 30) moduleActions.shift();
  moduleActions.push(action);
  return true;
}

function ackModuleActions(ids) {
  if (!Array.isArray(ids)) return;
  var remove = {};
  for (var i = 0; i < ids.length; i++) remove[String(ids[i])] = true;
  var kept = [];
  for (var j = 0; j < moduleActions.length; j++) {
    if (!remove[moduleActions[j].id]) kept.push(moduleActions[j]);
  }
  moduleActions = kept;
}

function isZipBytes(buffer) {
  return buffer && buffer.length >= 4 &&
    buffer[0] === 0x50 && buffer[1] === 0x4b &&
    buffer[2] === 0x03 && buffer[3] === 0x04;
}

/**
 * Validates ZIP central directory entry count and cumulative uncompressed size
 * without inflating any payload bytes. Returns '' when valid, 'too-large' when
 * limits (or Zip64 markers) are exceeded, or 'bad-zip' when malformed.
 */
function checkZipCentralDirectory(buffer, maxEntries, maxUnpacked) {
  if (!isZipBytes(buffer) || buffer.length < 22) return 'bad-zip';
  var minPos = Math.max(0, buffer.length - 65557);
  var eocd = -1;
  var cdEntries = 0;
  var cdSize = 0;
  var cdOffset = 0;
  for (var i = buffer.length - 22; i >= minPos; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      var eocdCommentLen = buffer.readUInt16LE(i + 20);
      if (i + 22 + eocdCommentLen !== buffer.length) continue;
      var diskNum = buffer.readUInt16LE(i + 4);
      var cdDisk = buffer.readUInt16LE(i + 6);
      var diskEntries = buffer.readUInt16LE(i + 8);
      var candEntries = buffer.readUInt16LE(i + 10);
      var candSize = buffer.readUInt32LE(i + 12);
      var candOffset = buffer.readUInt32LE(i + 16);
      if (candEntries === 0xffff || candOffset === 0xffffffff || candSize === 0xffffffff) return 'too-large';
      // Strict CD/EOCD contiguity intentionally rejects trailing archive extra data / digital signatures.
      if (candOffset + candSize !== i) continue;
      if (diskNum !== 0 || cdDisk !== 0 || diskEntries !== candEntries) return 'bad-zip';
      eocd = i;
      cdEntries = candEntries;
      cdSize = candSize;
      cdOffset = candOffset;
      break;
    }
  }
  if (eocd < 0) return 'bad-zip';
  if (cdEntries > maxEntries) return 'too-large';
  if (cdOffset + cdSize > buffer.length) return 'bad-zip';
  var pos = cdOffset;
  var end = cdOffset + cdSize;
  var total = 0;
  for (var n = 0; n < cdEntries; n++) {
    if (pos + 46 > end || buffer.readUInt32LE(pos) !== 0x02014b50) return 'bad-zip';
    var uncompSize = buffer.readUInt32LE(pos + 24);
    var nameLen = buffer.readUInt16LE(pos + 28);
    var extraLen = buffer.readUInt16LE(pos + 30);
    var commentLen = buffer.readUInt16LE(pos + 32);
    var entryEnd = pos + 46 + nameLen + extraLen + commentLen;
    if (entryEnd > end) return 'bad-zip';
    var entryName = buffer.toString('utf8', pos + 46, pos + 46 + nameLen);
    if (
      entryName.indexOf('\0') !== -1 ||
      /^[\\/]/.test(entryName) ||
      /^[a-zA-Z]:/.test(entryName) ||
      /(?:^|[\\/])\.\.(?:$|[\\/])/.test(entryName)
    ) {
      return 'bad-zip';
    }
    if (uncompSize === 0xffffffff) return 'too-large';
    total += uncompSize;
    if (total > maxUnpacked) return 'too-large';
    pos = entryEnd;
  }
  if (pos !== end) return 'bad-zip';
  return '';
}

/** Strictly decodes a base64 string; rejects garbage and empty payloads. */
function decodeBase64(value) {
  if (typeof value !== 'string') return null;
  var normalized = value.replace(/\s+/g, '');
  if (!normalized || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) return null;
  var buffer;
  try {
    buffer = Buffer.from(normalized, 'base64');
  } catch (ignore) {
    return null;
  }
  if (!buffer.length) return null;
  var canonical = buffer.toString('base64').replace(/=+$/, '');
  if (canonical !== normalized.replace(/=+$/, '')) return null;
  return buffer;
}

function importItem() {
  if (!pendingImport) return null;
  return {
    id: pendingImport.id,
    name: pendingImport.name,
    bytesBase64: pendingImport.bytesBase64
  };
}

/* ── generic node engine host ───────────────────────────────────────────────
 * A module pushes its files (base64) and starts ONE engine in this process.
 * Only Node builtins from the whitelist are available; the engine answers raw
 * HTTP requests under the mount path it declared (see handle() below). */

var NODE_BUILTINS = [
  'http', 'https', 'net', 'dgram', 'dns', 'tls', 'crypto', 'events', 'stream',
  'buffer', 'os', 'path', 'url', 'util', 'zlib', 'querystring',
  'string_decoder', 'timers', 'fs', 'tty', 'constants', 'vm', 'v8'
];
var NODE_MODULE_ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
var NODE_MOUNT_RE = /^\/[a-zA-Z0-9][a-zA-Z0-9._/-]{0,63}$/;
var NODE_MAX_FILES = 20;
var NODE_MAX_TOTAL = 5 * 1024 * 1024;

function builtinRequire(name) {
  if (NODE_BUILTINS.indexOf(name) === -1) {
    throw new Error('Node module "' + name + '" is not allowed');
  }
  return require(name);
}

/** Validates {moduleId, entry, files, mount?}; returns a storable record. */
function cleanNodeModule(payload, lang) {
  if (!payload || typeof payload !== 'object') return { ok: false, error: svcMsg(lang, 'Некорректные данные', 'Invalid payload') };
  var moduleId = typeof payload.moduleId === 'string' ? payload.moduleId.replace(/^\s+|\s+$/g, '') : '';
  if (!NODE_MODULE_ID_RE.test(moduleId)) return { ok: false, error: svcMsg(lang, 'Некорректный id модуля', 'Invalid module id') };
  var entry = typeof payload.entry === 'string' ? payload.entry.replace(/^\s+|\s+$/g, '') : '';
  if (!entry || entry.length > 80) return { ok: false, error: svcMsg(lang, 'Некорректный entry (строка до 80 символов)', 'Invalid entry (string up to 80 chars)') };
  var rawFiles = payload.files;
  if (!rawFiles || typeof rawFiles !== 'object' || Array.isArray(rawFiles)) {
    return { ok: false, error: svcMsg(lang, 'files должен быть объектом {имя: base64}', 'files must be an object {name: base64}') };
  }
  var names = Object.keys(rawFiles);
  if (!names.length || names.length > NODE_MAX_FILES) {
    return { ok: false, error: svcMsg(lang, 'Файлов должно быть от 1 до ' + NODE_MAX_FILES, 'Files count must be 1 to ' + NODE_MAX_FILES) };
  }
  var files = {};
  var total = 0;
  for (var i = 0; i < names.length; i++) {
    var name = names[i];
    if (!name || name.length > 80) return { ok: false, error: svcMsg(lang, 'Некорректное имя файла', 'Invalid file name') };
    var decoded = decodeBase64(rawFiles[name]);
    if (!decoded) return { ok: false, error: svcMsg(lang, 'Некорректный base64 файла "' + name + '"', 'Invalid base64 for file "' + name + '"') };
    total += decoded.length;
    if (total > NODE_MAX_TOTAL) return { ok: false, error: svcMsg(lang, 'Суммарный размер файлов превышает 5 МБ', 'Total file size exceeds 5 MB') };
    files[name] = rawFiles[name];
  }
  if (!files[entry]) return { ok: false, error: svcMsg(lang, 'Файл entry отсутствует в files', 'File entry is missing in files') };
  var mount = typeof payload.mount === 'string' ? payload.mount.replace(/^\s+|\s+$/g, '') : '';
  if (mount && !NODE_MOUNT_RE.test(mount)) {
    return { ok: false, error: svcMsg(lang, 'Некорректный mount (путь, начинающийся с /)', 'Invalid mount (path starting with /)') };
  }
  return { ok: true, moduleId: moduleId, entry: entry, files: files, mount: mount };
}

/** Stores (or overwrites) a module's engine files by module id. */
function putNodeModule(payload, lang) {
  var cleaned = cleanNodeModule(payload, lang);
  if (!cleaned.ok) return cleaned;
  nodeModules[cleaned.moduleId] = {
    entry: cleaned.entry,
    files: cleaned.files,
    mount: cleaned.mount
  };
  return { ok: true, moduleId: cleaned.moduleId };
}

/** Detaches and stops the active engine (if any). Never throws. */
function stopActiveNodeEngine() {
  var current = activeNodeEngine;
  activeNodeEngine = null;
  if (current && typeof current.stop === 'function') {
    try {
      current.stop();
    } catch (ignore) {
      /* engine cleanup must not break the service */
    }
  }
}

/** Compiles and starts the engine of a stored module. */
function startNodeEngine(payload, lang) {
  var moduleId = payload && typeof payload.moduleId === 'string'
    ? payload.moduleId.replace(/^\s+|\s+$/g, '')
    : '';
  var module = nodeModules[moduleId];
  if (!module) return { ok: false, error: svcMsg(lang, 'Модуль не загружен (сначала /api/node-module)', 'Module not loaded (/api/node-module first)') };
  var buffer = decodeBase64(module.files[module.entry]);
  if (!buffer) return { ok: false, error: svcMsg(lang, 'Файл entry повреждён', 'Entry file is corrupted') };
  var code = buffer.toString('utf8');
  var compiled;
  try {
    /* eslint-disable-next-line no-new-func */
    compiled = new Function('require', '__spNode', 'module', 'exports', code);
  } catch (error) {
    return { ok: false, error: svcMsg(lang, 'Ошибка компиляции: ', 'Compile error: ') + (error && error.message ? error.message : String(error)) };
  }
  var spNode = {
    storage: {
      get: function (key) {
        return nodeStorage[String(key)];
      },
      set: function (key, value) {
        var k = String(key);
        if (!Object.prototype.hasOwnProperty.call(nodeStorage, k)) {
          var existingKeys = Object.keys(nodeStorage);
          while (existingKeys.length >= NODE_STORAGE_MAX_KEYS) {
            delete nodeStorage[existingKeys.shift()];
          }
        }
        nodeStorage[k] = value;
      }
    },
    log: function (msg) {
      if (typeof console !== 'undefined') console.log('[engine:' + moduleId + ']', msg);
    },
    stop: stopActiveNodeEngine
  };
  var moduleObj = { exports: {} };
  var exportsObj = {};
  var result;
  try {
    result = compiled(builtinRequire, spNode, moduleObj, exportsObj);
  } catch (error) {
    return { ok: false, error: svcMsg(lang, 'Ошибка запуска: ', 'Startup error: ') + (error && error.message ? error.message : String(error)) };
  }
  var handler = null;
  var stop = null;
  if (typeof result === 'function') {
    handler = result;
  } else if (result && typeof result === 'object' && typeof result.handler === 'function') {
    handler = result.handler;
    stop = typeof result.stop === 'function' ? result.stop : null;
  } else if (moduleObj.exports && typeof moduleObj.exports.handler === 'function') {
    handler = moduleObj.exports.handler;
    stop = typeof moduleObj.exports.stop === 'function' ? moduleObj.exports.stop : null;
  } else if (moduleObj.exports && typeof moduleObj.exports === 'function') {
    handler = moduleObj.exports;
  }
  if (!handler) return { ok: false, error: svcMsg(lang, 'Движок не вернул handler(req, res)', 'Engine did not return handler(req, res)') };
  stopActiveNodeEngine();
  activeNodeEngine = { moduleId: moduleId, mount: module.mount || '', handler: handler, stop: stop };
  return { ok: true, moduleId: moduleId };
}

/** Stops the active engine (single slot; moduleId is accepted and ignored). */
function stopNodeEngine() {
  var had = !!activeNodeEngine;
  stopActiveNodeEngine();
  return { ok: true, stopped: had };
}

/* The TV app cannot read catalog sites directly when they send no CORS
 * headers. A local-only endpoint on this service fetches the HTML for hosts
 * on the dynamic whitelist pushed by the app (installed modules' proxyHosts).
 * Loopback and the TV's own LAN addresses are allowed (on some firmware the
 * webview reaches the service through its LAN address); a request from another
 * device has a different source address and is rejected. */
function isLocalRequest(request) {
  var address = request.socket && request.socket.remoteAddress ? request.socket.remoteAddress : '';
  if (address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1') return true;
  var own = lanIps();
  for (var i = 0; i < own.length; i++) {
    if (address === own[i] || address === '::ffff:' + own[i]) return true;
  }
  return false;
}

/** Normalises a proxyHosts payload (array of bare hostnames, no ports). */
function cleanHosts(value) {
  var result = [];
  if (!Array.isArray(value)) return result;
  for (var i = 0; i < value.length && result.length < 50; i++) {
    var host = typeof value[i] === 'string' ? value[i].replace(/^\s+|\s+$/g, '').toLowerCase() : '';
    if (!host) continue;
    if (host.indexOf('/') !== -1 || host.indexOf(':') !== -1 || host.indexOf('@') !== -1) continue;
    if (result.indexOf(host) === -1) result.push(host);
  }
  return result;
}

function allowedHosts() {
  return proxyHosts;
}

function isAllowedTarget(value) {
  var allowed = allowedHosts();
  if (!allowed.length) return false;
  var target = url.parse(String(value || ''));
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  var host = (target.hostname || '').toLowerCase();
  for (var i = 0; i < allowed.length; i++) {
    if (host === allowed[i]) return true;
    var suffix = '.' + allowed[i];
    if (host.length > suffix.length && host.slice(-suffix.length) === suffix) return true;
  }
  return false;
}

function isCertificateError(error) {
  if (!error) return false;
  var code = String(error.code || '');
  if (code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
      code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' ||
      code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
      code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
      code === 'CERT_HAS_EXPIRED' ||
      code === 'ERR_TLS_CERT_ALTNAME_INVALID') {
    return true;
  }
  return /certificate|self signed|unable to verify/i.test(String(error.message || ''));
}

function hasSensitiveRequestData(target, extraHeaders, method, body) {
  if (extraHeaders && typeof extraHeaders === 'object') {
    var keys = Object.keys(extraHeaders);
    for (var i = 0; i < keys.length; i++) {
      if (/^(?:cookie|authorization|x-api-key|dle-api-token|x-auth-token)$/i.test(keys[i])) {
        return true;
      }
    }
  }
  if (/\/\/[^/\s:@]+:[^/\s@]+@/.test(String(target || ''))) {
    return true;
  }
  var parsedTarget = url.parse(String(target || ''), true);
  var query = parsedTarget.query || {};
  var qKeys = Object.keys(query);
  for (var q = 0; q < qKeys.length; q++) {
    if (/(?:pass|pwd|token|secret|login|auth|api[-_]?key)/i.test(qKeys[q])) {
      return true;
    }
  }
  if (body && /(?:pass|pwd|token|secret|login|auth|api[-_]?key)[^=&"'\s]*\s*["']?\s*[:=]/i.test(String(body))) {
    return true;
  }
  return false;
}

function fetchProxiedText(target, callback, redirects, insecure, extraHeaders, method, body) {
  var parsed = url.parse(target);
  var transport = parsed.protocol === 'https:' ? https : http;
  var done = false;

  function finish(error, status, type, body) {
    if (done) return;
    done = true;
    callback(error, status, type, body);
  }

  function handleError(error) {
    if (!insecure && parsed.protocol === 'https:' && isCertificateError(error) && !hasSensitiveRequestData(target, extraHeaders, method, body)) {
      // Some TV firmware ships an old CA store. Retry once without certificate
      // verification only for non-sensitive requests to whitelisted hosts.
      done = true;
      fetchProxiedText(target, callback, redirects, true, extraHeaders, method, body);
      return;
    }
    finish(new Error('Ошибка прокси: ' + (error && error.message ? error.message : 'соединение')));
  }

  var postBody = method === 'POST' ? (body || '') : '';
  var upstreamRequest;
  try {
    var requestOptions = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || undefined,
      path: parsed.path,
      lookup: reachableLookup(Number(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80)),
      method: method === 'POST' ? 'POST' : 'GET',
      headers: Object.assign({
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8'
      }, extraHeaders || {})
    };
    if (requestOptions.method === 'POST') {
      requestOptions.headers['Content-Length'] = Buffer.byteLength(postBody);
    }
    if (parsed.protocol === 'https:') {
      requestOptions.rejectUnauthorized = !insecure;
      if (!insecure && TLS_CA) requestOptions.ca = TLS_CA;
    }
    upstreamRequest = transport.request(requestOptions, function (upstream) {
      var status = upstream.statusCode || 502;
      var location = upstream.headers.location || '';
      if (status >= 300 && status < 400 && location && redirects < 4) {
        upstream.resume();
        var redirectTarget = url.resolve(target, location);
        if (!isAllowedTarget(redirectTarget)) {
          finish(new Error('Прокси перенаправил на недопустимый адрес'));
          return;
        }
        done = true;
        var sameHost = url.parse(redirectTarget).hostname === parsed.hostname;
        var nextMethod = (status === 307 || status === 308) ? method : 'GET';
        var nextBody = (status === 307 || status === 308) ? body : '';
        fetchProxiedText(
          redirectTarget,
          callback,
          redirects + 1,
          false,
          sameHost ? extraHeaders : undefined,
          nextMethod,
          nextBody
        );
        return;
      }

      var chunks = [];
      var total = 0;
      var tooBig = false;
      upstream.on('data', function (chunk) {
        if (tooBig) return;
        total += chunk.length;
        if (total > 6 * 1024 * 1024) {
          tooBig = true;
          finish(new Error('Ответ прокси слишком большой'));
          upstream.destroy();
          return;
        }
        chunks.push(chunk);
      });
      upstream.on('end', function () {
        if (done || tooBig) return;
        var body = Buffer.concat(chunks);
        var encoding = String(upstream.headers['content-encoding'] || '').toLowerCase();
        var type = upstream.headers['content-type'] || 'text/html; charset=utf-8';
        if (encoding.indexOf('gzip') >= 0) {
          zlib.gunzip(body, { maxOutputLength: MAX_OUTPUT }, function (error, decoded) {
            if (error) finish(new Error('Не удалось распаковать ответ прокси'));
            else finish(null, status, type, decoded);
          });
          return;
        }
        if (encoding.indexOf('deflate') >= 0) {
          zlib.inflate(body, { maxOutputLength: MAX_OUTPUT }, function (error, decoded) {
            if (error) finish(new Error('Не удалось распаковать ответ прокси'));
            else finish(null, status, type, decoded);
          });
          return;
        }
        if (encoding.indexOf('br') >= 0 && typeof zlib.brotliDecompress === 'function') {
          zlib.brotliDecompress(body, { maxOutputLength: MAX_OUTPUT }, function (error, decoded) {
            if (error) finish(new Error('Не удалось распаковать ответ прокси'));
            else finish(null, status, type, decoded);
          });
          return;
        }
        finish(null, status, type, body);
      });
      upstream.on('error', handleError);
    });
  } catch (error) {
    handleError(error);
    return;
  }

  upstreamRequest.setTimeout(25000, function () {
    upstreamRequest.destroy();
    finish(new Error('Прокси не ответил вовремя'));
  });
  if (requestOptions.method === 'POST') {
    upstreamRequest.write(postBody);
  }
  upstreamRequest.on('error', handleError);
  upstreamRequest.end();
}

/** Sanitises an upstream content-type header before it is written out. */
function cleanContentType(type) {
  var value = String(type || '');
  if (!/^[\w\-./;+= ]+$/.test(value)) return 'application/octet-stream';
  return value;
}

var PROXY_HEADER_ALLOWLIST = {
  cookie: 'Cookie',
  referer: 'Referer',
  origin: 'Origin',
  'user-agent': 'User-Agent',
  'x-requested-with': 'X-Requested-With',
  accept: 'Accept',
  'accept-language': 'Accept-Language',
  'content-type': 'Content-Type',
  'dle-api-token': 'DLE-API-TOKEN'
};

/** App-provided request headers, limited to the names parsers really need. */
function sanitizeProxyHeaders(raw) {
  var out = {};
  if (typeof raw !== 'string' || !raw || raw.length > 8192) return out;
  var parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return out;
  }
  if (!parsed || typeof parsed !== 'object') return out;
  for (var key in parsed) {
    if (!Object.prototype.hasOwnProperty.call(parsed, key)) continue;
    var name = PROXY_HEADER_ALLOWLIST[String(key).toLowerCase()];
    var value = parsed[key];
    if (!name || typeof value !== 'string' || value.length > 4096) continue;
    out[name] = value;
  }
  return out;
}

/**
 * Node 16 connects only to the first address a host resolves to. Hosts behind
 * Cloudflare (filmix.gg) sometimes list a dead address first, so the request
 * hangs until the socket timeout even though the next address works. Probe the
 * resolved addresses once and hand `http.request` the one that accepts TCP.
 */
var ADDRESS_TTL = 10 * 60 * 1000;
/* The request timeout only starts once a socket exists, so the DNS step needs
 * its own limit; otherwise a dead resolver leaves /api/fetch waiting forever. */
var DNS_TIMEOUT = 15000;
/* How long one address may take to accept a TCP connection. Kept short: a dead
 * address costs this much of the DNS budget before the next one is tried. */
var PROBE_TIMEOUT = 2000;
var reachableAddresses = {};

/**
 * DNS often returns unreachable IPv6 addresses ahead of a working IPv4 one
 * (nnmclub.to behind Cloudflare). Try IPv4 first, keeping the original order
 * inside each family; the loop is stable even on engines without stable sort.
 */
function orderAddresses(list) {
  var ipv4 = [];
  var ipv6 = [];
  for (var i = 0; list && i < list.length; i++) {
    var entry = list[i];
    var address = entry && entry.address ? String(entry.address) : '';
    if (address && (entry.family === 4 || address.indexOf(':') === -1)) {
      ipv4.push(entry);
    } else {
      ipv6.push(entry);
    }
  }
  return ipv4.concat(ipv6);
}

function pickReachable(hostname, port, done) {
  var key = hostname + ':' + port;
  var cached = reachableAddresses[key];
  if (cached && Date.now() - cached.at < ADDRESS_TTL) {
    done(cached.address);
    return;
  }
  dns.lookup(hostname, { all: true }, function (error, list) {
    if (error || !list || !list.length) {
      done('');
      return;
    }
    list = orderAddresses(list);
    var index = 0;
    function next() {
      if (index >= list.length) {
        done('');
        return;
      }
      var address = list[index++].address;
      var socket = net.connect({ host: address, port: port });
      var settled = false;
      function give(result) {
        if (settled) return;
        settled = true;
        try {
          socket.destroy();
        } catch (ignore) {
          /* already closed */
        }
        if (result) {
          reachableAddresses[key] = { address: result, at: Date.now() };
          done(result);
        } else {
          next();
        }
      }
      socket.setTimeout(PROBE_TIMEOUT, function () {
        give('');
      });
      socket.once('connect', function () {
        give(address);
      });
      socket.once('error', function () {
        give('');
      });
    }
    next();
  });
}

/** A `lookup` for http.request that prefers a reachable address. */
function reachableLookup(port, timeoutMs) {
  var limit = timeoutMs > 0 ? timeoutMs : DNS_TIMEOUT;
  return function (hostname, options, callback) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    var wantAll = !!(options && options.all);
    function respondAddress(addr, fam) {
      var f = fam || net.isIP(addr) || 4;
      if (wantAll) {
        callback(null, [{ address: addr, family: f }]);
      } else {
        callback(null, addr, f);
      }
    }
    if (net.isIP(hostname)) {
      respondAddress(hostname, net.isIP(hostname));
      return;
    }
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      callback(new Error('Прокси не ответил вовремя: не удалось определить адрес ' + hostname));
    }, limit);
    function finish(error, address, family) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        callback(error);
        return;
      }
      if (Array.isArray(address)) {
        callback(null, address);
        return;
      }
      respondAddress(address, family);
    }
    pickReachable(hostname, port, function (address) {
      if (settled) return;
      if (!address) {
        dns.lookup(hostname, options, function (error, resolved, family) {
          finish(error, resolved, family);
        });
        return;
      }
      finish(null, address, net.isIP(address));
    });
  };
}

/** Like proxyFetch, but answers JSON with status, set-cookie headers and base64 body. */
function proxyFetchRaw(target, response, extraHeaders, method, body, hop, lang, insecure) {
  hop = hop || 0;
  var done = false;
  function finish(code, payload) {
    if (done) return;
    done = true;
    sendJson(response, code, payload);
  }
  var parsed = url.parse(String(target || ''));
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    finish(400, { ok: false, error: svcMsg(lang, 'Неподдерживаемая схема', 'Unsupported scheme') });
    return;
  }
  var transport = parsed.protocol === 'https:' ? https : http;
  var defaultPort = parsed.protocol === 'https:' ? 443 : 80;
  var postText = method === 'POST' ? (body || '') : '';
  var options = {
    protocol: parsed.protocol,
    hostname: parsed.hostname,
    port: parsed.port || undefined,
    path: parsed.path,
    lookup: reachableLookup(Number(parsed.port) || defaultPort),
    method: method === 'POST' ? 'POST' : 'GET',
    headers: Object.assign({
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8'
    }, extraHeaders || {})
  };
  if (options.method === 'POST') {
    options.headers['Content-Length'] = Buffer.byteLength(postText);
  }
  if (parsed.protocol === 'https:') {
    options.rejectUnauthorized = !insecure;
    if (!insecure && TLS_CA) options.ca = TLS_CA;
  }
  var request = transport.request(options, function (upstream) {
    var status = upstream.statusCode || 0;
    var location = upstream.headers.location || '';
    if (status >= 300 && status < 400 && location && hop < 4) {
      upstream.resume();
      var nextTarget = url.resolve(String(target), location);
      if (!isAllowedTarget(nextTarget)) {
        finish(400, { ok: false, error: svcMsg(lang, 'Прокси перенаправил на недопустимый адрес', 'Proxy redirected to a disallowed URL') });
        return;
      }
      var sameHost = url.parse(nextTarget).hostname === parsed.hostname;
      var nextMethod = (status === 307 || status === 308) ? method : 'GET';
      var nextBody = (status === 307 || status === 308) ? body : '';
      done = true;
      proxyFetchRaw(nextTarget, response, sameHost ? extraHeaders : undefined, nextMethod, nextBody, hop + 1, lang, false);
      return;
    }
    var chunks = [];
    var total = 0;
    var tooBig = false;
    upstream.on('data', function (chunk) {
      if (tooBig) return;
      total += chunk.length;
      if (total > 8 * 1024 * 1024) {
        tooBig = true;
        finish(502, { ok: false, error: svcMsg(lang, 'Ответ прокси слишком большой', 'Proxy response too large') });
        upstream.destroy();
        return;
      }
      chunks.push(chunk);
    });
    upstream.on('end', function () {
      if (done || tooBig) return;
      var buffer = Buffer.concat(chunks);
      fetchNote('raw done ' + (upstream.statusCode || 0) + ' ' + target);
      finish(200, {
        ok: true,
        status: upstream.statusCode || 0,
        location: upstream.headers.location || '',
        contentType: String(upstream.headers['content-type'] || ''),
        setCookie: upstream.headers['set-cookie'] || [],
        bodyBase64: buffer.toString('base64')
      });
    });
    upstream.on('error', function (error) {
      fetchNote('raw upstream error ' + ((error && error.message) || ''));
      finish(502, { ok: false, error: String((error && error.message) || error) });
    });
  });
  request.on('error', function (error) {
    if (!insecure && parsed.protocol === 'https:' && isCertificateError(error) && !hasSensitiveRequestData(target, extraHeaders, method, body)) {
      done = true;
      proxyFetchRaw(target, response, extraHeaders, method, body, hop, lang, true);
      return;
    }
    fetchNote('raw error ' + ((error && error.code) || '') + ' ' + ((error && error.message) || ''));
    finish(502, { ok: false, error: String((error && error.message) || error) });
  });
  request.setTimeout(25000, function () {
    fetchNote('raw timeout ' + target);
    finish(504, { ok: false, error: svcMsg(lang, 'Прокси не ответил вовремя', 'Proxy timed out') });
    request.destroy();
  });
  if (options.method === 'POST') {
    request.write(postText);
  }
  request.end();
}

function proxyFetch(target, response, redirects, extraHeaders, method, body) {
  fetchProxiedText(target, function (error, status, type, body) {
    if (error) {
      fetchNote('done error ' + ((error && error.message) || ''));
      send(response, 502, 'text/plain; charset=utf-8', error.message);
      return;
    }
    fetchNote('done ' + status + ' ' + target);
    send(response, status, cleanContentType(type), body);
  }, redirects, false, extraHeaders, method, body);
}

function handle(request, response) {
  var parsed = url.parse(request.url, true);
  var pathname = parsed.pathname || '/';
  var room = parsed.query.room || '';
  var lang = detectLang(parsed, request);
  var errExpired = svcMsg(lang, 'Ссылка устарела', 'Link expired');
  var errNeedPost = svcMsg(lang, 'Нужен POST', 'POST required');
  var errLocalOnly = svcMsg(lang, 'Доступно только приложению на телевизоре', 'Available only to the TV app');
  request._spLang = lang;

  if (request.method === 'OPTIONS') {
    send(response, 204, 'text/plain', '');
    return;
  }

  if (pathname === '/api/fetch') {
    var extraHeaders = sanitizeProxyHeaders(parsed.query.headers);
    var withCookies = parsed.query.cookies === '1';
    var proxyMethod = String(parsed.query.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
    var proxyBody = proxyMethod === 'POST' && typeof parsed.query.body === 'string' ? parsed.query.body.slice(0, 65536) : '';
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: errLocalOnly });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    var proxyTarget = typeof parsed.query.url === 'string' ? parsed.query.url : '';
    if (!allowedHosts().length) {
      sendJson(response, 403, { ok: false, error: svcMsg(lang, 'Прокси отключён', 'Proxy disabled') });
      return;
    }
    if (!isAllowedTarget(proxyTarget)) {
      sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Адрес не входит в список разрешённых', 'URL host is not allowed') });
      return;
    }
    if (withCookies) {
      fetchNote('start raw ' + proxyTarget);
      proxyFetchRaw(proxyTarget, response, extraHeaders, proxyMethod, proxyBody, 0, lang);
      return;
    }
    fetchNote('start ' + proxyTarget);
    proxyFetch(proxyTarget, response, 0, extraHeaders, proxyMethod, proxyBody);
    return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    if (!token || room !== token) {
      send(response, 403, 'text/html; charset=utf-8', expiredHtml(lang));
      return;
    }
    send(response, 200, 'text/html; charset=utf-8', PAGE.replace(/__ROOM__/g, token));
    return;
  }

  if (pathname === '/api/ping') {
    sendJson(response, 200, { ok: true, service: 'sergplayer-phone' });
    return;
  }

  if (pathname === '/api/check-update') {
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: 'Forbidden' });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: 'Expired' });
      return;
    }
    var ghOpts = {
      hostname: 'api.github.com',
      port: 443,
      path: '/repos/serg-2005/sergPlayer/releases/latest',
      method: 'GET',
      headers: {
        'User-Agent': 'sergPlayer-webOS',
        'Accept': 'application/vnd.github+json'
      }
    };
    if (TLS_CA) ghOpts.ca = TLS_CA;
    var ghReq = https.request(ghOpts, function (upRes) {
      var bodyChunks = [];
      upRes.on('data', function (c) { bodyChunks.push(c); });
      upRes.on('end', function () {
        if ((upRes.statusCode || 0) >= 400) {
          sendJson(response, 502, { ok: false, error: 'HTTP ' + upRes.statusCode });
          return;
        }
        try {
          var parsedGh = JSON.parse(Buffer.concat(bodyChunks).toString('utf8'));
          sendJson(response, 200, { ok: true, release: parsedGh });
        } catch (e) {
          sendJson(response, 502, { ok: false, error: 'Invalid JSON' });
        }
      });
    });
    ghReq.setTimeout(10000, function () {
      ghReq.destroy();
      sendJson(response, 504, { ok: false, error: 'Timeout' });
    });
    ghReq.on('error', function (err) {
      sendJson(response, 502, { ok: false, error: String((err && err.message) || err) });
    });
    ghReq.end();
    return;
  }

  if (pathname === '/api/dlna/discover') {
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: 'Forbidden' });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: 'Expired' });
      return;
    }
    discoverDlnaServers(function (servers) {
      sendJson(response, 200, { ok: true, servers: servers });
    });
    return;
  }

  if (pathname === '/api/dlna/browse') {
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: 'Forbidden' });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: 'Expired' });
      return;
    }
    var ctrlUrl = String((parsed.query && parsed.query.controlUrl) || '');
    var objId = String((parsed.query && parsed.query.objectId) || '0');
    browseDlnaContainer(ctrlUrl, objId, function (err, items) {
      if (err) {
        sendJson(response, 502, { ok: false, error: String(err) });
        return;
      }
      sendJson(response, 200, { ok: true, items: items });
    });
    return;
  }

  if (pathname === '/api/sysinfo') {
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: errLocalOnly });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    // The webview cannot read /proc itself; the service reads the system
    // state and hands it to the player (CPU load + hottest thermal zone).
    var load1 = null;
    try {
      var loadParts = require('fs').readFileSync('/proc/loadavg', 'utf8').split(/\s+/);
      var loadValue = Number(loadParts[0]);
      if (isFinite(loadValue)) load1 = loadValue;
    } catch (ignore) {
      /* not linux or unreadable */
    }
    var cpuTempC = null;
    var tempZone = null;
    var tempErr = '';
    // /proc/thermalinfo/soc_temperature is world-readable on this Realtek
    // platform and holds whole degrees Celsius (e.g. 75). The usual
    // /sys/class/thermal tree is closed to the service, so it stays a fallback.
    try {
      var socTemp = Number(String(require('fs').readFileSync('/proc/thermalinfo/soc_temperature', 'utf8')).replace(/^\s+|\s+$/g, ''));
      if (isFinite(socTemp) && socTemp > 0 && socTemp < 200) {
        cpuTempC = Math.round(socTemp * 10) / 10;
        tempZone = 'soc';
      }
    } catch (error) {
      tempErr = String((error && error.message) || error);
    }
    if (cpuTempC === null) {
      try {
        var zones = require('fs').readdirSync('/sys/class/thermal');
        for (var zi = 0; zi < zones.length; zi++) {
          if (zones[zi].indexOf('thermal') === -1) continue;
          var zoneBase = '/sys/class/thermal/' + zones[zi];
          var zoneType = String(require('fs').readFileSync(zoneBase + '/type', 'utf8')).replace(/^\s+|\s+$/g, '');
          var zoneTemp = Number(String(require('fs').readFileSync(zoneBase + '/temp', 'utf8')).replace(/^\s+|\s+$/g, ''));
          if (!isFinite(zoneTemp)) continue;
          if (cpuTempC === null || zoneTemp > cpuTempC) {
            cpuTempC = zoneTemp;
            tempZone = zoneType;
          }
        }
        if (cpuTempC !== null) cpuTempC = Math.round(cpuTempC / 100) / 10;
      } catch (error) {
        tempErr += (' ' + String((error && error.message) || error)).trim();
      }
    }
    var memInfo = readMemoryInfo();
    sendJson(response, 200, {
      ok: true,
      load1: load1,
      cpuTempC: cpuTempC,
      tempZone: tempZone,
      tempErr: tempErr || null,
      memTotalMb: memInfo.memTotalMb,
      memUsedMb: memInfo.memUsedMb,
      memFreeMb: memInfo.memFreeMb,
      appRssMb: memInfo.appRssMb,
      svcRssMb: memInfo.svcRssMb
    });
    return;
  }

  if (pathname === '/api/submit') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      var item = cleanItem(payload);
      if (!item) {
        sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Укажите корректную ссылку на плейлист', 'Enter a valid playlist URL') });
        return;
      }
      pending = item;
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  if (pathname === '/api/pending') {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    var items = pending ? [pending] : [];
    sendJson(response, 200, { ok: true, items: items });
    return;
  }

  if (pathname === '/api/ack-pending') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    pending = null;
    sendJson(response, 200, { ok: true });
    return;
  }

  if (pathname === '/api/search') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      var query = payload && typeof payload.query === 'string' ? payload.query.trim().slice(0, 120) : '';
      if (!query) {
        sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Пустой запрос', 'Empty query') });
        return;
      }
      pendingSearch = query;
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  if (pathname === '/api/search-take') {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    var takenQuery = pendingSearch || '';
    pendingSearch = null;
    sendJson(response, 200, { ok: true, query: takenQuery });
    return;
  }

  if (pathname === '/api/sources') {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    sendJson(response, 200, { ok: true, sources: sources });
    return;
  }

  if (pathname === '/api/sync') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      sources = cleanSources(payload && payload.sources);
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  if (pathname === '/api/actions') {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    sendJson(response, 200, { ok: true, items: actions });
    return;
  }

  if (pathname === '/api/action') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      if (!queueAction(payload)) {
        sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Некорректное действие', 'Invalid action') });
        return;
      }
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  if (pathname === '/api/ack') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      ackActions(payload && payload.ids);
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  /* ── modules (F2) ─────────────────────────────────────────────────────── */

  if (pathname === '/api/modules-sync') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      modules = cleanModules(payload && payload.modules);
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  if (pathname === '/api/module-upload') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    var uploadType = String(request.headers['content-type'] || '').toLowerCase();
    if (uploadType &&
        uploadType.indexOf('application/zip') === -1 &&
        uploadType.indexOf('application/octet-stream') === -1) {
      sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Ожидается ZIP-архив', 'ZIP archive expected') });
      return;
    }
    if (pendingModules.length >= 10) {
      sendJson(response, 429, { ok: false, error: svcMsg(lang, 'Очередь переполнена', 'Queue is full') });
      return;
    }
    var uploadName = typeof parsed.query.name === 'string'
      ? parsed.query.name.replace(/^\s+|\s+$/g, '').substr(0, 80)
      : '';
    if (!uploadName) uploadName = 'module.zip';
    readBuffer(request, 5 * 1024 * 1024, function (error, buffer) {
      if (error) {
        sendJson(response, 413, { ok: false, error: error });
        return;
      }
      if (!isZipBytes(buffer)) {
        sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Это не ZIP-архив', 'Not a ZIP archive') });
        return;
      }
      var modZipErr = checkZipCentralDirectory(buffer, 500, 25 * 1024 * 1024);
      if (modZipErr === 'too-large') {
        sendJson(response, 413, { ok: false, error: svcMsg(lang, 'Распакованный архив слишком большой', 'Unpacked archive is too large') });
        return;
      }
      if (modZipErr) {
        sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Повреждённый ZIP-архив', 'Corrupt ZIP archive') });
        return;
      }
      var id = randomId();
      pendingModules.push({
        id: id,
        name: uploadName,
        bytesBase64: buffer.toString('base64'),
        uploadedAt: Date.now()
      });
      sendJson(response, 200, { ok: true, id: id });
    });
    return;
  }

  if (pathname === '/api/pending-modules') {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    sendJson(response, 200, { ok: true, items: pendingModuleItems() });
    return;
  }

  if (pathname === '/api/ack-modules') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      ackModules(payload && payload.ids);
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  if (pathname === '/api/module-action') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      var queued = queueModuleAction(payload);
      if (!queued) {
        sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Некорректное действие', 'Invalid action') });
        return;
      }
      sendJson(response, 200, { ok: true, id: moduleActions[moduleActions.length - 1].id });
    });
    return;
  }

  if (pathname === '/api/module-actions') {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    sendJson(response, 200, { ok: true, items: moduleActions });
    return;
  }

  if (pathname === '/api/ack-module-actions') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      ackModuleActions(payload && payload.ids);
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  if (pathname === '/api/modules') {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    sendJson(response, 200, { ok: true, modules: modules });
    return;
  }

  /* ── playlist file upload (phone page) ─────────────────────────────────── */

  if (pathname === '/api/playlist-file') {
    if (request.method === 'POST') {
      if (!token || room !== token) {
        sendJson(response, 403, { ok: false, error: errExpired });
        return;
      }
      var playlistName = typeof parsed.query.name === 'string'
        ? parsed.query.name.replace(/^\s+|\s+$/g, '').substr(0, 120)
        : '';
      if (!playlistName) playlistName = 'playlist.m3u';
      readBuffer(request, 16 * 1024 * 1024, function (error, buffer) {
        if (error) {
          sendJson(response, 413, { ok: false, error: error });
          return;
        }
        if (!buffer || !buffer.length) {
          sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Пустой файл', 'Empty file') });
          return;
        }
        var storedPlaylist = storePlaylistFile(playlistName, buffer);
        sendJson(response, 200, {
          ok: true,
          url: '/api/playlist-file?id=' + encodeURIComponent(storedPlaylist.id) + '&room=' + encodeURIComponent(token),
          name: storedPlaylist.name
        });
      });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    prunePlaylistFiles(Date.now());
    var playlistFileId = typeof parsed.query.id === 'string' ? parsed.query.id : '';
    var playlistEntry = playlistFileId && Object.prototype.hasOwnProperty.call(playlistFiles, playlistFileId)
      ? playlistFiles[playlistFileId]
      : null;
    if (!playlistEntry) {
      sendJson(response, 404, { ok: false, error: svcMsg(lang, 'Файл не найден', 'File not found') });
      return;
    }
    send(response, 200, playlistContentType(playlistEntry.name), playlistEntry.bytes);
    return;
  }

  /* ── backup / import (F2) ─────────────────────────────────────────────── */

  if (pathname === '/api/backup') {
    if (request.method === 'POST') {
      if (!token || room !== token) {
        sendJson(response, 403, { ok: false, error: errExpired });
        return;
      }
      readBody(request, 15 * 1024 * 1024, function (error, payload) {
        if (error) {
          sendJson(response, 413, { ok: false, error: error });
          return;
        }
        var decoded = decodeBase64(payload && payload.bytesBase64);
        if (!decoded || decoded.length > 10 * 1024 * 1024) {
          sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Некорректный архив', 'Invalid archive') });
          return;
        }
        var backupName = typeof payload.name === 'string'
          ? payload.name.replace(/^\s+|\s+$/g, '').substr(0, 120)
          : '';
        if (!backupName) backupName = 'sergplayer-backup.zip';
        var backupId = typeof payload.id === 'string' && payload.id.replace(/^\s+|\s+$/g, '')
          ? payload.id.replace(/^\s+|\s+$/g, '').substr(0, 64)
          : randomId();
        backup = {
          id: backupId,
          name: backupName,
          bytesBase64: decoded.toString('base64'),
          size: decoded.length,
          createdAt: Date.now()
        };
        sendJson(response, 200, { ok: true, id: backup.id });
      });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    var liveBackup = getLiveBackup();
    sendJson(response, 200, {
      ok: true,
      backup: liveBackup
        ? { id: liveBackup.id, name: liveBackup.name, createdAt: liveBackup.createdAt, size: liveBackup.size }
        : null
    });
    return;
  }

  var backupMatch = pathname.match(/^\/api\/backup\/([^/]+)$/);
  if (backupMatch) {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    var activeBackup = getLiveBackup();
    var reqBackupId = '';
    try {
      reqBackupId = decodeURIComponent(backupMatch[1]);
    } catch (ignore) {
      sendJson(response, 404, { ok: false, error: svcMsg(lang, 'Архив не найден', 'Archive not found') });
      return;
    }
    if (!activeBackup || reqBackupId !== activeBackup.id) {
      sendJson(response, 404, { ok: false, error: svcMsg(lang, 'Архив не найден', 'Archive not found') });
      return;
    }
    var bytes = Buffer.from(activeBackup.bytesBase64, 'base64');
    response.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="sergplayer-backup.zip"',
      'Content-Length': String(bytes.length),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept'
    });
    response.end(bytes);
    return;
  }

  if (pathname === '/api/import') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    var importName = typeof parsed.query.name === 'string'
      ? parsed.query.name.replace(/^\s+|\s+$/g, '').substr(0, 80)
      : '';
    if (!importName) importName = 'backup.zip';
    readBuffer(request, 10 * 1024 * 1024, function (error, buffer) {
      if (error) {
        sendJson(response, 413, { ok: false, error: error });
        return;
      }
      if (!isZipBytes(buffer)) {
        sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Это не ZIP-архив', 'Not a ZIP archive') });
        return;
      }
      var impZipErr = checkZipCentralDirectory(buffer, 2000, 50 * 1024 * 1024);
      if (impZipErr === 'too-large') {
        sendJson(response, 413, { ok: false, error: svcMsg(lang, 'Распакованный архив слишком большой', 'Unpacked archive is too large') });
        return;
      }
      if (impZipErr) {
        sendJson(response, 400, { ok: false, error: svcMsg(lang, 'Повреждённый ZIP-архив', 'Corrupt ZIP archive') });
        return;
      }
      var id = randomId();
      /* Single slot: a newer upload replaces the previous one. */
      pendingImport = { id: id, name: importName, bytesBase64: buffer.toString('base64') };
      sendJson(response, 200, { ok: true, id: id });
    });
    return;
  }

  if (pathname === '/api/pending-import') {
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    sendJson(response, 200, { ok: true, item: importItem() });
    return;
  }

  if (pathname === '/api/ack-import') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    pendingImport = null;
    sendJson(response, 200, { ok: true });
    return;
  }

  /* ── generic node engine host ──────────────────────────────────────────── */

  if (pathname === '/api/node-module') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: errLocalOnly });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    /* 5 MB decoded → base64 ~6.7 MB; 8 MB covers the envelope. */
    readBody(request, 8 * 1024 * 1024, function (error, payload) {
      if (error) {
        sendJson(response, 413, { ok: false, error: error });
        return;
      }
      var result = putNodeModule(payload, lang);
      if (!result.ok) {
        sendJson(response, 400, result);
        return;
      }
      sendJson(response, 200, result);
    });
    return;
  }

  if (pathname === '/api/node-engine-start') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: errLocalOnly });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      var result = startNodeEngine(payload, lang);
      if (!result.ok) {
        sendJson(response, 400, result);
        return;
      }
      sendJson(response, 200, result);
    });
    return;
  }

  if (pathname === '/api/node-engine-stop') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: errLocalOnly });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function () {
      sendJson(response, 200, stopNodeEngine());
    });
    return;
  }

  if (pathname === '/api/proxy-hosts') {
    if (request.method !== 'POST') {
      sendJson(response, 405, { ok: false, error: errNeedPost });
      return;
    }
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: errLocalOnly });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    readBody(request, function (error, payload) {
      if (error) {
        sendJson(response, 400, { ok: false, error: error });
        return;
      }
      proxyHosts = cleanHosts(payload && payload.hosts);
      sendJson(response, 200, { ok: true });
    });
    return;
  }

  /* The active engine answers raw HTTP under the mount it registered. Only
   * the TV itself may reach it, exactly like the /api endpoints above. */
  if (activeNodeEngine && activeNodeEngine.mount && pathname.indexOf(activeNodeEngine.mount) === 0) {
    if (!isLocalRequest(request)) {
      sendJson(response, 403, { ok: false, error: errLocalOnly });
      return;
    }
    if (!token || room !== token) {
      sendJson(response, 403, { ok: false, error: errExpired });
      return;
    }
    try {
      touchStreamActivity();
      activeNodeEngine.handler(request, response);
    } catch (error) {
      sendJson(response, 500, { ok: false, error: svcMsg(lang, 'Движок не обработал запрос', 'Engine failed to handle request') });
    }
    return;
  }

  send(response, 404, 'text/plain; charset=utf-8', 'Not found');
}

function startServer(callback, portOverride) {
  if (server) {
    callback(null);
    return;
  }
  startWaiters.push(callback);
  if (starting) return;
  starting = true;

  function finish(error) {
    starting = false;
    var waiters = startWaiters;
    startWaiters = [];
    for (var i = 0; i < waiters.length; i++) waiters[i](error);
  }

  function listen(port) {
    var candidate = http.createServer(handle);
    try {
      candidate.timeout = 0;
      candidate.requestTimeout = 0;
      candidate.keepAliveTimeout = 65000;
    } catch (ignore) {
      /* older node */
    }
    candidate.once('error', function (error) {
      try {
        candidate.close();
      } catch (ignore) {
        /* not listening */
      }
      if (error && error.code === 'EADDRINUSE' && port > 0 && port < LAST_PORT) {
        listen(port + 1);
        return;
      }
      finish(error || new Error('Не удалось открыть порт'));
    });
    candidate.listen(port, '0.0.0.0', function () {
      server = candidate;
      serverPort = port;
      token = randomToken();
      pending = null;
      sources = [];
      actions = [];
      actionSeq = 0;
      modules = [];
      pendingModules = [];
      moduleActions = [];
      backup = null;
      pendingImport = null;
      playlistFiles = {};
      stopActiveNodeEngine();
      nodeModules = {};
      nodeStorage = {};
      finish(null);
    });
  }

  listen(portOverride || FIRST_PORT);
}

function stopServer(callback) {
  pending = null;
  sources = [];
  actions = [];
  modules = [];
  pendingModules = [];
  moduleActions = [];
  backup = null;
  pendingImport = null;
  playlistFiles = {};
  stopActiveNodeEngine();
  stopExternalReturnWatch();
  releaseStreamActivity();
  nodeModules = {};
  nodeStorage = {};
  token = '';
  var current = server;
  server = null;
  serverPort = 0;
  if (!current) {
    if (callback) callback();
    return;
  }
  current.close(function () {
    if (callback) callback();
  });
}

if (service) {
  service.register('start', function (message) {
    var params = message.payload || {};
    if (Array.isArray(params.proxyHosts)) proxyHosts = cleanHosts(params.proxyHosts);
    startServer(function (error) {
      if (error) {
        message.respond({ returnValue: false, errorText: error.message || 'Не удалось запустить сервер' });
        return;
      }
      message.respond({
        returnValue: true,
        port: serverPort,
        token: token,
        ips: lanIps()
      });
    });
  });

  service.register('diag', function (message) {
    var params = message.payload || {};
    if (params.on) diagStart();
    else diagStop();
    message.respond({ returnValue: true, on: !!diagTimer, file: DIAG_FILE });
  });

  service.register('setProxyHosts', function (message) {
    var params = message.payload || {};
    proxyHosts = cleanHosts(params.hosts);
    message.respond({ returnValue: true, hosts: proxyHosts });
  });

  service.register('fetch', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    var target = typeof params.url === 'string' ? params.url : '';
    if (!allowedHosts().length) {
      message.respond({ returnValue: false, errorText: 'Прокси отключён' });
      return;
    }
    if (!isAllowedTarget(target)) {
      message.respond({ returnValue: false, errorText: 'Адрес не входит в список разрешённых' });
      return;
    }
    fetchProxiedText(target, function (error, status, contentType, body) {
      if (error) {
        message.respond({ returnValue: false, errorText: error.message || 'Ошибка прокси' });
        return;
      }
      if (status < 200 || status >= 300) {
        message.respond({ returnValue: false, errorText: 'Прокси ответил HTTP ' + status });
        return;
      }
      message.respond({ returnValue: true, body: body.toString('utf8'), contentType: contentType });
    }, 0);
  });

  service.register('pending', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    var items = pending ? [pending] : [];
    message.respond({ returnValue: true, items: items });
  });

  service.register('sync', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    sources = cleanSources(params.sources);
    message.respond({ returnValue: true });
  });

  service.register('actions', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    message.respond({ returnValue: true, items: actions });
  });

  service.register('ackActions', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    ackActions(params.ids);
    message.respond({ returnValue: true });
  });

  service.register('ackPending', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    pending = null;
    message.respond({ returnValue: true });
  });

  service.register('syncModules', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    modules = cleanModules(params.modules);
    message.respond({ returnValue: true });
  });

  service.register('pendingModules', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    message.respond({ returnValue: true, items: pendingModuleItems() });
  });

  service.register('ackModules', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    ackModules(params.ids);
    message.respond({ returnValue: true });
  });

  service.register('moduleActions', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    message.respond({ returnValue: true, items: moduleActions });
  });

  service.register('ackModuleActions', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    ackModuleActions(params.ids);
    message.respond({ returnValue: true });
  });

  service.register('putBackup', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    var decoded = decodeBase64(params.bytesBase64);
    if (!decoded || decoded.length > 10 * 1024 * 1024) {
      message.respond({ returnValue: false, errorText: 'Некорректный архив' });
      return;
    }
    var backupName = typeof params.name === 'string'
      ? params.name.replace(/^\s+|\s+$/g, '').substr(0, 120)
      : '';
    if (!backupName) backupName = 'sergplayer-backup.zip';
    var backupId = typeof params.id === 'string' && params.id.replace(/^\s+|\s+$/g, '')
      ? params.id.replace(/^\s+|\s+$/g, '').substr(0, 64)
      : randomId();
    backup = {
      id: backupId,
      name: backupName,
      bytesBase64: decoded.toString('base64'),
      size: decoded.length,
      createdAt: Date.now()
    };
    message.respond({ returnValue: true, id: backup.id });
  });

  service.register('pendingImport', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    message.respond({ returnValue: true, item: importItem() });
  });

  service.register('ackImport', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    pendingImport = null;
    message.respond({ returnValue: true });
  });

  /* Luna mirrors of the node engine host (HTTP is the primary transport). */
  service.register('putNodeModule', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    var result = putNodeModule(params);
    if (!result.ok) {
      message.respond({ returnValue: false, errorText: result.error });
      return;
    }
    message.respond({ returnValue: true, moduleId: result.moduleId });
  });

  service.register('startNodeEngine', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    var result = startNodeEngine(params);
    if (!result.ok) {
      message.respond({ returnValue: false, errorText: result.error });
      return;
    }
    message.respond({ returnValue: true, moduleId: result.moduleId });
  });

  service.register('stopNodeEngine', function (message) {
    var params = message.payload || {};
    if (!token || params.token !== token) {
      message.respond({ returnValue: false, errorText: 'Ссылка устарела' });
      return;
    }
    message.respond(stopNodeEngine());
  });

  service.register('stop', function (message) {
    stopServer(function () {
      message.respond({ returnValue: true });
    });
  });

  service.register('wakeCompanion', function (message) {
    var params = message.payload || {};
    wakeCompanionApp(params, function (result) {
      message.respond(result);
    });
  });

  service.register('listInstalledApps', function (message) {
    listInstalledAppsLuna(function (result) {
      message.respond(result);
    });
  });

  service.register('launchExternalPlayer', function (message) {
    var params = message.payload || {};
    launchExternalPlayerLuna(params, function (result) {
      message.respond(result);
    });
  });

  service.register('webdavRequest', function (message) {
    var params = message.payload || {};
    performWebdavRequest(params, function (result) {
      message.respond(result);
    });
  });
}

var WEBDAV_ALLOWED_METHODS = {
  GET: true,
  PUT: true,
  MKCOL: true,
  PROPFIND: true,
  DELETE: true,
  HEAD: true
};

var WEBDAV_ALLOWED_HEADERS = {
  authorization: 'Authorization',
  'content-type': 'Content-Type',
  depth: 'Depth',
  accept: 'Accept',
  'if-match': 'If-Match',
  'if-none-match': 'If-None-Match',
  overwrite: 'Overwrite'
};

function isBlockedWebdavHost(hostname) {
  var h = String(hostname || '').toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0') return true;
  if (/^127\./.test(h) || /^169\.254\./.test(h)) return true;
  return false;
}

function sanitizeWebdavHeaders(raw) {
  var out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (var key in raw) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    var canonical = WEBDAV_ALLOWED_HEADERS[String(key).toLowerCase()];
    var val = raw[key];
    if (!canonical || typeof val !== 'string' || val.length > 4096) continue;
    out[canonical] = val;
  }
  return out;
}

function performWebdavRequest(params, cb, hop) {
  hop = hop || 0;
  var rawUrl = String((params && params.url) || '').trim();
  var method = String((params && params.method) || 'GET').toUpperCase();
  if (!WEBDAV_ALLOWED_METHODS[method]) {
    cb({ returnValue: false, errorText: 'Unsupported WebDAV method' });
    return;
  }
  var parsedUrl;
  try {
    parsedUrl = url.parse(rawUrl);
  } catch (e) {
    cb({ returnValue: false, errorText: 'Invalid WebDAV URL' });
    return;
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    cb({ returnValue: false, errorText: 'Only http/https WebDAV URLs are allowed' });
    return;
  }
  if (isBlockedWebdavHost(parsedUrl.hostname)) {
    cb({ returnValue: false, errorText: 'WebDAV host is not allowed' });
    return;
  }
  var bodyBuf = null;
  if (params && typeof params.bodyBase64 === 'string' && params.bodyBase64) {
    bodyBuf = decodeBase64(params.bodyBase64);
    if (!bodyBuf || bodyBuf.length > 8 * 1024 * 1024) {
      cb({ returnValue: false, errorText: 'WebDAV body is too large or invalid' });
      return;
    }
  }
  var reqHeaders = sanitizeWebdavHeaders(params && params.headers);
  if (!reqHeaders['User-Agent']) reqHeaders['User-Agent'] = 'sergPlayer-WebDAV/1.0';
  if (bodyBuf && bodyBuf.length > 0) reqHeaders['Content-Length'] = bodyBuf.length;

  var transport = parsedUrl.protocol === 'https:' ? https : http;
  var defaultPort = parsedUrl.protocol === 'https:' ? 443 : 80;
  var timeoutMs = Math.max(3000, Math.min(30000, Number((params && params.timeoutMs) || 15000)));
  var options = {
    protocol: parsedUrl.protocol,
    hostname: parsedUrl.hostname,
    port: parsedUrl.port || undefined,
    path: parsedUrl.path || '/',
    method: method,
    headers: reqHeaders,
    lookup: reachableLookup(Number(parsedUrl.port) || defaultPort)
  };
  if (parsedUrl.protocol === 'https:' && TLS_CA) {
    options.ca = TLS_CA;
  }

  var done = false;
  function finish(result) {
    if (done) return;
    done = true;
    cb(result);
  }

  var req;
  try {
    req = transport.request(options, function (res) {
      var status = res.statusCode || 0;
      var loc = res.headers.location || '';
      if (status >= 300 && status < 400 && loc && hop < 3) {
        res.resume();
        var nextUrl = url.resolve(rawUrl, loc);
        var nextParsed = url.parse(nextUrl);
        var sameHost = nextParsed.hostname === parsedUrl.hostname;
        var nextHeaders = sameHost ? reqHeaders : sanitizeWebdavHeaders({});
        done = true;
        performWebdavRequest({
          url: nextUrl,
          method: (status === 307 || status === 308 || sameHost) ? method : 'GET',
          headers: nextHeaders,
          bodyBase64: (status === 307 || status === 308 || sameHost) && params ? params.bodyBase64 : undefined,
          timeoutMs: timeoutMs
        }, cb, hop + 1);
        return;
      }
      var chunks = [];
      var total = 0;
      var tooBig = false;
      res.on('data', function (chunk) {
        if (tooBig) return;
        total += chunk.length;
        if (total > 8 * 1024 * 1024) {
          tooBig = true;
          try { res.destroy(); } catch (ignore) {}
          finish({ returnValue: false, errorText: 'WebDAV response too large' });
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', function () {
        if (done || tooBig) return;
        var buf = Buffer.concat(chunks);
        finish({
          returnValue: true,
          status: status,
          etag: String(res.headers.etag || ''),
          contentType: String(res.headers['content-type'] || ''),
          bodyBase64: buf.toString('base64')
        });
      });
      res.on('error', function (err) {
        finish({ returnValue: false, errorText: String((err && err.message) || err) });
      });
    });
  } catch (err) {
    finish({ returnValue: false, errorText: String((err && err.message) || err) });
    return;
  }

  req.setTimeout(timeoutMs, function () {
    try { req.destroy(); } catch (ignore) {}
    finish({ returnValue: false, errorText: 'WebDAV request timed out' });
  });
  req.on('error', function (err) {
    finish({ returnValue: false, errorText: String((err && err.message) || err) });
  });
  if (bodyBuf && bodyBuf.length > 0) req.write(bodyBuf);
  req.end();
}

function isPrivateLanHost(host) {
  var h = String(host || '').toLowerCase();
  if (!h) return false;
  if (h === 'localhost' || h.slice(-6) === '.local') return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&amp;/g, '&');
}

function escapeXmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fetchLanHttp(targetUrl, method, headers, body, timeoutMs, cb) {
  var parsedUrl;
  try {
    parsedUrl = url.parse(targetUrl);
  } catch (e) {
    cb('Invalid URL');
    return;
  }
  if (parsedUrl.protocol !== 'http:' || !isPrivateLanHost(parsedUrl.hostname)) {
    cb('Only LAN HTTP DLNA URLs are allowed');
    return;
  }
  var bodyBuf = body ? Buffer.from(body, 'utf8') : null;
  var reqHeaders = {};
  var k;
  for (k in (headers || {})) {
    if (Object.prototype.hasOwnProperty.call(headers, k)) reqHeaders[k] = headers[k];
  }
  if (bodyBuf) reqHeaders['Content-Length'] = bodyBuf.length;
  var done = false;
  function finish(err, text) {
    if (done) return;
    done = true;
    cb(err, text);
  }
  var req = http.request({
    hostname: parsedUrl.hostname,
    port: parsedUrl.port || 80,
    path: parsedUrl.path || '/',
    method: method || 'GET',
    headers: reqHeaders
  }, function (res) {
    var chunks = [];
    var total = 0;
    res.on('data', function (c) {
      total += c.length;
      if (total <= 4 * 1024 * 1024) chunks.push(c);
    });
    res.on('end', function () {
      var text = Buffer.concat(chunks).toString('utf8');
      if ((res.statusCode || 0) >= 400) {
        finish('HTTP ' + res.statusCode);
        return;
      }
      finish(null, text);
    });
  });
  req.setTimeout(timeoutMs || 5000, function () {
    req.destroy();
    finish('Timeout');
  });
  req.on('error', function (err) {
    finish(String((err && err.message) || err));
  });
  if (bodyBuf) req.write(bodyBuf);
  req.end();
}

function xmlTagValue(xml, tag) {
  var re = new RegExp('<(?:[a-zA-Z0-9_-]+:)?' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?' + tag + '>', 'i');
  var m = xml.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : '';
}

function resolveUpnpUrl(baseUrl, rel) {
  if (!rel) return '';
  try {
    return url.resolve(baseUrl, rel);
  } catch (e) {
    return '';
  }
}

function parseDlnaDeviceXml(locationUrl, xml) {
  var services = xml.match(/<service\b[\s\S]*?<\/service>/gi) || [];
  var controlUrl = '';
  for (var i = 0; i < services.length; i++) {
    var svcType = xmlTagValue(services[i], 'serviceType');
    if (/ContentDirectory/i.test(svcType)) {
      controlUrl = resolveUpnpUrl(locationUrl, xmlTagValue(services[i], 'controlURL'));
      break;
    }
  }
  if (!controlUrl) return null;
  var name = xmlTagValue(xml, 'friendlyName') || xmlTagValue(xml, 'modelName') || url.parse(locationUrl).hostname || 'DLNA Server';
  var udn = xmlTagValue(xml, 'UDN') || controlUrl;
  var parsedLoc = url.parse(locationUrl);
  return {
    id: udn,
    name: name,
    host: parsedLoc.hostname || '',
    controlUrl: controlUrl
  };
}

function discoverDlnaServers(cb) {
  var locations = {};
  var sock;
  var finished = false;
  function complete() {
    if (finished) return;
    finished = true;
    try { if (sock) sock.close(); } catch (ignore) {}
    var locList = Object.keys(locations);
    if (!locList.length) {
      cb([]);
      return;
    }
    var servers = [];
    var seen = {};
    var pending = locList.length;
    for (var i = 0; i < locList.length; i++) {
      (function (loc) {
        fetchLanHttp(loc, 'GET', { 'User-Agent': 'sergPlayer-DLNA/1.0' }, null, 3000, function (err, xml) {
          if (!err && xml) {
            var dev = parseDlnaDeviceXml(loc, xml);
            if (dev && !seen[dev.controlUrl]) {
              seen[dev.controlUrl] = true;
              servers.push(dev);
            }
          }
          pending -= 1;
          if (pending <= 0) {
            servers.sort(function (a, b) { return a.name.localeCompare(b.name); });
            cb(servers);
          }
        });
      })(locList[i]);
    }
  }

  try {
    sock = dgram.createSocket('udp4');
  } catch (e) {
    cb([]);
    return;
  }

  var searchMsg = Buffer.from(
    'M-SEARCH * HTTP/1.1\r\n' +
    'HOST: 239.255.255.250:1900\r\n' +
    'MAN: "ssdp:discover"\r\n' +
    'MX: 2\r\n' +
    'ST: urn:schemas-upnp-org:device:MediaServer:1\r\n\r\n',
    'utf8'
  );

  sock.on('error', function () {
    complete();
  });
  sock.on('message', function (msg) {
    var text = msg.toString('utf8');
    var m = text.match(/^LOCATION:\s*(.+)$/im);
    if (m && m[1]) {
      var loc = m[1].trim();
      if (/^http:\/\//i.test(loc)) locations[loc] = true;
    }
  });
  sock.bind(0, function () {
    try {
      sock.send(searchMsg, 0, searchMsg.length, 1900, '239.255.255.250');
      setTimeout(function () {
        if (!finished) {
          try { sock.send(searchMsg, 0, searchMsg.length, 1900, '239.255.255.250'); } catch (ignore) {}
        }
      }, 300);
    } catch (ignore) {
      complete();
      return;
    }
    setTimeout(complete, 2200);
  });
}

function browseDlnaContainer(controlUrl, objectId, cb) {
  var soapBody =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
    '<s:Body>' +
    '<u:Browse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1">' +
    '<ObjectID>' + escapeXmlAttr(objectId || '0') + '</ObjectID>' +
    '<BrowseFlag>BrowseDirectChildren</BrowseFlag>' +
    '<Filter>*</Filter>' +
    '<StartingIndex>0</StartingIndex>' +
    '<RequestedCount>250</RequestedCount>' +
    '<SortCriteria></SortCriteria>' +
    '</u:Browse>' +
    '</s:Body>' +
    '</s:Envelope>';

  fetchLanHttp(
    controlUrl,
    'POST',
    {
      'Content-Type': 'text/xml; charset="utf-8"',
      'SOAPACTION': '"urn:schemas-upnp-org:service:ContentDirectory:1#Browse"'
    },
    soapBody,
    6000,
    function (err, xml) {
      if (err) {
        cb(err);
        return;
      }
      var resMatch = xml.match(/<Result\b[^>]*>([\s\S]*?)<\/Result>/i);
      if (!resMatch) {
        cb(null, []);
        return;
      }
      var didl = decodeXmlEntities(resMatch[1]);
      var items = [];
      var containers = didl.match(/<container\b[\s\S]*?<\/container>/gi) || [];
      for (var i = 0; i < containers.length; i++) {
        var c = containers[i];
        var idM = c.match(/\bid="([^"]+)"/i);
        var cntM = c.match(/\bchildCount="(\d+)"/i);
        var title = xmlTagValue(c, 'title');
        if (idM && title) {
          items.push({
            kind: 'folder',
            id: decodeXmlEntities(idM[1]),
            title: title,
            childCount: cntM ? parseInt(cntM[1], 10) : undefined,
            poster: xmlTagValue(c, 'albumArtURI') || undefined
          });
        }
      }
      var mediaNodes = didl.match(/<item\b[\s\S]*?<\/item>/gi) || [];
      for (var j = 0; j < mediaNodes.length; j++) {
        var node = mediaNodes[j];
        var itemIdM = node.match(/\bid="([^"]+)"/i);
        var itemTitle = xmlTagValue(node, 'title');
        var upnpClass = xmlTagValue(node, 'class');
        var resNodes = node.match(/<res\b[^>]*>[\s\S]*?<\/res>/gi) || [];
        var bestUrl = '';
        var duration = '';
        var size = 0;
        for (var r = 0; r < resNodes.length; r++) {
          var rn = resNodes[r];
          var urlM = rn.match(/<res\b([^>]*)>([\s\S]*?)<\/res>/i);
          if (!urlM) continue;
          var attrs = urlM[1] || '';
          var u = decodeXmlEntities(urlM[2].trim());
          if (!/^https?:\/\//i.test(u)) continue;
          var isImage = /image\//i.test(attrs);
          if (!bestUrl || (!isImage && /video\/|audio\//i.test(attrs))) {
            bestUrl = u;
            var durM = attrs.match(/\bduration="([^"]+)"/i);
            var szM = attrs.match(/\bsize="(\d+)"/i);
            if (durM) duration = durM[1];
            if (szM) size = parseInt(szM[1], 10) || 0;
            if (/video\//i.test(attrs)) break;
          }
        }
        if (bestUrl && itemTitle && !/imageItem/i.test(upnpClass)) {
          items.push({
            kind: 'media',
            id: itemIdM ? decodeXmlEntities(itemIdM[1]) : bestUrl,
            title: itemTitle,
            url: bestUrl,
            poster: xmlTagValue(node, 'albumArtURI') || undefined,
            duration: duration || undefined,
            size: size || undefined,
            isAudio: /audioItem/i.test(upnpClass)
          });
        }
      }
      cb(null, items);
    }
  );
}

var APP_ID_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/i;

function probeLoopbackHttp(port, path, timeoutMs, cb) {
  var finished = false;
  var req = null;
  function done(ok) {
    if (finished) return;
    finished = true;
    cb(ok);
  }
  try {
    req = http.get({ hostname: '127.0.0.1', port: port, path: path, timeout: timeoutMs }, function (res) {
      var code = res && res.statusCode ? res.statusCode : 0;
      try { res.resume(); } catch (ignore) {}
      try { res.destroy(); } catch (ignore) {}
      done(code >= 200 && code < 300);
    });
    req.on('error', function () {
      done(false);
    });
    req.on('timeout', function () {
      try { req.destroy(); } catch (ignore) {}
      done(false);
    });
  } catch (ignore) {
    done(false);
  }
}

function callLunaAppLaunch(appId, cb) {
  callLunaAppLaunchWithParams(appId, null, cb);
}

function callLunaAppLaunchWithParams(appId, launchParams, cb) {
  if (!service || typeof service.call !== 'function') {
    cb(false);
    return;
  }
  var params = { id: appId };
  if (launchParams && typeof launchParams === 'object') {
    params.params = launchParams;
  }
  try {
    service.call('luna://com.webos.applicationManager/launch', params, function (res) {
      if (res && res.payload && res.payload.returnValue !== false) {
        cb(true);
        return;
      }
      try {
        service.call('luna://com.webos.service.applicationManager/launch', params, function (res2) {
          cb(!!(res2 && res2.payload && res2.payload.returnValue !== false));
        });
      } catch (ignore2) {
        cb(false);
      }
    });
  } catch (ignore) {
    cb(false);
  }
}

function extractInstalledApps(payload) {
  var source = [];
  if (payload && Array.isArray(payload.launchPoints)) source = payload.launchPoints;
  else if (payload && Array.isArray(payload.apps)) source = payload.apps;
  var seen = {};
  var out = [];
  for (var i = 0; i < source.length; i++) {
    var item = source[i];
    if (!item || typeof item !== 'object') continue;
    var id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || seen[id]) continue;
    if (id === 'com.serg4.player') continue;
    if (/^com\.webos\.app\.(input|hdmi)/i.test(id)) continue;
    seen[id] = true;
    var title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : id;
    out.push({ id: id, title: title });
  }
  return out;
}

var APP_SCAN_DIRS = [
  '/media/developer/apps/usr/palm/applications',
  '/media/cryptofs/apps/usr/palm/applications',
  '/usr/palm/applications',
  '/mnt/otncabi/usr/palm/applications'
];

var ALWAYS_INCLUDE_APP_IDS = {
  'com.webos.app.mediadiscovery': true,
  'com.webos.app.photovideo': true,
  'com.webos.app.smartshare': true,
  'com.webos.app.browser': true
};

var KNOWN_PROBE_APPS = [
  { id: 'com.webos.app.mediadiscovery', title: 'Media Player' },
  { id: 'com.webos.app.photovideo', title: 'Photo & Video' },
  { id: 'com.webos.app.smartshare', title: 'SmartShare' },
  { id: 'com.sostk.vplayer', title: 'Pylon' },
  { id: 'com.dasun.outplay', title: 'Outplay' },
  { id: 'org.xbmc.kodi', title: 'Kodi' },
  { id: 'org.zakugif.kodi.felprobe25', title: 'Kodi FEL 25' },
  { id: 'com.webos.app.browser', title: 'Web Browser' },
  { id: 'org.videolan.vlc', title: 'VLC' },
  { id: 'com.videolan.vlc', title: 'VLC' }
];

function isKodiAppId(appId) {
  return /(?:^|\.)kodi(?:\.|$)/i.test(String(appId || ''));
}

function scanInstalledAppsFs() {
  var collected = [];
  for (var i = 0; i < APP_SCAN_DIRS.length; i++) {
    var dir = APP_SCAN_DIRS[i];
    var entries = null;
    try {
      entries = fs.readdirSync(dir);
    } catch (ignore) {
      continue;
    }
    for (var j = 0; j < entries.length; j++) {
      var entry = entries[j];
      if (!entry || entry.charAt(0) === '.') continue;
      var info = null;
      try {
        var raw = fs.readFileSync(dir + '/' + entry + '/appinfo.json', 'utf8');
        info = JSON.parse(raw);
      } catch (ignore2) {
        continue;
      }
      if (!info || typeof info !== 'object') continue;
      var id = typeof info.id === 'string' ? info.id.trim() : '';
      if (!id) continue;
      var always = !!ALWAYS_INCLUDE_APP_IDS[id];
      if (!always) {
        if (info.visible === false) continue;
        if (info['class'] && info['class'].hidden === true) continue;
      }
      var title = typeof info.title === 'string' && info.title.trim() ? info.title.trim() : id;
      collected.push({ id: id, title: title });
    }
  }
  return extractInstalledApps({ apps: collected });
}

function probeKnownAppsLuna(existingApps, cb) {
  var merged = [];
  var seen = {};
  var i;
  for (i = 0; i < existingApps.length; i++) {
    var item = existingApps[i];
    if (item && item.id) {
      seen[item.id] = true;
      merged.push(item);
    }
  }
  var pending = [];
  for (i = 0; i < KNOWN_PROBE_APPS.length; i++) {
    if (!seen[KNOWN_PROBE_APPS[i].id]) {
      pending.push(KNOWN_PROBE_APPS[i]);
    }
  }
  if (!pending.length || !service || typeof service.call !== 'function') {
    cb(extractInstalledApps({ apps: merged }));
    return;
  }
  var idx = 0;
  function probeNext() {
    if (idx >= pending.length) {
      cb(extractInstalledApps({ apps: merged }));
      return;
    }
    var candidate = pending[idx++];
    try {
      service.call('luna://com.webos.applicationManager/getAppLoadStatus', { appId: candidate.id }, function (res) {
        var payload = res && res.payload ? res.payload : null;
        if (payload && payload.returnValue !== false && payload.exist === true) {
          merged.push({ id: candidate.id, title: candidate.title });
        }
        probeNext();
      });
    } catch (ignore) {
      probeNext();
    }
  }
  probeNext();
}

function listInstalledAppsLuna(cb) {
  if (!service || typeof service.call !== 'function') {
    cb({ returnValue: false, errorText: 'Luna service unavailable', apps: [] });
    return;
  }
  var calls = [
    'luna://com.webos.applicationManager/listLaunchPoints',
    'luna://com.webos.service.applicationManager/listLaunchPoints',
    'luna://com.webos.applicationManager/listApps'
  ];
  var idx = 0;
  function finishFallback() {
    var fsApps = scanInstalledAppsFs();
    probeKnownAppsLuna(fsApps, function (apps) {
      cb({ returnValue: true, apps: apps });
    });
  }
  function tryNext() {
    if (idx >= calls.length) {
      finishFallback();
      return;
    }
    var uri = calls[idx++];
    try {
      service.call(uri, {}, function (res) {
        var payload = res && res.payload ? res.payload : null;
        if (payload && payload.returnValue !== false) {
          var apps = extractInstalledApps(payload);
          if (apps.length) {
            cb({ returnValue: true, apps: apps });
            return;
          }
        }
        tryNext();
      });
    } catch (ignore) {
      tryNext();
    }
  }
  tryNext();
}

function mimeForStreamUrl(rawUrl) {
  var pathname = '';
  try {
    pathname = (url.parse(String(rawUrl || '')).pathname || '').toLowerCase();
  } catch (ignore) {
    pathname = String(rawUrl || '').toLowerCase();
  }
  if (/\.mp4$|\.m4v$/.test(pathname)) return 'video/mp4';
  if (/\.m3u8$/.test(pathname)) return 'application/vnd.apple.mpegurl';
  if (/\.ts$|\.m2ts$|\.mts$/.test(pathname)) return 'video/mp2t';
  if (/\.avi$/.test(pathname)) return 'video/x-msvideo';
  if (/\.webm$/.test(pathname)) return 'video/webm';
  if (/\.mov$/.test(pathname)) return 'video/quicktime';
  return 'video/x-matroska';
}

function sendKodiTcpPlayerOpen(tcpPort, streamUrl, cb) {
  var finished = false;
  var socket = null;
  var buffer = '';
  function done(ok) {
    if (finished) return;
    finished = true;
    try {
      if (socket) socket.destroy();
    } catch (ignore) {}
    cb(ok);
  }
  var payload = JSON.stringify({
    jsonrpc: '2.0',
    method: 'Player.Open',
    params: { item: { file: streamUrl } },
    id: 1
  }) + '\n';
  try {
    socket = net.createConnection({ host: '127.0.0.1', port: tcpPort });
    socket.setTimeout(2500);
    socket.on('connect', function () {
      try {
        socket.write(payload);
      } catch (ignore) {
        done(false);
      }
    });
    socket.on('data', function (chunk) {
      buffer += String(chunk || '');
      var idx = buffer.indexOf('}');
      if (idx < 0) return;
      try {
        var lines = buffer.split('\n');
        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (!line) continue;
          var parsed = JSON.parse(line);
          if (parsed && parsed.id === 1) {
            done(!parsed.error);
            return;
          }
        }
      } catch (ignore) {
        /* wait for more bytes */
      }
    });
    socket.on('error', function () { done(false); });
    socket.on('timeout', function () { done(false); });
    socket.on('close', function () { done(false); });
  } catch (ignore) {
    done(false);
  }
}

function sendKodiHttpPlayerOpen(port, streamUrl, cb) {
  var finished = false;
  var req = null;
  function done(ok) {
    if (finished) return;
    finished = true;
    cb(ok);
  }
  var body = JSON.stringify({
    jsonrpc: '2.0',
    method: 'Player.Open',
    params: { item: { file: streamUrl } },
    id: 1
  });
  try {
    req = http.request({
      hostname: '127.0.0.1',
      port: port,
      path: '/jsonrpc',
      method: 'POST',
      timeout: 2500,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        if (!res || res.statusCode !== 200) {
          done(false);
          return;
        }
        try {
          var parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          done(!!(parsed && !parsed.error));
        } catch (ignore) {
          done(false);
        }
      });
    });
    req.on('error', function () { done(false); });
    req.on('timeout', function () {
      try { req.destroy(); } catch (ignore) {}
      done(false);
    });
    req.write(body);
    req.end();
  } catch (ignore) {
    done(false);
  }
}

function sendKodiPlayerOpen(port, streamUrl, cb) {
  sendKodiTcpPlayerOpen(9090, streamUrl, function (tcpOk) {
    if (tcpOk) {
      cb(true);
      return;
    }
    sendKodiHttpPlayerOpen(port, streamUrl, cb);
  });
}

var externalReturnTimer = null;

function stopExternalReturnWatch() {
  if (externalReturnTimer) {
    clearInterval(externalReturnTimer);
    externalReturnTimer = null;
  }
}

function isSystemOrIdleMedia(appId, returnAppId) {
  if (!appId) return true;
  if (appId === returnAppId) return true;
  if (appId === 'com.webos.app.livetv' || appId === 'com.webos.app.home') return true;
  return /^com\.webos\.app\.(hdmi|input)/i.test(appId);
}

function watchExternalPlayerReturn(targetAppId, returnAppId) {
  stopExternalReturnWatch();
  if (!service || typeof service.call !== 'function') return;
  if (!targetAppId || !returnAppId || targetAppId === returnAppId) return;

  var sawTarget = false;
  var absentTicks = 0;
  var startedAt = Date.now();
  var lastLeaseAt = Date.now();
  var inFlight = false;

  externalReturnTimer = setInterval(function () {
    if (inFlight) return;
    var elapsed = Date.now() - startedAt;
    if (!sawTarget && elapsed > 90000) {
      stopExternalReturnWatch();
      return;
    }
    if (elapsed > 6 * 60 * 60 * 1000) {
      stopExternalReturnWatch();
      return;
    }
    inFlight = true;
    try {
      service.call('luna://com.webos.media/getForegroundAppInfo', {}, function (res) {
        inFlight = false;
        var list = res && res.payload && Array.isArray(res.payload.foregroundAppInfo)
          ? res.payload.foregroundAppInfo
          : null;
        if (!list) return;

        var hasTarget = false;
        var hasReturn = false;
        var hasOtherApp = false;
        for (var i = 0; i < list.length; i++) {
          var item = list[i];
          var id = item && typeof item.appId === 'string' ? item.appId.trim() : '';
          if (!id) continue;
          if (id === targetAppId) hasTarget = true;
          else if (id === returnAppId) hasReturn = true;
          else if (!isSystemOrIdleMedia(id, returnAppId)) hasOtherApp = true;
        }

        if (hasTarget) {
          sawTarget = true;
          absentTicks = 0;
          if (Date.now() - lastLeaseAt > 8 * 60 * 1000) {
            lastLeaseAt = Date.now();
            touchStreamActivity();
          }
          return;
        }
        if (!sawTarget) return;
        if (hasReturn || hasOtherApp) {
          stopExternalReturnWatch();
          return;
        }
        absentTicks += 1;
        if (absentTicks >= 2) {
          stopExternalReturnWatch();
          releaseStreamActivity();
          callLunaAppLaunch(returnAppId, function () {});
        }
      });
    } catch (ignore) {
      inFlight = false;
    }
  }, 1200);
}

function launchExternalPlayerLuna(opts, cb) {
  var appId = opts && typeof opts.appId === 'string' ? opts.appId.trim() : '';
  var returnAppId = opts && typeof opts.returnAppId === 'string' && APP_ID_RE.test(opts.returnAppId.trim())
    ? opts.returnAppId.trim()
    : 'com.serg4.player';
  var streamUrl = opts && typeof opts.url === 'string' ? opts.url.trim() : '';
  var title = opts && typeof opts.title === 'string' ? opts.title.trim() : 'sergPlayer';
  var poster = opts && typeof opts.poster === 'string' ? opts.poster.trim() : '';
  var subtitle = opts && typeof opts.subtitle === 'string' ? opts.subtitle.trim() : '';
  var kodiPort = opts && parseInt(opts.kodiPort, 10) ? parseInt(opts.kodiPort, 10) : 8080;

  if (!APP_ID_RE.test(appId)) {
    cb({ returnValue: false, errorText: 'invalid appId' });
    return;
  }
  if (!/^https?:\/\//i.test(streamUrl)) {
    cb({ returnValue: false, errorText: 'invalid url' });
    return;
  }
  touchStreamActivity();

  if (
    appId === 'com.webos.app.mediadiscovery' ||
    appId === 'com.webos.app.photovideo' ||
    appId === 'com.webos.app.smartshare'
  ) {
    var mime = mimeForStreamUrl(streamUrl);
    var posMs = opts && Number(opts.positionSec) > 5 ? Math.floor(Number(opts.positionSec) * 1000) : -1;
    var dmrParams = {
      payload: [{
        fullPath: streamUrl,
        fileName: title || 'sergPlayer',
        mediaType: 'VIDEO',
        artist: '',
        album: '',
        genre: '',
        thumbnail: poster || '',
        subtitle: subtitle || '',
        deviceType: 'DMR',
        lastPlayPosition: posMs,
        duration: 0,
        dlnaInfo: {
          flagVal: 4096,
          cleartextSize: '-1',
          contentLength: '-1',
          opVal: 1,
          protocolInfo: 'http-get:*:' + mime + ':DLNA.ORG_OP=01;DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000',
          duration: 0
        }
      }]
    };
    callLunaAppLaunchWithParams(appId, dmrParams, function (ok) {
      if (ok) watchExternalPlayerReturn(appId, returnAppId);
      cb({ returnValue: true, launched: ok, mode: 'dmr' });
    });
    return;
  }

  if (isKodiAppId(appId)) {
    sendKodiPlayerOpen(kodiPort, streamUrl, function (alreadyOk) {
      if (alreadyOk) {
        callLunaAppLaunchWithParams(appId, null, function (ok) {
          if (ok) watchExternalPlayerReturn(appId, returnAppId);
          cb({ returnValue: true, launched: true, rpcOk: true, mode: 'kodi' });
        });
        return;
      }
      var kodiParams = { file: streamUrl, target: streamUrl, url: streamUrl };
      callLunaAppLaunchWithParams(appId, kodiParams, function (launched) {
        if (!launched) {
          cb({ returnValue: true, launched: false, rpcOk: false, mode: 'kodi' });
          return;
        }
        watchExternalPlayerReturn(appId, returnAppId);
        var deadline = Date.now() + 18000;
        function pollKodi() {
          sendKodiPlayerOpen(kodiPort, streamUrl, function (rpcOk) {
            if (rpcOk) {
              cb({ returnValue: true, launched: true, rpcOk: true, mode: 'kodi' });
              return;
            }
            if (Date.now() >= deadline) {
              cb({ returnValue: true, launched: true, rpcOk: false, mode: 'kodi' });
              return;
            }
            setTimeout(pollKodi, 600);
          });
        }
        setTimeout(pollKodi, 600);
      });
    });
    return;
  }

  if (appId === 'com.sostk.vplayer') {
    var pylonParams = { play: streamUrl };
    if (title) pylonParams.title = title;
    var atSec = opts && Number(opts.positionSec) > 5 ? Math.floor(Number(opts.positionSec)) : 0;
    if (atSec > 0) pylonParams.at = atSec;
    callLunaAppLaunchWithParams(appId, pylonParams, function (ok) {
      if (ok) watchExternalPlayerReturn(appId, returnAppId);
      cb({ returnValue: true, launched: ok, mode: 'pylon' });
    });
    return;
  }

  if (appId === 'com.dasun.outplay') {
    var outplayParams = { target: streamUrl };
    if (title) outplayParams.title = title;
    callLunaAppLaunchWithParams(appId, outplayParams, function (ok) {
      if (ok) watchExternalPlayerReturn(appId, returnAppId);
      cb({ returnValue: true, launched: ok, mode: 'outplay' });
    });
    return;
  }

  if (appId === 'com.webos.app.browser') {
    callLunaAppLaunchWithParams(appId, { target: streamUrl }, function (ok) {
      if (ok) watchExternalPlayerReturn(appId, returnAppId);
      cb({ returnValue: true, launched: ok, mode: 'browser' });
    });
    return;
  }

  callLunaAppLaunchWithParams(appId, {
    target: streamUrl,
    url: streamUrl,
    contentTarget: streamUrl,
    file: streamUrl,
    title: title || 'sergPlayer'
  }, function (ok) {
    if (ok) watchExternalPlayerReturn(appId, returnAppId);
    cb({ returnValue: true, launched: ok, mode: 'generic' });
  });
}

function wakeCompanionApp(opts, cb) {
  var appId = opts && typeof opts.appId === 'string' ? opts.appId.trim() : '';
  var returnAppId = opts && typeof opts.returnAppId === 'string' ? opts.returnAppId.trim() : '';
  var port = opts ? parseInt(opts.port, 10) : 0;
  var path = opts && typeof opts.path === 'string' && opts.path ? opts.path : '/healthz';
  var timeoutMs = opts && Number(opts.timeoutMs) ? Number(opts.timeoutMs) : 15000;
  if (timeoutMs < 2000) timeoutMs = 2000;
  if (timeoutMs > 25000) timeoutMs = 25000;

  if (!APP_ID_RE.test(appId)) {
    cb({ returnValue: false, errorText: 'invalid appId' });
    return;
  }
  if (returnAppId && !APP_ID_RE.test(returnAppId)) {
    cb({ returnValue: false, errorText: 'invalid returnAppId' });
    return;
  }
  if (!port || port < 1 || port > 65535) {
    cb({ returnValue: false, errorText: 'invalid port' });
    return;
  }
  if (path.charAt(0) !== '/' || /\s/.test(path)) {
    cb({ returnValue: false, errorText: 'invalid path' });
    return;
  }

  probeLoopbackHttp(port, path, 1200, function (alreadyUp) {
    if (alreadyUp) {
      cb({ returnValue: true, ready: true, alreadyRunning: true });
      return;
    }
    callLunaAppLaunch(appId, function (launched) {
      if (!launched) {
        cb({ returnValue: true, ready: false, launched: false });
        return;
      }
      var deadline = Date.now() + timeoutMs;
      function finish(isReady) {
        if (!returnAppId) {
          cb({ returnValue: true, ready: isReady, launched: true });
          return;
        }
        var delayMs = isReady ? 250 : 0;
        setTimeout(function () {
          callLunaAppLaunch(returnAppId, function () {
            cb({ returnValue: true, ready: isReady, launched: true, returned: true });
          });
        }, delayMs);
      }
      function poll() {
        probeLoopbackHttp(port, path, 1200, function (ok) {
          if (ok) {
            finish(true);
            return;
          }
          if (Date.now() >= deadline) {
            finish(false);
            return;
          }
          setTimeout(poll, 300);
        });
      }
      setTimeout(poll, 300);
    });
  });
}

module.exports = {
  startServer: startServer,
  stopServer: stopServer,
  lanIps: lanIps,
  cleanItem: cleanItem,
  cleanModules: cleanModules,
  cleanModuleInfo: cleanModuleInfo,
  cleanModuleAction: cleanModuleAction,
  decodeBase64: decodeBase64,
  isAllowedTarget: isAllowedTarget,
  allowedHosts: allowedHosts,
  getToken: function () {
    return token;
  },
  getPort: function () {
    return serverPort;
  },
  setProxyHosts: function (hosts) {
    proxyHosts = cleanHosts(hosts);
  },
  reachableLookup: reachableLookup,
  orderAddresses: orderAddresses,
  putNodeModule: putNodeModule,
  startNodeEngine: startNodeEngine,
  stopNodeEngine: stopNodeEngine,
  getActiveNodeEngine: function () {
    return activeNodeEngine ? activeNodeEngine.moduleId : null;
  },
  _test: {
    checkZipCentralDirectory: checkZipCentralDirectory,
    hasSensitiveRequestData: hasSensitiveRequestData,
    wakeCompanionApp: wakeCompanionApp
  }
};

/* Standalone smoke-test mode: `node phone-service.js`. */
if (!service && require.main === module) {
  var envPort = parseInt(process.env.PORT, 10);
  var startPort = envPort > 0 && envPort <= 65535 ? envPort : 0;
  startServer(function (error) {
    if (error) {
      console.error(error.message || error);
      process.exit(1);
      return;
    }
    if (process.env.ROOM) token = process.env.ROOM;
    console.log('sergPlayer phone server: http://127.0.0.1:' + serverPort + '/?room=' + token);
    console.log('LAN: ' + lanIps().join(', '));
  }, startPort || undefined);
}
