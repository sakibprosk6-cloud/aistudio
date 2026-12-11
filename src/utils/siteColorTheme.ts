export interface SavedSiteColor {
  id?: number;
  name: string;
  hex: string;
  isLightTheme?: boolean;
}

export const SITE_COLOR_STORAGE_KEY = 'site_color_theme_v1';

const CSS_COLOR_NAME_MAP: Record<string, string> = {
  red: '#EF4444',
  crimson: '#DC143C',
  scarlet: '#FF2400',
  maroon: '#800000',
  pink: '#EC4899',
  hotpink: '#FF69B4',
  rose: '#F43F5E',
  coral: '#FF7F50',
  salmon: '#FA8072',
  orange: '#F97316',
  amber: '#F59E0B',
  gold: '#FFD700',
  yellow: '#EAB308',
  lime: '#84CC16',
  green: '#22C55E',
  emerald: '#10B981',
  teal: '#14B8A6',
  cyan: '#06B6D4',
  aqua: '#00FFFF',
  turquoise: '#40E0D0',
  skyblue: '#38BDF8',
  blue: '#3B82F6',
  royalblue: '#4169E1',
  navy: '#000080',
  indigo: '#6366F1',
  purple: '#8B5CF6',
  violet: '#7C3AED',
  magenta: '#D946EF',
  lavender: '#E6E6FA',
  brown: '#92400E',
  chocolate: '#D2691E',
  beige: '#F5F5DC',
  ivory: '#FFFFF0',
  white: '#FFFFFF',
  silver: '#C0C0C0',
  gray: '#6B7280',
  grey: '#6B7280',
  slate: '#334155',
  black: '#000000',
};

