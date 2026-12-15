import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { resolve } from 'node:path';
import { getDictionaries } from '../../src/core/i18n';

const SRC_UI_DIR = resolve(process.cwd(), 'src/ui');
const CYRILLIC_RE = /[\u0400-\u04FF]/;

function walkUiFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...walkUiFiles(full));
    } else if (name.endsWith('.ts') || name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

/** Strips line and block comments so technical comments do not trigger false positives. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');
}

describe('i18n dictionary coverage', () => {
  it('has matching key sets in ru and en and no leftover Cyrillic in en', () => {
    const { ru, en } = getDictionaries();
    const ruKeys = Object.keys(ru).sort();
    const enKeys = Object.keys(en).sort();
    const missingInEn = ruKeys.filter((k) => !(k in en));
    const extraInEn = enKeys.filter((k) => !(k in ru));
    expect(missingInEn).toEqual([]);
    expect(extraInEn).toEqual([]);

    const untranslatedEn = enKeys.filter((k) => CYRILLIC_RE.test(en[k] || ''));
    expect(untranslatedEn).toEqual([]);
  });

  it('has no hardcoded Cyrillic UI strings left under src/ui', () => {
    const offenders: string[] = [];
    for (const file of walkUiFiles(SRC_UI_DIR)) {
      const text = stripComments(readFileSync(file, 'utf8'));
      const lines = text.split('\n');
      lines.forEach((line, idx) => {
        if (!CYRILLIC_RE.test(line)) return;
        const trimmed = line.trim();
        // Technical non-UI regexes, logger calls, and Russian keyboard layout
        if (/logger\.(info|warn|error)\(/.test(trimmed)) return;
        if (/ROWS_RU\s*=/.test(trimmed)) return;
        if (/\/\[a-zа-яё\]/i.test(trimmed)) return;
        if (/(?:TVSHOW_RE|DOC_EXCLUDE_RE|HUMOR_RE)\s*=/.test(trimmed)) return;
        if (/labelKey:\s*'home\.preset\./.test(trimmed)) return;
        offenders.push(`${file}:${idx + 1}: ${trimmed}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
