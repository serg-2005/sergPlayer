/**
 * Parental control lives in an external module (modules/parental) — these
 * tests drive it through the module system exactly like the app does: the
 * directory is zipped with fflate, installed via installModuleZip, and the
 * module code runs through the loader's test hook (`window.__spTestExec`,
 * installed in tests/setup.ts because jsdom cannot execute blob: scripts).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import { createHostDeps } from '../../src/modules/deps';
import { createHostApi, hydrateModuleSettings, type HostApiDeps } from '../../src/modules/host-api';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { gates, menuItems } from '../../src/modules/registry';

const MODULE_ID = 'sp.parental';
const MODULE_DIR = join(process.cwd(), '..', 'modules', 'parental');

function buildParentalZip(): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'manifest.json': new Uint8Array(readFileSync(join(MODULE_DIR, 'manifest.json'))),
    'main.js': new Uint8Array(readFileSync(join(MODULE_DIR, 'main.js'))),
  };
  return zipSync(files, { level: 6 });
}

/**
 * Mirrors the module's own hashing: WebCrypto SHA-256 hex. Without
 * crypto.subtle the module refuses to hash at all (no plaintext fallback),
 * so the helper throws the same way.
 */
async function sha256ForTest(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  throw new Error('crypto.subtle unavailable in this test environment');
}

type InputQueue = (string | null)[];

/** Installs the module with a ui.input mock fed from `inputs` (FIFO). */
async function installWithInputs(inputs: () => InputQueue) {
  await uninstallModule(MODULE_ID).catch(() => undefined);
  const base = createHostDeps();
  const inputCalls: { title: string; options?: { language?: string; maxLength?: number; password?: boolean } }[] = [];
  const deps: HostApiDeps = {
    ...base,
    ui: {
      ...base.ui,
      input: vi.fn(async (title: string, _placeholder?: string, options?: { password?: boolean; maxLength?: number }) => {
        inputCalls.push({ title, options });
        const queue = inputs();
        return queue.shift() ?? null;
      }),
    },
  };
  const res = await installModuleZip(buildParentalZip(), deps);
  expect(res.ok).toBe(true);
  return { deps, inputCalls };
}

/** Overwrites the module's PIN settings (both keys, mirroring the KV cache). */
async function setPin(pinHash: string, enabled: boolean): Promise<void> {
  const api = createHostApi(MODULE_ID, createHostDeps());
  await hydrateModuleSettings(MODULE_ID);
  await api.settings.set('pinHash', pinHash);
  await api.settings.set('pinEnabled', enabled);
}

function parentalGate() {
  return gates.value.find((entry) => entry.id === 'parental');
}