export function normalizeHex(raw?: string): string {
  const clean = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
    return clean.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  const shortMatch = clean.match(/^#?([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/);
  if (shortMatch) {
    return `#${shortMatch[1]}${shortMatch[1]}${shortMatch[2]}${shortMatch[2]}${shortMatch[3]}${shortMatch[3]}`.toUpperCase();
  }
  const hex8Match = clean.match(/^#?([0-9a-fA-F]{6})[0-9a-fA-F]{2}$/);
  if (hex8Match) {
    return `#${hex8Match[1].toUpperCase()}`;
  }
  return '';
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
}

export function parseAnyColorCode(
  raw?: string
): { hex: string; sourceFormat: 'HEX' | 'RGB' | 'HSL' | 'NAME' } | null {
  const input = String(raw || '').trim();
  if (!input) return null;

  const directHex = normalizeHex(input);
  if (directHex) {
    return { hex: directHex, sourceFormat: 'HEX' };
  }

  const rgbMatch = input.match(
    /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return { hex: rgbToHex(r, g, b), sourceFormat: 'RGB' };
    }
  }

  const bareRgbMatch = input.match(/^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/);
  if (bareRgbMatch) {
    const r = Number(bareRgbMatch[1]);
    const g = Number(bareRgbMatch[2]);
    const b = Number(bareRgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return { hex: rgbToHex(r, g, b), sourceFormat: 'RGB' };
    }
  }

  const hslMatch = input.match(
    /^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*[,\s]\s*(\d{1,3}(?:\.\d+)?)%\s*[,\s]\s*(\d{1,3}(?:\.\d+)?)%(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i
  );
  if (hslMatch) {
    const [r, g, b] = hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
    return { hex: rgbToHex(r, g, b), sourceFormat: 'HSL' };
  }

  const lower = input.toLowerCase().replace(/\s+/g, '');
  if (CSS_COLOR_NAME_MAP[lower]) {
    return { hex: CSS_COLOR_NAME_MAP[lower], sourceFormat: 'NAME' };
  }

  return null;
}

export function hexToRgbString(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${r}, ${g}, ${b})`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex).slice(1);
  if (clean.length !== 6) return [16, 185, 129];
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 * (1 - w) + r2 * w, g1 * (1 - w) + g2 * w, b1 * (1 - w) + b2 * w);
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export interface ComputedSitePalette {
  primary: string;
  primaryRgb: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  headerBg: string;
  footerBg: string;
  popupBg: string;
  inputBg: string;
  border: string;
  text: string;
  textMuted: string;
  btnBg: string;
  btnHoverBg: string;
  btnText: string;
  secondaryBtnBg: string;
  secondaryBtnText: string;
  icon: string;
  isLight: boolean;
}

export function computeSitePalette(hexInput: string): ComputedSitePalette {
  const hex = normalizeHex(hexInput) || '#10B981';
  const [r, g, b] = hexToRgb(hex);
  const lum = getRelativeLuminance(hex);

  // Light / Pastel / White / Bright Yellow themes
  if (lum >= 0.62) {
    const bg = mixHex(hex, '#FFFFFF', 0.45);
    const surface = mixHex(hex, '#FFFFFF', 0.78);
    const surfaceAlt = mixHex(hex, '#0F172A', 0.08);
    const headerBg = mixHex(hex, '#FFFFFF', 0.6);
    const footerBg = mixHex(hex, '#0F172A', 0.07);
    const btnBg = lum > 0.84 ? mixHex(hex, '#0F172A', 0.75) : mixHex(hex, '#0F172A', 0.42);
    const btnHoverBg = mixHex(btnBg, '#0F172A', 0.15);

    return {
      primary: hex,
      primaryRgb: `${r}, ${g}, ${b}`,
      bg,
      surface,
      surfaceAlt,
      headerBg,
      footerBg,
      popupBg: surface,
      inputBg: '#FFFFFF',
      border: mixHex(hex, '#0F172A', 0.24),
      text: '#0F172A',
      textMuted: '#334155',
      btnBg,
      btnHoverBg,
      btnText: '#FFFFFF',
      secondaryBtnBg: surfaceAlt,
      secondaryBtnText: '#0F172A',
      icon: mixHex(hex, '#0F172A', 0.55),
      isLight: true,
    };
  }

  // Deep Dark / Black / Navy / Maroon themes
  if (lum < 0.08) {
    const bg = mixHex(hex, '#030407', 0.42);
    const surface = mixHex(hex, '#1E293B', 0.28);
    const surfaceAlt = mixHex(hex, '#334155', 0.34);
    const headerBg = mixHex(hex, '#090D16', 0.38);
    const footerBg = mixHex(hex, '#020305', 0.55);
    const btnBg = mixHex(hex, '#FFFFFF', 0.22);
    const btnHoverBg = mixHex(hex, '#FFFFFF', 0.32);

    return {
      primary: hex,
      primaryRgb: `${r}, ${g}, ${b}`,
      bg,
      surface,
      surfaceAlt,
      headerBg,
      footerBg,
      popupBg: surface,
      inputBg: mixHex(hex, '#020617', 0.5),
      border: mixHex(hex, '#FFFFFF', 0.26),
      text: '#F8FAFC',
      textMuted: '#CBD5E1',
      btnBg,
      btnHoverBg,
      btnText: '#FFFFFF',
      secondaryBtnBg: surfaceAlt,
      secondaryBtnText: '#F8FAFC',
      icon: mixHex(hex, '#FFFFFF', 0.55),
      isLight: false,
    };
  }

  // Rich Saturated / Mid-tone Color Themes
  const bg = mixHex(hex, '#05080F', 0.8);
  const surface = mixHex(hex, '#0B111E', 0.7);
  const surfaceAlt = mixHex(hex, '#111827', 0.6);
  const headerBg = mixHex(hex, '#060A13', 0.74);
  const footerBg = mixHex(hex, '#04060B', 0.84);
  const btnText = lum > 0.38 ? '#09090B' : '#FFFFFF';
  const btnHoverBg = lum > 0.38 ? mixHex(hex, '#FFFFFF', 0.16) : mixHex(hex, '#FFFFFF', 0.14);

  return {
    primary: hex,
    primaryRgb: `${r}, ${g}, ${b}`,
    bg,
    surface,
    surfaceAlt,
    headerBg,
    footerBg,
    popupBg: surface,
    inputBg: mixHex(hex, '#03060C', 0.78),
    border: `rgba(${r}, ${g}, ${b}, 0.45)`,
    text: mixHex(hex, '#FFFFFF', 0.9),
    textMuted: mixHex(hex, '#CBD5E1', 0.72),
    btnBg: hex,
    btnHoverBg,
    btnText,
    secondaryBtnBg: surfaceAlt,
    secondaryBtnText: '#F8FAFC',
    icon: lum < 0.16 ? mixHex(hex, '#FFFFFF', 0.42) : hex,
    isLight: false,
  };
}

export function buildSsrSiteColorCss(hexInput?: string): string {
  const hex = normalizeHex(hexInput);
  if (!hex) return '';
  const p = computeSitePalette(hex);
  return `:root {
  --site-primary: ${p.primary};
  --site-primary-rgb: ${p.primaryRgb};
  --site-bg: ${p.bg};
  --site-surface: ${p.surface};
  --site-surface-alt: ${p.surfaceAlt};
  --site-header-bg: ${p.headerBg};
  --site-footer-bg: ${p.footerBg};
  --site-popup-bg: ${p.popupBg};
  --site-input-bg: ${p.inputBg};
  --site-border: ${p.border};
  --site-text: ${p.text};
  --site-text-muted: ${p.textMuted};
  --site-btn-bg: ${p.btnBg};
  --site-btn-hover: ${p.btnHoverBg};
  --site-btn-text: ${p.btnText};
  --site-secondary-btn-bg: ${p.secondaryBtnBg};
  --site-secondary-btn-text: ${p.secondaryBtnText};
  --site-icon: ${p.icon};
}`;
}

export function applySiteColorToDocument(color: SavedSiteColor | null, persistLocal = true) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const hex = normalizeHex(color?.hex);

  if (!hex || !color) {
    root.removeAttribute('data-site-color-active');
    root.removeAttribute('data-site-color-mode');
    const props = [
      '--site-primary',
      '--site-primary-rgb',
      '--site-bg',
      '--site-surface',
      '--site-surface-alt',
      '--site-header-bg',
      '--site-footer-bg',
      '--site-popup-bg',
      '--site-input-bg',
      '--site-border',
      '--site-text',
      '--site-text-muted',
      '--site-btn-bg',
      '--site-btn-hover',
      '--site-btn-text',
      '--site-secondary-btn-bg',
      '--site-secondary-btn-text',
      '--site-icon',
    ];
    props.forEach((p) => root.style.removeProperty(p));
    if (persistLocal && typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(SITE_COLOR_STORAGE_KEY);
      } catch {}
    }
    return;
  }

  const p = computeSitePalette(hex);
  root.setAttribute('data-site-color-active', 'true');
  root.setAttribute('data-site-color-mode', p.isLight ? 'light' : 'dark');
  root.style.setProperty('--site-primary', p.primary);
  root.style.setProperty('--site-primary-rgb', p.primaryRgb);
  root.style.setProperty('--site-bg', p.bg);
  root.style.setProperty('--site-surface', p.surface);
  root.style.setProperty('--site-surface-alt', p.surfaceAlt);
  root.style.setProperty('--site-header-bg', p.headerBg);
  root.style.setProperty('--site-footer-bg', p.footerBg);
  root.style.setProperty('--site-popup-bg', p.popupBg);
  root.style.setProperty('--site-input-bg', p.inputBg);
  root.style.setProperty('--site-border', p.border);
  root.style.setProperty('--site-text', p.text);
  root.style.setProperty('--site-text-muted', p.textMuted);
  root.style.setProperty('--site-btn-bg', p.btnBg);
  root.style.setProperty('--site-btn-hover', p.btnHoverBg);
  root.style.setProperty('--site-btn-text', p.btnText);
  root.style.setProperty('--site-secondary-btn-bg', p.secondaryBtnBg);
  root.style.setProperty('--site-secondary-btn-text', p.secondaryBtnText);
  root.style.setProperty('--site-icon', p.icon);

  if (persistLocal && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(
        SITE_COLOR_STORAGE_KEY,
        JSON.stringify({
          id: color.id,
          name: color.name,
          hex,
          isLightTheme: p.isLight,
        })
      );
    } catch {}
  }
}

export function loadSavedSiteColorFromLocal(): SavedSiteColor | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SITE_COLOR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSiteColor;
    const hex = normalizeHex(parsed?.hex);
    if (!hex) return null;
    return {
      id: typeof parsed.id === 'number' ? parsed.id : undefined,
      name: String(parsed.name || hex),
      hex,
      isLightTheme: Boolean(parsed.isLightTheme),
    };
  } catch {
    return null;
  }
}
