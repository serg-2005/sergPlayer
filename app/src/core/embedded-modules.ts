/**
 * Installs the modules shipped inside a "full" ipk.
 *
 * The store ipk is an empty shell: modules arrive through the ordinary
 * install channel. The full ipk keeps the same app code but carries
 * `modules/` (the freshest zip of every module plus a manifest) and marks
 * index.html with `<meta name="sp-full">`. On launch the archives are
 * checked against the persisted manifest signature and installed/upgraded
 * through the normal installer path when newer; equal or newer user versions
 * are never overwritten.
 */
import { strFromU8, unzipSync } from 'fflate';
import { createHostDeps } from '../modules/deps';
import { installModuleZip } from '../modules/installer';
import { moduleRecord } from '../modules/registry';
import type { ModuleManifest } from '../modules/types';
import { compareSemver } from './utils';

export const EMBEDDED_DONE_KEY = 'asp4.embedded.done.v3';
const MANIFEST_URL = 'modules/modules-manifest.json';
/** Archive names produced by modules/build.mjs: `<id>-<version>.zip`. */
const VERSIONED_ZIP = /^(.+)-(\d+\.\d+\.\d+)\.zip$/;

/** Module id and optional semver from an archive name (`sp.parser.freetv-1.2.5.zip`). */
function parseModuleFile(name: string): { id: string; version: string | null } {
  const match = VERSIONED_ZIP.exec(name);
  if (match) return { id: match[1], version: match[2] };
  return { id: name.replace(/\.zip$/i, ''), version: null };
}

function readDoneSignature(): string | null {
  try {
    return localStorage.getItem(EMBEDDED_DONE_KEY);
  } catch {
    return null;
  }
}

function writeDoneSignature(signature: string): void {
  try {
    localStorage.setItem(EMBEDDED_DONE_KEY, signature);
  } catch {
    /* storage disabled: checking again next launch is harmless */
  }
}

/** Reads a local packaged text asset via XHR (works on webOS `file://` where `fetch` throws). */
async function loadLocalText(url: string): Promise<string> {
  if (typeof XMLHttpRequest !== 'undefined') {
    try {
      return await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.responseType = 'text';
        xhr.onload = () => {
          if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) {
            if (typeof xhr.responseText === 'string' && xhr.responseText.length > 0) {
              resolve(xhr.responseText);
            } else {
              reject(new Error(`Empty response for ${url}`));
            }
          } else {
            reject(new Error(`HTTP ${xhr.status}`));
          }
        };
        xhr.onerror = () => reject(new Error(`XHR error for ${url}`));
        xhr.send();
      });
    } catch {
      /* fall through to fetch */
    }
  }
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (typeof response.text === 'function') return response.text();
  const maybeJson = response as unknown as { json?: () => Promise<unknown> };
  return typeof maybeJson.json === 'function' ? JSON.stringify(await maybeJson.json()) : '';
}

/** Reads a local packaged binary asset via XHR (works on webOS `file://` where `fetch` throws). */
async function loadLocalBytes(url: string): Promise<Uint8Array> {
  if (typeof XMLHttpRequest !== 'undefined') {
    try {
      return await new Promise<Uint8Array>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = () => {
          if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) {
            if (xhr.response instanceof ArrayBuffer && xhr.response.byteLength > 0) {
              resolve(new Uint8Array(xhr.response));
            } else {
              reject(new Error(`Empty binary response for ${url}`));
            }
          } else {
            reject(new Error(`HTTP ${xhr.status}`));
          }
        };
        xhr.onerror = () => reject(new Error(`XHR error for ${url}`));
        xhr.send();
      });
    } catch {
      /* fall through to fetch */
    }
  }
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Downloads one archive; null on any network/HTTP failure. */
async function fetchZip(name: string): Promise<Uint8Array | null> {
  try {
    return await loadLocalBytes(`modules/${name}`);
  } catch (error) {
    console.warn('[sp4:embedded] failed to load module', name, error);
    return null;
  }
}

