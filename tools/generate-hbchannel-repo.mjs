#!/usr/bin/env node
/**
 * Generates a webOS Homebrew Channel (org.webosbrew.hbchannel) repository JSON
 * from the latest GitHub Release of serg-2005/sergPlayer (or a local .ipk)
 * plus the latest webOS releases of Seedpipe (lieranderl/seedpipe) and
 * TorrServer (6ebeng/torrserver-webos).
 *
 * Usage:
 *   node tools/generate-hbchannel-repo.mjs [--repo owner/name] [--out-dir dir] [--no-seedpipe] [--seedpipe-repo owner/name] [--no-torrserver] [--torrserver-repo owner/name]
 *   node tools/generate-hbchannel-repo.mjs --local-ipk path/to/file.ipk [--out-dir dir]
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_SEEDPIPE_REPO = 'lieranderl/seedpipe';
const SEEDPIPE_ID = 'io.seedpipe.webos';
const SEEDPIPE_TITLE = 'Seedpipe';
const SEEDPIPE_DESCRIPTION = 'Torrent streaming server';
const SEEDPIPE_IPK_RE = /^seedpipe-.*-lg-webos\.ipk$/i;

const DEFAULT_TORRSERVER_REPO = '6ebeng/torrserver-webos';
const TORRSERVER_ID = 'com.torrserver.app';
const TORRSERVER_TITLE = 'TorrServer';
const TORRSERVER_DESCRIPTION = 'TorrServer torrent streaming server for webOS';
const TORRSERVER_IPK_RE = /^com\.torrserver\.app_.*\.ipk$/i;

function parseArgs(argv) {
  const opts = {
    repo: process.env.GITHUB_REPOSITORY || 'serg-2005/sergPlayer',
    outDir: path.join(ROOT_DIR, 'hbchannel-dist'),
    localIpk: '',
    tag: '',
    includeSeedpipe: true,
    seedpipeRepo: DEFAULT_SEEDPIPE_REPO,
    includeTorrServer: true,
    torrserverRepo: DEFAULT_TORRSERVER_REPO,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--repo' && argv[i + 1]) opts.repo = argv[++i];
    else if (arg === '--out-dir' && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (arg === '--local-ipk' && argv[i + 1]) opts.localIpk = path.resolve(argv[++i]);
    else if (arg === '--tag' && argv[i + 1]) opts.tag = argv[++i];
    else if (arg === '--no-seedpipe') opts.includeSeedpipe = false;
    else if (arg === '--seedpipe-repo' && argv[i + 1]) opts.seedpipeRepo = argv[++i];
    else if (arg === '--no-torrserver') opts.includeTorrServer = false;
    else if (arg === '--torrserver-repo' && argv[i + 1]) opts.torrserverRepo = argv[++i];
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

function extractSeedpipeVersion(filename, tagName) {
  const fileMatch = String(filename || '').match(/^seedpipe-(\d+\.\d+\.\d+)(?:-[0-9A-Za-z.-]+)?-lg-webos\.ipk$/i);
  if (fileMatch) return fileMatch[1];
  if (tagName) {
    const cleanTag = String(tagName).replace(/^v/i, '').replace(/-rc\..*$/i, '').trim();
    const tagMatch = cleanTag.match(/^(\d+\.\d+\.\d+)/);
    if (tagMatch) return tagMatch[1];
  }
  throw new Error(`Could not determine Seedpipe webOS version from asset=${filename}, tag=${tagName}`);
}

function extractTorrServerVersion(filename, tagName) {
  const fileMatch = String(filename || '').match(/_(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)(?:_[A-Za-z0-9-]+)?\.ipk$/i);
  if (fileMatch) return fileMatch[1];
  if (tagName) {
    const cleanTag = String(tagName).replace(/^v/i, '').trim();
    const tagMatch = cleanTag.match(/^(\d+\.\d+\.\d+)/);
    if (tagMatch) return tagMatch[1];
  }
  throw new Error(`Could not determine TorrServer webOS version from asset=${filename}, tag=${tagName}`);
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

function buildPackageEntry({ repo, manifest, manifestFilename, descriptionFilename }) {
  return {
    id: manifest.id,
    title: manifest.title,
    iconUri: manifest.iconUri,
    shortDescription: manifest.appDescription,
    fullDescriptionUrl: `https://raw.githubusercontent.com/${repo}/hbchannel/${descriptionFilename}`,
    sourceUrl: manifest.sourceUrl,
    manifestUrl: `https://raw.githubusercontent.com/${repo}/hbchannel/${manifestFilename}`,
    manifest,
  };
}

function buildRepoPayload({
  repo,
  appInfo,
  version,
  ipkUrl,
  sha256,
  ipkSize,
  manifestFilename = `${appInfo.id}.manifest.json`,
  extraPackages = [],
}) {
  const manifest = buildManifest({ repo, appInfo, version, ipkUrl, sha256, ipkSize });
  const primaryEntry = buildPackageEntry({
    repo,
    manifest,
    manifestFilename,
    descriptionFilename: 'description.md',
  });

  return {
    manifest,
    repoPayload: {
      packages: [primaryEntry, ...extraPackages],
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

function buildSeedpipeDescriptionMd(seedpipeRepo) {
  return `<p align="center">
  <img src="https://raw.githubusercontent.com/${seedpipeRepo}/main/packaging/webos/app/largeIcon.png" alt="Seedpipe" width="130" />
</p>

<h1 align="center">Seedpipe</h1>

<p align="center">${SEEDPIPE_DESCRIPTION}</p>

<p align="center"><a href="https://github.com/${seedpipeRepo}">https://github.com/${seedpipeRepo}</a></p>
`;
}

function buildTorrServerDescriptionMd(torrserverRepo) {
  return `<p align="center">
  <img src="https://raw.githubusercontent.com/${torrserverRepo}/main/appinfo/icon.png" alt="TorrServer" width="130" />
</p>

<h1 align="center">TorrServer</h1>

<p align="center">${TORRSERVER_DESCRIPTION}</p>

<p align="center"><a href="https://github.com/${torrserverRepo}">https://github.com/${torrserverRepo}</a></p>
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
  <p>Репозиторий содержит пакеты <strong>sergPlayer</strong>, <strong>Seedpipe</strong> и <strong>TorrServer</strong> для LG webOS.</p>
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

async function fetchSeedpipePackage({ repo, seedpipeRepo, token }) {
  const manifestFilename = `${SEEDPIPE_ID}.manifest.json`;
  const descriptionFilename = `${SEEDPIPE_ID}.description.md`;
  try {
    const releases = await fetchJson(
      `https://api.github.com/repos/${seedpipeRepo}/releases?per_page=10`,
      token,
    );
    if (!Array.isArray(releases)) {
      throw new Error(`Unexpected releases payload from ${seedpipeRepo}`);
    }
    let chosenRelease = null;
    let chosenAsset = null;
    for (const rel of releases) {
      if (!rel || rel.draft || rel.prerelease) continue;
      const asset = (rel.assets || []).find((a) => SEEDPIPE_IPK_RE.test(a?.name || ''));
      if (asset) {
        chosenRelease = rel;
        chosenAsset = asset;
        break;
      }
    }
    if (!chosenRelease || !chosenAsset) {
      throw new Error(`No *-lg-webos.ipk asset found in recent releases of ${seedpipeRepo}`);
    }

    const version = extractSeedpipeVersion(chosenAsset.name, chosenRelease.tag_name);
    const details = await resolveAssetDetails(chosenAsset, token);
    const manifest = {
      id: SEEDPIPE_ID,
      version,
      type: 'web',
      title: SEEDPIPE_TITLE,
      appDescription: SEEDPIPE_DESCRIPTION,
      iconUri: `https://raw.githubusercontent.com/${seedpipeRepo}/main/packaging/webos/app/largeIcon.png`,
      sourceUrl: `https://github.com/${seedpipeRepo}`,
      rootRequired: false,
      ipkUrl: details.ipkUrl,
      ipkHash: {
        sha256: details.sha256,
      },
      ipkSize: details.ipkSize,
    };
    const packageEntry = buildPackageEntry({
      repo,
      manifest,
      manifestFilename,
      descriptionFilename,
    });
    const descriptionMd = buildSeedpipeDescriptionMd(seedpipeRepo);
    console.log(
      `[hbchannel] Resolved Seedpipe: tag=${chosenRelease.tag_name}, asset=${chosenAsset.name}, v${version}, sha256=${details.sha256}`,
    );
    return { manifestFilename, manifest, descriptionFilename, descriptionMd, packageEntry };
  } catch (err) {
    console.warn(`[hbchannel] Warn: failed to fetch Seedpipe from ${seedpipeRepo}: ${err.message}`);
    try {
      const existingRepo = await fetchJson(`https://raw.githubusercontent.com/${repo}/hbchannel/repo.json`, '');
      const existingEntry = (existingRepo?.packages || []).find((p) => p && p.id === SEEDPIPE_ID);
      if (existingEntry && existingEntry.manifest) {
        console.warn(`[hbchannel] Fallback: preserved existing ${SEEDPIPE_ID} v${existingEntry.manifest.version} from hbchannel branch`);
        return {
          manifestFilename,
          manifest: existingEntry.manifest,
          descriptionFilename,
          descriptionMd: buildSeedpipeDescriptionMd(seedpipeRepo),
          packageEntry: existingEntry,
        };
      }
    } catch (fallbackErr) {
      console.warn(`[hbchannel] Warn: fallback read from hbchannel branch failed: ${fallbackErr.message}`);
    }
    return null;
  }
}

function writeExtraPackageFiles(outDir, pkg) {
  if (!pkg) return;
  fs.writeFileSync(path.join(outDir, pkg.manifestFilename), `${JSON.stringify(pkg.manifest, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(outDir, pkg.descriptionFilename), pkg.descriptionMd, 'utf8');
}

async function fetchTorrServerPackage({ repo, torrserverRepo, token }) {
  const manifestFilename = `${TORRSERVER_ID}.manifest.json`;
  const descriptionFilename = `${TORRSERVER_ID}.description.md`;
  try {
    const releases = await fetchJson(
      `https://api.github.com/repos/${torrserverRepo}/releases?per_page=10`,
      token,
    );
    if (!Array.isArray(releases)) {
      throw new Error(`Unexpected releases payload from ${torrserverRepo}`);
    }
    let chosenRelease = null;
    let chosenAsset = null;
    for (const rel of releases) {
      if (!rel || rel.draft || rel.prerelease) continue;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const asset =
        assets.find((a) => TORRSERVER_IPK_RE.test(a?.name || '')) ||
        assets.find((a) => /\.ipk$/i.test(a?.name || ''));
      if (asset) {
        chosenRelease = rel;
        chosenAsset = asset;
        break;
      }
    }
    if (!chosenRelease || !chosenAsset) {
      throw new Error(`No .ipk asset found in recent releases of ${torrserverRepo}`);
    }

    const version = extractTorrServerVersion(chosenAsset.name, chosenRelease.tag_name);
    const details = await resolveAssetDetails(chosenAsset, token);
    const manifest = {
      id: TORRSERVER_ID,
      version,
      type: 'web',
      title: TORRSERVER_TITLE,
      appDescription: TORRSERVER_DESCRIPTION,
      iconUri: `https://raw.githubusercontent.com/${torrserverRepo}/main/appinfo/icon.png`,
      sourceUrl: `https://github.com/${torrserverRepo}`,
      rootRequired: false,
      ipkUrl: details.ipkUrl,
      ipkHash: {
        sha256: details.sha256,
      },
      ipkSize: details.ipkSize,
    };
    const packageEntry = buildPackageEntry({
      repo,
      manifest,
      manifestFilename,
      descriptionFilename,
    });
    const descriptionMd = buildTorrServerDescriptionMd(torrserverRepo);
    console.log(
      `[hbchannel] Resolved TorrServer: tag=${chosenRelease.tag_name}, asset=${chosenAsset.name}, v${version}, sha256=${details.sha256}`,
    );
    return { manifestFilename, manifest, descriptionFilename, descriptionMd, packageEntry };
  } catch (err) {
    console.warn(`[hbchannel] Warn: failed to fetch TorrServer from ${torrserverRepo}: ${err.message}`);
    try {
      const existingRepo = await fetchJson(`https://raw.githubusercontent.com/${repo}/hbchannel/repo.json`, '');
      const existingEntry = (existingRepo?.packages || []).find((p) => p && p.id === TORRSERVER_ID);
      if (existingEntry && existingEntry.manifest) {
        console.warn(`[hbchannel] Fallback: preserved existing ${TORRSERVER_ID} v${existingEntry.manifest.version} from hbchannel branch`);
        return {
          manifestFilename,
          manifest: existingEntry.manifest,
          descriptionFilename,
          descriptionMd: buildTorrServerDescriptionMd(torrserverRepo),
          packageEntry: existingEntry,
        };
      }
    } catch (fallbackErr) {
      console.warn(`[hbchannel] Warn: fallback read from hbchannel branch failed: ${fallbackErr.message}`);
    }
    return null;
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const appInfo = readAppInfo();
  fs.mkdirSync(opts.outDir, { recursive: true });

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  const seedpipe = opts.includeSeedpipe
    ? await fetchSeedpipePackage({ repo: opts.repo, seedpipeRepo: opts.seedpipeRepo, token })
    : null;
  const torrserver = opts.includeTorrServer
    ? await fetchTorrServerPackage({ repo: opts.repo, torrserverRepo: opts.torrserverRepo, token })
    : null;
  const extraPackages = [seedpipe, torrserver].filter(Boolean).map((pkg) => pkg.packageEntry);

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
      extraPackages,
    });
    const outFile = path.join(opts.outDir, 'repo.json');
    const jsonText = `${JSON.stringify(repoPayload, null, 2)}\n`;
    fs.writeFileSync(outFile, jsonText, 'utf8');
    fs.writeFileSync(path.join(opts.outDir, 'apps.json'), jsonText, 'utf8');
    fs.writeFileSync(path.join(opts.outDir, manifestFilename), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    writeExtraPackageFiles(opts.outDir, seedpipe);
    writeExtraPackageFiles(opts.outDir, torrserver);
    fs.writeFileSync(path.join(opts.outDir, 'description.md'), buildDescriptionMd(opts.repo), 'utf8');
    fs.writeFileSync(path.join(opts.outDir, 'index.html'), buildInfoHtml(opts.repo), 'utf8');
    console.log(`[hbchannel] Generated ${outFile} (local test: ${filename}, v${version}, sha256=${sha256}, packages=${repoPayload.packages.length})`);
    return;
  }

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
    extraPackages,
    ...primaryDetails,
  });

  const repoFile = path.join(opts.outDir, 'repo.json');
  const primaryJson = `${JSON.stringify(primaryPayload, null, 2)}\n`;
  fs.writeFileSync(repoFile, primaryJson, 'utf8');
  fs.writeFileSync(path.join(opts.outDir, 'apps.json'), primaryJson, 'utf8');
  fs.writeFileSync(path.join(opts.outDir, primaryManifestName), `${JSON.stringify(primaryManifest, null, 2)}\n`, 'utf8');
  writeExtraPackageFiles(opts.outDir, seedpipe);
  writeExtraPackageFiles(opts.outDir, torrserver);
  console.log(
    `[hbchannel] Generated repo.json + apps.json + ${primaryManifestName}: tag=${release.tag_name}, asset=${primary.name}, v${primaryVersion}, sha256=${primaryDetails.sha256}, packages=${primaryPayload.packages.length}`,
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
