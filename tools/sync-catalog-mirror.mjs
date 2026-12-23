#!/usr/bin/env node
/**
 * Mirrors the public sergPlayer catalog (`*.json` + referenced `img/*`) from the
 * primary Cloudflare Worker into a local directory ready to be force-pushed as a
 * single-commit orphan `catalog-mirror` branch on GitHub (`raw.githubusercontent.com`).
 *
 * Reuses existing immutable `img/*` files already present in `--dir` so periodic
 * GitHub Actions runs only fetch newly added thumbnails and prune unreferenced ones.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
function argValue(flag, def) {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
}

const SOURCE_BASE = argValue('--source', 'https://sergplayer-catalog.alconet.workers.dev/').replace(/\/+$/, '') + '/';
const OUT_DIR = argValue('--dir', 'catalog-mirror-dist');
const FORCE = args.includes('--force');
const CONCURRENCY = 20;

async function fetchBufferWithRetry(url, retries = 3) {
  let lastErr;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'sergPlayer-catalog-mirror/1.0' },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function main() {
  mkdirSync(join(OUT_DIR, 'img'), { recursive: true });

  const remoteIndexBuf = await fetchBufferWithRetry(`${SOURCE_BASE}index.json`);
  if (!remoteIndexBuf) throw new Error(`Не найден ${SOURCE_BASE}index.json`);
  const remoteIndex = JSON.parse(remoteIndexBuf.toString('utf8'));

  const localIndexPath = join(OUT_DIR, 'index.json');
  if (!FORCE && existsSync(localIndexPath)) {
    try {
      const localIndex = JSON.parse(readFileSync(localIndexPath, 'utf8'));
      if (localIndex.generatedAt && localIndex.generatedAt === remoteIndex.generatedAt) {
        console.log(`[mirror] Снимок не изменился (${remoteIndex.generatedAt}) — пропуск.`);
        process.exit(0);
      }
    } catch {
      /* continue with full sync */
    }
  }

  const feedFiles = Array.isArray(remoteIndex.feeds) ? remoteIndex.feeds.map((f) => f.file).filter(Boolean) : [];
  const jsonFiles = [
    ...new Set([
      'index.json',
      remoteIndex.home || 'home.json',
      'top.json',
      'ru.json',
      'similar_index.json',
      ...feedFiles,
    ]),
  ];

  const referencedImages = new Set();
  for (const file of jsonFiles) {
    const buf = file === 'index.json' ? remoteIndexBuf : await fetchBufferWithRetry(`${SOURCE_BASE}${file}`);
    if (!buf) {
      console.warn(`[mirror] Пропущен отсутствующий файл: ${file}`);
      continue;
    }
    const text = buf.toString('utf8');
    JSON.parse(text); // Validate JSON before writing
    writeFileSync(join(OUT_DIR, file), buf);
    for (const m of text.matchAll(/"(?:poster|photo)"\s*:\s*"([^"]+)"/g)) {
      const val = m[1].replace(/^\/+/, '');
      if (val.startsWith('img/') && !val.includes('..')) {
        referencedImages.add(val);
      }
    }
  }

  const missingImages = [];
  for (const rel of referencedImages) {
    const dest = join(OUT_DIR, rel);
    if (!existsSync(dest)) missingImages.push(rel);
  }

  console.log(
    `[mirror] JSON обновлены (${jsonFiles.length} шт., generatedAt=${remoteIndex.generatedAt}). Картинок в индексе: ${referencedImages.size}, докачать новых: ${missingImages.length}`,
  );

  let cursor = 0;
  let downloaded = 0;
  let failed = 0;
  async function worker() {
    while (cursor < missingImages.length) {
      const rel = missingImages[cursor++];
      try {
        const buf = await fetchBufferWithRetry(`${SOURCE_BASE}${rel}`);
        if (buf && buf.length > 0) {
          writeFileSync(join(OUT_DIR, rel), buf);
          downloaded++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, missingImages.length || 1) }, () => worker()));

  // Prune stale unreferenced images so the orphan branch never grows unbounded
  let pruned = 0;
  for (const name of readdirSync(join(OUT_DIR, 'img'))) {
    const rel = `img/${name}`;
    if (!referencedImages.has(rel)) {
      try {
        unlinkSync(join(OUT_DIR, 'img', name));
        pruned++;
      } catch {
        /* ignore */
      }
    }
  }

  console.log(`[mirror] Готово: скачано картинок=${downloaded}, ошибок=${failed}, удалено устаревших=${pruned}`);
}

main().catch((err) => {
  console.error('[mirror] Ошибка:', err);
  process.exit(1);
});
