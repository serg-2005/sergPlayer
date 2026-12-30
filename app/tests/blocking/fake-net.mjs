/**
 * Blocking-emulation helpers for the network stand (node --test).
 *
 * Faithful emulation patches the NETWORK BOUNDARY (dns.lookup / net.connect),
 * not http.request — patching http.request would bypass the service's own
 * reachableLookup / TCP-probe / insecure-retry / redirect logic, which is
 * exactly what we want to exercise. Patterns reused from
 * app/tests/unit/phone-service.test.ts (FakeSocket.fireTimeout) and
 * phone-service-endpoints.test.ts (local evil upstream).
 */
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import http from 'node:http';

const require_ = createRequire(import.meta.url);
const dns = require_('node:dns');
const net = require_('node:net');

/** Override dns.lookup per-host. map[hostname] =
 *  'nx' (ENOTFOUND) | 'hang' (never answers) | [{address,family}] | '1.2.3.4'.
 *  Unlisted hosts fall through to the real lookup. Returns a restore fn. */
export function patchDns(map) {
  const original = dns.lookup;
  dns.lookup = function (hostname, options, callback) {
    if (typeof options === 'function') { callback = options; options = {}; }
    const rule = map[hostname];
    if (rule === undefined) return original.call(dns, hostname, options, callback);
    if (rule === 'hang') return; // dead resolver: only the internal budget timer settles
    if (rule === 'nx') {
      const err = new Error('queryA ENOTFOUND ' + hostname);
      err.code = 'ENOTFOUND';
      return callback(err);
    }
    const list = Array.isArray(rule)
      ? rule
      : [{ address: rule, family: net.isIP(rule) || 4 }];
    if (options && options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  };
  return () => { dns.lookup = original; };
}

/** Minimal stand-in for the socket net.connect returns (manual timeout fire). */
export class FakeSocket extends EventEmitter {
  constructor(host) { super(); this.host = host; this.timeoutMs = null; this.destroyed = false; this._t = null; }
  setTimeout(ms, handler) { this.timeoutMs = ms; this._t = handler; return this; }
  fireTimeout() { if (this._t) this._t(); }
  destroy() { this.destroyed = true; }
  ref() { return this; }
  unref() { return this; }
}

/** Override net.connect (the TCP-probe path) per-host. map[host] =
 *  'live' (emit connect) | 'refused' (ECONNREFUSED) | 'reset' (ECONNRESET) |
 *  'hang' (FakeSocket, fire manually). Unlisted hosts use real net.connect.
 *  Returns { restore, sockets }. */
export function patchNetConnect(map) {
  const original = net.connect;
  const sockets = [];
  net.connect = function (options) {
    const host = options && options.host;
    const rule = map[host];
    if (rule === undefined) return original.apply(net, arguments);
    const socket = new FakeSocket(host);
    sockets.push(socket);
    if (rule === 'live') setImmediate(() => socket.emit('connect'));
    else if (rule === 'refused') setImmediate(() => socket.emit('error', Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })));
    else if (rule === 'reset') setImmediate(() => socket.emit('error', Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })));
    // 'hang': stays silent until socket.fireTimeout()
    return socket;
  };
  return { restore: () => { net.connect = original; }, sockets };
}

/** Local "evil" upstream on 127.0.0.1:0. mode:
 *  'alive' (200 body) | 'rst' (destroy socket on request) |
 *  'blackhole' (accept, never respond) | 'redirect' (302 → location).
 *  Returns { port, close, hits }. */
export function evilHttpServer(mode, { body = 'OK', location = 'http://evil.test/' } = {}) {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    if (mode === 'rst') { req.socket.destroy(); return; }
    if (mode === 'blackhole') { return; } // never respond → caller idle-timeout
    if (mode === 'redirect') { res.writeHead(302, { Location: location }); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(body);
  });
  // For 'rst' at connect time (before any request byte), destroy on connection.
  if (mode === 'rst') server.on('connection', (sock) => sock.destroy());
  server.listen(0, '127.0.0.1');
  return {
    server,
    get port() { return server.address().port; },
    hits,
    close: () => new Promise((r) => server.close(r)),
  };
}

/** Promise wrapper for a raw HTTP request against the local service. */
export function rawRequest(port, path, { method = 'GET', headers = {}, body = null, timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.setTimeout(timeout, () => req.destroy(new Error('client request timeout')));
    if (body) req.write(body);
    req.end();
  });
}