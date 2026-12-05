import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const service = require('../../../service/phone-service.js') as {
  cleanItem: (payload: unknown) => Record<string, unknown> | null;
  cleanModules: (list: unknown) => Record<string, unknown>[];
  cleanModuleInfo: (payload: unknown) => Record<string, unknown> | null;
  cleanModuleAction: (payload: unknown) => Record<string, unknown> | null;
  decodeBase64: (value: unknown) => Buffer | null;
  lanIps: () => string[];
  isAllowedTarget: (value: unknown) => boolean;
  allowedHosts: () => string[];
  setProxyHosts: (hosts: unknown) => void;
  orderAddresses: <T extends { address?: string; family?: number }>(list: T[]) => T[];
  reachableLookup: (
    port: number,
    timeoutMs?: number,
  ) => (hostname: string, options: unknown, callback: (error: Error | null, address?: string) => void) => void;
};

describe('TV phone service', () => {
  it('accepts and trims a playlist submission', () => {
    expect(
      service.cleanItem({
        url: ' http://192.168.1.82/test.xml ',
        name: '  Телефон ',
        type: 'm3u',
        epgUrl: 'http://guide.test/tv.xml',
        username: '',
        password: '',
      }),
    ).toMatchObject({
      url: 'http://192.168.1.82/test.xml',
      name: 'Телефон',
      type: 'm3u',
      epgUrl: 'http://guide.test/tv.xml',
      username: '',
      password: '',
    });
  });

  it('rejects a malformed URL and defaults an unknown type', () => {
    expect(service.cleanItem({ url: 'javascript:alert(1)' })).toBeNull();
    expect(service.cleanItem({ url: 'http://host/list.m3u', type: 'bad' })).toMatchObject({ type: 'auto' });
  });

  it('reports only IPv4 addresses', () => {
    for (const ip of service.lanIps()) expect(ip).toMatch(/^\d{1,3}(\.\d{1,3}){3}$/);
  });

  it('restricts the loopback fetch proxy to the dynamic whitelist', () => {
    service.setProxyHosts(['rutor.info', 'rutor.is']);
    expect(service.allowedHosts()).toEqual(['rutor.info', 'rutor.is']);
    expect(service.isAllowedTarget('https://rutor.info/kino')).toBe(true);
    expect(service.isAllowedTarget('http://rutor.is/torrent/1')).toBe(true);
    expect(service.isAllowedTarget('https://sub.rutor.info/x')).toBe(true);
    expect(service.isAllowedTarget('https://rutor.info.evil.example/')).toBe(false);
    expect(service.isAllowedTarget('https://example.com/')).toBe(false);
    expect(service.isAllowedTarget('file:///etc/passwd')).toBe(false);
    expect(service.isAllowedTarget('')).toBe(false);
  });

  it('ignores ports, drops malformed hosts and deduplicates the list', () => {
    service.setProxyHosts([' Site.example ', 'SITE.EXAMPLE', 'host:8080', 'a/b', '']);
    expect(service.allowedHosts()).toEqual(['site.example']);
    expect(service.isAllowedTarget('https://site.example:8443/page')).toBe(true);
  });

  it('disables the proxy when the whitelist is empty', () => {
    service.setProxyHosts([]);
    expect(service.allowedHosts()).toEqual([]);
    expect(service.isAllowedTarget('https://rutor.info/kino')).toBe(false);
    expect(service.isAllowedTarget('https://example.com/')).toBe(false);
  });
});

