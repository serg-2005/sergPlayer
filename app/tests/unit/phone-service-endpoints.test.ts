import { createRequire } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';

const require = createRequire(import.meta.url);
const service = require('../../../service/phone-service.js') as {
  startServer: (callback: (error?: Error | null) => void, port?: number) => void;
  stopServer: (callback?: () => void) => void;
  getToken: () => string;
  getPort: () => number;
  setProxyHosts: (hosts: string[]) => void;
  _test: {
    checkZipCentralDirectory: (buffer: Buffer, maxEntries: number, maxUnpacked: number) => string;
    hasSensitiveRequestData: (
      target: string,
      extraHeaders?: Record<string, string>,
      method?: string,
      body?: string,
    ) => boolean;
    wakeCompanionApp: (
      opts: { appId?: string; returnAppId?: string; port?: number; path?: string; timeoutMs?: number },
      cb: (result: Record<string, unknown>) => void,
    ) => void;
  };
};

let port = 0;
let room = '';

beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    service.startServer((error) => (error ? reject(error) : resolve()), 0);
  });
  port = service.getPort();
  room = service.getToken();
});

afterAll(async () => {
  await new Promise<void>((resolve) => service.stopServer(() => resolve()));
});

interface RawResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

function raw(
  method: string,
  path: string,
  options: { body?: Buffer | string; headers?: Record<string, string> } = {},
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: '127.0.0.1', port, path, method, headers: options.headers || {} },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer | string) =>
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)),
        );
        res.on('end', () =>
          resolve({
            status: res.statusCode || 0,
            headers: res.headers as Record<string, string | string[] | undefined>,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    req.on('error', reject);
    if (options.body != null) req.write(options.body);
    req.end();
  });
}

async function api(method: string, path: string, payload?: unknown) {
  const res = await raw(
    method,
    path,
    payload == null
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
  );
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(res.body.toString('utf8')) as Record<string, unknown>;
  } catch {
    /* not JSON */
  }
  return { status: res.status, headers: res.headers, body: res.body, json };
}

const roomPath = (path: string): string =>
  `${path}${path.includes('?') ? '&' : '?'}room=${encodeURIComponent(room)}`;

function zipBytes(payload: string): Buffer {
  return Buffer.from(zipSync({ 'data.txt': new Uint8Array(strToU8(payload)) }, { level: 0 }));
}

function uploadZip(name: string, bytes: Buffer, contentType = 'application/zip') {
  return raw('POST', roomPath(`/api/module-upload?name=${encodeURIComponent(name)}`), {
    headers: { 'Content-Type': contentType },
    body: bytes,
  }).then((res) => {
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(res.body.toString('utf8')) as Record<string, unknown>;
    } catch {
      /* not JSON */
    }
    return { status: res.status, json };
  });
}

const MODULES = [
  { id: 'm1', name: 'Первый движок', kind: 'engine', version: '1.2.3', enabled: true, builtin: false },
  { id: 'm2', name: 'Скин', kind: 'skin', version: '2.0', enabled: false, builtin: true },
];

