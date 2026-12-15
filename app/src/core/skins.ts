/** Built-in and user-installed visual skins.
 *
 * A skin is data only: CSS custom-property values plus a radius/font/body
 * preset. Nothing from a downloaded skin is executed, which keeps arbitrary
 * CSS/JS out of the TV application.
 *
 * NOTE: this file must not import core/i18n or core/settings — settings.ts
 * imports it and runs sanitisation during module initialisation, so an
 * i18n cycle here would hit a TDZ error on `lang`. Skin error texts live in
 * a local dictionary instead (mirrored by tools/validate-skin.mjs).
 */

export type SkinRadius = 'sharp' | 'soft' | 'round';
export type SkinFont = 'sans' | 'serif' | 'mono';
export type SkinBody = 'gradient' | 'flat';

export interface SkinTokens {
  bg0: string;
  bg1: string;
  bg2: string;
  surface: string;
  surface2: string;
  surface3: string;
  stroke: string;
  strokeStrong: string;
  text: string;
  text2: string;
  text3: string;
  accent: string;
  accent2: string;
  accentSoft: string;
  danger: string;
  ok: string;
  warn: string;
  glow1: string;
  glow2: string;
  glow3: string;
}

export interface SkinDefinition {
  schema: 1;
  id: string;
  name: string;
  description?: string;
  author?: string;
  radius: SkinRadius;
  font: SkinFont;
  body: SkinBody;
  /** Optional background image URL, including ./classic-background.jpg for the classic skin. */
  backgroundImage?: string;
  /** Dark overlay above the background image to keep text readable. */
  scrim?: string;
  tokens: Partial<SkinTokens>;
}

export const BASE_TOKENS: SkinTokens = {
  bg0: '#070b12',
  bg1: '#0b111c',
  bg2: '#111a28',
  surface: 'rgba(255, 255, 255, 0.055)',
  surface2: 'rgba(255, 255, 255, 0.09)',
  surface3: 'rgba(255, 255, 255, 0.14)',
  stroke: 'rgba(255, 255, 255, 0.11)',
  strokeStrong: 'rgba(255, 255, 255, 0.2)',
  text: '#eef3fb',
  text2: '#a7b6cb',
  text3: '#7286a1',
  accent: '#5b8cff',
  accent2: '#8b5cf6',
  accentSoft: 'rgba(91, 140, 255, 0.35)',
  danger: '#f05252',
  ok: '#34d399',
  warn: '#fbbf24',
  glow1: 'rgba(91, 140, 255, 0.16)',
  glow2: 'rgba(139, 92, 246, 0.13)',
  glow3: 'rgba(34, 211, 238, 0.08)',
};

function skin(
  id: string,
  name: string,
  description: string,
  tokens: Partial<SkinTokens>,
  radius: SkinRadius = 'soft',
  font: SkinFont = 'sans',
  body: SkinBody = 'gradient',
  backgroundImage?: string,
): SkinDefinition {
  return { schema: 1, id, name, description, radius, font, body, backgroundImage, tokens };
}