describe('TV phone service modules & backup helpers', () => {
  it('cleans a module list, trimming fields and dropping malformed entries', () => {
    const list = service.cleanModules([
      { id: ' m1 ', name: ' Имя ', kind: 'engine', version: ' 1.0 ', enabled: true, builtin: false },
      { id: 'bad-kind', name: 'x', kind: 'other', version: '1', enabled: true, builtin: true },
      { id: 'bad-bool', name: 'x', kind: 'plugin', version: '1', enabled: 'yes', builtin: false },
      { id: '', name: 'x', kind: 'skin', version: '1', enabled: true, builtin: true },
      null,
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual({
      id: 'm1',
      name: 'Имя',
      kind: 'engine',
      version: '1.0',
      enabled: true,
      builtin: false,
    });
    expect(service.cleanModuleInfo({ id: 'a', name: 'b', kind: 'parser', version: 'v', enabled: true, builtin: true })).toMatchObject({
      kind: 'parser',
    });
  });

  it('accepts only enable/disable/delete module actions with a module id', () => {
    expect(service.cleanModuleAction({ moduleId: 'm1', action: 'enable' })).toMatchObject({
      moduleId: 'm1',
      action: 'enable',
    });
    expect(service.cleanModuleAction({ moduleId: 'm1', action: 'ban' })).toBeNull();
    expect(service.cleanModuleAction({ moduleId: '', action: 'delete' })).toBeNull();
    expect(service.cleanModuleAction(null)).toBeNull();
  });

  it('strictly decodes base64 and rejects garbage', () => {
    expect(service.decodeBase64(Buffer.from('backup-bytes').toString('base64'))).toEqual(
      Buffer.from('backup-bytes'),
    );
    expect(service.decodeBase64('!!!not-base64!!!')).toBeNull();
    expect(service.decodeBase64('')).toBeNull();
    expect(service.decodeBase64(12345)).toBeNull();
  });
});

describe('TV phone service DNS stage', () => {
  it('fails a hung lookup on its own timeout instead of waiting forever', async () => {
    const dns = require('node:dns') as { lookup: (...args: unknown[]) => void };
    const original = dns.lookup;
    // A dead resolver: never answers, so only the internal timer can settle it.
    dns.lookup = () => undefined;
    try {
      const started = Date.now();
      const error = await new Promise<Error | null>((resolve) => {
        const lookup = service.reachableLookup(80, 40);
        lookup('hang.test.invalid', {}, (err) => resolve(err));
      });
      expect(error).toBeInstanceOf(Error);
      expect(error?.message).toMatch(/вовремя/);
      expect(Date.now() - started).toBeLessThan(2000);
    } finally {
      dns.lookup = original;
    }
  });
});

/** Minimal stand-in for the socket net.connect returns. */
class FakeSocket extends EventEmitter {
  host: string;
  timeoutMs: number | null = null;
  destroyed = false;
  private timeoutHandler: (() => void) | null = null;

  constructor(host: string) {
    super();
    this.host = host;
  }

  setTimeout(ms: number, handler: () => void) {
    this.timeoutMs = ms;
    this.timeoutHandler = handler;
    return this;
  }

  fireTimeout() {
    if (this.timeoutHandler) this.timeoutHandler();
  }

  destroy() {
    this.destroyed = true;
  }
}

type ConnectOptions = { host: string; port: number };
type DnsLookupArgs = [
  hostname: string,
  options: { all?: boolean },
  callback: (error: Error | null, addressOrList?: unknown, family?: number) => void,
];

describe('TV phone service address ordering', () => {
  it('tries IPv4 before IPv6 and keeps the original order inside a family', () => {
    const list = [
      { address: '2a06:98c1:3121::1', family: 6 },
      { address: '188.114.96.3', family: 4 },
      { address: '2a06:98c1:3120::2', family: 6 },
      { address: '188.114.97.3', family: 4 },
    ];
    expect(service.orderAddresses(list).map((item) => item.address)).toEqual([
      '188.114.96.3',
      '188.114.97.3',
      '2a06:98c1:3121::1',
      '2a06:98c1:3120::2',
    ]);
    // Entries without a family are classified by their text form.
    expect(service.orderAddresses([{ address: '::1' }, { address: '10.0.0.1' }]).map((item) => item.address)).toEqual([
      '10.0.0.1',
      '::1',
    ]);
    expect(service.orderAddresses([])).toEqual([]);
  });

  it('picks a live IPv4 address without waiting on a dead IPv6 one first', async () => {
    const dnsModule = require('node:dns') as { lookup: (...args: DnsLookupArgs) => void };
    const netModule = require('node:net') as unknown as {
      isIP: (value: string) => number;
      connect: (options: ConnectOptions) => FakeSocket;
    };
    const originalLookup = dnsModule.lookup;
    const originalConnect = netModule.connect;
    const deadV6 = '2a06:98c1:3121::1';
    const liveV4 = '188.114.96.3';
    const sockets: FakeSocket[] = [];
    dnsModule.lookup = (...args: DnsLookupArgs) => {
      const [, options, callback] = args;
      if (options && options.all) {
        callback(null, [
          { address: deadV6, family: 6 },
          { address: liveV4, family: 4 },
        ]);
        return;
      }
      callback(null, liveV4, 4);
    };
    netModule.connect = (options) => {
      const socket = new FakeSocket(options.host);
      sockets.push(socket);
      if (options.host === liveV4) setImmediate(() => socket.emit('connect'));
      return socket;
    };
    try {
      const started = Date.now();
      const address = await new Promise<string>((resolve) => {
        const lookup = service.reachableLookup(8443, 15000);
        lookup('order.test.invalid', {}, (_error, resolved) => resolve(String(resolved || '')));
      });
      const elapsed = Date.now() - started;
      expect(address).toBe(liveV4);
      // The dead IPv6 address never costs its 2 s timeout: IPv4 is probed first.
      expect(elapsed).toBeLessThan(3000);
      expect(sockets.map((socket) => socket.host)).toEqual([liveV4]);
    } finally {
      dnsModule.lookup = originalLookup;
      netModule.connect = originalConnect;
    }
  });

  it('allows 2 s per dead address before moving on', async () => {
    const dnsModule = require('node:dns') as { lookup: (...args: DnsLookupArgs) => void };
    const netModule = require('node:net') as unknown as {
      isIP: (value: string) => number;
      connect: (options: ConnectOptions) => FakeSocket;
    };
    const originalLookup = dnsModule.lookup;
    const originalConnect = netModule.connect;
    const deadV6 = '2a06:98c1:3121::1';
    const fallbackV4 = '188.114.96.3';
    let probed: FakeSocket | null = null;
    dnsModule.lookup = (...args: DnsLookupArgs) => {
      const [, options, callback] = args;
      if (options && options.all) {
        callback(null, [{ address: deadV6, family: 6 }]);
        return;
      }
      callback(null, fallbackV4, 4);
    };
    netModule.connect = (options) => {
      const socket = new FakeSocket(options.host);
      probed = socket;
      return socket;
    };
    try {
      const address = await new Promise<string>((resolve) => {
        const lookup = service.reachableLookup(9443, 15000);
        lookup('probe.test.invalid', {}, (_error, resolved) => resolve(String(resolved || '')));
        // dns.lookup above is synchronous, so the single dead address is already
        // being probed: fire its timer instead of waiting two real seconds.
        const socket = probed as FakeSocket | null;
        if (socket) socket.fireTimeout();
      });
      expect((probed as unknown as FakeSocket).timeoutMs).toBe(2000);
      expect(address).toBe(fallbackV4);
    } finally {
      dnsModule.lookup = originalLookup;
      netModule.connect = originalConnect;
    }
  });
});