describe('phone service endpoints: modules', () => {
  it('syncs a module list from the TV and serves it to the phone', async () => {
    const sync = await api('POST', roomPath('/api/modules-sync'), {
      modules: [
        ...MODULES,
        { id: 'bad', name: 'bad', kind: 'unknown', version: '1', enabled: true, builtin: false },
        null,
      ],
    });
    expect(sync.status).toBe(200);
    expect(sync.json).toEqual({ ok: true });

    const list = await api('GET', roomPath('/api/modules'));
    expect(list.status).toBe(200);
    expect(list.json.ok).toBe(true);
    expect(list.json.modules).toEqual(MODULES);
  });

  it('rejects module endpoints without the room token', async () => {
    expect((await api('GET', '/api/modules')).status).toBe(403);
    expect((await api('GET', '/api/pending-modules')).status).toBe(403);
    expect((await api('POST', '/api/modules-sync', { modules: [] })).status).toBe(403);
    expect((await api('POST', '/api/module-action', { moduleId: 'm1', action: 'enable' })).status).toBe(403);
  });

  it('uploads a module zip, lists pending uploads and acks them', async () => {
    const bytes = zipBytes('module-payload');
    const upload = await uploadZip('test-module.zip', bytes);
    expect(upload.status).toBe(200);
    expect(upload.json.ok).toBe(true);
    const id = upload.json.id as string;
    expect(id).toBeTruthy();

    const pending = await api('GET', roomPath('/api/pending-modules'));
    expect(pending.status).toBe(200);
    expect(pending.json.items).toEqual([
      { id, name: 'test-module.zip', bytesBase64: bytes.toString('base64') },
    ]);

    const ack = await api('POST', roomPath('/api/ack-modules'), { ids: [id] });
    expect(ack.status).toBe(200);
    expect(ack.json).toEqual({ ok: true });

    const empty = await api('GET', roomPath('/api/pending-modules'));
    expect(empty.json.items).toEqual([]);
  });

  it('rejects non-zip uploads and unexpected content types', async () => {
    const notZip = await uploadZip('bad.zip', Buffer.from('not a zip'));
    expect(notZip.status).toBe(400);
    expect(notZip.json).toEqual({ ok: false, error: 'Это не ZIP-архив' });

    const wrongType = await uploadZip('bad.zip', zipBytes('payload'), 'text/plain');
    expect(wrongType.status).toBe(400);
    expect(wrongType.json).toEqual({ ok: false, error: 'Ожидается ZIP-архив' });
  });

  it('rejects an upload over 5 MB with 413', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1);
    Buffer.from([0x50, 0x4b, 0x03, 0x04]).copy(big);
    const res = await uploadZip('big.zip', big);
    expect(res.status).toBe(413);
    expect(res.json).toEqual({ ok: false, error: 'Слишком большой запрос' });
  });

  it('returns 429 when the pending module queue is full', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      const res = await uploadZip(`mod-${i}.zip`, zipBytes(`payload-${i}`));
      expect(res.status).toBe(200);
      ids.push(res.json.id as string);
    }
    const overflow = await uploadZip('one-too-many.zip', zipBytes('payload-x'));
    expect(overflow.status).toBe(429);
    expect(overflow.json).toEqual({ ok: false, error: 'Очередь переполнена' });

    const ack = await api('POST', roomPath('/api/ack-modules'), { ids });
    expect(ack.status).toBe(200);
    expect((await api('GET', roomPath('/api/pending-modules'))).json.items).toEqual([]);
  });

  it('queues module actions, lists and acks them', async () => {
    const enable = await api('POST', roomPath('/api/module-action'), { moduleId: 'm1', action: 'enable' });
    expect(enable.status).toBe(200);
    expect(enable.json.ok).toBe(true);
    const firstId = enable.json.id as string;

    const disable = await api('POST', roomPath('/api/module-action'), { moduleId: 'm2', action: 'disable' });
    expect(disable.status).toBe(200);

    const list = await api('GET', roomPath('/api/module-actions'));
    expect(list.status).toBe(200);
    const items = list.json.items as Record<string, unknown>[];
    expect(items.map((item) => item.moduleId)).toEqual(['m1', 'm2']);
    expect(items[0]).toMatchObject({ id: firstId, action: 'enable' });

    const bad = await api('POST', roomPath('/api/module-action'), { moduleId: 'm1', action: 'ban' });
    expect(bad.status).toBe(400);
    expect(bad.json).toEqual({ ok: false, error: 'Некорректное действие' });

    const ack = await api('POST', roomPath('/api/ack-module-actions'), {
      ids: [items[0].id, items[1].id],
    });
    expect(ack.status).toBe(200);
    expect(ack.json).toEqual({ ok: true });
    expect((await api('GET', roomPath('/api/module-actions'))).json.items).toEqual([]);
  });
});

