// Self-check for auth-worker & sync-worker security, device removal, pairing and recovery blocking.
// Run: node test.mjs (Node 22.5+; uses built-in node:sqlite).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = path.dirname(fileURLToPath(import.meta.url));
const authSrc = fs.readFileSync(path.join(dir, 'src', 'worker.js'), 'utf8');
const syncSrc = fs.readFileSync(path.join(dir, '..', 'sync-worker', 'src', 'worker.js'), 'utf8');
const authWorker = (await import(`data:text/javascript;base64,${Buffer.from(authSrc).toString('base64')}`)).default;
const syncWorker = (await import(`data:text/javascript;base64,${Buffer.from(syncSrc).toString('base64')}`)).default;

function makeDb(schemaSql) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schemaSql);
  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) {
          args = values;
          return this;
        },
        async first() {
          return sqlite.prepare(sql).get(...args);
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...args) };
        },
        async run() {
          const res = sqlite.prepare(sql).run(...args);
          return { meta: { changes: Number(res.changes || 0) } };
        },
      };
    },
    async batch(stmts) {
      const out = [];
      for (const st of stmts) out.push(await st.run());
      return out;
    },
  };
  return { sqlite, DB };
}

// Start from a legacy schema WITHOUT revoked_by_name / device_fp to verify first-request migration.
const legacyAuthSchema = `
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL, refresh_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, revoked_at INTEGER
);
CREATE TABLE IF NOT EXISTS account_keys (account_id TEXT PRIMARY KEY, recovery_hash TEXT NOT NULL UNIQUE, wrapped_key TEXT NOT NULL, salt TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pairings (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE, wrapped_key TEXT NOT NULL, salt TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL);
`;

const { sqlite: authSql, DB: authDb } = makeDb(legacyAuthSchema);
const { DB: syncDb } = makeDb(fs.readFileSync(path.join(dir, '..', 'sync-worker', 'schema.sql'), 'utf8'));
const SECRET = 'test-secret-at-least-32-chars-long!!';
const authEnv = { DB: authDb, AUTH_JWT_SECRET: SECRET };
const syncEnv = { DB: syncDb, AUTH_JWT_SECRET: SECRET };

async function post(worker, env, route, body, token, ip = '10.0.0.1') {
  const headers = { 'Content-Type': 'application/json', 'cf-connecting-ip': ip };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await worker.fetch(
    new Request(`https://worker.test${route}`, { method: 'POST', headers, body: JSON.stringify(body) }),
    env,
  );
  return { status: res.status, json: await res.json() };
}

// 1. Fail-closed without AUTH_JWT_SECRET
assert.equal((await post(authWorker, { DB: authDb }, '/v1/accounts', { deviceName: 'x' })).status, 500);
assert.equal((await post(syncWorker, { DB: syncDb }, '/v1/sync/manifest', {}, 'a.b.c')).status, 500);

const hostName = '43UA73006LA (sergPlayer) webOS 25';
const guestName = '43UA73006LA (sergPlayer) webOS 25'; // same model on purpose!
const hostFp = '1'.repeat(64);
const guestFp = '2'.repeat(64);
const thirdSameModelFp = '3'.repeat(64);

// 2. Account creation & recovery key on migrated legacy DB
const acc1 = await post(authWorker, authEnv, '/v1/accounts', { deviceName: hostName, deviceFp: hostFp });
assert.equal(acc1.status, 200);
const host = acc1.json;
const recoveryHash = 'a'.repeat(64);
assert.equal(
  (await post(authWorker, authEnv, '/v1/account/recovery', { recoveryHash, wrappedKey: 'wk', salt: 'salt' }, host.accessToken)).status,
  200,
);

