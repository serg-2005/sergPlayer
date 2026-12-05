/**
 * Host API additions for the generic Node engine host:
 *  - `sp.files.read` (module archive files, base64 → utf8);
 *  - `sp.service.start` / `sp.service.keepAlive` (deps wiring + null fallback);
 *  - installer `nodeEngine` manifest validation (valid / broken / missing file).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { createHostApi, type HostApiDeps } from '../../src/modules/host-api';
import { installModuleZip, uninstallModule, validateManifest } from '../../src/modules/installer';
import { moduleRecord } from '../../src/modules/registry';

const stubDeps: HostApiDeps = {
  ui: { toast: () => {}, confirm: async () => false, select: async () => null, input: async () => null },
  openPlayer: () => {},
  listSources: () => [],
};

function bytes(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

const BASE64 = Buffer.from('const x = "Привет";', 'utf8').toString('base64');

describe('sp.files.read', () => {
  it('decodes an own archive file (base64 → utf8)', async () => {
    const api = createHostApi('sp.test.files', {
      ...stubDeps,
      moduleFiles: (id) => (id === 'sp.test.files' ? { 'engine.js': BASE64 } : null),
    });
    await expect(api.files.read('engine.js')).resolves.toBe('const x = "Привет";');
  });

  it('returns null for a missing file and for a module without files', async () => {
    const api = createHostApi('sp.test.files', {
      ...stubDeps,
      moduleFiles: () => ({ 'engine.js': BASE64 }),
    });
    await expect(api.files.read('nope.js')).resolves.toBeNull();

    const bare = createHostApi('sp.test.other', stubDeps);
    await expect(bare.files.read('engine.js')).resolves.toBeNull();
  });

  it('returns null for broken base64 instead of throwing', async () => {
    const api = createHostApi('sp.test.files', {
      ...stubDeps,
      moduleFiles: () => ({ 'bad.js': '!!!not-base64!!!' }),
    });
    await expect(api.files.read('bad.js')).resolves.toBeNull();
  });
});

describe('sp.service', () => {
  it('start() resolves the deps value and passes it through', async () => {
    const startPhone = vi.fn(async () => ({ port: 8977, token: 'tok123' }));
    const api = createHostApi('sp.test.svc', { ...stubDeps, startPhone });
    await expect(api.service.start()).resolves.toEqual({ port: 8977, token: 'tok123' });
    expect(startPhone).toHaveBeenCalledTimes(1);
  });

  it('start() resolves null when the host cannot start the service', async () => {
    const api = createHostApi('sp.test.svc', {
      ...stubDeps,
      startPhone: async () => null,
    });
    await expect(api.service.start()).resolves.toBeNull();

    const noDep = createHostApi('sp.test.svc', stubDeps);
    await expect(noDep.service.start()).resolves.toBeNull();
  });

  it('start() never rejects: a failing host start degrades to null', async () => {
    const api = createHostApi('sp.test.svc', {
      ...stubDeps,
      startPhone: async () => {
        throw new Error('no service');
      },
    });
    await expect(api.service.start()).resolves.toBeNull();
  });

  it('keepAlive(on) is forwarded to the host dependency', () => {
    const keepAlive = vi.fn();
    const api = createHostApi('sp.test.svc', { ...stubDeps, keepAlive });
    api.service.keepAlive(true);
    api.service.keepAlive(false);
    expect(keepAlive.mock.calls).toEqual([[true], [false]]);

    const noDep = createHostApi('sp.test.svc', stubDeps);
    expect(() => noDep.service.keepAlive(true)).not.toThrow();
  });
});

describe('manifest nodeEngine validation', () => {
  const base = {
    schema: 1,
    kind: 'plugin',
    id: 'sp.test.engine',
    name: 'Engine',
    version: '1.0.0',
    minApi: 1,
    entry: 'main.js',
  };

  beforeEach(async () => {
    await uninstallModule('sp.test.engine');
  });

  it('accepts a valid nodeEngine declaration', () => {
    const checked = validateManifest({ ...base, nodeEngine: { entry: 'engine.js' } });
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.manifest.nodeEngine).toEqual({ entry: 'engine.js' });
  });

  it('accepts manifests without nodeEngine (backward compatibility)', () => {
    expect(validateManifest(base).ok).toBe(true);
  });

  it('rejects a broken nodeEngine declaration', () => {
    for (const broken of [
      { entry: '' },
      { entry: 42 },
      { noEntry: true },
      'engine.js',
      null,
    ]) {
      const checked = validateManifest({ ...base, nodeEngine: broken });
      expect(checked.ok).toBe(false);
      if (!checked.ok) expect(checked.error).toContain('nodeEngine');
    }
  });

  it('rejects an archive whose nodeEngine entry file is missing', async () => {
    const manifest = { ...base, nodeEngine: { entry: 'engine.js' } };
    const code = 'function register(sp) {}\n' +
      'if (typeof window !== "undefined" && window.__spModuleRegister) window.__spModuleRegister(register);\n';
    const zip = zipSync(
      {
        'manifest.json': bytes(JSON.stringify(manifest)),
        'main.js': bytes(code),
      },
      { level: 6 },
    );
    const res = await installModuleZip(zip, stubDeps);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('nodeEngine.entry');
    expect(moduleRecord('sp.test.engine')).toBeUndefined();
  });

  it('installs a module whose nodeEngine entry file is present', async () => {
    const manifest = { ...base, nodeEngine: { entry: 'engine.js' } };
    const code = 'function register(sp) {}\n' +
      'if (typeof window !== "undefined" && window.__spModuleRegister) window.__spModuleRegister(register);\n';
    const zip = zipSync(
      {
        'manifest.json': bytes(JSON.stringify(manifest)),
        'main.js': bytes(code),
        'engine.js': bytes('module.exports = { handler: function () {} };'),
      },
      { level: 6 },
    );
    const res = await installModuleZip(zip, stubDeps);
    expect(res.ok).toBe(true);
    expect(moduleRecord('sp.test.engine')?.files['engine.js']).toBeTruthy();
  });
});