describe('phone service endpoints: backup & import', () => {
  it('stores a backup, serves its metadata and downloads the raw bytes', async () => {
    const archive = zipBytes('backup-content');
    const put = await api('POST', roomPath('/api/backup'), {
      name: 'Мой бэкап',
      bytesBase64: archive.toString('base64'),
    });
    expect(put.status).toBe(200);
    expect(put.json.ok).toBe(true);
    const id = put.json.id as string;
    expect(id).toBeTruthy();

    const meta = await api('GET', roomPath('/api/backup'));
    expect(meta.status).toBe(200);
    expect(meta.json).toEqual({
      ok: true,
      backup: { id, name: 'Мой бэкап', createdAt: expect.any(Number), size: archive.length },
    });

    const download = await raw('GET', roomPath(`/api/backup/${encodeURIComponent(id)}`));
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toBe('application/zip');
    expect(String(download.headers['content-disposition'])).toContain('sergplayer-backup.zip');
    expect(String(download.headers['content-length'])).toBe(String(archive.length));
    expect(download.body).toEqual(archive);
  });

  it('404s on a wrong backup id and 403 without the room', async () => {
    expect((await api('GET', roomPath('/api/backup/does-not-exist'))).status).toBe(404);
    expect((await raw('GET', `/api/backup/x?room=${room}`)).status).toBe(404);
    const meta = await api('GET', roomPath('/api/backup'));
    const id = (meta.json.backup as { id: string }).id;
    expect((await raw('GET', `/api/backup/${id}`)).status).toBe(403);
    expect((await api('GET', '/api/backup')).status).toBe(403);
  });

  it('rejects invalid base64 and an archive larger than 10 MB decoded', async () => {
    const invalid = await api('POST', roomPath('/api/backup'), { name: 'x', bytesBase64: '!!!' });
    expect(invalid.status).toBe(400);
    expect(invalid.json).toEqual({ ok: false, error: 'Некорректный архив' });

    const big = Buffer.alloc(10 * 1024 * 1024 + 1);
    const decoded = await api('POST', roomPath('/api/backup'), {
      name: 'big',
      bytesBase64: big.toString('base64'),
    });
    expect(decoded.status).toBe(400);
    expect(decoded.json).toEqual({ ok: false, error: 'Некорректный архив' });

    // A body above the 15 MB read limit is rejected before parsing.
    const huge = Buffer.alloc(12 * 1024 * 1024);
    const oversize = await api('POST', roomPath('/api/backup'), {
      name: 'huge',
      bytesBase64: huge.toString('base64'),
    });
    expect(oversize.status).toBe(413);
    expect(oversize.json).toEqual({ ok: false, error: 'Слишком большой запрос' });
  });

  it('imports an archive, replaces the previous one and acks it', async () => {
    const first = zipBytes('restore-1');
    const put1 = await raw('POST', roomPath('/api/import?name=restore-1.zip'), {
      headers: { 'Content-Type': 'application/zip' },
      body: first,
    });
    let json1: Record<string, unknown> = {};
    try {
      json1 = JSON.parse(put1.body.toString('utf8')) as Record<string, unknown>;
    } catch {
      /* not JSON */
    }
    expect(put1.status).toBe(200);
    expect(json1.ok).toBe(true);
    const id1 = json1.id as string;

    const pending = await api('GET', roomPath('/api/pending-import'));
    expect(pending.status).toBe(200);
    expect(pending.json.item).toEqual({
      id: id1,
      name: 'restore-1.zip',
      bytesBase64: first.toString('base64'),
    });

    // A newer upload replaces the previous one.
    const second = zipBytes('restore-2');
    const put2 = await raw('POST', roomPath('/api/import?name=restore-2.zip'), {
      headers: { 'Content-Type': 'application/zip' },
      body: second,
    });
    let json2: Record<string, unknown> = {};
    try {
      json2 = JSON.parse(put2.body.toString('utf8')) as Record<string, unknown>;
    } catch {
      /* not JSON */
    }
    expect(put2.status).toBe(200);
    expect(json2.ok).toBe(true);
    expect(json2.id).not.toBe(id1);

    const after = await api('GET', roomPath('/api/pending-import'));
    expect((after.json.item as { id: string }).id).toBe(json2.id);

    const ack = await api('POST', roomPath('/api/ack-import'), {});
    expect(ack.status).toBe(200);
    expect(ack.json).toEqual({ ok: true });
    expect((await api('GET', roomPath('/api/pending-import'))).json.item).toBeNull();
  });

  it('rejects a non-zip import and an import over 10 MB', async () => {
    const notZip = await raw('POST', roomPath('/api/import'), {
      headers: { 'Content-Type': 'application/zip' },
      body: Buffer.from('plain text'),
    });
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(notZip.body.toString('utf8')) as Record<string, unknown>;
    } catch {
      /* not JSON */
    }
    expect(notZip.status).toBe(400);
    expect(json).toEqual({ ok: false, error: 'Это не ZIP-архив' });

    const big = Buffer.alloc(10 * 1024 * 1024 + 1);
    Buffer.from([0x50, 0x4b, 0x03, 0x04]).copy(big);
    const oversize = await raw('POST', roomPath('/api/import'), {
      headers: { 'Content-Type': 'application/zip' },
      body: big,
    });
    expect(oversize.status).toBe(413);
  });
});

