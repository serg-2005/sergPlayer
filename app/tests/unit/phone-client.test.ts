import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModuleInfo } from '../../src/core/phone-add';
import {
  ackPhoneImport,
  ackPhoneModuleActions,
  ackPhoneModules,
  fetchPhoneModuleActions,
  fetchPhoneServiceText,
  pendingPhoneImport,
  pendingPhoneModules,
  phoneServiceSupported,
  putPhoneBackup,
  setPhoneProxyHosts,
  syncPhoneModules,
} from '../../src/core/phone-service';

interface RequestOptions {
  method: string;
  parameters: Record<string, unknown>;
  onSuccess: (value: unknown) => void;
  onFailure: (error: unknown) => void;
}

function installService(fetchResult: Record<string, unknown>): { calls: { method: string; parameters: Record<string, unknown> }[] } {
  const calls: { method: string; parameters: Record<string, unknown> }[] = [];
  (window as unknown as { webOS: unknown }).webOS = {
    service: {
      request: (_service: string, options: RequestOptions) => {
        calls.push({ method: options.method, parameters: options.parameters });
        if (options.method === 'start') {
          options.onSuccess({ returnValue: true, port: 8977, token: 'test-token', ips: [] });
          return;
        }
        if (options.method === 'fetch') {
          options.onSuccess(fetchResult);
          return;
        }
        if (options.method === 'setProxyHosts') {
          options.onSuccess({ returnValue: true, hosts: options.parameters.hosts });
          return;
        }
        if (options.method === 'syncModules') {
          options.onSuccess({ returnValue: true });
          return;
        }
        if (options.method === 'pendingModules') {
          options.onSuccess({
            returnValue: true,
            items: [
              { id: 'u1', name: 'mod.zip', bytesBase64: 'UEsDBA==' },
              { id: 'u2', name: 'skin.zip', bytesBase64: 'UEsDBA==' },
            ],
          });
          return;
        }
        if (options.method === 'ackModules') {
          options.onSuccess({ returnValue: true });
          return;
        }
        if (options.method === 'moduleActions') {
          options.onSuccess({
            returnValue: true,
            items: [
              { id: 'a1', moduleId: 'm1', action: 'enable' },
              { id: 'a2', moduleId: 'm2', action: 'delete' },
            ],
          });
          return;
        }
        if (options.method === 'ackModuleActions') {
          options.onSuccess({ returnValue: true });
          return;
        }
        if (options.method === 'putBackup') {
          options.onSuccess({ returnValue: true, id: options.parameters.id });
          return;
        }
        if (options.method === 'pendingImport') {
          options.onSuccess({ returnValue: true, item: null });
          return;
        }
        if (options.method === 'ackImport') {
          options.onSuccess({ returnValue: true });
          return;
        }
        options.onFailure({ errorText: 'unknown method' });
      },
    },
  };
  return { calls };
}

const INFO = { port: 45999, token: 'test-token', ips: [] };

afterEach(() => {
  delete (window as unknown as { webOS?: unknown }).webOS;
  vi.unstubAllGlobals();
});

describe('phone service client', () => {
  it('detects webOS and returns HTML fetched over Luna', async () => {
    installService({ returnValue: true, body: '<html>page</html>' });
    expect(phoneServiceSupported()).toBe(true);
    await expect(fetchPhoneServiceText('https://example.com/page')).resolves.toBe('<html>page</html>');
  });

  it('surfaces a service-side proxy error', async () => {
    installService({ returnValue: false, errorText: 'Прокси ответил HTTP 403' });
    await expect(fetchPhoneServiceText('https://example.com/page')).rejects.toThrow(
      'Прокси ответил HTTP 403',
    );
  });

  it('pushes the proxy whitelist over Luna', async () => {
    const { calls } = installService({ returnValue: true, body: '' });
    await setPhoneProxyHosts(['Rutor.Info', 'example.com', '']);
    expect(calls[0]).toMatchObject({
      method: 'setProxyHosts',
      parameters: { hosts: ['rutor.info', 'example.com'] },
    });
  });
});

describe('phone service client: modules & backup', () => {
  it('pushes the module list over HTTP with the room token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);
    const modules: ModuleInfo[] = [
      { id: 'm1', name: 'M', kind: 'engine', version: '1', enabled: true, builtin: false },
    ];
    await syncPhoneModules(INFO, 'test-token', modules);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/modules-sync');
    expect(url).toContain('room=test-token');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ modules });
  });

  it('falls back to Luna syncModules when HTTP fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no http')));
    const { calls } = installService({ returnValue: true, body: '' });
    const modules: ModuleInfo[] = [
      { id: 'm1', name: 'M', kind: 'plugin', version: '1', enabled: true, builtin: false },
    ];
    await syncPhoneModules(INFO, 'test-token', modules);
    expect(calls).toContainEqual({ method: 'syncModules', parameters: { token: 'test-token', modules } });
  });

  it('reads pending module uploads over Luna', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no http')));
    installService({ returnValue: true, body: '' });
    const items = await pendingPhoneModules(INFO, 'test-token');
    expect(items).toEqual([
      { id: 'u1', name: 'mod.zip', bytesBase64: 'UEsDBA==' },
      { id: 'u2', name: 'skin.zip', bytesBase64: 'UEsDBA==' },
    ]);
  });

  it('acks module uploads over Luna', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no http')));
    const { calls } = installService({ returnValue: true, body: '' });
    await ackPhoneModules(INFO, 'test-token', ['u1', 'u2']);
    expect(calls).toContainEqual({ method: 'ackModules', parameters: { token: 'test-token', ids: ['u1', 'u2'] } });
  });

  it('reads module actions over Luna and ignores malformed entries', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no http')));
    installService({ returnValue: true, body: '' });
    const actions = await fetchPhoneModuleActions(INFO, 'test-token');
    expect(actions).toEqual([
      { id: 'a1', moduleId: 'm1', action: 'enable' },
      { id: 'a2', moduleId: 'm2', action: 'delete' },
    ]);
  });

  it('acks module actions over Luna', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no http')));
    const { calls } = installService({ returnValue: true, body: '' });
    await ackPhoneModuleActions(INFO, 'test-token', ['a1']);
    expect(calls).toContainEqual({
      method: 'ackModuleActions',
      parameters: { token: 'test-token', ids: ['a1'] },
    });
  });

  it('pushes the backup archive over Luna', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no http')));
    const { calls } = installService({ returnValue: true, body: '' });
    await putPhoneBackup(INFO, 'test-token', 'b1', 'backup.zip', 'UEsDBA==');
    expect(calls).toContainEqual({
      method: 'putBackup',
      parameters: { token: 'test-token', id: 'b1', name: 'backup.zip', bytesBase64: 'UEsDBA==' },
    });
  });

  it('returns null pending import when nothing was uploaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no http')));
    installService({ returnValue: true, body: '' });
    await expect(pendingPhoneImport(INFO, 'test-token')).resolves.toBeNull();
  });

  it('acks the import over Luna', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no http')));
    const { calls } = installService({ returnValue: true, body: '' });
    await ackPhoneImport(INFO, 'test-token');
    expect(calls).toContainEqual({ method: 'ackImport', parameters: { token: 'test-token' } });
  });

  it('returns the pending import item over HTTP when present', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, item: { id: 'i1', name: 'restore.zip', bytesBase64: 'UEsDBA==' } }),
      }),
    );
    installService({ returnValue: true, body: '' });
    const item = await pendingPhoneImport(INFO, 'test-token');
    expect(item).toEqual({ id: 'i1', name: 'restore.zip', bytesBase64: 'UEsDBA==' });
  });
});
