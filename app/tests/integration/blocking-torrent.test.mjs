/**
 * Blocking stand — real torrent engine under UDP-drop / dead-tracker emulation.
 * node --test, real webtorrent + bittorrent-tracker in-process (pattern from
 * torrent-node.test.mjs). The local tracker is HTTP-only; a dead UDP announce is
 * injected to emulate ISP UDP blocking. Verifies HTTP-tracker resilience and
 * tracker dependence when UDP/DHT cannot bootstrap.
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
const requireApp = createRequire(join(ROOT, 'app', 'package.json'));
const service = requireApp(join(ROOT, 'service', 'phone-service.js'));
const WebTorrent = requireApp('webtorrent');
const Tracker = requireApp('bittorrent-tracker');
const ENGINE_PATH = join(ROOT, 'modules', 'torrent-local', 'engine.js');
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

function httpRequest(url, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const p = new URL(url);
    const req = http.request({ hostname: p.hostname, port: p.port, path: p.pathname + p.search, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('request timeout')));
    if (body) req.write(body);
    req.end();
  });
}
const startTracker = () => new Promise((res, rej) => {
  const t = new Tracker.Server({ http: true, udp: false, ws: false, stats: false });
  t.on('error', rej);
  t.listen(0, '127.0.0.1', () => res({ tracker: t, announce: `http://127.0.0.1:${t.http.address().port}/announce` }));
});
const seedFile = (buffer, name, announce) => new Promise((res, rej) => {
  const c = new WebTorrent({ dht: false, lsd: false });
  c.on('error', rej);
  c.seed(buffer, { name, announce: [announce], comment: 'blocking stand' }, (t) => res({ client: c, torrent: t, magnet: t.magnetURI }));
});
const startService = () => new Promise((res, rej) => service.startServer((e) => (e ? rej(e) : res()), 0));

async function loadEngine(base, roomQ) {
  const code = readFileSync(ENGINE_PATH, 'utf8');
  const post = async (path, payload) => {
    const body = JSON.stringify(payload);
    const r = await httpRequest(`${base}${path}?${roomQ}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, body });
    return { status: r.status, json: JSON.parse(r.body.toString('utf8')) };
  };
  const put = await post('/api/node-module', { moduleId: 'sp.torrent.local', entry: 'engine.js', mount: '/torrent', files: { 'engine.js': Buffer.from(code, 'utf8').toString('base64') } });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  const start = await post('/api/node-engine-start', { moduleId: 'sp.torrent.local' });
  assert.equal(start.status, 200, JSON.stringify(start.json));
  return post;
}

test('UDP-drop: dead UDP tracker + working HTTP tracker → engine still streams', { timeout: 120000 }, async () => {
  assert.ok(existsSync(ENGINE_PATH), 'engine bundle missing (run node modules/build.mjs sp.torrent.local)');
  const work = mkdtempSync(join(tmpdir(), 'sp-block-torrent-'));
  const source = randomBytes(1024 * 1024);
  const name = 'udpdrop.bin';
  writeFileSync(join(work, name), source);
  let th = null, seed = null, started = false;
  try {
    th = await startTracker();
    seed = await seedFile(source, name, th.announce);
    await startService(); started = true;
    const port = service.getPort(); const room = service.getToken();
    const base = `http://127.0.0.1:${port}`; const roomQ = `room=${encodeURIComponent(room)}`;
    const post = await loadEngine(base, roomQ);
    // inject a DEAD UDP announce (blackhole port) to emulate ISP UDP blocking
    const magnet = seed.magnet + '&tr=' + encodeURIComponent('udp://127.0.0.1:1/announce');
    const m3u = await httpRequest(`${base}/torrent/stream?m3u&link=${encodeURIComponent(magnet)}&${roomQ}`);
    assert.equal(m3u.status, 200);
    const playUrl = m3u.body.toString('utf8').split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
    assert.ok(playUrl && playUrl.includes('/torrent/stream/'));
    const full = await httpRequest(playUrl);
    assert.equal(full.status, 200);
    assert.equal(sha256(full.body), sha256(source), 'bytes match despite dead UDP tracker');
    await post('/api/node-engine-stop', { moduleId: 'sp.torrent.local' });
  } finally {
    if (started) await new Promise((r) => service.stopServer(() => r()));
    if (seed) await new Promise((r) => seed.client.destroy(r));
    if (th) await new Promise((r) => th.tracker.close(r));
    try { rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test('no working tracker (UDP blackhole only) + metaTimeout → fast fail, no UDP/DHT rescue', { timeout: 60000 }, async () => {
  let started = false;
  try {
    await startService(); started = true;
    const port = service.getPort(); const room = service.getToken();
    const base = `http://127.0.0.1:${port}`; const roomQ = `room=${encodeURIComponent(room)}`;
    await loadEngine(base, roomQ);
    // bogus infohash + only a dead UDP tracker; DHT cannot bootstrap in-process
    const magnet = 'magnet:?xt=urn:btih:' + '0'.repeat(40) + '&tr=' + encodeURIComponent('udp://127.0.0.1:1/announce');
    const t0 = Date.now();
    const r = await httpRequest(`${base}/torrent/stream?m3u&link=${encodeURIComponent(magnet)}&metaTimeout=3000&${roomQ}`);
    assert.equal(r.status, 502);
    assert.match(r.body.toString('utf8'), /данные торрента|метаданные/);
    assert.ok(Date.now() - t0 < 20000, 'metaTimeout respected');
  } finally {
    if (started) await new Promise((r) => service.stopServer(() => r()));
  }
});

test('MSE/PE: encrypted seed + engine negotiate RC4 and still stream', { timeout: 120000 }, async () => {
  assert.ok(existsSync(ENGINE_PATH), 'engine bundle missing (run node modules/build.mjs sp.torrent.local)');
  // Enable PE on the seeding client's wires (global flag in this webtorrent instance).
  requireApp('webtorrent/lib/peer').enableSecure();
  const work = mkdtempSync(join(tmpdir(), 'sp-mse-'));
  const source = randomBytes(1024 * 1024);
  const name = 'mse.bin';
  writeFileSync(join(work, name), source);
  let th = null, seed = null, started = false;
  try {
    th = await startTracker();
    seed = await seedFile(source, name, th.announce);
    await startService(); started = true;
    const port = service.getPort(); const room = service.getToken();
    const base = `http://127.0.0.1:${port}`; const roomQ = `room=${encodeURIComponent(room)}`;
    const post = await loadEngine(base, roomQ);
    const mse = await httpRequest(`${base}/torrent/mse?on=1&${roomQ}`, { method: 'POST' });
    assert.equal(mse.status, 200);
    assert.equal(JSON.parse(mse.body.toString('utf8')).mse, true);
    const info = await httpRequest(`${base}/torrent/info?${roomQ}`);
    assert.equal(JSON.parse(info.body.toString('utf8')).mse, true);
    const m3u = await httpRequest(`${base}/torrent/stream?m3u&link=${encodeURIComponent(seed.magnet)}&${roomQ}`);
    assert.equal(m3u.status, 200);
    const playUrl = m3u.body.toString('utf8').split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
    assert.ok(playUrl && playUrl.includes('/torrent/stream/'));
    const full = await httpRequest(playUrl);
    assert.equal(full.status, 200);
    assert.equal(sha256(full.body), sha256(source), 'bytes match over MSE/RC4');
    // Real proof: a peer connection actually negotiated RC4 (not just the flag).
    const info2 = JSON.parse((await httpRequest(`${base}/torrent/info?${roomQ}`)).body.toString('utf8'));
    const wires = (info2.clientTorrents || []).flatMap((t) => t.wireList || []);
    assert.ok(wires.some((w) => w.enc === 'rc4'), 'a peer negotiated RC4, got: ' + JSON.stringify(wires.map((w) => w.enc)));
    await post('/api/node-engine-stop', { moduleId: 'sp.torrent.local' });
  } finally {
    if (started) await new Promise((r) => service.stopServer(() => r()));
    if (seed) await new Promise((r) => seed.client.destroy(r));
    if (th) await new Promise((r) => th.tracker.close(r));
    try { rmSync(work, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});