describe('phone service endpoints: playlist file', () => {
  async function upload(name: string, body: Buffer) {
    const res = await raw('POST', roomPath(`/api/playlist-file?name=${encodeURIComponent(name)}`), {
      headers: { 'Content-Type': 'application/octet-stream' },
      body,
    });
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(res.body.toString('utf8')) as Record<string, unknown>;
    } catch {
      /* not JSON */
    }
    return { status: res.status, json, headers: res.headers };
  }

  it('stores an uploaded playlist and serves the same bytes back', async () => {
    const playlist = Buffer.from('#EXTM3U\n#EXTINF:-1,Rossiya 1\nhttp://example.test/one.m3u8\n');
    const put = await upload('list.m3u', playlist);
    expect(put.status).toBe(200);
    expect(put.json.ok).toBe(true);
    const url = put.json.url as string;
    expect(url).toContain('/api/playlist-file?id=');
    expect(url).toContain(`room=${room}`);

    const download = await raw('GET', url);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toBe('audio/x-mpegurl');
    expect(download.headers['cache-control']).toBe('no-store');
    expect(download.headers['access-control-allow-origin']).toBe('*');
    expect(download.body).toEqual(playlist);
  });

  it('maps the file extension to a Content-Type', async () => {
    const cases: [string, string][] = [
      ['list.m3u', 'audio/x-mpegurl'],
      ['list.m3u8', 'audio/x-mpegurl'],
      ['guide.xml', 'application/xml'],
      ['catalog.fxml', 'application/xml'],
      ['page.json', 'application/json'],
      ['notes.txt', 'text/plain'],
      ['upload.zip', 'application/octet-stream'],
    ];
    for (const [name, type] of cases) {
      const put = await upload(name, Buffer.from('payload'));
      expect(put.status, name).toBe(200);
      const download = await raw('GET', put.json.url as string);
      expect(download.status, name).toBe(200);
      expect(download.headers['content-type'], name).toBe(type);
    }
  });

  it('requires the room token and 404s an unknown id', async () => {
    const put = await upload('list.m3u', Buffer.from('#EXTM3U'));
    const url = put.json.url as string;
    const id = new URL(url, 'http://127.0.0.1').searchParams.get('id') as string;

    expect((await raw('POST', '/api/playlist-file?name=list.m3u', { body: Buffer.from('x') })).status).toBe(403);
    expect((await raw('GET', `/api/playlist-file?id=${id}`)).status).toBe(403);
    expect((await api('GET', roomPath('/api/playlist-file?id=does-not-exist'))).status).toBe(404);
  });

  it('rejects a file over the 16 MB cap with 413', async () => {
    const oversize = await upload('huge.m3u', Buffer.alloc(16 * 1024 * 1024 + 1));
    expect(oversize.status).toBe(413);
    expect(oversize.json).toEqual({ ok: false, error: 'Слишком большой запрос' });
  });

  it('takes the playlist name from the file contents', async () => {
    const m3u = await upload(
      'list.m3u8',
      Buffer.from('#EXTM3U\n#PLAYLIST:Мой плейлист\n#EXTINF:-1,Rossiya 1\nhttp://example.test/one.m3u8\n'),
    );
    expect(m3u.status).toBe(200);
    expect(m3u.json.name).toBe('Мой плейлист');

    const m3uLower = await upload(
      'lower.m3u',
      Buffer.from('#extm3u\n  #playlist :  Lower case  \n'),
    );
    expect(m3uLower.json.name).toBe('Lower case');

    const xml = await upload(
      'guide.xml',
      Buffer.from('<?xml version="1.0"?><playlist><playlist_name>XML плейлист</playlist_name></playlist>'),
    );
    expect(xml.status).toBe(200);
    expect(xml.json.name).toBe('XML плейлист');

    const json = await upload(
      'catalog.json',
      Buffer.from(JSON.stringify({ playlist_name: 'JSON плейлист', items: [] })),
    );
    expect(json.status).toBe(200);
    expect(json.json.name).toBe('JSON плейлист');
  });

  it('falls back to the query name when the file has no playlist name', async () => {
    const plain = await upload('list.m3u', Buffer.from('#EXTM3U\n#EXTINF:-1,Rossiya 1\nhttp://example.test/one.m3u8\n'));
    expect(plain.status).toBe(200);
    expect(plain.json.name).toBe('list.m3u');

    const badJson = await upload('notes.json', Buffer.from('{not json'));
    expect(badJson.status).toBe(200);
    expect(badJson.json.name).toBe('notes.json');
  });
});

