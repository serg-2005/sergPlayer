/**
 * Integration test for the local torrent engine through the generic Node host.
 *
 * REAL engine check (Node, not jsdom): a bittorrent-tracker server runs on
 * loopback, a webtorrent client seeds a 2 MB random file, and the phone
 * service is started IN-PROCESS. The engine bundle (modules/torrent-local/
 * engine.js, built by `node modules/build.mjs sp.torrent.local`) is uploaded
 * through POST /api/node-module and started via POST /api/node-engine-start;
 * then we verify the TorrServer-compatible subset end to end under the
 * /torrent mount: /echo, /stream?m3u, Range byte streaming (hash-compared),
 * &stat peers, POST /cache filled bytes — and finally /api/node-engine-stop.
 *
 * Run: cd app && npm run test:torrent   (node --test)
 * Dev deps (webtorrent, bittorrent-tracker) live in app devDependencies.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import http from 'node:http';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const SERVICE_ENTRY = join(ROOT, 'service', 'phone-service.js');
const ENGINE_PATH = join(ROOT, 'modules', 'torrent-local', 'engine.js');

const requireApp = createRequire(join(ROOT, 'app', 'package.json'));
const service = requireApp(SERVICE_ENTRY);
const WebTorrent = requireApp('webtorrent');
const Tracker = requireApp('bittorrent-tracker');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function httpRequest(urlString, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlString);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('request timeout')));
    if (body) req.write(body);
    req.end();
  });
}

function startTracker() {
  return new Promise((resolve, reject) => {
    const tracker = new Tracker.Server({ http: true, udp: false, ws: false, stats: false });
    tracker.on('error', reject);
    tracker.listen(0, '127.0.0.1', () => {
      const port = tracker.http.address().port;
      resolve({ tracker, announce: `http://127.0.0.1:${port}/announce` });
    });
  });
}

function seedFile(buffer, name, announce) {
  return new Promise((resolve, reject) => {
    const client = new WebTorrent({ dht: false, lsd: false });
    client.on('error', reject);
    client.seed(buffer, { name, announce: [announce], comment: 'sergPlayer test' }, (torrent) => {
      resolve({ client, torrent, magnet: torrent.magnetURI });
    });
  });
}

/** Starts the phone service in-process (same mechanism as the unit tests). */
function startService() {
  return new Promise((resolve, reject) => {
    service.startServer((error) => (error ? reject(error) : resolve()), 0);
  });
}