/** Checks whether the bundled zip's manifest settings differ from the installed copy. */
function bundledSettingsDiffer(bytes: Uint8Array, existingManifest: ModuleManifest): boolean {
  try {
    const files = unzipSync(bytes);
    const raw = files['manifest.json'];
    if (!raw) return false;
    const bundled = JSON.parse(strFromU8(raw)) as Partial<ModuleManifest>;
    if (bundled.kind && bundled.kind !== existingManifest.kind) return true;
    return JSON.stringify(bundled.settings ?? null) !== JSON.stringify(existingManifest.settings ?? null);
  } catch {
    return false;
  }
}

export async function installEmbeddedModules(): Promise<void> {
  // The store ipk has no marker: it must stay an empty shell.
  const fullMeta = document.querySelector('meta[name="sp-full"]');
  if (!fullMeta) return;

  let rawNames: unknown;
  try {
    rawNames = JSON.parse(await loadLocalText(MANIFEST_URL));
  } catch (error) {
    console.warn('[sp4:embedded] embedded modules manifest unavailable', error);
    return;
  }
  if (!Array.isArray(rawNames)) return;

  const validNames = rawNames.filter((item): item is string => typeof item === 'string' && item.length > 0);
  if (!validNames.length) return;

  const variant = (fullMeta.getAttribute('data-variant') || '').trim();
  const sortedNames = [...validNames].sort().join('|');
  const signature = variant ? `${variant}::${sortedNames}` : sortedNames;
  const allPresent = validNames.every((name) => Boolean(moduleRecord(parseModuleFile(name).id)));
  if (readDoneSignature() === signature && allPresent) return;

  const deps = createHostDeps();
  // Archives that failed on the first pass (e.g. a dependency later in the
  // manifest) are retried in up to 3 passes as long as each pass makes progress.
  let retry: { name: string; bytes: Uint8Array }[] = [];
  let installed = 0;
  let skipped = 0;
  let fetchFailed = 0;
  let defaultsChanged = false;

  for (const name of validNames) {
    const { id, version } = parseModuleFile(name);
    const existing = moduleRecord(id);
    // initModules() runs before this, so modules restored from storage are
    // already in the registry; never overwrite a strictly newer install.
    const isLegacyLocalEpoch =
      id === 'sp.torrent.local' &&
      !!existing &&
      !!version &&
      existing.manifest.version.startsWith('2.') &&
      version.startsWith('1.');
    const cmp = existing && version ? compareSemver(version, existing.manifest.version) : 1;
    if (existing && !isLegacyLocalEpoch && (!version || cmp < 0)) {
      skipped += 1;
      continue;
    }
    const bytes = await fetchZip(name);
    if (!bytes) {
      fetchFailed += 1;
      continue;
    }
    if (existing && cmp === 0) {
      if (!bundledSettingsDiffer(bytes, existing.manifest)) {
        skipped += 1;
        continue;
      }
      defaultsChanged = true;
    }
    const result = await installModuleZip(bytes, deps, { preserveDisabled: true });
    if (result.ok) installed += 1;
    else retry.push({ name, bytes });
  }

  for (let pass = 0; pass < 3 && retry.length; pass++) {
    const nextRetry: { name: string; bytes: Uint8Array }[] = [];
    let progress = 0;
    for (const entry of retry) {
      const result = await installModuleZip(entry.bytes, deps);
      if (result.ok) {
        installed += 1;
        progress += 1;
      } else {
        nextRetry.push(entry);
      }
    }
    retry = nextRetry;
    if (progress === 0) break;
  }

  if (defaultsChanged) {
    try {
      localStorage.removeItem('asp4.homeCatalogCache.v1');
    } catch {
      /* ignore storage errors */
    }
  }

  for (const entry of retry) {
    console.warn('[sp4:embedded] module not installed', entry.name);
  }

  // Only remember this manifest when every listed archive was either skipped
  // or installed cleanly, so transient failures/missing deps get retried next launch.
  if ((installed > 0 || skipped > 0) && retry.length === 0 && fetchFailed === 0) {
    writeDoneSignature(signature);
  }
  if (installed > 0 || skipped > 0) {
    console.info('[sp4:embedded] installed:', installed, 'skipped:', skipped);
  } else {
    console.warn('[sp4:embedded] no embedded modules installed; will retry next launch');
  }
}