describe('phone service endpoints: legacy routes still work', () => {
  it('accepts a playlist submission through the parameterised readBody', async () => {
    const submit = await api('POST', roomPath('/api/submit'), {
      url: 'http://example.test/list.m3u',
      name: 'Из телефона',
      type: 'auto',
    });
    expect(submit.status).toBe(200);
    expect(submit.json).toEqual({ ok: true });

    const pending = await api('GET', roomPath('/api/pending'));
    const pendingItems = pending.json.items as Record<string, unknown>[];
    expect(pendingItems).toHaveLength(1);
    expect(pendingItems[0]).toMatchObject({
      url: 'http://example.test/list.m3u',
      name: 'Из телефона',
      type: 'auto',
    });

    const ack = await api('POST', roomPath('/api/ack-pending'), {});
    expect(ack.status).toBe(200);
    expect((await api('GET', roomPath('/api/pending'))).json.items).toEqual([]);
  });

  it('accepts a source sync through the parameterised readBody', async () => {
    const sync = await api('POST', roomPath('/api/sync'), {
      sources: [
        { id: 's1', name: 'Первый', type: 'm3u', url: 'http://example.test/a.m3u' },
      ],
    });
    expect(sync.status).toBe(200);
    expect(sync.json).toEqual({ ok: true });
    const sources = await api('GET', roomPath('/api/sources'));
    expect(sources.json.sources).toEqual([
      { id: 's1', name: 'Первый', type: 'm3u', url: 'http://example.test/a.m3u', epgUrl: '', username: '', hasPassword: false },
    ]);
  });
});

