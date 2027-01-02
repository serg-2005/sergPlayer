/**
 * sergplayer-auth — accounts, devices, pairing and recovery for sergPlayer cloud sync.
 * E2E: the client generates the master key; this worker only stores wrapped keys / hashes.
 * All endpoints are POST JSON so they can be relayed through the edge gateways.
 */
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-SP-Headers, X-SP-Gateway-Key',
  'Access-Control-Max-Age': '86400',
};
const ACCESS_TTL_SEC = 300;
const PAIR_TTL_MS = 15 * 60 * 1000;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const HEX64_RE = /^[0-9a-f]{64}$/i;

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function b64url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/[/]/g, '_').replace(/=+$/, '');
}

function b64urlOfText(text) {
  const bytes = new TextEncoder().encode(text);
  return b64url(bytes);
}

function randomHex(bytes = 16) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  let out = '';
  for (let i = 0; i < b.length; i++) out += b[i].toString(16).padStart(2, '0');
  return out;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function signJwt(payload, secret) {
  const header = b64urlOfText(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64urlOfText(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(data));
  return `${data}.${b64url(new Uint8Array(sig))}`;
}

async function verifyJwt(token, secret) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const data = `${parts[0]}.${parts[1]}`;
    const sigBytes = Uint8Array.from(atob(parts[2].replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((parts[2].length + 3) % 4)), (c) =>
      c.charCodeAt(0),
    );
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), sigBytes, new TextEncoder().encode(data));
    if (!ok) return null;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!payload || typeof payload.sub !== 'string' || typeof payload.dev !== 'string') return null;
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function secretOf(env) {
  const secret = env && typeof env.AUTH_JWT_SECRET === 'string' ? env.AUTH_JWT_SECRET.trim() : '';
  if (secret.length < 16) throw new Error('AUTH_JWT_SECRET is not configured');
  return secret;
}

function bearerToken(request) {
  const h = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : '';
}

async function requireAuth(request, env) {
  const payload = await verifyJwt(bearerToken(request), secretOf(env));
  if (!payload) return null;
  return { accountId: payload.sub, deviceId: payload.dev };
}

async function requireActiveDevice(request, env) {
  const auth = await requireAuth(request, env);
  if (!auth) return { error: json(401, { ok: false, error: 'unauthorized' }) };
  const own = await env.DB.prepare('SELECT id, account_id, revoked_at, revoked_by_name, device_fp FROM devices WHERE id = ? AND account_id = ?')
    .bind(auth.deviceId, auth.accountId)
    .first();
  if (!own || own.revoked_at) {
    return {
      error: json(401, {
        ok: false,
        error: 'device_revoked',
        revokedBy: String(own && own.revoked_by_name ? own.revoked_by_name : ''),
      }),
    };
  }
  return { auth, device: own };
}

async function readJson(request) {
  try {
    const text = await request.text();
    if (text.length > 32_768) return null;
    if (!text) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return null;
  }
}

