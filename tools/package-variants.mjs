#!/usr/bin/env node
/**
 * Builds the sergPlayer ipk variants with ares-package.
 *
 *   node tools/package-variants.mjs          store ipk (empty shell)
 *   node tools/package-variants.mjs --clean  clean GitHub ipk (only legal core modules, no sp.torrserve, no piracy parsers/searchers)
 *   node tools/package-variants.mjs --full   clean full ipk (all modules except nnmclub, no dev playlist, starter Cloudflare Home catalog, JacRed = jac.red)
 *   node tools/package-variants.mjs --home   home full ipk (all modules incl. nnmclub + demo playlist)
 *
 * Both modes rebuild the app first with VITE_STORE=1, so the developer test
 * playlist and demo sources never reach a package. The store package is the
 * ordinary distribution: app + generic phone service, no parsers and no
 * torrent code (modules arrive through the usual install channel).
 *
 * The full package copies the built app to a temporary directory, adds
 * `modules/` with the freshest `modules/dist/<id>-<version>.zip` for every
 * module plus `modules/modules-manifest.json`, marks index.html with
 * `<meta name="sp-full">` and packages that directory. On the first launch
 * the app installs those archives through the normal installer path
 * (app/src/core/embedded-modules.ts).
 *
 * The store ipk is preserved when --full runs after the store command: it is
 * copied aside before packaging and restored afterwards.
 *
 * ares-package must be on PATH (webOS CLI tools). It is invoked through a
 * shell so the Windows .cmd shim resolves correctly.
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const requireApp = createRequire(new URL('../app/package.json', import.meta.url));
const { unzipSync, zipSync, strFromU8, strToU8 } = requireApp('fflate');
const FULL_CATALOG_URL = 'https://sergplayer-catalog.alconet.workers.dev/';
/** Full/home variant: JacRed searcher starts with this mirror preconfigured. */
const FULL_JACRED_URL = 'https://jac.red';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const APP_DIR = join(ROOT, 'app');
const BUILT_DIR = join(ROOT, 'MyTVApp');
const MODULES_DIR = join(ROOT, 'modules');
const MODULES_DIST = join(MODULES_DIR, 'dist');
const SERVICE_DIR = join(ROOT, 'service');
const ARGS = process.argv.slice(2);
const FULL = ARGS.includes('--full');
/** Home variant: all modules (incl. nnmclub) + the demo playlist. */
const HOME = ARGS.includes('--home');
/** Clean GitHub release variant: store shell + legal core modules only (no torrserve, no piracy parsers/searchers). */
const CLEAN = ARGS.includes('--clean');
const exportIdx = ARGS.indexOf('--export-www');
const EXPORT_WWW = exportIdx >= 0 && ARGS[exportIdx + 1] ? join(ROOT, ARGS[exportIdx + 1]) : '';

/** `com.serg4.player_4.6.1_all.ipk`; the full variant ends in `_full_all.ipk`. */
const STORE_IPK_RE = /^com\.serg4\.player_\d+\.\d+\.\d+_all\.ipk$/;
/** Archive names produced by modules/build.mjs: `<id>-<version>.zip`. */
const VERSIONED_ZIP_RE = /^(.+)-(\d+\.\d+\.\d+)\.zip$/;
/** В чистой full-сборке nnmclub исключён (политика распространения); в
 *  домашней (--home) — входят ВСЕ модули (решение владельца от 2026-12-07). */