describe('phone service endpoints: generic node engine host', () => {
  const code = (body: string) => Buffer.from(body, 'utf8').toString('base64');

  const OBJECT_ENGINE = code(
    [
      'module.exports = {',
      '  handler: function (req, res) {',
      '    var url = require("url");',
      '    var parsed = url.parse(req.url, true);',
      '    if (parsed.pathname === "/torrent/echo") {',
      '      res.writeHead(200, { "Content-Type": "text/plain" });',
      '      res.end("engine-ok");',
      '      return;',
      '    }',
      '    if (parsed.pathname === "/torrent/write") { __spNode.storage.set("k", "v"); }',
      '    if (parsed.pathname === "/torrent/boom") { throw new Error("boom"); }',
      '    res.writeHead(200, { "Content-Type": "application/json" });',
      '    res.end(JSON.stringify({ path: parsed.pathname, stored: __spNode.storage.get("k") || null }));',
      '  },',
      '  stop: function () { __spNode.storage.set("stopped", true); }',
      '};',
    ].join('\n'),
  );

  async function putModule(moduleId: string, files: Record<string, string>, mount = '/torrent') {
    return api('POST', roomPath('/api/node-module'), { moduleId, entry: 'engine.js', mount, files });
  }

  it('uploads a module, starts the engine, serves its mount, and stops it', async () => {
    const put = await putModule('sp.test.engine', { 'engine.js': OBJECT_ENGINE });
    expect(put.status).toBe(200);
    expect(put.json).toEqual({ ok: true, moduleId: 'sp.test.engine' });

    const start = await api('POST', roomPath('/api/node-engine-start'), { moduleId: 'sp.test.engine' });
    expect(start.status).toBe(200);
    expect(start.json).toEqual({ ok: true, moduleId: 'sp.test.engine' });

    const echo = await raw('GET', roomPath('/torrent/echo'));
    expect(echo.status).toBe(200);
    expect(echo.body.toString('utf8')).toBe('engine-ok');

    // The engine receives raw requests and can use __spNode.storage.
    await raw('GET', roomPath('/torrent/write'));
    const read = await raw('GET', roomPath('/torrent/read'));
    expect(read.status).toBe(200);
    expect(JSON.parse(read.body.toString('utf8'))).toEqual({ path: '/torrent/read', stored: 'v' });

    const stop = await api('POST', roomPath('/api/node-engine-stop'), { moduleId: 'sp.test.engine' });
    expect(stop.status).toBe(200);
    expect(stop.json).toEqual({ ok: true, stopped: true });

    // The mount is dead after the stop: back to the service 404.
    expect((await raw('GET', roomPath('/torrent/echo'))).status).toBe(404);
  });

  it('supports a function-style engine and replaces the previous one', async () => {
    await putModule('sp.test.engine.fn', { 'engine.js': code('return function (req, res) { res.writeHead(200, {}); res.end("fn-ok"); };') });
    expect((await api('POST', roomPath('/api/node-engine-start'), { moduleId: 'sp.test.engine.fn' })).status).toBe(200);
    expect((await raw('GET', roomPath('/torrent/echo'))).body.toString('utf8')).toBe('fn-ok');

    // Starting another module stops the first (single active engine).
    await putModule('sp.test.engine.obj', { 'engine.js': OBJECT_ENGINE }, '/torrent');
    expect((await api('POST', roomPath('/api/node-engine-start'), { moduleId: 'sp.test.engine.obj' })).status).toBe(200);
    expect((await raw('GET', roomPath('/torrent/echo'))).body.toString('utf8')).toBe('engine-ok');
    await api('POST', roomPath('/api/node-engine-stop'), {});
  });

  it('returns 500 when the handler throws, and the service stays alive', async () => {
    await putModule('sp.test.engine.boom', { 'engine.js': OBJECT_ENGINE });
    await api('POST', roomPath('/api/node-engine-start'), { moduleId: 'sp.test.engine.boom' });

    const boom = await raw('GET', roomPath('/torrent/boom'));
    expect(boom.status).toBe(500);
    expect(JSON.parse(boom.body.toString('utf8'))).toEqual({ ok: false, error: 'Движок не обработал запрос' });

    // Still answering: the exception did not take the service down.
    expect((await raw('GET', roomPath('/torrent/echo'))).status).toBe(200);
    await api('POST', roomPath('/api/node-engine-stop'), {});
  });

  it('reports compile errors with a 400 and does not start the engine', async () => {
    await putModule('sp.test.engine.syntax', { 'engine.js': code('var = ;') });
    const start = await api('POST', roomPath('/api/node-engine-start'), { moduleId: 'sp.test.engine.syntax' });
    expect(start.status).toBe(400);
    expect(start.json.ok).toBe(false);
    expect(String(start.json.error)).toContain('Ошибка компиляции');
  });

  it('validates the node-module payload', async () => {
    const cases: { payload: unknown; error: string }[] = [
      { payload: { moduleId: 'BAD ID', entry: 'e.js', files: { 'e.js': code('x') } }, error: 'id' },
      { payload: { moduleId: 'sp.test.bad', entry: 'e.js', files: { 'e.js': '!!!' } }, error: 'base64' },
      { payload: { moduleId: 'sp.test.bad', entry: 'missing.js', files: { 'e.js': code('x') } }, error: 'entry' },
      {
        payload: {
          moduleId: 'sp.test.bad',
          entry: 'e.js',
          files: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`f${i}.js`, code('x')])),
        },
        error: '20',
      },
      { payload: { moduleId: 'sp.test.bad', entry: 'e.js', files: { 'e.js': code('x') }, mount: 'no-slash' }, error: 'mount' },
    ];
    for (const { payload, error } of cases) {
      const res = await api('POST', roomPath('/api/node-module'), payload);
      expect(res.status).toBe(400);
      expect(res.json.ok).toBe(false);
      expect(String(res.json.error)).toContain(error);
    }
  });

  it('refuses an unknown module start and requires room + POST', async () => {
    const unknown = await api('POST', roomPath('/api/node-engine-start'), { moduleId: 'sp.test.ghost' });
    expect(unknown.status).toBe(400);
    expect(unknown.json.error).toContain('Модуль не загружен');

    expect((await api('GET', roomPath('/api/node-engine-stop'))).status).toBe(405);
    expect((await api('POST', '/api/node-module', { moduleId: 'sp.test.x', entry: 'e.js', files: { 'e.js': code('x') } })).status).toBe(403);
    expect((await api('POST', '/api/node-engine-start', { moduleId: 'sp.test.x' })).status).toBe(403);
  });
});

