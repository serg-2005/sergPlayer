/**
 * sergplayer-sync — E2E-encrypted profile storage for sergPlayer cloud sync.
 * Verifies short-lived access JWTs locally (same AUTH_JWT_SECRET as sergplayer-auth),
 * stores encrypted blobs with monotonic revisions and compare-and-swap updates.
 * All endpoints are POST JSON so they can be relayed through the edge gateways.
 */
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-SP-Headers, X-SP-Gateway-Key',
  'Access-Control-Max-Age': '86400',
};
const MAX_BLOB_CHARS = 1_800_000;
const MAX_ITEMS_PER_PUT = 20;
const MAX_IDS_PER_GET = 100;
const PROFILE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function b64urlToBytes(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlOfText(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
}

async function verifyJwt(token, secret) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const data = `${parts[0]}.${parts[1]}`;
    const ok = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(data),
    );
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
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

async function requireAuth(request, env) {
  const h = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  const payload = await verifyJwt(m ? m[1].trim() : '', secretOf(env));
  if (!payload) return null;
  return { accountId: payload.sub, deviceId: payload.dev };
}

async function readJson(request) {
  try {
    const text = await request.text();
    if (text.length > 4_000_000) return null;
    if (!text) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Atomic fixed-window rate limiter stored in D1. Returns false when over limit. */
async function allowRate(db, key, limit, windowSec) {
  const win = Math.floor(Math.floor(Date.now() / 1000) / windowSec) * windowSec;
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

async function cleanupInactive(env) {
  const cutoff = Date.now() - YEAR_MS;
  // Delete only accounts whose newest profile update is older than one year,
  // so an active family never loses a rarely-changed profile.
  await env.DB.prepare(
    `DELETE FROM profiles WHERE account_id IN (
       SELECT account_id FROM profiles GROUP BY account_id HAVING MAX(updated_at) < ?
     )`,
  )
    .bind(cutoff)
    .run();
  await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?')
    .bind(Math.floor((Date.now() - 7 * 24 * 60 * 60 * 1000) / 1000))
    .run();
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (path === '/health' || path === '/ping') {
      return json(200, { ok: true, worker: 'sergplayer-sync' });
    }
    if (request.method !== 'POST') {
      return json(405, { ok: false, error: 'method_not_allowed' });
    }
    let auth;
    try {
      auth = await requireAuth(request, env);
    } catch {
      return json(500, { ok: false, error: 'server_error' });
    }
    if (!auth) return json(401, { ok: false, error: 'unauthorized' });
    const body = await readJson(request);
    if (body === null) return json(400, { ok: false, error: 'bad_json' });

    try {
      if (!(await allowRate(env.DB, `sync:${auth.accountId}`, 300, 900))) {
        return json(429, { ok: false, error: 'rate_limited' });
      }
      if (path === '/v1/sync/manifest') {
        const res = await env.DB.prepare(
          'SELECT profile_id, revision, deleted, size, updated_at FROM profiles WHERE account_id = ? ORDER BY profile_id',
        )
          .bind(auth.accountId)
          .all();
        const profiles = (res.results || []).map((r) => ({
          id: r.profile_id,
          revision: Number(r.revision),
          deleted: Boolean(r.deleted),
          size: Number(r.size || 0),
          updatedAt: Number(r.updated_at || 0),
        }));
        return json(200, { ok: true, profiles });
      }

      if (path === '/v1/sync/get') {
        const ids = Array.isArray(body.ids) ? body.ids.slice(0, MAX_IDS_PER_GET).map(String).filter((id) => PROFILE_ID_RE.test(id)) : [];
        if (!ids.length) return json(200, { ok: true, profiles: [] });
        const placeholders = ids.map(() => '?').join(',');
        const res = await env.DB.prepare(
          `SELECT profile_id, revision, deleted, blob FROM profiles WHERE account_id = ? AND profile_id IN (${placeholders})`,
        )
          .bind(auth.accountId, ...ids)
          .all();
        const profiles = (res.results || []).map((r) => ({
          id: r.profile_id,
          revision: Number(r.revision),
          deleted: Boolean(r.deleted),
          blob: r.blob || '',
        }));
        return json(200, { ok: true, profiles });
      }

      if (path === '/v1/sync/put') {
        const items = Array.isArray(body.items) ? body.items.slice(0, MAX_ITEMS_PER_PUT) : [];
        if (!items.length) return json(200, { ok: true, results: [] });
        const out = [];
        const now = Date.now();
        for (const item of items) {
          const id = String(item && item.id ? item.id : '');
          if (!PROFILE_ID_RE.test(id)) {
            out.push({ id, status: 'bad_id' });
            continue;
          }
          const baseRevision = Number.isInteger(item.baseRevision) ? Number(item.baseRevision) : 0;
          const deleted = item.deleted ? 1 : 0;
          const rawBlob = String(item.blob || '');
          // Deleted rows may carry a tiny encrypted tombstone (deletedBy/name) for client notices.
          const blob = deleted ? rawBlob.slice(0, 4096) : rawBlob;
          if (deleted && rawBlob.length > 4096) {
            out.push({ id, status: 'too_large' });
            continue;
          }
          if (!deleted && (!blob || blob.length > MAX_BLOB_CHARS)) {
            out.push({ id, status: blob ? 'too_large' : 'empty_blob' });
            continue;
          }
          const size = blob.length;
          if (baseRevision <= 0) {
            const r = await env.DB.prepare(
              `INSERT INTO profiles(account_id, profile_id, revision, deleted, size, updated_at, blob)
               VALUES(?, ?, 1, ?, ?, ?, ?)
               ON CONFLICT(account_id, profile_id) DO NOTHING`,
            )
              .bind(auth.accountId, id, deleted, size, now, blob)
              .run();
            if (r.meta && Number(r.meta.changes) > 0) {
              out.push({ id, status: 'ok', revision: 1 });
            } else {
              const cur = await env.DB.prepare('SELECT revision FROM profiles WHERE account_id = ? AND profile_id = ?')
                .bind(auth.accountId, id)
                .first();
              out.push({ id, status: 'conflict', revision: cur ? Number(cur.revision) : 0 });
            }
          } else {
            const nextRevision = baseRevision + 1;
            const r = await env.DB.prepare(
              `UPDATE profiles SET revision = ?, deleted = ?, size = ?, updated_at = ?, blob = ?
               WHERE account_id = ? AND profile_id = ? AND revision = ?`,
            )
              .bind(nextRevision, deleted, size, now, blob, auth.accountId, id, baseRevision)
              .run();
            if (r.meta && Number(r.meta.changes) > 0) {
              out.push({ id, status: 'ok', revision: nextRevision });
            } else {
              const cur = await env.DB.prepare('SELECT revision FROM profiles WHERE account_id = ? AND profile_id = ?')
                .bind(auth.accountId, id)
                .first();
              out.push({ id, status: cur ? 'conflict' : 'not_found', revision: cur ? Number(cur.revision) : 0 });
            }
          }
        }
        return json(200, { ok: true, results: out });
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
