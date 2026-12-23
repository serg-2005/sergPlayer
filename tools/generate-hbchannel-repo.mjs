#!/usr/bin/env node
/**
 * Generates a webOS Homebrew Channel (org.webosbrew.hbchannel) repository JSON
 * from the latest GitHub Release of serg-2005/sergPlayer (or a local .ipk).
 *
 * Usage:
 *   node tools/generate-hbchannel-repo.mjs [--repo owner/name] [--out-dir dir]
 *   node tools/generate-hbchannel-repo.mjs --local-ipk path/to/file.ipk [--out-dir dir]
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    repo: process.env.GITHUB_REPOSITORY || 'serg-2005/sergPlayer',
    outDir: path.join(ROOT_DIR, 'hbchannel-dist'),
    localIpk: '',
    tag: '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--repo' && argv[i + 1]) opts.repo = argv[++i];
    else if (arg === '--out-dir' && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (arg === '--local-ipk' && argv[i + 1]) opts.localIpk = path.resolve(argv[++i]);
    else if (arg === '--tag' && argv[i + 1]) opts.tag = argv[++i];
  }
  return opts;
}

function readAppInfo() {
  const appInfoPath = path.join(ROOT_DIR, 'app', 'public', 'appinfo.json');
  const raw = fs.readFileSync(appInfoPath, 'utf8');
  return JSON.parse(raw);
}

function extractVersion(filename, tagName, fallbackVersion) {
  const fileMatch = filename.match(/_(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)(?:_[A-Za-z0-9-]+)?\.ipk$/i);
  if (fileMatch) return fileMatch[1];
  if (tagName) {
    const cleanTag = String(tagName).replace(/^v/i, '').trim();
    if (/^\d+\.\d+\.\d+/.test(cleanTag)) return cleanTag;
  }
  return fallbackVersion;
}

function pickAssets(assets) {
  const ipkAssets = (assets || []).filter((a) => /\.ipk$/i.test(a.name || ''));
  if (!ipkAssets.length) return { primary: null, clean: null };

  const findByPattern = (re) => ipkAssets.find((a) => re.test(a.name));
  const primary =
    findByPattern(/_full_all\.ipk$/i) ||
    findByPattern(/_clean_all\.ipk$/i) ||
    findByPattern(/_all\.ipk$/i) ||
    ipkAssets[0];

  const clean = findByPattern(/_clean_all\.ipk$/i) || null;
  return { primary, clean };
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function fetchJson(url, token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'sergPlayer-hbchannel-repo-generator',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} for ${url}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

async function downloadBuffer(url, token) {
  const headers = {
    Accept: 'application/octet-stream',
    'User-Agent': 'sergPlayer-hbchannel-repo-generator',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { headers, redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  }
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

function buildManifest({ repo, appInfo, version, ipkUrl, sha256, ipkSize }) {
  const iconUri = `https://raw.githubusercontent.com/${repo}/main/app/public/app-icon-film-large.png`;
  const sourceUrl = `https://github.com/${repo}`;
  const title = appInfo.title || 'sergPlayer';
  const description = 'torrent player, IPTV, mediaportal';
  return {
    id: appInfo.id,
    version,
    type: appInfo.type || 'web',
    title,
    appDescription: description,
    iconUri,
    sourceUrl,
    rootRequired: false,
    ipkUrl,
    ipkHash: {
      sha256,
    },
    ipkSize,
  };
}

function buildRepoPayload({ repo, appInfo, version, ipkUrl, sha256, ipkSize, manifestFilename = `${appInfo.id}.manifest.json` }) {
  const iconUri = `https://raw.githubusercontent.com/${repo}/main/app/public/app-icon-film-large.png`;
  const sourceUrl = `https://github.com/${repo}`;
  const fullDescriptionUrl = `https://raw.githubusercontent.com/${repo}/hbchannel/description.md`;
  const manifestUrl = `https://raw.githubusercontent.com/${repo}/hbchannel/${manifestFilename}`;
  const title = appInfo.title || 'sergPlayer';
  const description = 'torrent player, IPTV, mediaportal';
  const manifest = buildManifest({ repo, appInfo, version, ipkUrl, sha256, ipkSize });

  return {
    manifest,
    repoPayload: {
      packages: [
        {
          id: appInfo.id,
          title,
          iconUri,
          shortDescription: description,
          fullDescriptionUrl,
          sourceUrl,
          manifestUrl,
          manifest,
        },
      ],
    },
  };
}

function buildDescriptionMd(repo) {
  return `<p align="center">
  <img src="https://github.com/${repo}/blob/main/app/public/app-icon-film-xl.jpg?raw=true" alt="sergPlayer" width="220" />
</p>

<h1 align="center">sergPlayer</h1>

<p align="center">torrent player, IPTV, mediaportal</p>
`;
}

function buildInfoHtml(repo) {
  const rawUrl = `https://raw.githubusercontent.com/${repo}/hbchannel/repo.json`;
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>sergPlayer — Homebrew Channel Repository</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 16px; line-height: 1.5; color: #1f2328; }
    code { background: #f6f8fa; padding: 4px 8px; border-radius: 6px; word-break: break-all; display: inline-block; }
  </style>
</head>
<body>
  <h1>sergPlayer — webOS Homebrew Channel Repository</h1>
  <p>Добавьте эту ссылку в настройках <strong>Homebrew Channel</strong> на ТВ (<em>Settings → Add Repository</em>):</p>
  <p><code>${rawUrl}</code></p>
  <p><a href="./repo.json">Открыть repo.json</a></p>
</body>
</html>
`;
}

async function resolveAssetDetails(asset, token) {
  const buf = await downloadBuffer(asset.browser_download_url, token);
  const sha256 = sha256Buffer(buf);
  const apiDigest = typeof asset.digest === 'string' && asset.digest.startsWith('sha256:')
    ? asset.digest.slice('sha256:'.length).toLowerCase()
    : '';
  if (apiDigest && apiDigest !== sha256) {
    throw new Error(`SHA-256 mismatch for ${asset.name}: API=${apiDigest}, computed=${sha256}`);
  }
  return {
    ipkUrl: asset.browser_download_url,
    sha256,
    ipkSize: buf.length,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const appInfo = readAppInfo();
  fs.mkdirSync(opts.outDir, { recursive: true });

  if (opts.localIpk) {
    if (!fs.existsSync(opts.localIpk)) {
      throw new Error(`Local IPK not found: ${opts.localIpk}`);
    }
    const buf = fs.readFileSync(opts.localIpk);
    const filename = path.basename(opts.localIpk);
    const version = extractVersion(filename, opts.tag, appInfo.version);
    const sha256 = sha256Buffer(buf);
    const tag = opts.tag || `v${version}`;
    const ipkUrl = `https://github.com/${opts.repo}/releases/download/${tag}/${filename}`;
    const manifestFilename = `${appInfo.id}.manifest.json`;
    const { manifest, repoPayload } = buildRepoPayload({
      repo: opts.repo,
      appInfo,
      version,
      ipkUrl,
      sha256,
      ipkSize: buf.length,
      manifestFilename,
    });
    const outFile = path.join(opts.outDir, 'repo.json');
    const jsonText = `${JSON.stringify(repoPayload, null, 2)}\n`;
    fs.writeFileSync(outFile, jsonText, 'utf8');
    fs.writeFileSync(path.join(opts.outDir, 'apps.json'), jsonText, 'utf8');
    fs.writeFileSync(path.join(opts.outDir, manifestFilename), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    fs.writeFileSync(path.join(opts.outDir, 'description.md'), buildDescriptionMd(opts.repo), 'utf8');
    fs.writeFileSync(path.join(opts.outDir, 'index.html'), buildInfoHtml(opts.repo), 'utf8');
    console.log(`[hbchannel] Generated ${outFile} (local test: ${filename}, v${version}, sha256=${sha256})`);
    return;
  }

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  const releaseApiUrl = opts.tag
    ? `https://api.github.com/repos/${opts.repo}/releases/tags/${encodeURIComponent(opts.tag)}`
    : `https://api.github.com/repos/${opts.repo}/releases/latest`;

  const release = await fetchJson(releaseApiUrl, token);
  const { primary, clean } = pickAssets(release.assets);
  if (!primary) {
    throw new Error(`No .ipk asset found in release ${release.tag_name || '(unknown)'}`);
  }

  const primaryDetails = await resolveAssetDetails(primary, token);
  const primaryVersion = extractVersion(primary.name, release.tag_name, appInfo.version);
  const primaryManifestName = `${appInfo.id}.manifest.json`;
  const { manifest: primaryManifest, repoPayload: primaryPayload } = buildRepoPayload({
    repo: opts.repo,
    appInfo,
    version: primaryVersion,
    manifestFilename: primaryManifestName,
    ...primaryDetails,
  });

  const repoFile = path.join(opts.outDir, 'repo.json');
  const primaryJson = `${JSON.stringify(primaryPayload, null, 2)}\n`;
  fs.writeFileSync(repoFile, primaryJson, 'utf8');
  fs.writeFileSync(path.join(opts.outDir, 'apps.json'), primaryJson, 'utf8');
  fs.writeFileSync(path.join(opts.outDir, primaryManifestName), `${JSON.stringify(primaryManifest, null, 2)}\n`, 'utf8');
  console.log(
    `[hbchannel] Generated repo.json + apps.json + ${primaryManifestName}: tag=${release.tag_name}, asset=${primary.name}, v${primaryVersion}, sha256=${primaryDetails.sha256}`,
  );

  if (clean && clean.name !== primary.name) {
    const cleanDetails = await resolveAssetDetails(clean, token);
    const cleanVersion = extractVersion(clean.name, release.tag_name, appInfo.version);
    const cleanManifestName = `${appInfo.id}.clean.manifest.json`;
    const { manifest: cleanManifest, repoPayload: cleanPayload } = buildRepoPayload({
      repo: opts.repo,
      appInfo,
      version: cleanVersion,
      manifestFilename: cleanManifestName,
      ...cleanDetails,
    });
    const cleanFile = path.join(opts.outDir, 'repo-clean.json');
    fs.writeFileSync(cleanFile, `${JSON.stringify(cleanPayload, null, 2)}\n`, 'utf8');
    fs.writeFileSync(path.join(opts.outDir, cleanManifestName), `${JSON.stringify(cleanManifest, null, 2)}\n`, 'utf8');
    console.log(
      `[hbchannel] Generated repo-clean.json: asset=${clean.name}, v${cleanVersion}, sha256=${cleanDetails.sha256}`,
    );
  }

  fs.writeFileSync(path.join(opts.outDir, 'description.md'), buildDescriptionMd(opts.repo), 'utf8');
  fs.writeFileSync(path.join(opts.outDir, 'index.html'), buildInfoHtml(opts.repo), 'utf8');
}

main().catch((err) => {
  console.error(`[hbchannel] Error: ${err.message}`);
  process.exit(1);
});
