/**
 * Store-build guard: the published package must be an empty shell.
 * Fails the build if the bundle still carries the developer's test source or
 * any bundled parser, so a private build can never be uploaded by accident.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ASSETS = join(process.cwd(), '..', 'MyTVApp', 'assets');
const FORBIDDEN = [
  ['192.168.1.82', 'developer test playlist'],
  ['filmix', 'Filmix parser'],
  ['nnmclub', 'NNM-Club parser'],
  ['rutor.info', 'rutor parser'],
  ['seasonvar', 'Seasonvar parser'],
  ['torrentkino', 'torrentkino parser'],
  ['liftw.ws', 'liftw parser'],
  ['jacred', 'jacred searcher'],
  ['kodik', 'kodik balancer'],
  ['sp.parser.', 'bundled parser id'],
  ['workers.dev', 'Cloudflare Workers endpoint'],
  ['vercel.app', 'Vercel edge endpoint'],
  ['netlify.app', 'Netlify edge endpoint'],
  ['supabase.co', 'Supabase edge endpoint'],
  ['sp-edge-gw', 'edge gateway host'],
  ['sp4gw', 'gateway key'],
  ['sp4rep_', 'remote report key'],
  ['allorigins', 'CORS relay'],
  ['sp.net.edge', 'edge plugin id'],
  ['dns-query', 'DNS-over-HTTPS endpoint'],
  ['dns.google', 'DNS-over-HTTPS host'],
  ['cloudflare-dns.com', 'DNS-over-HTTPS host'],
];

const FORBIDDEN_CLEAN_MODULE_IDS = ['sp.net.edge', 'sp.torrserve'];
const FORBIDDEN_CLEAN_PREFIXES = ['sp.parser.', 'sp.searcher.', 'sp.balancer.'];

// First-party encrypted profile-sync backend (legal core feature; not a parser or bypass proxy).
const ALLOWED_CLOUD_SYNC_HOSTS = [
  'sergplayer-auth.sergplayer-cloud.workers.dev',
  'sergplayer-sync.sergplayer-cloud.workers.dev',
];

let failed = false;
const files = readdirSync(ASSETS).filter((name) => name.endsWith('.js') || name.endsWith('.css'));
for (const name of files) {
  let text = readFileSync(join(ASSETS, name), 'utf8').toLowerCase();
  for (const host of ALLOWED_CLOUD_SYNC_HOSTS) {
    text = text.split(host).join('');
  }
  for (const [needle, label] of FORBIDDEN) {
    if (text.includes(needle.toLowerCase())) {
      console.error(`store guard: ${label} found in assets/${name} ("${needle}")`);
      failed = true;
    }
  }
}

const packageVariantsPath = join(process.cwd(), '..', 'tools', 'package-variants.mjs');
const packageVariantsSrc = readFileSync(packageVariantsPath, 'utf8');
const cleanMatch = packageVariantsSrc.match(/const\s+CLEAN_MODULES\s*=\s*\[([^\]]*)\]/);
if (!cleanMatch) {
  console.error('store guard: could not locate CLEAN_MODULES in tools/package-variants.mjs');
  failed = true;
} else {
  const cleanIds = Array.from(cleanMatch[1].matchAll(/['"]([^'"]+)['"]/g), (m) => m[1]);
  for (const id of cleanIds) {
    if (
      FORBIDDEN_CLEAN_MODULE_IDS.includes(id) ||
      FORBIDDEN_CLEAN_PREFIXES.some((prefix) => id.startsWith(prefix))
    ) {
      console.error(`store guard: forbidden module "${id}" found in CLEAN_MODULES`);
      failed = true;
    }
  }
}

if (failed) {
  console.error('store guard: build is not an empty shell — refusing to publish');
  process.exit(1);
}
console.log(`store guard: clean (${files.length} asset files checked)`);