const BUILTIN_SKINS: SkinDefinition[] = [
  skin('default', 'sergPlayer Dark', 'Базовый тёмный скин sergPlayer с синим акцентом.', {}),
  skin(
    'oled',
    'OLED Black',
    'Чистый чёрный фон для OLED-панелей; минимум свечения.',
    {
      bg0: '#000000',
      bg1: '#000000',
      bg2: '#070707',
      surface: 'rgba(255, 255, 255, 0.035)',
      surface2: 'rgba(255, 255, 255, 0.06)',
      surface3: 'rgba(255, 255, 255, 0.1)',
      stroke: 'rgba(255, 255, 255, 0.12)',
      strokeStrong: 'rgba(255, 255, 255, 0.22)',
      text: '#f5f5f5',
      text2: '#b7b7b7',
      text3: '#818181',
      accent: '#f2f2f2',
      accent2: '#9aa0a6',
      accentSoft: 'rgba(242, 242, 242, 0.25)',
      glow1: 'transparent',
      glow2: 'transparent',
      glow3: 'transparent',
    },
    'soft',
    'sans',
    'flat',
  ),
  skin(
    'midnight',
    'Midnight Blue',
    'Глубокий синий фон с голубым акцентом.',
    {
      bg0: '#030814',
      bg1: '#061226',
      bg2: '#0a1c38',
      surface: 'rgba(125, 180, 255, 0.07)',
      surface2: 'rgba(125, 180, 255, 0.11)',
      surface3: 'rgba(125, 180, 255, 0.17)',
      stroke: 'rgba(125, 180, 255, 0.16)',
      strokeStrong: 'rgba(125, 180, 255, 0.28)',
      text: '#eef5ff',
      text2: '#a8bdd9',
      text3: '#7189a8',
      accent: '#38bdf8',
      accent2: '#6366f1',
      accentSoft: 'rgba(56, 189, 248, 0.32)',
      glow1: 'rgba(56, 189, 248, 0.2)',
      glow2: 'rgba(99, 102, 241, 0.18)',
      glow3: 'rgba(14, 165, 233, 0.08)',
    },
  ),
  skin(
    'graphite',
    'Graphite Orange',
    'Графитовый интерфейс с оранжевым акцентом и резкими углами.',
    {
      bg0: '#101010',
      bg1: '#151515',
      bg2: '#1e1e1e',
      surface: 'rgba(255, 255, 255, 0.05)',
      surface2: 'rgba(255, 255, 255, 0.08)',
      surface3: 'rgba(255, 255, 255, 0.13)',
      stroke: 'rgba(255, 255, 255, 0.13)',
      strokeStrong: 'rgba(255, 255, 255, 0.24)',
      text: '#f2f2f2',
      text2: '#b9b9b9',
      text3: '#858585',
      accent: '#f97316',
      accent2: '#fbbf24',
      accentSoft: 'rgba(249, 115, 22, 0.32)',
      glow1: 'rgba(249, 115, 22, 0.17)',
      glow2: 'rgba(251, 191, 36, 0.1)',
      glow3: 'transparent',
    },
    'sharp',
  ),
  skin(
    'forest',
    'Deep Forest',
    'Тёмно-зелёный скин с мягким лаймовым свечением.',
    {
      bg0: '#06110b',
      bg1: '#0a1b12',
      bg2: '#10281a',
      surface: 'rgba(110, 230, 160, 0.06)',
      surface2: 'rgba(110, 230, 160, 0.1)',
      surface3: 'rgba(110, 230, 160, 0.16)',
      stroke: 'rgba(110, 230, 160, 0.14)',
      strokeStrong: 'rgba(110, 230, 160, 0.26)',
      text: '#effff5',
      text2: '#b0c9ba',
      text3: '#7b9685',
      accent: '#4ade80',
      accent2: '#22c55e',
      accentSoft: 'rgba(74, 222, 128, 0.3)',
      glow1: 'rgba(74, 222, 128, 0.16)',
      glow2: 'rgba(34, 197, 94, 0.12)',
      glow3: 'transparent',
    },
  ),
  skin(
    'ocean',
    'Ocean Teal',
    'Морской бирюзовый скин с плавными формами.',
    {
      bg0: '#041216',
      bg1: '#06232a',
      bg2: '#0a333d',
      surface: 'rgba(94, 234, 212, 0.06)',
      surface2: 'rgba(94, 234, 212, 0.1)',
      surface3: 'rgba(94, 234, 212, 0.16)',
      stroke: 'rgba(94, 234, 212, 0.15)',
      strokeStrong: 'rgba(94, 234, 212, 0.27)',
      text: '#effcff',
      text2: '#a9c9cf',
      text3: '#71949b',
      accent: '#2dd4bf',
      accent2: '#0ea5e9',
      accentSoft: 'rgba(45, 212, 191, 0.3)',
      glow1: 'rgba(45, 212, 191, 0.17)',
      glow2: 'rgba(14, 165, 233, 0.14)',
      glow3: 'transparent',
    },
    'round',
  ),
  skin(
    'wine',
    'Wine Rose',
    'Винный фон с розово-красным акцентом.',
    {
      bg0: '#15070c',
      bg1: '#210a14',
      bg2: '#30101e',
      surface: 'rgba(255, 160, 190, 0.06)',
      surface2: 'rgba(255, 160, 190, 0.1)',
      surface3: 'rgba(255, 160, 190, 0.16)',
      stroke: 'rgba(255, 160, 190, 0.14)',
      strokeStrong: 'rgba(255, 160, 190, 0.26)',
      text: '#fff0f5',
      text2: '#d0aab9',
      text3: '#9b7484',
      accent: '#fb7185',
      accent2: '#e11d48',
      accentSoft: 'rgba(251, 113, 133, 0.3)',
      glow1: 'rgba(251, 113, 133, 0.17)',
      glow2: 'rgba(225, 29, 72, 0.13)',
      glow3: 'transparent',
    },
  ),
  skin(
    'sand',
    'Desert Sand',
    'Тёплый тёмно-песочный интерфейс с янтарным акцентом.',
    {
      bg0: '#191208',
      bg1: '#241a0d',
      bg2: '#312410',
      surface: 'rgba(255, 215, 150, 0.06)',
      surface2: 'rgba(255, 215, 150, 0.1)',
      surface3: 'rgba(255, 215, 150, 0.16)',
      stroke: 'rgba(255, 215, 150, 0.15)',
      strokeStrong: 'rgba(255, 215, 150, 0.27)',
      text: '#fffaf0',
      text2: '#d0bda3',
      text3: '#99866c',
      accent: '#fbbf24',
      accent2: '#f97316',
      accentSoft: 'rgba(251, 191, 36, 0.3)',
      glow1: 'rgba(251, 191, 36, 0.16)',
      glow2: 'rgba(249, 115, 22, 0.12)',
      glow3: 'transparent',
    },
    'sharp',
  ),
  skin(
    'classic',
    'ForkPlayer',
    'Старый интерфейс ForkPlayer/aSergPlayer: Georgia, прозрачные блоки, красный прогресс.',
    {
      bg0: '#003a66',
      bg1: '#001d36',
      bg2: '#0a4a78',
      surface: 'rgba(180, 220, 255, 0.08)',
      surface2: 'rgba(180, 220, 255, 0.13)',
      surface3: 'rgba(180, 220, 255, 0.2)',
      stroke: 'rgba(180, 220, 255, 0.2)',
      strokeStrong: 'rgba(180, 220, 255, 0.35)',
      text: '#f2f7ff',
      text2: '#cfdfef',
      text3: '#9db7cd',
      accent: '#a9d6f5',
      accent2: '#c72418',
      accentSoft: 'rgba(169, 214, 245, 0.35)',
      danger: '#c72418',
      ok: '#8fd694',
      warn: '#e5c36b',
      glow1: 'transparent',
      glow2: 'transparent',
      glow3: 'transparent',
    },
    'sharp',
    'serif',
    'flat',
    './classic-background.jpg',
  ),
  skin(
    'neon',
    'Neon Night',
    'Неоновый фиолетовый скин с яркими розовыми и циановыми акцентами.',
    {
      bg0: '#090014',
      bg1: '#120022',
      bg2: '#1b0030',
      surface: 'rgba(255, 90, 240, 0.06)',
      surface2: 'rgba(255, 90, 240, 0.1)',
      surface3: 'rgba(255, 90, 240, 0.16)',
      stroke: 'rgba(255, 90, 240, 0.15)',
      strokeStrong: 'rgba(255, 90, 240, 0.27)',
      text: '#fdf0ff',
      text2: '#c8a6d4',
      text3: '#92749e',
      accent: '#ff3df2',
      accent2: '#22d3ee',
      accentSoft: 'rgba(255, 61, 242, 0.3)',
      glow1: 'rgba(255, 61, 242, 0.18)',
      glow2: 'rgba(34, 211, 238, 0.14)',
      glow3: 'transparent',
    },
    'round',
  ),
];

