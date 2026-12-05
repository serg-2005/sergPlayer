#!/usr/bin/env node
/**
 * Standalone skin validator for sergPlayer 4 — mirrors `validateSkin` in
 * app/src/core/skins.ts (keep the two in sync). Used by authors before
 * shipping a skin JSON or a skin module, and by modules/validate.mjs.
 *
 * Usage:  node tools/validate-skin.mjs <skin.json> [--en]
 * Exit code 0 = valid, 1 = invalid (reasons printed).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Same color grammar as core/skins.ts COLOR_RE.
export const COLOR_RE =
  /^(#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(\s*[\d.%\s,/+-]+\)|hsla?\(\s*[\d.%\s,/+-]+\)|transparent)$/i;
export const SKIN_ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
export const BUILTIN_SKIN_IDS = ['default', 'oled', 'midnight', 'graphite', 'forest', 'ocean', 'wine', 'sand', 'classic', 'neon'];
export const SKIN_TOKEN_KEYS = [
  'bg0', 'bg1', 'bg2', 'surface', 'surface2', 'surface3', 'stroke', 'strokeStrong',
  'text', 'text2', 'text3', 'accent', 'accent2', 'accentSoft', 'danger', 'ok', 'warn',
  'glow1', 'glow2', 'glow3',
];

const ERRORS = {
  ru: {
    notObject: 'Скин должен быть JSON-объектом',
    schema: 'Нужен schema: 1',
    id: 'Некорректный id скина (латиница в нижнем регистре, цифры, _ и -, до 40 символов)',
    name: 'У скина нет имени',
    builtinId: 'Id скина занят встроенным скином',
    tokens: 'Нужен объект tokens',
    accent: 'Нужен tokens.accent',
    color: 'Некорректный цвет в tokens.{key}',
    scrim: 'Некорректный цвет scrim',
    backgroundImage: 'Некорректный backgroundImage (нужен http(s):// или ./путь без пробелов и кавычек)',
  },
  en: {
    notObject: 'A skin must be a JSON object',
    schema: 'schema: 1 is required',
    id: 'Invalid skin id (lowercase latin, digits, _ and -, up to 40 chars)',
    name: 'The skin has no name',
    builtinId: 'The skin id is taken by a built-in skin',
    tokens: 'A tokens object is required',
    accent: 'tokens.accent is required',
    color: 'Invalid color in tokens.{key}',
    scrim: 'Invalid scrim color',
    backgroundImage: 'Invalid backgroundImage (http(s):// or ./path without spaces/quotes)',
  },
};

function cleanText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

/** Validates a SkinDefinition object; returns { ok, skin, errors[] }. */
export function validateSkinConfig(input, language = 'ru') {
  const dict = ERRORS[language] || ERRORS.ru;
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, skin: null, errors: [dict.notObject] };
  }
  const raw = input;
  if (Number(raw.schema) !== 1) errors.push(dict.schema);
  const id = cleanText(raw.id, 40).toLowerCase();
  const name = cleanText(raw.name, 60);
  if (!SKIN_ID_RE.test(id)) errors.push(dict.id);
  if (!name) errors.push(dict.name);
  if (id && BUILTIN_SKIN_IDS.includes(id)) errors.push(dict.builtinId);
  const tokens = {};
  if (!raw.tokens || typeof raw.tokens !== 'object' || Array.isArray(raw.tokens)) {
    errors.push(dict.tokens);
  } else {
    for (const key of SKIN_TOKEN_KEYS) {
      const value = raw.tokens[key];
      if (value == null) continue;
      const color = cleanText(value, 80);
      if (!COLOR_RE.test(color)) errors.push(dict.color.replace('{key}', key));
      else tokens[key] = color;
    }
    if (!tokens.accent) errors.push(dict.accent);
  }
  const radius = raw.radius === 'sharp' || raw.radius === 'round' ? raw.radius : 'soft';
  const font = raw.font === 'serif' || raw.font === 'mono' ? raw.font : 'sans';
  const body = raw.body === 'flat' ? 'flat' : 'gradient';
  let scrim;
  if (raw.scrim != null) {
    const color = cleanText(raw.scrim, 80);
    if (!COLOR_RE.test(color)) errors.push(dict.scrim);
    else scrim = color;
  }
  let backgroundImage;
  if (raw.backgroundImage != null) {
    const image = cleanText(raw.backgroundImage, 500);
    if (!/^(https?:\/\/|\.{0,2}\/)/i.test(image) || /[\s"'()<>]/.test(image)) errors.push(dict.backgroundImage);
    else backgroundImage = image;
  }
  if (errors.length) return { ok: false, skin: null, errors };
  return {
    ok: true,
    errors: [],
    skin: {
      schema: 1,
      id,
      name,
      description: cleanText(raw.description, 200) || undefined,
      author: cleanText(raw.author, 60) || undefined,
      radius,
      font,
      body,
      backgroundImage,
      scrim,
      tokens,
    },
  };
}

// ─── CLI ────────────────────────────────────────────────────────────────────
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const file = process.argv[2];
  const language = process.argv.includes('--en') ? 'en' : 'ru';
  let input;
  try {
    input = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(`${file}: ${language === 'en' ? 'cannot read JSON' : 'не читается JSON'} — ${error.message}`);
    process.exit(1);
  }
  const result = validateSkinConfig(input, language);
  if (result.ok) {
    console.log(`OK ${result.skin.id} (${Object.keys(result.skin.tokens).length} tokens)`);
  } else {
    for (const reason of result.errors) console.error(`- ${reason}`);
    process.exit(1);
  }
}