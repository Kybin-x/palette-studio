import type { ColorBlindnessMode, HarmonyRule, Hsl, PaletteColor, Rgb } from "../types";

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function componentToHex(component: number) {
  return clamp(Math.round(component), 0, 255).toString(16).padStart(2, "0").toUpperCase();
}

export function rgbToHex({ r, g, b }: Rgb) {
  return `#${componentToHex(r)}${componentToHex(g)}${componentToHex(b)}`;
}

export function normalizeHex(value: string) {
  const raw = value.trim().replace("#", "");
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw.split("").map((char) => char + char).join("").toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toUpperCase()}`;
  return null;
}

export function hexToRgb(hex: string): Rgb {
  const normalized = normalizeHex(hex) ?? "#000000";
  const value = normalized.slice(1);
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
    }
    h *= 60;
  }

  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  if (sn === 0) {
    const gray = ln * 255;
    return { r: gray, g: gray, b: gray };
  }

  const hueToRgb = (p: number, q: number, t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: hueToRgb(p, q, hn + 1 / 3) * 255,
    g: hueToRgb(p, q, hn) * 255,
    b: hueToRgb(p, q, hn - 1 / 3) * 255,
  };
}

export function makePaletteColor(hex: string, position?: { x: number; y: number }): PaletteColor {
  const rgb = hexToRgb(hex);
  return { hex: rgbToHex(rgb), rgb, hsl: rgbToHsl(rgb), position };
}

export function hslColor(hsl: Hsl): PaletteColor {
  const rgb = hslToRgb(hsl);
  return { hex: rgbToHex(rgb), rgb, hsl: rgbToHsl(rgb) };
}

export function readableTextColor(hex: string) {
  return contrastRatio(hex, "#111111") > contrastRatio(hex, "#FFFFFF") ? "#111111" : "#FFFFFF";
}

function linearize(channel: number) {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function contrastRatio(foreground: string, background: string) {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const light = Math.max(a, b);
  const dark = Math.min(a, b);
  return (light + 0.05) / (dark + 0.05);
}

export function createHarmony(baseHex: string, rule: HarmonyRule): PaletteColor[] {
  const base = makePaletteColor(baseHex).hsl;
  const hue = base.h;
  const sat = clamp(base.s, 24, 92);
  const light = clamp(base.l, 28, 72);
  const variants: Record<HarmonyRule, Hsl[]> = {
    free: [
      { h: 154, s: 55, l: 77 },
      { h: 5, s: 76, l: 41 },
      { h: 37, s: 100, l: 54 },
      { h: 225, s: 100, l: 65 },
      { h: 290, s: 100, l: 17 },
    ],
    complementary: [
      { h: hue, s: sat, l: light + 16 },
      { h: hue, s: sat, l: light },
      { h: hue + 180, s: sat, l: light + 10 },
      { h: hue + 180, s: sat, l: light - 8 },
      { h: hue + 30, s: sat - 10, l: light - 2 },
    ],
    triadic: [
      { h: hue, s: sat, l: light },
      { h: hue + 120, s: sat, l: light },
      { h: hue + 240, s: sat, l: light },
      { h: hue + 30, s: sat - 12, l: light + 12 },
      { h: hue + 210, s: sat + 5, l: light - 10 },
    ],
    analogous: [
      { h: hue - 42, s: sat, l: light + 4 },
      { h: hue - 20, s: sat, l: light },
      { h: hue, s: sat, l: light },
      { h: hue + 20, s: sat, l: light },
      { h: hue + 42, s: sat, l: light - 2 },
    ],
    monochrome: [
      { h: hue, s: sat - 12, l: 18 },
      { h: hue, s: sat, l: 34 },
      { h: hue, s: sat, l: 50 },
      { h: hue, s: sat - 8, l: 68 },
      { h: hue, s: sat - 18, l: 86 },
    ],
    compound: [
      { h: hue, s: sat, l: light },
      { h: hue + 155, s: sat - 6, l: light + 8 },
      { h: hue + 195, s: sat, l: light - 4 },
      { h: hue - 32, s: sat + 4, l: light + 10 },
      { h: hue + 28, s: sat - 10, l: light - 8 },
    ],
  };

  return variants[rule].map((color) =>
    hslColor({
      h: ((color.h % 360) + 360) % 360,
      s: clamp(color.s, 0, 100),
      l: clamp(color.l, 0, 100),
    }),
  );
}

export function simulateColorBlindness(hex: string, mode: ColorBlindnessMode) {
  if (mode === "normal") return hex;
  const { r, g, b } = hexToRgb(hex);
  const matrices: Record<Exclude<ColorBlindnessMode, "normal">, number[][]> = {
    deuteranopia: [
      [0.625, 0.7, -0.025],
      [0.7, 0.625, -0.025],
      [0, 0.3, 0.7],
    ],
    protanopia: [
      [0.567, 0.433, 0],
      [0.558, 0.442, 0],
      [0, 0.242, 0.758],
    ],
    tritanopia: [
      [0.95, 0.05, 0],
      [0, 0.433, 0.567],
      [0, 0.475, 0.525],
    ],
  };
  const matrix = matrices[mode];
  return rgbToHex({
    r: matrix[0][0] * r + matrix[0][1] * g + matrix[0][2] * b,
    g: matrix[1][0] * r + matrix[1][1] * g + matrix[1][2] * b,
    b: matrix[2][0] * r + matrix[2][1] * g + matrix[2][2] * b,
  });
}

export function findColorConflicts(colors: string[], mode: ColorBlindnessMode) {
  const conflicts: Array<[number, number]> = [];
  const simulated = colors.map((color) => simulateColorBlindness(color, mode));
  for (let i = 0; i < simulated.length; i += 1) {
    for (let j = i + 1; j < simulated.length; j += 1) {
      if (contrastRatio(simulated[i], simulated[j]) < 1.6) conflicts.push([i, j]);
    }
  }
  return conflicts;
}

export function paletteToCssVariables(colors: PaletteColor[]) {
  return colors.map((color, index) => `--palette-${index + 1}: ${color.hex};`).join("\n");
}
