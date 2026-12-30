/**
 * Blocking stand — real phone-service local proxy under emulated blocking.
 * node --test (real sockets/timers). Patches the NETWORK BOUNDARY
 * (dns.lookup / net.connect), never http.request, so the service's own
 * reachableLookup / TCP-probe / insecure-retry / redirect logic is exercised.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { patchDns, patchNetConnect, FakeSocket, evilHttpServer, rawRequest } from '../blocking/fake-net.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const requireApp = createRequire(join(ROOT, 'app', 'package.json'));
const service = requireApp(join(ROOT, 'service', 'phone-service.js'));

let port = 0;
let token = '';
const api = (url) => `/api/fetch?url=${encodeURIComponent(url)}&room=${encodeURIComponent(token)}`;

before(async () => {
  await new Promise((res, rej) => service.startServer((e) => (e ? rej(e) : res()), 0));
  port = service.getPort();
  token = service.getToken();
});
after(async () => {
  await new Promise((res) => service.stopServer(() => res()));
});

test('DNS NXDOMAIN → /api/fetch 502 with getaddrinfo ENOTFOUND (no DoH fallback)', async () => {
  service.setProxyHosts(['nx.block.test']);
  const restore = patchDns({ 'nx.block.test': 'nx' });
  try {
    const r = await rawRequest(port, api('http://nx.block.test/'));
    assert.equal(r.status, 502);
    assert.match(r.body, /ENOTFOUND|Ошибка прокси/);
  } finally { restore(); }
});

test('dead resolver → reachableLookup settles on its own budget, not forever', async () => {
  const restore = patchDns({ 'hang.block.test': 'hang' });
  try {
    const t0 = Date.now();
    const err = await new Promise((res) => service.reachableLookup(80, 40)('hang.block.test', {}, (e) => res(e)));
    assert.ok(err instanceof Error);
    assert.match(err.message, /вовремя/);
    assert.ok(Date.now() - t0 < 2000);
  } finally { restore(); }
});

test('IP RST (upstream destroys socket) → /api/fetch 502', async () => {
  const evil = evilHttpServer('rst');
  await new Promise((r) => evil.server.once('listening', r));
  service.setProxyHosts(['127.0.0.1']);
  try {
    const r = await rawRequest(port, api(`http://127.0.0.1:${evil.port}/`));
    assert.equal(r.status, 502);
  } finally { await evil.close(); }
});

test('redirect to a non-whitelisted host is rejected', async () => {
  const evil = evilHttpServer('redirect', { location: 'http://evil.block.test/' });
  await new Promise((r) => evil.server.once('listening', r));
  service.setProxyHosts(['127.0.0.1']); // evil.block.test NOT allowed
  try {
    const r = await rawRequest(port, api(`http://127.0.0.1:${evil.port}/`));
    assert.ok(r.status >= 400, `expected rejection, got ${r.status}`);
  } finally { await evil.close(); }
});

test('alive upstream → /api/fetch 200 passthrough (control)', async () => {
  const evil = evilHttpServer('alive', { body: 'HELLO' });
  await new Promise((r) => evil.server.once('listening', r));
  service.setProxyHosts(['127.0.0.1']);
  try {
    const r = await rawRequest(port, api(`http://127.0.0.1:${evil.port}/`));
    assert.equal(r.status, 200);
    assert.match(r.body, /HELLO/);
  } finally { await evil.close(); }
});

test('insecure-retry gate: hasSensitiveRequestData detects secrets', () => {
  const f = service._test.hasSensitiveRequestData;
  assert.equal(f('https://h/', { Cookie: 'a=b' }, 'GET', null), true);
  assert.equal(f('https://h/', { Authorization: 'Bearer x' }, 'GET', null), true);
  assert.equal(f('https://user:pass@h/', {}, 'GET', null), true);
  assert.equal(f('https://h/?password=x', {}, 'GET', null), true);
  assert.equal(f('https://h/?access_token=x', {}, 'GET', null), true);
  assert.equal(f('https://h/', {}, 'POST', '{"password":"x"}'), true);
  assert.equal(f('https://h/?q=cat', {}, 'GET', null), false); // no secrets → insecure retry allowed
});

test('address probe: IPv4 first, dead address costs its 2 s probe (manual fire)', async () => {
  const restoreDns = patchDns({ 'order.block.test': [{ address: '2a06:98c1:3121::1', family: 6 }, { address: '188.114.96.3', family: 4 }] });
  const { restore: restoreNet, sockets } = patchNetConnect({ '188.114.96.3': 'live', '2a06:98c1:3121::1': 'hang' });
  try {
    const addr = await new Promise((res) => service.reachableLookup(8443, 15000)('order.block.test', {}, (_e, a) => res(String(a || ''))));
    assert.equal(addr, '188.114.96.3');
    assert.equal(sockets[0].host, '188.114.96.3'); // IPv4 probed first, dead IPv6 never waited
  } finally { restoreDns(); restoreNet(); }
});