function nowMs() {
  return Date.now();
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function cleanDeviceFp(value) {
  const fp = String(value || '').trim().toLowerCase();
  return HEX64_RE.test(fp) ? fp : null;
}

/** Atomic fixed-window rate limiter stored in D1. Returns false when over limit. */
async function allowRate(db, key, limit, windowSec) {
  const win = Math.floor(nowSec() / windowSec) * windowSec;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits(key, window_start, count) VALUES(?, ?, 1)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN window_start = excluded.window_start THEN count + 1 ELSE 1 END,
         window_start = excluded.window_start
       RETURNING count`,
    )
    .bind(key, win)
    .first();
  return Number(row && row.count ? row.count : 1) <= limit;
}

async function rateCount(db, key, windowSec) {
  const win = Math.floor(nowSec() / windowSec) * windowSec;
  const row = await db.prepare('SELECT window_start, count FROM rate_limits WHERE key = ?').bind(key).first();
  if (!row || Number(row.window_start) !== win) return 0;
  return Number(row.count || 0);
}

function clientIp(request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

async function issueTokens(env, accountId, deviceId) {
  const iat = nowSec();
  const accessToken = await signJwt(
    { sub: accountId, dev: deviceId, iat, exp: iat + ACCESS_TTL_SEC, iss: 'sergplayer-auth' },
    secretOf(env),
  );
  const refreshToken = b64url(crypto.getRandomValues(new Uint8Array(32)));
  return { accessToken, refreshToken, accessExpiresAt: (iat + ACCESS_TTL_SEC) * 1000 };
}

async function touchDevice(env, auth, deviceFp = null, existingFp = null) {
  if (!auth || !auth.accountId || !auth.deviceId) return;
  if (deviceFp && !existingFp) {
    await env.DB.prepare(
      'UPDATE devices SET last_seen_at = ?, device_fp = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL',
    )
      .bind(nowMs(), deviceFp, auth.deviceId, auth.accountId)
      .run();
    return;
  }
  await env.DB.prepare(
    'UPDATE devices SET last_seen_at = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL',
  )
    .bind(nowMs(), auth.deviceId, auth.accountId)
    .run();
}

let deviceSchemaReady = false;

/** Migrates existing D1 databases once per isolate before any devices query runs. */
async function ensureDeviceSchema(env) {
  if (deviceSchemaReady) return;
  const migrations = [
    'ALTER TABLE devices ADD COLUMN revoked_by_name TEXT',
    'ALTER TABLE devices ADD COLUMN device_fp TEXT',
    'CREATE INDEX IF NOT EXISTS idx_devices_account_fp ON devices(account_id, device_fp)',
  ];
  for (const sql of migrations) {
    try {
      await env.DB.prepare(sql).run();
    } catch (error) {
      if (!/duplicate column/i.test(String(error && error.message ? error.message : error))) {
        throw error;
      }
    }
  }
  deviceSchemaReady = true;
}

/**
 * Compact server-side retention: tiny device rows only, expired pairings are pruned,
 * self-unlinked old rows are pruned, removed-device blocks stay while the account is alive,
 * and accounts whose newest device activity is older than one year are deleted.
 */
async function cleanupInactive(env) {
  await ensureDeviceSchema(env);
  const cutoff = nowMs() - YEAR_MS;
  const stale = await env.DB.prepare(
    `SELECT a.id FROM accounts a
     LEFT JOIN (SELECT account_id, MAX(last_seen_at) AS last_seen FROM devices GROUP BY account_id) d
       ON d.account_id = a.id
     WHERE COALESCE(d.last_seen, a.created_at) < ?
     LIMIT 500`,
  )
    .bind(cutoff)
    .all();
  const ids = (stale.results || []).map((r) => String(r.id || '')).filter(Boolean);
  if (ids.length) {
    const stmts = [];
    for (const id of ids) {
      stmts.push(env.DB.prepare('DELETE FROM pairings WHERE account_id = ?').bind(id));
      stmts.push(env.DB.prepare('DELETE FROM account_keys WHERE account_id = ?').bind(id));
      stmts.push(env.DB.prepare('DELETE FROM devices WHERE account_id = ?').bind(id));
      stmts.push(env.DB.prepare('DELETE FROM accounts WHERE id = ?').bind(id));
    }
    await env.DB.batch(stmts);
  }
  await env.DB.prepare('DELETE FROM pairings WHERE expires_at <= ?').bind(nowMs()).run();
  await env.DB.prepare('DELETE FROM devices WHERE revoked_at IS NOT NULL AND revoked_by_name IS NULL AND revoked_at < ?')
    .bind(cutoff)
    .run();
  await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?')
    .bind(Math.floor((nowMs() - 7 * 24 * 60 * 60 * 1000) / 1000))
    .run();
}

async function createDevice(env, accountId, deviceName, deviceFp = null) {
  const deviceId = `d_${randomHex(12)}`;
  const { accessToken, refreshToken, accessExpiresAt } = await issueTokens(env, accountId, deviceId);
  const refreshHash = await sha256Hex(refreshToken);
  const now = nowMs();
  await env.DB.prepare(
    'INSERT INTO devices(id, account_id, refresh_hash, name, created_at, last_seen_at, revoked_at, revoked_by_name, device_fp) VALUES(?, ?, ?, ?, ?, ?, NULL, NULL, ?)',
  )
    .bind(deviceId, accountId, refreshHash, String(deviceName || 'device').slice(0, 80), now, now, cleanDeviceFp(deviceFp))
    .run();
  return { deviceId, accessToken, refreshToken, accessExpiresAt };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/[/]+$/, '') || '/';
    if (path === '/health' || path === '/ping') {
      return json(200, { ok: true, worker: 'sergplayer-auth' });
    }
    if (request.method !== 'POST') {
      return json(405, { ok: false, error: 'method_not_allowed' });
    }
    const body = await readJson(request);
    if (body === null) return json(400, { ok: false, error: 'bad_json' });

    try {
      await ensureDeviceSchema(env);

      if (path === '/v1/accounts') {
        if (!(await allowRate(env.DB, `new:${clientIp(request)}`, 20, 3600))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        const accountId = `a_${randomHex(16)}`;
        await env.DB.prepare('INSERT INTO accounts(id, created_at) VALUES(?, ?)').bind(accountId, nowMs()).run();
        const device = await createDevice(env, accountId, body.deviceName, body.deviceFp);
        return json(200, { ok: true, accountId, ...device });
      }

      if (path === '/v1/account/recovery') {
        const res = await requireActiveDevice(request, env);
        if (res.error) return res.error;
        const { auth, device } = res;
        if (!(await allowRate(env.DB, `setrec:${auth.accountId}`, 30, 3600))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        await touchDevice(env, auth, cleanDeviceFp(body.deviceFp), device.device_fp);
        const recoveryHash = String(body.recoveryHash || '').trim();
        const wrappedKey = String(body.wrappedKey || '').trim();
        const salt = String(body.salt || '').trim();
        if (!HEX64_RE.test(recoveryHash) || !wrappedKey || wrappedKey.length > 4096 || !salt || salt.length > 256) {
          return json(400, { ok: false, error: 'bad_recovery_payload' });
        }
        await env.DB.prepare(
          `INSERT INTO account_keys(account_id, recovery_hash, wrapped_key, salt, updated_at) VALUES(?, ?, ?, ?, ?)
           ON CONFLICT(account_id) DO UPDATE SET recovery_hash = excluded.recovery_hash, wrapped_key = excluded.wrapped_key,
             salt = excluded.salt, updated_at = excluded.updated_at`,
        )
          .bind(auth.accountId, recoveryHash, wrappedKey, salt, nowMs())
          .run();
        return json(200, { ok: true });
      }

      if (path === '/v1/pairings') {
        const res = await requireActiveDevice(request, env);
        if (res.error) return res.error;
        const { auth, device } = res;
        if (
          !(await allowRate(env.DB, `pair:${auth.accountId}`, 30, 3600)) ||
          !(await allowRate(env.DB, `pairip:${clientIp(request)}`, 60, 3600))
        ) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        await touchDevice(env, auth, cleanDeviceFp(body.deviceFp), device.device_fp);
        const codeHash = String(body.codeHash || '').trim();
        const wrappedKey = String(body.wrappedKey || '').trim();
        const salt = String(body.salt || '').trim();
        if (!HEX64_RE.test(codeHash) || !wrappedKey || wrappedKey.length > 4096 || !salt || salt.length > 256) {
          return json(400, { ok: false, error: 'bad_pairing_payload' });
        }
        const now = nowMs();
        const ttlMs = Math.min(30 * 60 * 1000, Math.max(60 * 1000, Number(body.ttlSec || 900) * 1000));
        const expiresAt = now + (Number.isFinite(ttlMs) ? ttlMs : PAIR_TTL_MS);
        const collision = await env.DB.prepare('SELECT id, account_id, expires_at, attempts FROM pairings WHERE code_hash = ?')
          .bind(codeHash)
          .first();
        if (collision) {
          if (Number(collision.expires_at) > now && Number(collision.attempts) >= 0 && collision.account_id !== auth.accountId) {
            return json(409, { ok: false, error: 'code_in_use' });
          }
          await env.DB.prepare('DELETE FROM pairings WHERE id = ?').bind(collision.id).run();
        }
        // Only one active pairing code per account at a time.
        await env.DB.prepare('DELETE FROM pairings WHERE account_id = ?').bind(auth.accountId).run();
        const pairingId = `p_${randomHex(10)}`;
        await env.DB.prepare(
          'INSERT INTO pairings(id, account_id, code_hash, wrapped_key, salt, expires_at, attempts, created_at) VALUES(?, ?, ?, ?, ?, ?, 0, ?)',
        )
          .bind(pairingId, auth.accountId, codeHash, wrappedKey, salt, expiresAt, now)
          .run();
        return json(200, { ok: true, pairingId, expiresAt });
      }

      if (path === '/v1/pairings/status') {
        const res = await requireActiveDevice(request, env);
        if (res.error) return res.error;
        const { auth } = res;
        if (!(await allowRate(env.DB, `pairst:${auth.accountId}`, 360, 900))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        const pairingId = String(body.pairingId || '').trim();
        if (!pairingId) return json(400, { ok: false, error: 'bad_pairing' });
        const row = await env.DB.prepare('SELECT id, expires_at, attempts FROM pairings WHERE id = ? AND account_id = ?')
          .bind(pairingId, auth.accountId)
          .first();
        if (!row) return json(200, { ok: true, status: 'expired' });
        if (Number(row.attempts) < 0) {
          await env.DB.prepare('DELETE FROM pairings WHERE id = ? AND account_id = ?').bind(pairingId, auth.accountId).run();
          return json(200, { ok: true, status: 'redeemed' });
        }
        if (Number(row.expires_at) <= nowMs()) {
          await env.DB.prepare('DELETE FROM pairings WHERE id = ? AND account_id = ?').bind(pairingId, auth.accountId).run();
          return json(200, { ok: true, status: 'expired' });
        }
        return json(200, { ok: true, status: 'pending', expiresAt: Number(row.expires_at) });
      }

      if (path === '/v1/pairings/redeem') {
        const ip = clientIp(request);
        const fp = cleanDeviceFp(body.deviceFp);
        if (!(await allowRate(env.DB, `redeem:${ip}`, 20, 900))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        if (
          (await rateCount(env.DB, `redeem_fail:${ip}`, 900)) >= 3 ||
          (fp && (await rateCount(env.DB, `redeem_fail_fp:${fp}`, 900)) >= 3) ||
          (await rateCount(env.DB, 'redeem_fail_global', 60)) >= 20
        ) {
          return json(429, { ok: false, error: 'too_many_attempts' });
        }
        const codeHash = String(body.codeHash || '').trim();
        if (!HEX64_RE.test(codeHash)) return json(400, { ok: false, error: 'bad_code' });
        const row = await env.DB.prepare('SELECT * FROM pairings WHERE code_hash = ?').bind(codeHash).first();
        if (!row || Number(row.attempts) < 0) {
          await allowRate(env.DB, `redeem_fail:${ip}`, 3, 900);
          if (fp) await allowRate(env.DB, `redeem_fail_fp:${fp}`, 3, 900);
          await allowRate(env.DB, 'redeem_fail_global', 20, 60);
          return json(404, { ok: false, error: 'code_not_found' });
        }
        const now = nowMs();
        if (Number(row.expires_at) <= now) {
          await env.DB.prepare('DELETE FROM pairings WHERE id = ?').bind(row.id).run();
          return json(410, { ok: false, error: 'code_expired' });
        }
        if (Number(row.attempts) >= 3) {
          await env.DB.prepare('DELETE FROM pairings WHERE id = ?').bind(row.id).run();
          return json(429, { ok: false, error: 'too_many_attempts' });
        }
        // Mark redeemed atomically, wipe key material immediately, and expire stub in 30s if unpolled.
        const stubExp = Math.min(Number(row.expires_at), now + 30_000);
        const upd = await env.DB.prepare(
          `UPDATE pairings SET attempts = -1, code_hash = ?, wrapped_key = '', salt = '', expires_at = ?
           WHERE id = ? AND attempts >= 0 AND expires_at > ?`,
        )
          .bind(`used_${row.id}`, stubExp, row.id, now)
          .run();
        if (!upd.meta || Number(upd.meta.changes) === 0) return json(404, { ok: false, error: 'code_not_found' });
        const device = await createDevice(env, row.account_id, body.deviceName, body.deviceFp);
        return json(200, {
          ok: true,
          accountId: row.account_id,
          deviceId: device.deviceId,
          accessToken: device.accessToken,
          refreshToken: device.refreshToken,
          accessExpiresAt: device.accessExpiresAt,
          wrappedKey: row.wrapped_key,
          salt: row.salt,
        });
      }

      if (path === '/v1/recover') {
        if (!(await allowRate(env.DB, `recover:${clientIp(request)}`, 30, 3600))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        const recoveryHash = String(body.recoveryHash || '').trim();
        if (!HEX64_RE.test(recoveryHash)) return json(400, { ok: false, error: 'bad_recovery' });
        const row = await env.DB.prepare('SELECT * FROM account_keys WHERE recovery_hash = ?').bind(recoveryHash).first();
        if (!row) return json(404, { ok: false, error: 'recovery_not_found' });
        const deviceFp = cleanDeviceFp(body.deviceFp);
        const previousDeviceId = String(body.deviceId || '').trim();
        let blockedRow = null;
        if (deviceFp) {
          blockedRow = await env.DB.prepare(
            'SELECT revoked_at, revoked_by_name FROM devices WHERE account_id = ? AND device_fp = ? AND revoked_at IS NOT NULL AND revoked_by_name IS NOT NULL LIMIT 1',
          )
            .bind(row.account_id, deviceFp)
            .first();
        }
        if (!blockedRow && previousDeviceId) {
          blockedRow = await env.DB.prepare(
            'SELECT revoked_at, revoked_by_name FROM devices WHERE account_id = ? AND id = ? AND revoked_at IS NOT NULL AND revoked_by_name IS NOT NULL LIMIT 1',
          )
            .bind(row.account_id, previousDeviceId)
            .first();
        }
        if (blockedRow) {
          return json(403, {
            ok: false,
            error: 'recovery_blocked',
            revokedBy: String(blockedRow.revoked_by_name || ''),
          });
        }
        const device = await createDevice(env, row.account_id, body.deviceName, deviceFp);
        return json(200, {
          ok: true,
          accountId: row.account_id,
          deviceId: device.deviceId,
          accessToken: device.accessToken,
          refreshToken: device.refreshToken,
          accessExpiresAt: device.accessExpiresAt,
          wrappedKey: row.wrapped_key,
          salt: row.salt,
        });
      }

      if (path === '/v1/token/refresh') {
        if (!(await allowRate(env.DB, `refresh:${clientIp(request)}`, 120, 900))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        const refreshToken = String(body.refreshToken || '').trim();
        if (!refreshToken) return json(400, { ok: false, error: 'bad_refresh' });
        const refreshHash = await sha256Hex(refreshToken);
        const row = await env.DB.prepare('SELECT * FROM devices WHERE refresh_hash = ?')
          .bind(refreshHash)
          .first();
        if (!row) return json(401, { ok: false, error: 'invalid_refresh' });
        if (row.revoked_at) {
          return json(401, {
            ok: false,
            error: 'device_revoked',
            revokedBy: String(row.revoked_by_name || ''),
          });
        }
        const now = nowMs();
        if (Number(row.last_seen_at || 0) < now - YEAR_MS) {
          return json(401, { ok: false, error: 'invalid_refresh' });
        }
        const tokens = await issueTokens(env, row.account_id, row.id);
        const newHash = await sha256Hex(tokens.refreshToken);
        const fp = cleanDeviceFp(body.deviceFp);
        const upd =
          fp && !row.device_fp
            ? await env.DB.prepare(
                'UPDATE devices SET refresh_hash = ?, last_seen_at = ?, device_fp = ? WHERE id = ? AND revoked_at IS NULL',
              )
                .bind(newHash, now, fp, row.id)
                .run()
            : await env.DB.prepare(
                'UPDATE devices SET refresh_hash = ?, last_seen_at = ? WHERE id = ? AND revoked_at IS NULL',
              )
                .bind(newHash, now, row.id)
                .run();
        if (!upd.meta || Number(upd.meta.changes) === 0) {
          const fresh = await env.DB.prepare('SELECT revoked_by_name FROM devices WHERE id = ?').bind(row.id).first();
          return json(401, {
            ok: false,
            error: 'device_revoked',
            revokedBy: String(fresh && fresh.revoked_by_name ? fresh.revoked_by_name : ''),
          });
        }
        return json(200, {
          ok: true,
          accountId: row.account_id,
          deviceId: row.id,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          accessExpiresAt: tokens.accessExpiresAt,
        });
      }

      if (path === '/v1/devices/status') {
        const res = await requireActiveDevice(request, env);
        if (res.error) return res.error;
        if (!(await allowRate(env.DB, `devst:${res.auth.accountId}`, 360, 3600))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        await touchDevice(env, res.auth, cleanDeviceFp(body.deviceFp), res.device.device_fp);
        return json(200, { ok: true });
      }

      if (path === '/v1/devices/list') {
        const res = await requireActiveDevice(request, env);
        if (res.error) return res.error;
        const { auth, device } = res;
        if (!(await allowRate(env.DB, `devlist:${auth.accountId}`, 240, 3600))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        const fp = cleanDeviceFp(body.deviceFp);
        await touchDevice(env, auth, fp, device.device_fp);
        const ownName = String(body.deviceName || '').trim().slice(0, 80);
        if (ownName) {
          await env.DB.prepare(
            'UPDATE devices SET name = ?, last_seen_at = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL',
          )
            .bind(ownName, nowMs(), auth.deviceId, auth.accountId)
            .run();
        }
        const listRes = await env.DB.prepare(
          `SELECT id, name, created_at, last_seen_at FROM devices
           WHERE account_id = ? AND revoked_at IS NULL AND last_seen_at >= ?
           ORDER BY last_seen_at DESC LIMIT 50`,
        )
          .bind(auth.accountId, nowMs() - YEAR_MS)
          .all();
        const devices = (listRes.results || []).map((r) => ({
          id: String(r.id || ''),
          name: String(r.name || 'device').slice(0, 80),
          createdAt: Number(r.created_at || 0),
          lastSeenAt: Number(r.last_seen_at || 0),
          current: String(r.id || '') === auth.deviceId,
        }));
        return json(200, { ok: true, devices });
      }

      if (path === '/v1/devices/remove') {
        const res = await requireActiveDevice(request, env);
        if (res.error) return res.error;
        const { auth, device } = res;
        if (!(await allowRate(env.DB, `devremove:${auth.accountId}`, 120, 3600))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        const targetId = String(body.deviceId || '').trim();
        if (!targetId) return json(400, { ok: false, error: 'bad_device' });
        if (targetId === auth.deviceId) return json(400, { ok: false, error: 'cannot_remove_self' });
        const byName = String(body.byDeviceName || '').trim().slice(0, 80);
        const result = await env.DB.prepare(
          'UPDATE devices SET revoked_at = ?, revoked_by_name = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL',
        )
          .bind(nowMs(), byName, targetId, auth.accountId)
          .run();
        if (!result.meta || Number(result.meta.changes) === 0) {
          const exists = await env.DB.prepare('SELECT id FROM devices WHERE id = ? AND account_id = ?')
            .bind(targetId, auth.accountId)
            .first();
          if (!exists) return json(404, { ok: false, error: 'device_not_found' });
          return json(200, { ok: true });
        }
        // Drop any pending pairing codes so a removed device cannot redeem one created earlier.
        await env.DB.prepare('DELETE FROM pairings WHERE account_id = ? AND attempts >= 0')
          .bind(auth.accountId)
          .run();
        await touchDevice(env, auth, cleanDeviceFp(body.deviceFp), device.device_fp);
        return json(200, { ok: true });
      }

      if (path === '/v1/devices/self') {
        const res = await requireActiveDevice(request, env);
        if (res.error) return res.error;
        const { auth } = res;
        if (!(await allowRate(env.DB, `devself:${auth.accountId}`, 30, 3600))) {
          return json(429, { ok: false, error: 'rate_limited' });
        }
        await env.DB.prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL')
          .bind(nowMs(), auth.deviceId, auth.accountId)
          .run();
        return json(200, { ok: true });
      }

      return json(404, { ok: false, error: 'not_found' });
    } catch {
      return json(500, { ok: false, error: 'server_error' });
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(cleanupInactive(env));
  },
};
