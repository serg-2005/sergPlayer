#!/usr/bin/env node
/**
 * Builds the sergPlayer ipk with ares-package.
 *
 * ONE store-distribution ipk: `ares-package MyTVApp service -o .` →
 * `com.serg4.player_<version>_all.ipk` in the repo root.
 *
 * The ipk contains the app and the generic phone service (com.serg4.player.phone)
 * and NOTHING torrent-specific. Torrent capability arrives through the ordinary
 * module channel: the user installs `sp.torrent.local` (modules/torrent-local),
 * whose self-contained engine bundle runs inside the phone service's generic
 * Node host. No root, no second ipk, no external TorrServer required; without
 * the module the app behaves exactly like the clean player (external TorrServer
 * via sp.torrserve).
 *
 * Usage:
 *   node tools/package-variants.mjs
 *
 * ares-package must be on PATH (webOS CLI tools). It is invoked through a shell
 * so the Windows .cmd shim resolves correctly.
 */
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

function run(command, cmdArgs, opts = {}) {
  const result = spawnSync(command, cmdArgs, { cwd: ROOT, shell: true, stdio: 'inherit', ...opts });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

// Verify ares-package is available before doing any work.
const probe = spawnSync('ares-package', ['--help'], { cwd: ROOT, shell: true, stdio: 'ignore' });
if (probe.error || (probe.status !== 0 && probe.status !== null)) {
  console.error('ares-package не найден в PATH. Установите webOS CLI (ares-package) и повторите.');
  console.error('ares-package not found on PATH. Install the webOS CLI tools and retry.');
  process.exit(1);
}

console.log('→ store ipk: ares-package MyTVApp service -o .');
const code = run('ares-package', ['MyTVApp', 'service', '-o', '.']);
if (code !== 0) {
  console.error('ares-package завершился с ошибкой');
  process.exit(code);
}

console.log('\nГотово / Done:');
console.log('  com.serg4.player_<version>_all.ipk (в корне; приложение + phone-сервис, без torrent-кода)');
console.log('  Torrent: установите модуль modules/dist/sp.torrent.local-<version>.zip (движок внутри модуля).');