beforeEach(async () => {
  await uninstallModule(MODULE_ID).catch(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parental gate', () => {
  it('passes without a configured PIN (gate is transparent)', async () => {
    const { inputCalls } = await installWithInputs(() => ['1234']);
    await setPin('', false);
    const gate = parentalGate();
    expect(gate).toBeDefined();
    await expect(gate!.check({ reason: 'startup' })).resolves.toBe(true);
    expect(inputCalls).toHaveLength(0);
  });

  it('passes when the PIN toggle is off even with a stored hash', async () => {
    await installWithInputs(() => ['1234']);
    await setPin(await sha256ForTest('1234'), false);
    const gate = parentalGate()!;
    await expect(gate.check({ reason: 'startup' })).resolves.toBe(true);
  });

  it('rejects a wrong PIN and accepts the right one afterwards', async () => {
    const queue: InputQueue = ['9999', '1234'];
    const { inputCalls } = await installWithInputs(() => queue);
    await setPin(await sha256ForTest('1234'), true);
    const gate = parentalGate()!;

    await expect(gate.check({ reason: 'startup' })).resolves.toBe(false);
    await expect(gate.check({ reason: 'relaunch' })).resolves.toBe(true);

    expect(inputCalls).toHaveLength(2);
    // PIN entry must be masked and capped at 8 characters.
    expect(inputCalls[0].options?.password).toBe(true);
    expect(inputCalls[0].options?.maxLength).toBe(8);
  });

  it('stays locked when the PIN dialog is cancelled', async () => {
    const queue: InputQueue = [null];
    await installWithInputs(() => queue);
    await setPin(await sha256ForTest('1234'), true);
    const gate = parentalGate()!;
    await expect(gate.check({ reason: 'startup' })).resolves.toBe(false);
  });

  it('locks for 30 seconds after 3 wrong attempts in a row', async () => {
    const queue: InputQueue = ['9999', '9999', '9999', '1234'];
    const { inputCalls } = await installWithInputs(() => queue);
    await setPin(await sha256ForTest('1234'), true);
    vi.useFakeTimers();
    try {
      const gate = parentalGate()!;
      for (let i = 0; i < 3; i++) {
        await expect(gate.check({ reason: 'startup' })).resolves.toBe(false);
      }
      expect(inputCalls).toHaveLength(3);
      // Locked: the next check is refused without prompting for a PIN.
      await expect(gate.check({ reason: 'startup' })).resolves.toBe(false);
      expect(inputCalls).toHaveLength(3);
      // After the lockout the gate asks again and the right PIN passes.
      vi.advanceTimersByTime(31_000);
      await expect(gate.check({ reason: 'startup' })).resolves.toBe(true);
      expect(inputCalls).toHaveLength(4);
      expect(queue).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('parental without WebCrypto', () => {
  let realHash = '';
  beforeAll(async () => {
    // Computed while the real WebCrypto still exists; the stub is installed
    // in beforeEach below and covers every test body.
    realHash = await sha256ForTest('1234');
  });

  beforeEach(() => {
    // No crypto.subtle: the module must refuse to set/verify PINs.
    vi.stubGlobal('crypto', { getRandomValues: vi.fn() });
  });

  it('refuses to save a PIN and stores nothing', async () => {
    const queue: InputQueue = ['4321', '4321'];
    await installWithInputs(() => queue);
    await setPin('', false);
    const menu = menuItems.value.find((entry) => entry.id === 'parental-set')!;
    await menu.onActivate();

    const api = createHostApi(MODULE_ID, createHostDeps());
    await hydrateModuleSettings(MODULE_ID);
    expect(String(api.settings.get('pinHash', ''))).toBe('');
    expect(api.settings.get('pinEnabled', false)).toBe(false);
    expect(queue).toHaveLength(0);
  });

  it('keeps the gate locked when hashing is unavailable', async () => {
    await installWithInputs(() => ['1234']);
    await setPin(realHash, true);
    const gate = parentalGate()!;
    await expect(gate.check({ reason: 'startup' })).resolves.toBe(false);
  });
});

describe('parental menu (change PIN)', () => {
  it('stores the SHA-256 hash, never the plaintext PIN', async () => {
    // No PIN configured yet: the flow asks for the new PIN twice.
    const queue: InputQueue = ['4321', '4321'];
    await installWithInputs(() => queue);
    await setPin('', false);
    const menu = menuItems.value.find((entry) => entry.id === 'parental-set');
    expect(menu).toBeDefined();
    await menu!.onActivate();

    const api = createHostApi(MODULE_ID, createHostDeps());
    await hydrateModuleSettings(MODULE_ID);
    const stored = String(api.settings.get('pinHash', ''));
    expect(stored).not.toBe('');
    expect(stored).not.toBe('4321'); // never plaintext (v3 bug fixed)
    expect(stored).toBe(await sha256ForTest('4321'));
    expect(api.settings.get('pinEnabled', false)).toBe(true);
  });

  it('requires the current PIN before changing it', async () => {
    const queue: InputQueue = ['9999']; // wrong current PIN → aborts
    await installWithInputs(() => queue);
    await setPin(await sha256ForTest('1234'), true);
    const menu = menuItems.value.find((entry) => entry.id === 'parental-set')!;
    await menu.onActivate();

    // Nothing changed and no further prompts were shown.
    const api = createHostApi(MODULE_ID, createHostDeps());
    await hydrateModuleSettings(MODULE_ID);
    expect(String(api.settings.get('pinHash', ''))).toBe(await sha256ForTest('1234'));
    expect(queue).toHaveLength(0);
  });

  it('rejects mismatched repeats', async () => {
    const queue: InputQueue = ['1111', '2222'];
    await installWithInputs(() => queue);
    await setPin('', false);
    const menu = menuItems.value.find((entry) => entry.id === 'parental-set')!;
    await menu.onActivate();

    const api = createHostApi(MODULE_ID, createHostDeps());
    await hydrateModuleSettings(MODULE_ID);
    expect(String(api.settings.get('pinHash', ''))).toBe('');
    expect(api.settings.get('pinEnabled', false)).toBe(false);
  });
});
