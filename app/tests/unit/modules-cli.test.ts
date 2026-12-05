/**
 * modules/validate.mjs and modules/new.mjs driven through child_process
 * (execSync) on good/bad fixtures in a temporary directory — the same commands
 * a module author runs. Nothing is written into the repo's modules/ folder.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';

const MODULES_ROOT = join(process.cwd(), '..', 'modules');
const VALIDATE = join(MODULES_ROOT, 'validate.mjs');
const NEW = join(MODULES_ROOT, 'new.mjs');
const WORK = mkdtempSync(join(tmpdir(), 'sp4-modules-cli-'));

afterAll(() => {
  rmSync(WORK, { recursive: true, force: true });
});

interface RunResult {
  ok: boolean;
  output: string;
}

/** Runs a node script; captures stdout+stderr even on a non-zero exit. */
function run(script: string, ...args: string[]): RunResult {
  try {
    const stdout = execSync(`"${process.execPath}" "${script}" ${args.map((a) => `"${a}"`).join(' ')}`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, output: stdout };
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string };
    return { ok: false, output: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
}

const GOOD_MANIFEST = {
  schema: 1,
  kind: 'plugin',
  id: 'sp.test.good',
  name: { ru: 'Хороший', en: 'Good' },
  version: '1.0.0',
  minApi: 1,
  entry: 'main.js',
  strings: { ru: { hi: 'Привет' }, en: { hi: 'Hello' } },
};

const GOOD_CODE =
  'function register(sp) { sp.log.info(sp.t("hi")); }\n' +
  'if (typeof window !== "undefined" && window.__spModuleRegister) window.__spModuleRegister(register);\n';

function writeModule(dir: string, manifest: unknown, code: string | null): string {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  if (code != null) writeFileSync(join(dir, 'main.js'), code);
  return dir;
}

describe('modules/validate.mjs', () => {
  it('accepts a good module directory', () => {
    const dir = writeModule(join(WORK, 'good'), GOOD_MANIFEST, GOOD_CODE);
    const result = run(VALIDATE, dir);
    expect(result.ok).toBe(true);
    expect(result.output).toContain('OK sp.test.good');
  });

  it('accepts the shipped Filmix manifest with auth and password settings', () => {
    const result = run(VALIDATE, join(MODULES_ROOT, 'filmix'));
    expect(result.ok, result.output).toBe(true);
  });

  it('accepts a good module zip', () => {
    const zip = zipSync(
      {
        'manifest.json': new Uint8Array(Buffer.from(JSON.stringify(GOOD_MANIFEST))),
        'main.js': new Uint8Array(Buffer.from(GOOD_CODE)),
      },
      { level: 6 },
    );
    const file = join(WORK, 'good.zip');
    writeFileSync(file, Buffer.from(zip));
    const result = run(VALIDATE, file);
    expect(result.ok).toBe(true);
    expect(result.output).toContain('OK sp.test.good');
  });

  it('rejects a missing entry file', () => {
    const dir = writeModule(join(WORK, 'noentry'), GOOD_MANIFEST, null);
    const result = run(VALIDATE, dir);
    expect(result.ok).toBe(false);
    expect(result.output).toContain('entry отсутствует');
  });

  it('rejects broken JS syntax without executing it', () => {
    const dir = writeModule(join(WORK, 'badjs'), GOOD_MANIFEST, 'function register(sp) { this is not javascript !!!');
    const result = run(VALIDATE, dir);
    expect(result.ok).toBe(false);
    expect(result.output).toContain('Синтаксическая ошибка');
  });

  it('rejects a bad id, schema and minApi', () => {
    const dir = writeModule(join(WORK, 'badmeta'), { ...GOOD_MANIFEST, id: 'UPPER CASE', schema: 2, minApi: 99 }, GOOD_CODE);
    const result = run(VALIDATE, dir);
    expect(result.ok).toBe(false);
    expect(result.output).toContain('id модуля');
    expect(result.output).toContain('schema');
    expect(result.output).toContain('более новую версию');
  });

  it('rejects a declarative parser without match hosts/schemes', () => {
    const manifest = { schema: 1, kind: 'parser', id: 'sp.test.nomatch', name: 'X', version: '1.0.0', minApi: 1, engine: 'jsonapi', config: {} };
    const dir = writeModule(join(WORK, 'nomatch'), manifest, null);
    const result = run(VALIDATE, dir);
    expect(result.ok).toBe(false);
    expect(result.output).toContain('config.match.hosts');
  });

  it('validates skin tokens with the core color grammar', () => {
    const goodSkin = {
      schema: 1, kind: 'skin', id: 'skin.testgood', name: 'Skin', version: '1.0.0', minApi: 1,
      config: { schema: 1, id: 'testgood', name: 'Skin', tokens: { accent: '#34d399', bg0: 'rgba(0, 0, 0, 0.5)' } },
    };
    const goodDir = writeModule(join(WORK, 'skingood'), goodSkin, null);
    expect(run(VALIDATE, goodDir).ok).toBe(true);

    const badSkin = {
      ...goodSkin,
      id: 'skin.testbad',
      config: { schema: 1, id: 'testbad', name: 'Skin', tokens: { accent: 'url(javascript:1)' } },
    };
    const badDir = writeModule(join(WORK, 'skinbad'), badSkin, null);
    const result = run(VALIDATE, badDir);
    expect(result.ok).toBe(false);
    expect(result.output).toContain('tokens.accent');

    const noAccent = {
      ...goodSkin,
      id: 'skin.testnoaccent',
      config: { schema: 1, id: 'testnoaccent', name: 'Skin', tokens: { bg0: '#000000' } },
    };
    const noAccentDir = writeModule(join(WORK, 'skinnoaccent'), noAccent, null);
    expect(run(VALIDATE, noAccentDir).output).toContain('tokens.accent');
  });

  it('rejects malformed strings and proxyHosts', () => {
    const dir = writeModule(
      join(WORK, 'badstrings'),
      { ...GOOD_MANIFEST, strings: { ru: { a: 5 } }, proxyHosts: 'example.com' },
      GOOD_CODE,
    );
    const result = run(VALIDATE, dir);
    expect(result.ok).toBe(false);
    expect(result.output).toContain('strings.ru');
    expect(result.output).toContain('proxyHosts');
  });
});

describe('modules/new.mjs scaffolder', () => {
  it.each(['plugin', 'engine', 'parser', 'parser-json', 'skin'] as const)('creates a valid %s module', (kind) => {
    const id = kind === 'skin' ? 'skin.clitest' : `sp.${kind}.clitest`;
    const result = run(NEW, kind, id, WORK);
    expect(result.ok).toBe(true);
    const dir = join(WORK, id);
    expect(existsSync(join(dir, 'manifest.json'))).toBe(true);
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    expect(manifest.id).toBe(id);
    // The scaffold must pass the validator immediately.
    const check = run(VALIDATE, dir);
    expect(check.ok).toBe(true);
    if (kind === 'skin') {
      expect(manifest.config.id).toMatch(/^[a-z0-9][a-z0-9_-]{0,39}$/);
    }
    if (kind === 'plugin') {
      expect(existsSync(join(dir, 'main.js'))).toBe(true);
      expect(existsSync(join(dir, 'test.example.ts'))).toBe(true);
      const code = readFileSync(join(dir, 'main.js'), 'utf8');
      expect(code).not.toContain('sp.plugin.example');
    }
    if (kind === 'parser-json') {
      expect(existsSync(join(dir, 'main.js'))).toBe(false);
      expect(manifest.engine).toBe('jsonapi');
      expect(manifest.requires).toEqual(['sp.engine.jsonapi']);
    }
    if (kind === 'parser') {
      expect(manifest.engine).toBe('page');
      expect(manifest.requires).toEqual(['sp.engine.page']);
    }
  });

  it('refuses an invalid id and an existing directory', () => {
    expect(run(NEW, 'plugin', 'Bad Id', WORK).ok).toBe(false);
    expect(run(NEW, 'plugin', 'sp.plugin.clitest', WORK).ok).toBe(false); // created above
    expect(run(NEW, 'unknown-kind', 'sp.test.whatever', WORK).ok).toBe(false);
  });
});