const SKIN_BACKGROUNDS: Record<string, string> = {
  midnight: './skin-midnight.jpg',
  graphite: './skin-graphite.jpg',
  forest: './skin-forest.jpg',
  ocean: './skin-ocean.jpg',
  wine: './skin-wine.jpg',
  sand: './skin-sand.jpg',
  neon: './skin-neon.jpg',
};

const SKIN_SCRIMS: Record<string, string> = {
  midnight: 'rgba(0, 8, 24, 0.52)',
  graphite: 'rgba(0, 0, 0, 0.62)',
  forest: 'rgba(0, 10, 5, 0.52)',
  ocean: 'rgba(0, 8, 12, 0.48)',
  wine: 'rgba(12, 0, 4, 0.5)',
  sand: 'rgba(12, 4, 0, 0.66)',
  neon: 'rgba(5, 0, 12, 0.58)',
  classic: 'rgba(0, 10, 30, 0.16)',
};

const SKIN_STYLE_OVERRIDES: Record<string, Partial<SkinDefinition>> = {
  midnight: { radius: 'round' },
  wine: { font: 'serif' },
  sand: { font: 'serif', radius: 'sharp' },
  neon: { radius: 'round' },
};

export const builtInSkins: SkinDefinition[] = BUILTIN_SKINS.map((skin) => ({
  ...skin,
  ...(SKIN_STYLE_OVERRIDES[skin.id] || {}),
  ...(SKIN_BACKGROUNDS[skin.id] ? { backgroundImage: SKIN_BACKGROUNDS[skin.id] } : {}),
  ...(SKIN_SCRIMS[skin.id] ? { scrim: SKIN_SCRIMS[skin.id] } : {}),
}));

