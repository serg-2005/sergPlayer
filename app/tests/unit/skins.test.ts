import { describe, expect, it } from 'vitest';
import {
  BASE_TOKENS,
  builtInSkins,
  colorToRgb,
  getSkin,
  resolveSkinTokens,
  sanitizeCustomSkins,
  sanitizeSkin,
  validateSkin,
} from '../../src/core/skins';

const CUSTOM = {
  schema: 1,
  id: 'my-skin',
  name: 'My skin',
  description: 'Test skin',
  radius: 'sharp',
  font: 'serif',
  body: 'flat',
  tokens: {
    bg0: '#010203',
    accent: '#ff8800',
    text: '#ffffff',
  },
};

describe('skins', () => {
  it('ships ten built-in skins and a classic aSergPlayer skin', () => {
    expect(builtInSkins).toHaveLength(10);
    const classic = getSkin('classic');
    expect(classic.name).toBe('ForkPlayer');
    expect(classic.radius).toBe('sharp');
    expect(classic.font).toBe('serif');
    expect(classic.body).toBe('flat');
    expect(classic.backgroundImage).toBe('./classic-background.jpg');
    expect(classic.tokens.accent).toBe('#a9d6f5');
    expect(classic.tokens.danger).toBe('#c72418');
  });

  it('derives accent text/focus helpers', () => {
    const tokens = resolveSkinTokens(getSkin('classic'));
    expect(tokens.accent).toBe('#a9d6f5');
    expect(tokens.accentSoft).toContain('169, 214, 245');
    expect(colorToRgb('#ff8800')).toBe('255, 136, 0');
    expect(colorToRgb('rgba(1, 2, 3, 0.4)')).toBe('1, 2, 3');
    expect(colorToRgb('not-a-colour')).toBeNull();
  });

  it('validates downloadable skins and rejects unsafe/incomplete ones', () => {
    const skin = sanitizeSkin(CUSTOM);
    expect(skin).toMatchObject({
      id: 'my-skin',
      name: 'My skin',
      radius: 'sharp',
      font: 'serif',
      body: 'flat',
      tokens: { bg0: '#010203', accent: '#ff8800', text: '#ffffff' },
    });
    expect(sanitizeSkin({ ...CUSTOM, tokens: { ...CUSTOM.tokens, accent: 'url(javascript:1)' } })).toBeNull();
    expect(sanitizeSkin({ ...CUSTOM, tokens: { ...CUSTOM.tokens, accent: '' } })).toBeNull();
    expect(sanitizeSkin({ ...CUSTOM, schema: 2 })).toBeNull();
    expect(sanitizeSkin({ ...CUSTOM, id: 'default' })).toBeNull();
    expect(sanitizeSkin({ ...CUSTOM, name: '' })).toBeNull();
    expect(sanitizeSkin({ ...CUSTOM, backgroundImage: 'javascript:alert(1)' })).toBeNull();
    expect(sanitizeSkin({ ...CUSTOM, backgroundImage: './wall.jpg' })?.backgroundImage).toBe('./wall.jpg');
    expect(sanitizeCustomSkins([CUSTOM, CUSTOM, { bad: true }])).toHaveLength(1);
  });

  it('falls back to the default skin for unknown ids', () => {
    expect(getSkin('missing')).toBe(builtInSkins[0]);
    expect(BASE_TOKENS.accent).toBe('#5b8cff');
  });
});

describe('validateSkin', () => {
  it('returns the skin and no errors for valid input', () => {
    const checked = validateSkin(CUSTOM);
    expect(checked.ok).toBe(true);
    expect(checked.errors).toEqual([]);
    expect(checked.skin?.id).toBe('my-skin');
  });

  it('collects every rejection reason, in both languages', () => {
    const bad = { schema: 2, id: 'BAD ID', name: '', tokens: { accent: 'nope', bg0: 'also-nope' } };
    const ru = validateSkin(bad, 'ru');
    expect(ru.ok).toBe(false);
    expect(ru.errors.length).toBeGreaterThanOrEqual(4);
    expect(ru.errors.join(' ')).toContain('tokens.accent');
    const en = validateSkin(bad, 'en');
    expect(en.ok).toBe(false);
    expect(en.errors.join(' ')).toContain('tokens.accent');
    expect(en.errors.join(' ')).toContain('schema: 1');
  });

  it('enforces the 40-character id limit', () => {
    const id40 = 'a'.repeat(40);
    const id41 = 'a'.repeat(41);
    expect(validateSkin({ ...CUSTOM, id: id40 }).ok).toBe(true);
    // cleanText slices to 40 chars, so a 41-char id is truncated and accepted
    // by sanitize semantics; the raw regex limit is 40 total characters.
    expect(validateSkin({ ...CUSTOM, id: id41 }).skin?.id).toHaveLength(40);
    expect(validateSkin({ ...CUSTOM, id: 'x'.repeat(39) + '!' }).ok).toBe(false);
  });
});