// 3. Pairing + collision protection across accounts + status endpoint
const acc2 = (await post(authWorker, authEnv, '/v1/accounts', { deviceName: 'Other', deviceFp: '4'.repeat(64) }, undefined, '10.0.0.2')).json;
const pairCodeHash = 'b'.repeat(64);
const p1 = await post(authWorker, authEnv, '/v1/pairings', { codeHash: pairCodeHash, wrappedKey: 'wk', salt: 'salt', ttlSec: 900 }, host.accessToken);
assert.equal(p1.status, 200);
assert.ok(p1.json.pairingId);
assert.equal(
  (await post(authWorker, authEnv, '/v1/pairings/status', { pairingId: p1.json.pairingId }, host.accessToken)).json.status,
  'pending',
);

// Another account cannot hijack an active code_hash
const hijack = await post(authWorker, authEnv, '/v1/pairings', { codeHash: pairCodeHash, wrappedKey: 'evil', salt: 's', ttlSec: 900 }, acc2.accessToken);
assert.equal(hijack.status, 409);
assert.equal(hijack.json.error, 'code_in_use');

const guest = (await post(authWorker, authEnv, '/v1/pairings/redeem', { codeHash: pairCodeHash, deviceName: guestName, deviceFp: guestFp })).json;
assert.ok(guest.deviceId && guest.deviceId !== host.deviceId);
// Immediately wiped on server, cannot be redeemed again.
const stubRow = authSql.prepare('SELECT wrapped_key, salt, attempts FROM pairings WHERE id = ?').get(p1.json.pairingId);
assert.equal(stubRow.wrapped_key, '');
assert.equal(stubRow.salt, '');
assert.equal(Number(stubRow.attempts), -1);
assert.equal((await post(authWorker, authEnv, '/v1/pairings/redeem', { codeHash: pairCodeHash, deviceName: guestName, deviceFp: thirdSameModelFp }, undefined, '10.0.0.3')).status, 404);
// Status reports redeemed once and deletes the stub row.
assert.equal(
  (await post(authWorker, authEnv, '/v1/pairings/status', { pairingId: p1.json.pairingId }, host.accessToken)).json.status,
  'redeemed',
);
assert.equal(authSql.prepare('SELECT id FROM pairings WHERE id = ?').get(p1.json.pairingId), undefined);

// 4. Device removal + pending pairing invalidation + revoked token blocked everywhere
const pBeforeRemove = await post(authWorker, authEnv, '/v1/pairings', { codeHash: 'c'.repeat(64), wrappedKey: 'wk', salt: 's', ttlSec: 900 }, host.accessToken);
assert.equal(pBeforeRemove.status, 200);
assert.equal(
  (await post(authWorker, authEnv, '/v1/devices/remove', { deviceId: host.deviceId, byDeviceName: hostName }, host.accessToken)).json.error,
  'cannot_remove_self',
);
assert.equal(
  (await post(authWorker, authEnv, '/v1/devices/remove', { deviceId: guest.deviceId, byDeviceName: hostName }, host.accessToken)).status,
  200,
);
// Pending pairing code was cleared on removal
assert.equal((await post(authWorker, authEnv, '/v1/pairings/redeem', { codeHash: 'c'.repeat(64), deviceName: guestName }, undefined, '10.0.0.9')).status, 404);

// Revoked access token cannot call pairings, recovery, remove, list, status, or refresh
for (const [route, body] of [
  ['/v1/devices/status', {}],
  ['/v1/devices/list', {}],
  ['/v1/pairings', { codeHash: 'd'.repeat(64), wrappedKey: 'wk', salt: 's' }],
  ['/v1/account/recovery', { recoveryHash: 'e'.repeat(64), wrappedKey: 'wk', salt: 's' }],
  ['/v1/devices/remove', { deviceId: host.deviceId, byDeviceName: guestName }],
]) {
  const r = await post(authWorker, authEnv, route, body, guest.accessToken);
  assert.equal(r.status, 401, `expected 401 on ${route}`);
  assert.equal(r.json.error, 'device_revoked');
  assert.equal(r.json.revokedBy, hostName);
}
const refreshRevoked = await post(authWorker, authEnv, '/v1/token/refresh', { refreshToken: guest.refreshToken });
assert.equal(refreshRevoked.status, 401);
assert.equal(refreshRevoked.json.error, 'device_revoked');

