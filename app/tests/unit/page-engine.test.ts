/**
 * The page engine (modules/page-engine) and its parsers (modules/liftw,
 * modules/rutor) are external modules. These tests cover the mechanics that
 * previously lived in data/parsers/page-parsers.ts and the temporary built-in
 * page engine: engine↔parser coupling, disabling the engine silences its
 * parsers, and the proxyHosts whitelist collection.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { loadSourceContent } from '../../src/data/source-loader';
import { createHostDeps } from '../../src/modules/deps';
import { installModuleZip, setModuleEnabled, uninstallModule } from '../../src/modules/installer';
import {
  collectProxyHosts,
  engineForSource,
  onModulesChanged,
  parserForUrl,
} from '../../src/modules/registry';

const ENGINE_ID = 'sp.engine.page';
const LIFTW_ID = 'sp.parser.liftw';
const RUTOR_ID = 'sp.parser.rutor';
const MODULES_ROOT = join(process.cwd(), '..', 'modules');

function buildModuleZip(id: string): Uint8Array {
  const dir = join(MODULES_ROOT, id);
  return zipSync(
    {
      'manifest.json': new Uint8Array(readFileSync(join(dir, 'manifest.json'))),
      'main.js': new Uint8Array(readFileSync(join(dir, 'main.js'))),
    },
    { level: 6 },
  );
}

async function installAll(): Promise<void> {
  await uninstallModule(RUTOR_ID);
  await uninstallModule(LIFTW_ID);
  await uninstallModule(ENGINE_ID);
  expect((await installModuleZip(buildModuleZip('page-engine'), createHostDeps())).ok).toBe(true);
  expect((await installModuleZip(buildModuleZip('liftw'), createHostDeps())).ok).toBe(true);
  expect((await installModuleZip(buildModuleZip('rutor'), createHostDeps())).ok).toBe(true);
}

beforeAll(async () => {
  await installAll();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('page engine and its parsers', () => {
  it('claims catalog site URLs and parses them through the parser', async () => {
    const engine = engineForSource({ type: 'auto', url: 'https://rutor.info/' });
    expect(engine?.id).toBe('page');
    const playlist = await engine!.parse({ sourceId: 'src', url: 'https://rutor.info/', type: 'auto', options: {} });
    expect(playlist.type).toBe('fxml');
    expect(playlist.items).toHaveLength(7);
  });

  it('parsers do not work without the page engine', async () => {
    await setModuleEnabled(ENGINE_ID, false, createHostDeps());
    try {
      // The parser registrations stay, but they are ignored while their
      // engine is not registered (i.e. disabled).
      expect(parserForUrl('rutor://browse/1/1')).toBeUndefined();
      expect(parserForUrl('https://liftw.ws/reco.html')).toBeUndefined();
      expect(engineForSource({ type: 'auto', url: 'https://rutor.info/' })).toBeUndefined();
      // Nothing claims the URL anymore, so the loader downloads and sniffs;
      // the unknown payload does not match any engine.
      vi.stubGlobal('fetch', async () => new Response('hello', { status: 200 }));
      await expect(loadSourceContent('src', 'https://rutor.info/', 'auto')).rejects.toThrow(/формат/);
    } finally {
      await setModuleEnabled(ENGINE_ID, true, createHostDeps());
    }
    // Re-enabled: the engine claims again and the parser answers.
    expect(parserForUrl('rutor://browse/1/1')?.id).toBe(RUTOR_ID);
    expect(parserForUrl('https://liftw.ws/reco.html')?.id).toBe(LIFTW_ID);
  });

  it('disabling a parser module removes its registrations', async () => {
    await setModuleEnabled(RUTOR_ID, false, createHostDeps());
    try {
      expect(parserForUrl('rutor://browse/1/1')).toBeUndefined();
      // The liftw parser is untouched.
      expect(parserForUrl('https://liftw.ws/reco.html')?.id).toBe(LIFTW_ID);
    } finally {
      await setModuleEnabled(RUTOR_ID, true, createHostDeps());
    }
  });
});

describe('proxyHosts whitelist collection', () => {
  it('collects proxyHosts from enabled modules', () => {
    expect(collectProxyHosts()).toEqual(['rutor.info', 'rutor.is', 'd.rutor.info', 'd.rutor.is']);
  });

  it('drops hosts of a disabled module and restores them on enable', async () => {
    await setModuleEnabled(RUTOR_ID, false, createHostDeps());
    expect(collectProxyHosts()).toEqual([]);
    await setModuleEnabled(RUTOR_ID, true, createHostDeps());
    expect(collectProxyHosts()).toEqual(['rutor.info', 'rutor.is', 'd.rutor.info', 'd.rutor.is']);
  });

  it('notifies onModulesChanged on install and uninstall', async () => {
    const changes: string[][] = [];
    const unsubscribe = onModulesChanged(() => changes.push(collectProxyHosts()));
    try {
      await uninstallModule(RUTOR_ID);
      expect(changes[changes.length - 1]).toEqual([]);
      expect((await installModuleZip(buildModuleZip('rutor'), createHostDeps())).ok).toBe(true);
      expect(changes[changes.length - 1]).toEqual(['rutor.info', 'rutor.is', 'd.rutor.info', 'd.rutor.is']);
    } finally {
      unsubscribe();
    }
  });
});
