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
];

let failed = false;
const files = readdirSync(ASSETS).filter((name) => name.endsWith('.js') || name.endsWith('.css'));
for (const name of files) {
  const text = readFileSync(join(ASSETS, name), 'utf8').toLowerCase();
  for (const [needle, label] of FORBIDDEN) {
    if (text.includes(needle.toLowerCase())) {
      console.error(`store guard: ${label} found in assets/${name} ("${needle}")`);
      failed = true;
    }
  }
}
if (failed) {
  console.error('store guard: build is not an empty shell — refusing to publish');
  process.exit(1);
}
console.log(`store guard: clean (${files.length} asset files checked)`);
