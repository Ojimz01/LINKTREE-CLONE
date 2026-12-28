// Shared public-profile appearance tokens and custom colour helpers.
// Kept in sync with html[data-page="public-profile"] variables in public/css/base.css.

const PROFILE_THEMES = {
  sage: {
    bg: '#f4f6f4', surface: '#ffffff', ink: '#1f2a26', muted: '#5f6c66', line: '#d8e2dc',
    accent: '#5f7a6a', accentSoft: '#e8eeea', accentInk: '#ffffff', heroA: '#e8eeea', heroB: '#f7f5f1',
  },
  slate: {
    bg: '#f4f6f8', surface: '#ffffff', ink: '#202832', muted: '#5e6a78', line: '#d8dfe6',
    accent: '#5f6f82', accentSoft: '#e9ecef', accentInk: '#ffffff', heroA: '#e8ecef', heroB: '#f6f4f2',
  },
  dusk: {
    bg: '#f7f5f8', surface: '#ffffff', ink: '#2a2430', muted: '#6a6272', line: '#e1d9e4',
    accent: '#7a6a86', accentSoft: '#f0eaef', accentInk: '#ffffff', heroA: '#efe8f0', heroB: '#f8f5f4',
  },
  sand: {
    bg: '#f8f6f2', surface: '#ffffff', ink: '#2d2823', muted: '#6f675f', line: '#e4ddd4',
    accent: '#8a7662', accentSoft: '#f3ede7', accentInk: '#ffffff', heroA: '#f2ebe3', heroB: '#f8f7f4',
  },
  ocean: {
    bg: '#f3f7f8', surface: '#ffffff', ink: '#1f2c30', muted: '#5c6d72', line: '#d7e3e6',
    accent: '#567a86', accentSoft: '#e7eff1', accentInk: '#ffffff', heroA: '#e6eff1', heroB: '#f5f7f6',
  },
  forest: {
    bg: '#f3f7f5', surface: '#ffffff', ink: '#1e2b24', muted: '#5a6b61', line: '#d6e3da',
    accent: '#4f7a63', accentSoft: '#e6efe9', accentInk: '#ffffff', heroA: '#e5efe8', heroB: '#f5f7f4',
  },
  midnight: {
    bg: '#181c1f', surface: '#20262a', ink: '#eef2f1', muted: '#a8b3b0', line: '#333b40',
    accent: '#8fb3a0', accentSoft: '#28322e', accentInk: '#18221d', heroA: '#232a2d', heroB: '#1a1f22',
  },
};

const THEME_IDS = Object.keys(PROFILE_THEMES);
const BUTTON_STYLES = ['solid', 'outline', 'soft'];
const BUTTON_SHAPES = ['rounded', 'pill', 'square'];
const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function safeHex(value) {
  const v = String(value || '').trim();
  return HEX_RE.test(v) ? v.toLowerCase() : '';
}

function isLightColor(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return ((0.299 * r + 0.587 * g + 0.114 * b) / 255) > 0.6;
}

function normalizeAppearance(input = {}) {
  const theme = THEME_IDS.includes(input.theme) ? input.theme : 'sage';
  const bgColor = safeHex(input.bgColor);
  const textColor = safeHex(input.textColor);
  const buttonStyle = BUTTON_STYLES.includes(input.buttonStyle) ? input.buttonStyle : 'solid';
  const buttonShape = BUTTON_SHAPES.includes(input.buttonShape) ? input.buttonShape : 'rounded';
  return { theme, bgColor, textColor, buttonStyle, buttonShape };
}

// Returns CSS custom property overrides relative to the chosen theme preset.
function buildAppearanceVars(input = {}) {
  const opts = normalizeAppearance(input);
  const tokens = PROFILE_THEMES[opts.theme];
  const vars = {};

  if (opts.bgColor) {
    const light = isLightColor(opts.bgColor);
    vars['--p-bg'] = opts.bgColor;
    vars['--p-surface'] = light
      ? `color-mix(in srgb, ${opts.bgColor} 36%, #ffffff)`
      : `color-mix(in srgb, ${opts.bgColor} 88%, #ffffff)`;
    vars['--p-line'] = light
      ? `color-mix(in srgb, ${opts.bgColor} 74%, ${tokens.muted})`
      : `color-mix(in srgb, ${opts.bgColor} 78%, #ffffff)`;
    vars['--p-hero-a'] = `color-mix(in srgb, ${tokens.accent} 14%, ${opts.bgColor})`;
    vars['--p-hero-b'] = `color-mix(in srgb, ${tokens.accent} 8%, ${opts.bgColor})`;
  }

  if (opts.textColor) {
    vars['--p-ink'] = opts.textColor;
    vars['--p-muted'] = `color-mix(in srgb, ${opts.textColor} 74%, transparent)`;
  }

  return vars;
}

function varsToCssText(vars) {
  return Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');
}

function buildAppearance(input = {}) {
  const normalized = normalizeAppearance(input);
  const vars = buildAppearanceVars(normalized);
  const cssText = varsToCssText(vars);
  return {
    ...normalized,
    themeColor: normalized.bgColor || PROFILE_THEMES[normalized.theme].bg,
    cssText: cssText ? `${cssText};` : '',
  };
}

module.exports = {
  PROFILE_THEMES,
  THEME_IDS,
  BUTTON_STYLES,
  BUTTON_SHAPES,
  normalizeAppearance,
  buildAppearanceVars,
  buildAppearance,
  varsToCssText,
};