describe('phone service endpoints: proxyFetchRaw guards', () => {
  it('rejects >8MB responses and survives abrupt upstream errors without double-responding', async () => {
    const upstream = createHttpServer((req, res) => {
      if (req.url === '/big') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        const chunk = Buffer.alloc(1024 * 1024, 0x41);
        for (let i = 0; i < 9; i++) res.write(chunk);
        res.end();
        return;
      }
      if (req.url === '/drop') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.write('partial');
        req.socket.destroy();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()));
    const upstreamPort = (upstream.address() as { port: number }).port;

    service.setProxyHosts(['127.0.0.1']);
    try {
      const big = await api(
        'GET',
        roomPath(`/api/fetch?cookies=1&url=${encodeURIComponent(`http://127.0.0.1:${upstreamPort}/big`)}`),
      );
      expect(big.status).toBe(502);
      expect(big.json.ok).toBe(false);

      const drop = await api(
        'GET',
        roomPath(`/api/fetch?cookies=1&url=${encodeURIComponent(`http://127.0.0.1:${upstreamPort}/drop`)}`),
      );
      expect(drop.status).toBe(502);
      expect(drop.json.ok).toBe(false);

      const ok = await api(
        'GET',
        roomPath(`/api/fetch?cookies=1&url=${encodeURIComponent(`http://127.0.0.1:${upstreamPort}/ok`)}`),
      );
      expect(ok.status).toBe(200);
      expect(ok.json.ok).toBe(true);
      expect(Buffer.from(String(ok.json.bodyBase64), 'base64').toString('utf8')).toBe('ok');
    } finally {
      service.setProxyHosts([]);
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });
});

describe('phone service eMMC & RAM guards', () => {
  it('does not write fetch.log when diagnostic logging is disabled', async () => {
    const fetchLogPath = join(process.cwd(), '..', 'service', 'fetch.log');
    const before = existsSync(fetchLogPath) ? statSync(fetchLogPath) : null;

    const upstream = createHttpServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()));
    const upstreamPort = (upstream.address() as { port: number }).port;

    service.setProxyHosts(['127.0.0.1']);
    try {
      const res = await api(
        'GET',
        roomPath(`/api/fetch?url=${encodeURIComponent(`http://127.0.0.1:${upstreamPort}/ping`)}`),
      );
      expect(res.status).toBe(200);
    } finally {
      service.setProxyHosts([]);
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }

    const after = existsSync(fetchLogPath) ? statSync(fetchLogPath) : null;
    if (before === null) {
      expect(after).toBeNull();
    } else {
      expect(after?.size).toBe(before.size);
      expect(after?.mtimeMs).toBe(before.mtimeMs);
    }
  });

  it('caps nodeStorage keys cleanly when >200 keys are stored', async () => {
    const engineCode = [
      'return function(req, res) {',
      '  for (var i = 0; i < 205; i++) __spNode.storage.set("k" + i, i);',
      '  res.writeHead(200, {});',
      '  res.end(JSON.stringify({ k0: __spNode.storage.get("k0") ?? null, k204: __spNode.storage.get("k204") }));',
      '};',
    ].join('\n');
    const put = await api('POST', roomPath('/api/node-module'), {
      moduleId: 'sp.test.cap',
      entry: 'e.js',
      files: { 'e.js': Buffer.from(engineCode, 'utf8').toString('base64') },
      mount: '/torrent',
    });
    expect(put.status).toBe(200);
    const start = await api('POST', roomPath('/api/node-engine-start'), { moduleId: 'sp.test.cap' });
    expect(start.status).toBe(200);
    const out = await raw('GET', roomPath('/torrent/test'));
    expect(out.status).toBe(200);
    expect(JSON.parse(out.body.toString('utf8'))).toEqual({ k0: null, k204: 204 });
    await api('POST', roomPath('/api/node-engine-stop'), {});
  });

  it('reports RAM totals, free memory, and service RSS in /api/sysinfo', async () => {
    const info = await api('GET', roomPath('/api/sysinfo'));
    expect(info.status).toBe(200);
    expect(info.json.ok).toBe(true);
    expect(typeof info.json.memTotalMb).toBe('number');
    expect(typeof info.json.memFreeMb).toBe('number');
    expect(typeof info.json.memUsedMb).toBe('number');
    expect(typeof info.json.svcRssMb).toBe('number');
    expect(info.json.memTotalMb as number).toBeGreaterThan(0);
    expect(info.json.memFreeMb as number).toBeGreaterThanOrEqual(0);
    expect(info.json.memUsedMb as number).toBeGreaterThanOrEqual(0);
  });

  it('handles malformed percent encoding in /api/backup/:id with 404 instead of crashing', async () => {
    const res = await raw('GET', roomPath('/api/backup/%E0%A4%A'));
    expect(res.status).toBe(404);
    const ping = await api('GET', roomPath('/api/sysinfo'));
    expect(ping.status).toBe(200);
  });

  it('rejects ZIP bombs masked with a fake trailing EOCD comment and rejects ZIP-slip entries', async () => {
    // 1. Real zip whose single uncompressed entry exceeds 25 MB (compressed is tiny zeros)
    const big = new Uint8Array(26 * 1024 * 1024);
    const realBomb = Buffer.from(zipSync({ 'bomb.bin': big }, { level: 6 }));
    // Append a fake 22-byte EOCD (cdEntries = 0, commentLen = 0) inside a forged comment
    const fakeEocd = Buffer.alloc(22);
    fakeEocd.writeUInt32LE(0x06054b50, 0);
    const forged = Buffer.concat([realBomb, fakeEocd]);
    // Set real EOCD comment length to 22 so the buffer looks like a valid comment containing fake EOCD
    forged.writeUInt16LE(22, realBomb.length - 2);
    const bombRes = await uploadZip('bomb.zip', forged);
    expect(bombRes.status).toBe(413);

    // 2. ZIP-slip path traversal entry
    const slip = Buffer.from(zipSync({ '../../evil.js': new Uint8Array([1, 2, 3]) }, { level: 0 }));
    const slipRes = await uploadZip('slip.zip', slip);
    expect(slipRes.status).toBe(400);

    // 3. EOCD diskEntries !== totalEntries mismatch
    const baseZip = zipBytes('ok');
    const mismatched = Buffer.from(baseZip);
    const eocdOff = mismatched.length - 22;
    mismatched.writeUInt16LE(mismatched.readUInt16LE(eocdOff + 10) + 1, eocdOff + 8);
    expect((await uploadZip('mismatch.zip', mismatched)).status).toBe(400);

    // 4. Multi-disk ZIP (diskNum !== 0)
    const multiDisk = Buffer.from(baseZip);
    multiDisk.writeUInt16LE(1, multiDisk.length - 22 + 4);
    expect((await uploadZip('multidisk.zip', multiDisk)).status).toBe(400);

    // 5. >500 entries rejected with 413
    const manyFiles: Record<string, Uint8Array> = {};
    for (let i = 0; i < 501; i++) {
      manyFiles[`f${i}.txt`] = new Uint8Array([1]);
    }
    const tooMany = Buffer.from(zipSync(manyFiles, { level: 0 }));
    expect((await uploadZip('many.zip', tooMany)).status).toBe(413);

    // 6. ZIP bomb (>50 MB unpacked) via /api/import rejected with 413
    const importBig = new Uint8Array(51 * 1024 * 1024);
    const importBombZip = Buffer.from(zipSync({ 'bomb.bin': importBig }, { level: 1 }));
    const importBomb = await raw('POST', roomPath('/api/import?name=bomb.zip'), {
      headers: { 'Content-Type': 'application/zip' },
      body: importBombZip,
    });
    expect(importBomb.status).toBe(413);
  }, 15000);

  it('detects sensitive request data across headers, query keys, and body', () => {
    const fn = service._test.hasSensitiveRequestData;
    expect(fn('https://example.com/ok', { Cookie: 'sid=1' })).toBe(true);
    expect(fn('https://example.com/ok', { Authorization: 'Bearer x' })).toBe(true);
    expect(fn('https://example.com/api?login_password=1')).toBe(true);
    expect(fn('https://example.com/api?access_token=abc')).toBe(true);
    expect(fn('https://example.com/api?user[password]=x')).toBe(true);
    expect(fn('https://example.com/api', undefined, 'POST', '{"access_token":"x"}')).toBe(true);
    expect(fn('https://example.com/api?page=1', { Accept: 'application/json' }, 'GET')).toBe(false);
  });

  it('validates wakeCompanionApp params and reports alreadyRunning for healthy loopback server', async () => {
    const wake = service._test.wakeCompanionApp;
    const badId = await new Promise<Record<string, unknown>>((resolve) =>
      wake({ appId: 'bad id!', port: 7373 }, resolve),
    );
    expect(badId.returnValue).toBe(false);

    const badPort = await new Promise<Record<string, unknown>>((resolve) =>
      wake({ appId: 'io.seedpipe.webos', port: 0 }, resolve),
    );
    expect(badPort.returnValue).toBe(false);

    const badPath = await new Promise<Record<string, unknown>>((resolve) =>
      wake({ appId: 'io.seedpipe.webos', port: 7373, path: 'healthz' }, resolve),
    );
    expect(badPath.returnValue).toBe(false);

    const httpMod = await import('node:http');
    const mock = httpMod.createServer((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
    const addr = mock.address() as { port: number };
    try {
      const ok = await new Promise<Record<string, unknown>>((resolve) =>
        wake({ appId: 'io.seedpipe.webos', port: addr.port, path: '/healthz' }, resolve),
      );
      expect(ok).toEqual({ returnValue: true, ready: true, alreadyRunning: true });
    } finally {
      await new Promise<void>((resolve) => mock.close(() => resolve()));
    }
  });
});