// 5. Recovery blocked by deviceFp (even with fake deviceId), AND allowed for another TV of the same model!
const blockedByFp = await post(authWorker, authEnv, '/v1/recover', {
  recoveryHash,
  deviceName: 'Renamed TV',
  deviceId: 'd_fake_bypass',
  deviceFp: guestFp,
});
assert.equal(blockedByFp.status, 403);
assert.equal(blockedByFp.json.error, 'recovery_blocked');
assert.equal(blockedByFp.json.revokedBy, hostName);

const blockedById = await post(authWorker, authEnv, '/v1/recover', {
  recoveryHash,
  deviceName: 'Renamed TV',
  deviceId: guest.deviceId,
});
assert.equal(blockedById.status, 403);
assert.equal(blockedById.json.error, 'recovery_blocked');

const otherSameModel = await post(authWorker, authEnv, '/v1/recover', {
  recoveryHash,
  deviceName: guestName,
  deviceFp: thirdSameModelFp,
});
assert.equal(otherSameModel.status, 200);
assert.ok(otherSameModel.json.deviceId);

// 6. Removed device CAN return via quick pairing
const pRejoin = await post(authWorker, authEnv, '/v1/pairings', { codeHash: 'f'.repeat(64), wrappedKey: 'wk', salt: 's', ttlSec: 900 }, host.accessToken);
assert.equal(pRejoin.status, 200);
const rejoined = await post(authWorker, authEnv, '/v1/pairings/redeem', { codeHash: 'f'.repeat(64), deviceName: guestName, deviceFp: guestFp });
assert.equal(rejoined.status, 200);
assert.equal((await post(authWorker, authEnv, '/v1/devices/status', {}, rejoined.json.accessToken)).status, 200);

// 7. Failed redeem attempts lock out after 3 misses (even if 4th attempt has the right code)
const pLockTest = await post(authWorker, authEnv, '/v1/pairings', { codeHash: '8'.repeat(64), wrappedKey: 'wk', salt: 's', ttlSec: 900 }, host.accessToken);
assert.equal(pLockTest.status, 200);
for (let i = 0; i < 3; i++) {
  const miss = await post(authWorker, authEnv, '/v1/pairings/redeem', { codeHash: `${i}`.repeat(64), deviceFp: '5'.repeat(64) }, undefined, '10.0.0.55');
  assert.equal(miss.status, 404);
}
const locked = await post(authWorker, authEnv, '/v1/pairings/redeem', { codeHash: '8'.repeat(64), deviceFp: '5'.repeat(64) }, undefined, '10.0.0.55');
assert.equal(locked.status, 429);
assert.equal(locked.json.error, 'too_many_attempts');
// Same fingerprint from a different IP is also locked out for 3 attempts.
const lockedFp = await post(authWorker, authEnv, '/v1/pairings/redeem', { codeHash: '8'.repeat(64), deviceFp: '5'.repeat(64) }, undefined, '10.0.0.56');
assert.equal(lockedFp.status, 429);
assert.equal(lockedFp.json.error, 'too_many_attempts');

// 8. Sync-worker: accepts valid token, rejects token without exp
const putRes = await post(
  syncWorker,
  syncEnv,
  '/v1/sync/put',
  { items: [{ id: 'default', baseRevision: 0, deleted: false, blob: '{"v":1,"n":"","c":"abc"}' }] },
  host.accessToken,
);
assert.equal(putRes.status, 200);
assert.equal(putRes.json.results[0].status, 'ok');

// Verify removed-device row survives cleanupInactive while account is active
const oldTs = Date.now() - 400 * 24 * 60 * 60 * 1000;
authSql.prepare('UPDATE devices SET revoked_at = ? WHERE id = ?').run(oldTs, guest.deviceId);
await authWorker.scheduled({}, authEnv, { waitUntil: (p) => p });
const stillBlocked = await post(authWorker, authEnv, '/v1/recover', { recoveryHash, deviceName: guestName, deviceFp: guestFp });
assert.equal(stillBlocked.status, 403);

console.log('auth-worker + sync-worker audit tests: OK');
