export type SourceType = "manual" | "image" | "gradient";
export type ExtractionMode = "balanced" | "vivid" | "soft" | "dark" | "light";
export type ColorBlindnessMode = "normal" | "deuteranopia" | "protanopia" | "tritanopia";
export type HarmonyRule = "free" | "complementary" | "triadic" | "analogous" | "monochrome" | "compound";

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export interface PaletteColor {
  hex: string;
  rgb: Rgb;
  hsl: Hsl;
  position?: { x: number; y: number };
}

export interface Palette {
  id?: string;
  user_id?: string;
  name: string;
  colors: PaletteColor[];
  source_type: SourceType;
  source_metadata: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface ContrastResult {
  foreground: string;
  background: string;
  ratio: number;
  aaNormal: boolean;
  aaaNormal: boolean;
  aaLarge: boolean;
  aaaLarge: boolean;
}
