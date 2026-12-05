import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { registerBuiltinEngines } from '../src/data/engines';
import type { HostApiDeps } from '../src/modules/host-api';
import { installModuleZip } from '../src/modules/installer';
import { registerBuiltin } from '../src/modules/registry';

// The app registers built-in engines in modules/bootstrap.ts (initBuiltinModules)
// before the first render; unit tests never run that boot, so mirror it here.
// registerBuiltin also keeps the defs so a disabled built-in can be re-enabled.
for (const def of registerBuiltinEngines()) registerBuiltin(def);

// jsdom lacks a few browser APIs used by the UI modules under test.
if (!('ResizeObserver' in globalThis)) {
  class ResizeObserverMock {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverMock;
}

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

// ─── the TorrServe plugin (modules/torrserve) is an external module ─────────
// Unit tests install it the same way the app does (zip → installer → loader).
// jsdom cannot execute blob:-URL scripts, so the module loader runs module code
// through `window.__spTestExec` (see app/src/modules/loader.ts); the hook
// executes the classic script via `new Function`.
(globalThis as unknown as Record<string, unknown>).__spTestExec = (code: string) => {
  new Function(code)();
};

// Deliberately minimal deps: importing the real createHostDeps here would
// pull media/player (and the real hls.js) into every test file's module
// graph before vi.mock('hls.js') runs. The TorrServe plugin does not touch
// ui/player during registration, so stubs are enough at boot time.
const testDeps: HostApiDeps = {
  ui: {
    toast: () => {},
    confirm: async () => false,
    select: async () => null,
    input: async () => null,
  },
  openPlayer: () => {},
  listSources: () => [],
};

const TORRSERVE_DIR = join(process.cwd(), '..', 'modules', 'torrserve');

function buildTorrserveZip(): Uint8Array {
  // fflate's zipSync checks `instanceof Uint8Array`; in the jsdom environment
  // both `strToU8` and Node Buffers come from foreign realms and fail that
  // check, so the files are copied into the environment's own Uint8Array.
  const files: Record<string, Uint8Array> = {
    'manifest.json': new Uint8Array(readFileSync(join(TORRSERVE_DIR, 'manifest.json'))),
    'main.js': new Uint8Array(readFileSync(join(TORRSERVE_DIR, 'main.js'))),
  };
  return zipSync(files, { level: 6 });
}

await installModuleZip(buildTorrserveZip(), testDeps);
