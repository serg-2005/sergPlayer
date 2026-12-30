/**
 * Blocking stand — edge-gateway cascade + parser fallback (vitest/jsdom).
 * Loads the REAL module code (modules/edge-gateway/main.js, modules/rutor/main.js)
 * with a fake sp whose only network exit (sp.http.fetchText / global fetch) is
 * mocked per-gateway. Verifies the actual failover logic, not a copy of it.
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const EDGE_MAIN = join(__dirname, '..', '..', '..', 'modules', 'edge-gateway', 'main.js');
const RUTOR_MAIN = join(__dirname, '..', '..', '..', 'modules', 'rutor', 'main.js');

const GW = [
  'https://sp-edge-gw1.sp-edge-net.workers.dev',
  'https://sp-edge-gw2.sp-edge-net.workers.dev',
  'https://sp-edge-gw-se.vercel.app',
  'https://sp-edge-gw-uk.vercel.app',
  'https://sp-edge-gw-nf.netlify.app',
  'https://sp-edge-gw-de.vercel.app',
  'https://vbinsnzkrfnxursifxni.supabase.co/functions/v1/proxy',
];

function execModule(code: string) {
  // eslint-disable-next-line no-new-func
  new Function(code)();
}

/** Load the real edge-gateway module; capture its relay. fetchText simulates
 *  each gateway by endpoint prefix; records tried gateways + hop timeouts. */
function loadEdge(enabled: boolean | undefined, behavior: (idx: number) => Promise<string>) {
  let relay: any = null;
  const settings: Record<string, unknown> = enabled === undefined ? {} : { enabled };
  const tried: { idx: number; timeoutMs: number }[] = [];
  const sp = {
    settings: {
      get: (k: string, d: unknown) => (k in settings ? settings[k] : d),
      set: async (k: string, v: unknown) => { settings[k] = v; },
    },
    http: {
      fetchText: async (endpoint: string, opts: any) => {
        const idx = GW.findIndex((g) => endpoint.startsWith(g));
        tried.push({ idx, timeoutMs: opts && opts.timeoutMs });
        return behavior(idx);
      },
    },
    registerNetworkRelay: (def: any) => { relay = def; },
    registerSettings: () => {},
  };
  (window as any).__spModuleRegister = (fn: (api: typeof sp) => void) => fn(sp);
  execModule(readFileSync(EDGE_MAIN, 'utf8'));
  return { relay, settings, tried };
}

const netErr = () => Object.assign(new Error('blocked'), { kind: 'network' });
const httpErr = (status: number) => Object.assign(new Error('HTTP ' + status + ' x'), { kind: 'http' });

describe('edge cascade: enabled gate', () => {
  it('is ON by default — match() accepts an allow-listed host', () => {
    const { relay } = loadEdge(undefined, async () => 'HTML');
    expect(relay.match('https://rutor.info/')).toBe(true);
  });
  it('when explicitly disabled, match() refuses even an allow-listed host', () => {
    const { relay } = loadEdge(false, async () => 'HTML');
    expect(relay.match('https://rutor.info/')).toBe(false);
  });
  it('when enabled, matches allow-listed host but not private/loopback/gateway URLs', () => {
    const { relay } = loadEdge(true, async () => 'HTML');
    expect(relay.match('https://rutor.info/')).toBe(true);
    expect(relay.match('http://192.168.1.5/')).toBe(false);
    expect(relay.match('http://127.0.0.1:8977/')).toBe(false);
    expect(relay.match(GW[0] + '/proxy?url=x')).toBe(false); // loop guard
    expect(relay.match('https://not-allowed.example/')).toBe(false);
  });
});

