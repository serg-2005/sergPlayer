/**
 * P0/P1 installer guards: module files are stored with chunked base64 (no
 * RangeError past ~64 KB) and archives whose decompressed content exceeds
 * 25 MB are rejected before anything is written.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { createHostDeps } from '../../src/modules/deps';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { moduleRecord } from '../../src/modules/registry';
import { base64ToBytes } from '../../src/core/utils';

const MODULE_ID = 't.bigfile';

/** UTF-8 bytes in the realm fflate accepts (mirrors backup.ts encode()). */
function bytes(text: string): Uint8Array {
  return new Uint8Array(strToU8(text));
}

function manifest(): Uint8Array {
  return bytes(
    JSON.stringify({
      schema: 1,
      kind: 'plugin',
      id: MODULE_ID,
      name: 'BigFile',
      version: '1.0.0',
      minApi: 1,
      entry: 'main.js',
    }),
  );
}

const ENTRY = "window.__spModuleRegister(function () { return {}; });";

beforeEach(async () => {
  await uninstallModule(MODULE_ID).catch(() => undefined);
});

describe('installModuleZip', () => {
  it('installs a module containing a file larger than 64 KB', async () => {
    const big = new Uint8Array(300 * 1024);
    for (let i = 0; i < big.length; i++) big[i] = i % 251;
    const zip = zipSync(
      {
        'manifest.json': manifest(),
        'main.js': bytes(ENTRY),
        'big.bin': big,
      },
      { level: 6 },
    );
    const res = await installModuleZip(zip, createHostDeps());
    expect(res.ok).toBe(true);

    const stored = moduleRecord(MODULE_ID);
    expect(stored).toBeDefined();
    const round = base64ToBytes(stored!.files['big.bin']);
    expect(round.length).toBe(big.length);
    expect(round[0]).toBe(0);
    expect(round[round.length - 1]).toBe((big.length - 1) % 251);
  });

  it('rejects archives whose decompressed content exceeds 25 MB', async () => {
    // 26 MB of zeros compresses to almost nothing, but the unpacked limit
    // must reject the archive before it is stored or activated.
    const zip = zipSync(
      {
        'manifest.json': manifest(),
        'main.js': bytes(ENTRY),
        'bomb.bin': new Uint8Array(26 * 1024 * 1024),
      },
      { level: 6 },
    );
    const res = await installModuleZip(zip, createHostDeps());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('25 МБ');
    expect(moduleRecord(MODULE_ID)).toBeUndefined();
  });
});