export const CLASSIC_SKIN_ID = 'classic';

export function getSkin(id: string, customSkins: SkinDefinition[] = []): SkinDefinition {
  return (
    builtInSkins.find((skin) => skin.id === id) ||
    customSkins.find((skin) => skin.id === id) ||
    builtInSkins[0]
  );
}

export function resolveSkinTokens(skin: SkinDefinition): SkinTokens {
  const tokens = { ...BASE_TOKENS, ...skin.tokens };
  if (skin.tokens.accent && !skin.tokens.accentSoft) {
    const rgb = colorToRgb(skin.tokens.accent);
    if (rgb) tokens.accentSoft = `rgba(${rgb}, 0.35)`;
  }
  if (skin.tokens.accent && !skin.tokens.glow1) {
    const rgb = colorToRgb(skin.tokens.accent);
    if (rgb) tokens.glow1 = `rgba(${rgb}, 0.16)`;
  }
  if (skin.tokens.accent2 && !skin.tokens.glow2) {
    const rgb = colorToRgb(skin.tokens.accent2);
    if (rgb) tokens.glow2 = `rgba(${rgb}, 0.13)`;
  }
  return tokens;
}

export function colorToRgb(color: string): string | null {
  const value = String(color || '').trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const digits = hex[1].length === 3 ? hex[1].split('').map((char) => char + char).join('') : hex[1];
    const number = parseInt(digits, 16);
    return `${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}`;
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(value);
  if (rgb) {
    const parts = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    return parts.every((part) => part >= 0 && part <= 255) ? parts.join(', ') : null;
  }
  return null;
}