describe('edge cascade: failover', () => {
  it('all alive → returns first-in-order and records activeGateway', async () => {
    const { relay, settings, tried } = loadEdge(true, async () => 'HTML');
    const out = await relay.fetchText('https://rutor.info/', {});
    expect(out).toBe('HTML');
    expect(tried.length).toBe(1);
    expect(settings.activeGateway).toBeTruthy();
  });

  it('ONE alive (last) → reaches it through all dead hops; hop timeouts 4800…10000', async () => {
    const alive = 6;
    const { relay, tried } = loadEdge(true, async (idx) => (idx === alive ? 'HTML' : Promise.reject(netErr())));
    const out = await relay.fetchText('https://rutor.info/', {});
    expect(out).toBe('HTML');
    expect(tried.map((t) => t.idx)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // worst-case latency derived from constants (no real 39 s wait):
    const latency = tried.slice(0, -1).reduce((s, t) => s + t.timeoutMs, 0) + tried[tried.length - 1].timeoutMs;
    expect(tried.slice(0, -1).every((t) => t.timeoutMs === 4800)).toBe(true);
    expect(tried[tried.length - 1].timeoutMs).toBe(10000);
    expect(latency).toBe(6 * 4800 + 10000); // ≈ 38.8 s
  });

  it('all dead → tries every gateway (incl. cooled) and throws, no fast-fail', async () => {
    const { relay, tried } = loadEdge(true, async () => Promise.reject(netErr()));
    await expect(relay.fetchText('https://rutor.info/', {})).rejects.toBeTruthy();
    expect(tried.length).toBe(7);
  });

  it('400/404/410 are fatal (no retry); 503/403/429 retry next gateway', async () => {
    for (const fatal of [400, 404, 410]) {
      const { relay, tried } = loadEdge(true, async (idx) => (idx === 0 ? Promise.reject(httpErr(fatal)) : 'HTML'));
      await expect(relay.fetchText('https://rutor.info/', {})).rejects.toBeTruthy();
      expect(tried.length).toBe(1); // stopped immediately
    }
    for (const retry of [503, 403, 429]) {
      const { relay, tried } = loadEdge(true, async (idx) => (idx === 0 ? Promise.reject(httpErr(retry)) : 'HTML'));
      const out = await relay.fetchText('https://rutor.info/', {});
      expect(out).toBe('HTML');
      expect(tried.map((t) => t.idx)).toEqual([0, 1]);
    }
  });

  it('workers.dev target → non-workers gateways go first', async () => {
    const { relay, tried } = loadEdge(true, async () => 'HTML');
    await relay.fetchText('https://sergplayer-catalog.alconet.workers.dev/x', {});
    // first tried must be a non-workers gateway (idx >= 2)
    expect(tried[0].idx).toBeGreaterThanOrEqual(2);
  });

  it('cooldown: a failed gateway goes last within 5 min, re-promoted after', async () => {
    const nowSpy = vi.spyOn(Date, 'now');
    let t = 1_000_000;
    nowSpy.mockImplementation(() => t);
    let aliveIdx = 1; // phase 1: gateway 1 alive, 0 fails → cooldown[0] set
    const behavior = async (idx: number) => (idx === aliveIdx ? 'HTML' : Promise.reject(netErr()));
    try {
      const { relay, tried } = loadEdge(true, behavior);
      await relay.fetchText('https://rutor.info/', {}); // tries 0 (fail), 1 (ok)
      expect(tried.map((x) => x.idx)).toEqual([0, 1]);
      // phase 2: within cooldown, ALL dead → cooled 0 must be tried strictly last
      aliveIdx = -1;
      tried.length = 0;
      await expect(relay.fetchText('https://rutor.info/', {})).rejects.toBeTruthy();
      expect(tried[tried.length - 1].idx).toBe(0);
      // phase 3: past cooldown, ALL dead → 0 is active again (not forced to tail)
      t += 5 * 60 * 1000 + 1;
      tried.length = 0;
      await expect(relay.fetchText('https://rutor.info/', {})).rejects.toBeTruthy();
      expect(tried[tried.length - 1].idx).not.toBe(0);
      expect(tried.map((x) => x.idx)).toContain(0);
    } finally {
      nowSpy.mockRestore();
    }
  });
});

describe('relay timeoutMs forwarding and image fallback priority', () => {
  it('fetchViaNetworkRelay forwards timeoutMs to the relay', async () => {
    const { registerNetworkRelay } = await import('../../src/modules/registry');
    const { fetchViaNetworkRelay } = await import('../../src/core/network-relay');
    let captured: any = null;
    registerNetworkRelay({
      moduleId: 'test-mod',
      id: 'test-relay',
      match: () => true,
      fetchText: async (_url: string, opts: any) => { captured = opts; return 'x'; },
      proxyTemplate: () => '',
    });
    await fetchViaNetworkRelay('https://rutor.info/', {
      headers: {},
      post: { body: 'b' },
      withCookies: false,
      timeoutMs: 40_000,
    });
    expect(captured).toBeTruthy();
    expect(captured.timeoutMs).toBe(40_000);
    expect(captured.method).toBe('POST');
  });

  it('tryImageRelayFallback runs lower imagePriority relays first', async () => {
    const { deregisterModule, registerNetworkRelay } = await import('../../src/modules/registry');
    const { tryImageRelayFallback } = await import('../../src/core/network-relay');
    deregisterModule('test-mod');
    const calls: string[] = [];
    registerNetworkRelay({
      moduleId: 'test-img-edge',
      id: 'edge-like',
      match: () => false,
      fetchText: async () => '',
      imageUrl: (url: string, attempt: number) => {
        calls.push(`edge:${attempt}`);
        return attempt === 0 ? `https://gw.example/img?u=${encodeURIComponent(url)}` : null;
      },
    });
    registerNetworkRelay({
      moduleId: 'test-img-mirror',
      id: 'mirror-like',
      imagePriority: 1,
      match: () => false,
      fetchText: async () => '',
      imageUrl: (url: string, attempt: number) => {
        calls.push(`mirror:${attempt}`);
        return attempt === 0 ? `https://mirror.example/${url.split('/').pop()}` : null;
      },
    });
    try {
      const img = document.createElement('img');
      const ok1 = tryImageRelayFallback(img, 'https://origin.example/poster.jpg');
      expect(ok1).toBe(true);
      expect(img.src).toBe('https://mirror.example/poster.jpg');
      const ok2 = tryImageRelayFallback(img, 'https://origin.example/poster.jpg');
      expect(ok2).toBe(true);
      expect(img.src).toContain('https://gw.example/img?u=');
      const ok3 = tryImageRelayFallback(img, 'https://origin.example/poster.jpg');
      expect(ok3).toBe(false);
      expect(calls).toEqual(['mirror:0', 'mirror:1', 'edge:0', 'edge:1']);
    } finally {
      deregisterModule('test-img-edge');
      deregisterModule('test-img-mirror');
    }
  });
});

/** Load the real rutor module with a fake sp; capture its parser def. */
function loadRutor(handlers: {
  proxyTemplate?: string;
  fetchProxied?: (url: string) => Promise<string>;
  fetchText?: (url: string) => Promise<string>;
}) {
  let parser: any = null;
  const calls: string[] = [];
  const sp = {
    config: { proxyTemplate: () => handlers.proxyTemplate ?? '', timeoutSec: () => 30 },
    http: {
      fetchProxied: async (url: string) => { calls.push('proxied:' + url); return (handlers.fetchProxied ?? (() => Promise.reject(netErr())))(url); },
      fetchText: async (url: string) => { calls.push('text:' + url); return (handlers.fetchText ?? (() => Promise.reject(netErr())))(url); },
    },
    utils: { cleanLabel: (s: string) => String(s || '') },
    locale: () => 'ru',
    t: (k: string) => k,
    registerParser: (def: any) => { parser = def; },
    registerCardSearcher: () => {},
  };
  (window as any).__spModuleRegister = (fn: (api: typeof sp) => void) => fn(sp);
  execModule(readFileSync(RUTOR_MAIN, 'utf8'));
  return { parser, calls };
}

describe('rutor fallback chain under site block', () => {
  const INPUT = 'rutor://torrent/12345';
  const URL = 'https://rutor.info/torrent/12345';
  it('proxyTemplate empty (webOS) → fetchProxied (cascade) is the first hop', async () => {
    const { parser, calls } = loadRutor({ fetchProxied: async () => '<html></html>' });
    try { await parser.loadItemInfo(INPUT); } catch { /* parsing irrelevant */ }
    expect(calls[0]).toBe('proxied:' + URL);
  });
  it('proxied fails → direct fetchText saves before allorigins', async () => {
    const { parser, calls } = loadRutor({
      fetchProxied: () => Promise.reject(netErr()),
      fetchText: async (url) => (url === URL ? '<html></html>' : Promise.reject(netErr())),
    });
    try { await parser.loadItemInfo(INPUT); } catch { /* parsing irrelevant */ }
    expect(calls).toEqual(['proxied:' + URL, 'text:' + URL]);
  });
  it('all hops fail → human-readable error, allorigins tried last', async () => {
    const { parser, calls } = loadRutor({});
    await expect(parser.loadItemInfo(INPUT)).rejects.toThrow(/rutor\.info не открылся/);
    expect(calls.some((c) => c.startsWith('text:https://api.allorigins.win/'))).toBe(true);
  });
  it('primary domain blocked → mirror (rutor.is) saves the page', async () => {
    const { parser, calls } = loadRutor({
      fetchProxied: async (url) => (url.includes('rutor.is') ? '<html></html>' : Promise.reject(netErr())),
      fetchText: async (url) => (url.includes('rutor.is') ? '<html></html>' : Promise.reject(netErr())),
    });
    try { await parser.loadItemInfo(INPUT); } catch { /* parsing irrelevant */ }
    expect(calls).toContain('proxied:' + URL); // primary tried first
    expect(calls).toContain('proxied:https://rutor.is/torrent/12345'); // mirror reached
  });
});