test('local torrent engine serves real bytes through the generic node host', { timeout: 180000 }, async () => {
  assert.ok(existsSync(ENGINE_PATH), `engine bundle missing: ${ENGINE_PATH} (run node modules/build.mjs sp.torrent.local)`);
  const engineCode = readFileSync(ENGINE_PATH, 'utf8');

  const workDir = mkdtempSync(join(tmpdir(), 'sp-torrent-node-'));
  const fileName = 'testfile.bin';
  const source = randomBytes(2 * 1024 * 1024);
  const sourcePath = join(workDir, fileName);
  writeFileSync(sourcePath, source);
  const sourceHash = sha256(source);

  let trackerHandle = null;
  let seedHandle = null;
  let serviceStarted = false;

  try {
    trackerHandle = await startTracker();
    seedHandle = await seedFile(source, fileName, trackerHandle.announce);
    assert.ok(seedHandle.magnet.startsWith('magnet:?'), 'magnet URI produced');
    const infoHash = seedHandle.torrent.infoHash;

    await startService();
    serviceStarted = true;
    const port = service.getPort();
    const room = service.getToken();
    const base = `http://127.0.0.1:${port}`;
    const roomQ = `room=${encodeURIComponent(room)}`;

    const post = async (path, payload) => {
      const body = JSON.stringify(payload);
      const res = await httpRequest(`${base}${path}?${roomQ}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
        body,
      });
      return { status: res.status, json: JSON.parse(res.body.toString('utf8')) };
    };

    // Upload the real engine bundle and start it in the host.
    const put = await post('/api/node-module', {
      moduleId: 'sp.torrent.local',
      entry: 'engine.js',
      mount: '/torrent',
      files: { 'engine.js': Buffer.from(engineCode, 'utf8').toString('base64') },
    });
    assert.equal(put.status, 200, `node-module: ${JSON.stringify(put.json)}`);
    assert.deepEqual(put.json, { ok: true, moduleId: 'sp.torrent.local' });

    const start = await post('/api/node-engine-start', { moduleId: 'sp.torrent.local' });
    assert.equal(start.status, 200, `node-engine-start: ${JSON.stringify(start.json)}`);
    assert.deepEqual(start.json, { ok: true, moduleId: 'sp.torrent.local' });

    // /torrent/echo
    const echo = await httpRequest(`${base}/torrent/echo?${roomQ}`);
    assert.equal(echo.status, 200);
    assert.match(echo.body.toString('utf8'), /sergPlayer-local\/1\./);

    // /torrent/info — engine diagnostics (Node version of the host runtime).
    const info = await httpRequest(`${base}/torrent/info?${roomQ}`);
    assert.equal(info.status, 200);
    const infoJson = JSON.parse(info.body.toString('utf8'));
    assert.equal(infoJson.name, 'sergPlayer-local');
    assert.match(String(infoJson.node), /v\d+\./);
    assert.ok(Array.isArray(infoJson.torrents), 'info lists active torrents');

    // /torrent/stream?m3u&link=<magnet> → M3U containing the file name.
    const m3uUrl = `${base}/torrent/stream?m3u&link=${encodeURIComponent(seedHandle.magnet)}&${roomQ}`;
    const playlist = await httpRequest(m3uUrl);
    assert.equal(playlist.status, 200);
    const m3uText = playlist.body.toString('utf8');
    assert.match(m3uText, /#EXTM3U/);
    assert.ok(m3uText.includes(fileName), 'M3U lists the seeded file name');

    // Extract the play URL from the M3U (first non-comment line).
    const playUrl = m3uText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));
    assert.ok(playUrl && playUrl.includes('/torrent/stream/'), 'M3U contains a /torrent/stream/ play URL');

    // HEAD → 200 + Content-Length, zero body (never starts a download stream).
    const head = await httpRequest(playUrl, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers['accept-ranges'], 'bytes');
    assert.equal(head.headers['content-length'], String(source.length));
    assert.equal(head.body.length, 0);

    // 1-byte probe at offset 0 (bytes=0-0) → 206, 1 exact byte (no full-file FileStream bug).
    const probe0 = await httpRequest(playUrl, { headers: { Range: 'bytes=0-0' } });
    assert.equal(probe0.status, 206);
    assert.equal(probe0.headers['content-range'], `bytes 0-0/${source.length}`);
    assert.equal(probe0.body.length, 1);
    assert.equal(probe0.body[0], source[0]);

    // Range request → 206 with exact bytes.
    const rangeStart = 1000;
    const rangeEnd = 1999;
    const ranged = await httpRequest(playUrl, { headers: { Range: `bytes=${rangeStart}-${rangeEnd}` } });
    assert.equal(ranged.status, 206);
    assert.equal(ranged.headers['accept-ranges'], 'bytes');
    assert.equal(ranged.headers['content-length'], String(rangeEnd - rangeStart + 1));
    assert.equal(ranged.headers['content-range'], `bytes ${rangeStart}-${rangeEnd}/${source.length}`);
    assert.equal(ranged.body.length, rangeEnd - rangeStart + 1);
    assert.ok(ranged.body.equals(source.subarray(rangeStart, rangeEnd + 1)), 'Range bytes match the source');

    // Full download → 200, hash matches the source file.
    const full = await httpRequest(playUrl);
    assert.equal(full.status, 200);
    assert.equal(full.body.length, source.length);
    assert.equal(sha256(full.body), sourceHash, 'full download hash matches the source file');

    // &stat → peers and file length.
    const statUrl = playUrl.replace(/([?&])play(?=&|$)/, '$1stat');
    const stat = await httpRequest(statUrl);
    assert.equal(stat.status, 200);
    const statJson = JSON.parse(stat.body.toString('utf8'));
    assert.equal(statJson.hash, infoHash);
    assert.ok(statJson.active_peers >= 1, `active_peers >= 1 (got ${statJson.active_peers})`);
    assert.ok(Array.isArray(statJson.file_stats) && statJson.file_stats.length >= 1);
    assert.equal(statJson.file_stats[0].Length, source.length);

    // POST /torrent/cache → Filled > 0.
    const cache = await httpRequest(`${base}/torrent/cache?${roomQ}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get', hash: infoHash }),
    });
    assert.equal(cache.status, 200);
    const cacheJson = JSON.parse(cache.body.toString('utf8'));
    assert.ok(cacheJson.Capacity > 0, 'Capacity > 0');
    assert.ok(cacheJson.Filled > 0, `Filled > 0 (got ${cacheJson.Filled})`);

    // Metadata timeout path: a bogus magnet with metaTimeout=3000 must fail
    // fast with a 502 and an explanatory error (not hang for minutes).
    const bogusMagnet = 'magnet:?xt=urn:btih:' + '0'.repeat(40);
    const bogusStart = Date.now();
    const bogus = await httpRequest(
      `${base}/torrent/stream?m3u&link=${encodeURIComponent(bogusMagnet)}&metaTimeout=3000&${roomQ}`,
    );
    assert.equal(bogus.status, 502, 'bogus magnet → 502');
    assert.match(bogus.body.toString('utf8'), /данные торрента|метаданные/);
    assert.ok(Date.now() - bogusStart < 20000, 'metaTimeout respected (fast fail)');

    // Stop the engine: the mount goes back to the service 404.
    const stop = await post('/api/node-engine-stop', { moduleId: 'sp.torrent.local' });
    assert.equal(stop.status, 200);
    assert.deepEqual(stop.json, { ok: true, stopped: true });
    const after = await httpRequest(`${base}/torrent/echo?${roomQ}`);
    assert.equal(after.status, 404);
  } finally {
    if (serviceStarted) {
      await new Promise((resolve) => service.stopServer(() => resolve()));
    }
    if (seedHandle) {
      await new Promise((resolve) => seedHandle.client.destroy(resolve));
    }
    if (trackerHandle) {
      await new Promise((resolve) => trackerHandle.tracker.close(resolve));
    }
    try {
      rmSync(workDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});