const COLOR_RE =
  /^(#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(\s*[\d.%\s,/+-]+\)|hsla?\(\s*[\d.%\s,/+-]+\)|transparent)$/i;
const SKIN_ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

function cleanText(value: unknown, max: number): string {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

const SKIN_DESCRIPTIONS: Record<string, { ru: string; en: string }> = {
  default: { ru: 'Базовый тёмный скин sergPlayer с синим акцентом.', en: 'Default dark sergPlayer skin with blue accent.' },
  oled: { ru: 'Чистый чёрный фон для OLED-панелей; минимум свечения.', en: 'Pure black background for OLED screens; minimal glow.' },
  midnight: { ru: 'Глубокий синий фон с голубым акцентом.', en: 'Deep navy background with cyan-blue accent.' },
  graphite: { ru: 'Графитовый интерфейс с оранжевым акцентом и резкими углами.', en: 'Graphite interface with orange accent and sharp corners.' },
  forest: { ru: 'Тёмно-зелёный скин с мягким лаймовым свечением.', en: 'Dark forest green skin with soft lime glow.' },
  ocean: { ru: 'Морской бирюзовый скин с плавными формами.', en: 'Deep ocean teal skin with smooth rounded shapes.' },
  wine: { ru: 'Винный фон с розово-красным акцентом.', en: 'Burgundy background with rose-crimson accent.' },
  sand: { ru: 'Тёплый тёмно-песочный интерфейс с янтарным акцентом.', en: 'Warm dark sand interface with amber accent.' },
  classic: { ru: 'Старый интерфейс ForkPlayer/aSergPlayer: Georgia, прозрачные блоки, красный прогресс.', en: 'Classic ForkPlayer/aSergPlayer look: Georgia, translucent panels, red progress.' },
  neon: { ru: 'Неоновый фиолетовый скин с яркими розовыми и циановыми акцентами.', en: 'Neon violet skin with bright magenta and cyan accents.' },
};

/** Localized description of a built-in or user-installed skin. */
export function skinDescription(skin: SkinDefinition, language: 'ru' | 'en' = 'ru'): string {
  const entry = SKIN_DESCRIPTIONS[skin.id];
  if (entry) return language === 'en' ? entry.en : entry.ru;
  return skin.description || '';
}

/** Human-readable reasons a skin was rejected, by language. */
const SKIN_ERRORS: Record<'ru' | 'en', Record<string, string>> = {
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

export type SkinValidation =
  | { ok: true; skin: SkinDefinition; errors: string[] }
  | { ok: false; skin: null; errors: string[] };

/**
 * Validates a downloaded skin and explains every rejection reason.
 * `sanitizeSkin` is the null-returning wrapper kept for older call sites.
 */
export function validateSkin(input: unknown, language: 'ru' | 'en' = 'ru'): SkinValidation {
  const dict = SKIN_ERRORS[language] || SKIN_ERRORS.ru;
  const errors: string[] = [];
  const fail = (): SkinValidation => ({ ok: false, skin: null, errors });
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    errors.push(dict.notObject);
    return fail();
  }
  const raw = input as Record<string, unknown>;
  if (Number(raw.schema) !== 1) errors.push(dict.schema);
  const id = cleanText(raw.id, 40).toLowerCase();
  const name = cleanText(raw.name, 60);
  if (!SKIN_ID_RE.test(id)) errors.push(dict.id);
  if (!name) errors.push(dict.name);
  if (id && builtInSkins.some((skin) => skin.id === id)) errors.push(dict.builtinId);
  const tokensRaw = raw.tokens;
  const tokens: Partial<SkinTokens> = {};
  if (!tokensRaw || typeof tokensRaw !== 'object' || Array.isArray(tokensRaw)) {
    errors.push(dict.tokens);
  } else {
    const keys: (keyof SkinTokens)[] = [
      'bg0', 'bg1', 'bg2', 'surface', 'surface2', 'surface3', 'stroke', 'strokeStrong',
      'text', 'text2', 'text3', 'accent', 'accent2', 'accentSoft', 'danger', 'ok', 'warn',
      'glow1', 'glow2', 'glow3',
    ];
    for (const key of keys) {
      const value = (tokensRaw as Record<string, unknown>)[key];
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
  let scrim: string | undefined;
  if (raw.scrim != null) {
    const color = cleanText(raw.scrim, 80);
    if (!COLOR_RE.test(color)) errors.push(dict.scrim);
    else scrim = color;
  }
  let backgroundImage: string | undefined;
  if (raw.backgroundImage != null) {
    const image = cleanText(raw.backgroundImage, 500);
    if (!/^(https?:\/\/|\.{0,2}\/)/i.test(image) || /[\s"'()<>]/.test(image)) errors.push(dict.backgroundImage);
    else backgroundImage = image;
  }
  if (errors.length) return fail();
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

/** Validates a downloaded skin. Returns null for anything outside the schema. */
export function sanitizeSkin(input: unknown): SkinDefinition | null {
  const checked = validateSkin(input);
  return checked.ok ? checked.skin : null;
}

export function sanitizeCustomSkins(input: unknown): SkinDefinition[] {
  if (!Array.isArray(input)) return [];
  const result: SkinDefinition[] = [];
  const seen = new Set<string>();
  for (const entry of input.slice(0, 20)) {
    const skin = sanitizeSkin(entry);
    if (!skin || seen.has(skin.id)) continue;
    seen.add(skin.id);
    result.push(skin);
  }
  return result;
}