const EXCLUDE = HOME ? [] : ['sp.parser.nnmclub'];
const CLEAN_MODULES = ['sp.engine.page', 'sp.engine.jsonapi', 'sp.eim', 'sp.parental', 'sp.torrent.local', 'sp.updater'];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: ROOT, shell: true, stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function buildApp(home, full) {
  if (home) {
    // Домашняя сборка: обычный dev-режим, демо-плейлист встроен.
    console.log('→ сборка приложения: npm run build (dev, с демо-плейлистом)');
    const result = spawnSync('npm', ['run', 'build'], {
      cwd: APP_DIR,
      env: { ...process.env },
      shell: true,
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) fail('сборка приложения завершилась с ошибкой');
    return;
  }
  console.log(`→ сборка приложения: npm run build (VITE_STORE=1${full ? ', VITE_FULL=1' : ''})`);
  const result = spawnSync('npm', ['run', 'build'], {
    cwd: APP_DIR,
    // Clear VITE_TEST_SOURCE too: .env.production otherwise inlines the
    // developer playlist URL into the bundle even though STORE_BUILD keeps
    // it out of the source list. The store guard must stay clean.
    env: { ...process.env, VITE_STORE: '1', VITE_FULL: full ? '1' : '', VITE_TEST_SOURCE: '' },
    shell: true,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) fail('сборка приложения завершилась с ошибкой');
  const guard = spawnSync('node', ['scripts/check-store.mjs'], {
    cwd: APP_DIR,
    shell: true,
    stdio: 'inherit',
  });
  if (guard.error) throw guard.error;
  if (guard.status !== 0) fail('проверка store-guard не пройдена');
}

function pack(appDir, label) {
  console.log(`→ ${label}: ares-package ${appDir} service -o .`);
  // Quote paths: ares-package goes through a shell and the full build lives
  // in the OS temp directory, where a user name may contain spaces.
  const code = run('ares-package', [`"${appDir}"`, `"${SERVICE_DIR}"`, '-o', '.']);
  if (code !== 0) fail(`ares-package завершился с ошибкой (${label})`);
}

/** Newest store ipk in the repo root, if one exists. */
function findStoreIpk() {
  const names = readdirSync(ROOT).filter((name) => STORE_IPK_RE.test(name));
  names.sort((a, b) => statSync(join(ROOT, b)).mtimeMs - statSync(join(ROOT, a)).mtimeMs);
  return names[0] ?? null;
}

function compareVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Freshest archive per module id from modules/dist (one zip per id). */
function freshestModules() {
  const picked = new Map();
  for (const name of readdirSync(MODULES_DIST)) {
    const match = VERSIONED_ZIP_RE.exec(name);
    if (!match) continue;
    const [, id, version] = match;
    if (CLEAN && !CLEAN_MODULES.includes(id)) continue;
    if (!CLEAN && EXCLUDE.includes(id)) continue;
    const full = join(MODULES_DIST, name);
    if (!statSync(full).isFile()) continue;
    const current = picked.get(id);
    if (!current || compareVersions(version, current.version) > 0) {
      picked.set(id, { file: name, version });
    }
  }
  return picked;
}

/** `requires` lists from the module sources, used only to order the manifest. */
function moduleRequires() {
  const requires = new Map();
  for (const entry of readdirSync(MODULES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'dist' || entry.name.startsWith('_')) continue;
    try {
      const manifest = JSON.parse(readFileSync(join(MODULES_DIR, entry.name, 'manifest.json'), 'utf8'));
      if (typeof manifest.id === 'string') {
        requires.set(manifest.id, Array.isArray(manifest.requires) ? manifest.requires : []);
      }
    } catch {
      /* a directory without a readable manifest is not a module */
    }
  }
  return requires;
}

/** Dependency-first order; a require cycle keeps the remaining order stable. */
function installOrder(ids, requires) {
  const order = [];
  const state = new Map();
  const visit = (id) => {
    const mark = state.get(id);
    if (mark === 'done' || mark === 'visiting') return;
    state.set(id, 'visiting');
    for (const dependency of requires.get(id) ?? []) {
      if (ids.includes(dependency)) visit(dependency);
    }
    state.set(id, 'done');
    order.push(id);
  };
  for (const id of ids) visit(id);
  return order;
}

/**
 * Full variant: copies the store app, embeds every module, packages the copy
 * and renames the fresh `_all.ipk` to `_<suffix>_all.ipk`. The store ipk that
 * was already in the repo root is restored afterwards, so both variants remain.
 */
function patchNovinkiZipForFull(zipBuffer) {
  const files = unzipSync(new Uint8Array(zipBuffer));
  if (files['manifest.json']) {
    const manifest = JSON.parse(strFromU8(files['manifest.json']));
    if (Array.isArray(manifest.settings)) {
      for (const s of manifest.settings) {
        if (s && s.key === 'catalogUrl') s.default = FULL_CATALOG_URL;
      }
    }
    const cfHost = new URL(FULL_CATALOG_URL).hostname;
    const hosts = Array.isArray(manifest.proxyHosts) ? manifest.proxyHosts : [];
    if (!hosts.includes(cfHost)) hosts.push(cfHost);
    manifest.proxyHosts = hosts;
    files['manifest.json'] = strToU8(`${JSON.stringify(manifest, null, 2)}\n`);
  }
  if (files['main.js']) {
    const updatedJs = strFromU8(files['main.js']).replaceAll('http://192.168.1.82/catalog/', FULL_CATALOG_URL);
    files['main.js'] = strToU8(updatedJs);
  }
  return Buffer.from(zipSync(files, { level: 6 }));
}

/** Full/home variant: preconfigure the embedded JacRed searcher with jac.red.
 *  The module reads its own hardcoded fallback, so both the manifest default
 *  (shown in Modules settings) and the entry code constant must be patched. */
function patchJacredZipForFull(zipBuffer) {
  const files = unzipSync(new Uint8Array(zipBuffer));
  if (files['manifest.json']) {
    const manifest = JSON.parse(strFromU8(files['manifest.json']));
    if (Array.isArray(manifest.settings)) {
      for (const s of manifest.settings) {
        if (s && s.key === 'mirrors') s.default = FULL_JACRED_URL;
      }
    }
    const host = new URL(FULL_JACRED_URL).hostname;
    const hosts = Array.isArray(manifest.proxyHosts) ? manifest.proxyHosts : [];
    if (!hosts.includes(host)) hosts.push(host);
    manifest.proxyHosts = hosts;
    files['manifest.json'] = strToU8(`${JSON.stringify(manifest, null, 2)}\n`);
  }
  if (files['main.js']) {
    const js = strFromU8(files['main.js']);
    // modules/build.mjs rebuilds the entry with double quotes, so accept both.
    const patched = js.replace(
      /const\s+DEFAULT_MIRRORS\s*=\s*(['"])\1\s*;/,
      `const DEFAULT_MIRRORS = '${FULL_JACRED_URL}';`,
    );
    if (patched === js) throw new Error('в main.js модуля JacRed не найден DEFAULT_MIRRORS');
    files['main.js'] = strToU8(patched);
  }
  return Buffer.from(zipSync(files, { level: 6 }));
}

function packageFull(modules, suffix, exportDir = '') {
  const tempRoot = mkdtempSync(join(tmpdir(), 'sp4-full-'));
  const appCopy = join(tempRoot, 'app');
  const storeIpk = findStoreIpk();
  const storeBackup = storeIpk ? join(tempRoot, storeIpk) : null;
  try {
    if (storeIpk && storeBackup) {
      copyFileSync(join(ROOT, storeIpk), storeBackup);
      unlinkSync(join(ROOT, storeIpk));
    }

    cpSync(BUILT_DIR, appCopy, { recursive: true });
    const embeddedDir = join(appCopy, 'modules');
    mkdirSync(embeddedDir, { recursive: true });

    const ids = installOrder([...modules.keys()], moduleRequires());
    const names = [];
    for (const id of ids) {
      const { file } = modules.get(id);
      const srcPath = join(MODULES_DIST, file);
      const dstPath = join(embeddedDir, file);
      if (suffix === 'full' && id === 'sp.parser.novinki') {
        writeFileSync(dstPath, patchNovinkiZipForFull(readFileSync(srcPath)));
      } else if ((suffix === 'full' || suffix === 'home') && id === 'sp.searcher.jacred') {
        writeFileSync(dstPath, patchJacredZipForFull(readFileSync(srcPath)));
      } else {
        copyFileSync(srcPath, dstPath);
      }
      names.push(file);
    }
    writeFileSync(join(embeddedDir, 'modules-manifest.json'), `${JSON.stringify(names, null, 2)}\n`);

    const indexPath = join(appCopy, 'index.html');
    const html = readFileSync(indexPath, 'utf8');
    const marked = html.replace(/<head>/i, `<head>\n    <meta name="sp-full" content="1" data-variant="${suffix}" />`);
    if (marked === html) throw new Error('в собранном index.html нет <head>');
    writeFileSync(indexPath, marked);

    if (exportDir) {
      rmSync(exportDir, { recursive: true, force: true });
      cpSync(appCopy, exportDir, { recursive: true });
      return { names, fullIpk: '' };
    }

    pack(appCopy, `${suffix} ipk`);
    const created = findStoreIpk();
    if (!created) throw new Error('ares-package не создал com.serg4.player_<version>_all.ipk');
    const fullIpk = created.replace(/_all\.ipk$/, `_${suffix}_all.ipk`);
    rmSync(join(ROOT, fullIpk), { force: true });
    renameSync(join(ROOT, created), join(ROOT, fullIpk));

    if (storeIpk && storeBackup) copyFileSync(storeBackup, join(ROOT, storeIpk));
    return { names, fullIpk };
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

// Verify ares-package is available before doing any work (unless exporting www only).
if (!EXPORT_WWW) {
  const probe = spawnSync('ares-package', ['--help'], { cwd: ROOT, shell: true, stdio: 'ignore' });
  if (probe.error || (probe.status !== 0 && probe.status !== null)) {
    console.error('ares-package не найден в PATH. Установите webOS CLI (ares-package) и повторите.');
    console.error('ares-package not found on PATH. Install the webOS CLI tools and retry.');
    process.exit(1);
  }
}

if ([FULL, HOME, CLEAN].filter(Boolean).length > 1) {
  fail('укажите только один вариант сборки: --clean, --full или --home');
}

buildApp(HOME, FULL);

if (!FULL && !HOME && !CLEAN) {
  const tempRoot = mkdtempSync(join(tmpdir(), 'sp4-store-'));
  const appCopy = join(tempRoot, 'app');
  try {
    cpSync(BUILT_DIR, appCopy, { recursive: true });
    pack(appCopy, 'store ipk');
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
  const storeIpk = findStoreIpk();
  if (!storeIpk) fail('ares-package не создал store ipk');
  console.log('\nГотово / Done:');
  console.log(`  store: ${join(ROOT, storeIpk)}`);
  console.log('  Torrent: установите модуль modules/dist/sp.torrent.local-<version>.zip (движок внутри модуля).');
} else {
  const modules = freshestModules();
  if (modules.size === 0) fail('modules/dist пуст: соберите модули (node modules/build.mjs)');
  if (CLEAN) {
    for (const id of CLEAN_MODULES) {
      if (!modules.has(id)) fail(`в modules/dist отсутствует обязательный clean-модуль ${id} (соберите node modules/build.mjs)`);
    }
  }
  const suffix = HOME ? 'home' : CLEAN ? 'clean' : 'full';
  const { names, fullIpk } = packageFull(modules, suffix, EXPORT_WWW);
  if (EXPORT_WWW) {
    console.log('\nГотово / Done:');
    console.log(`  www (${suffix}): ${EXPORT_WWW}`);
    console.log('  встроенные модули / embedded modules:');
    for (const name of names) console.log(`    ${name}`);
  } else {
    const storeIpk = findStoreIpk();
    console.log('\nГотово / Done:');
    if (storeIpk) console.log(`  store: ${join(ROOT, storeIpk)}`);
    console.log(`  ${suffix}:   ${join(ROOT, fullIpk)}`);
    console.log('  встроенные модули / embedded modules:');
    for (const name of names) console.log(`    ${name}`);
  }
}
