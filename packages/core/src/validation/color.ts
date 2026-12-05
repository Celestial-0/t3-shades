import { converter, parse } from "culori";
import type { ContrastReport, ThemeColorMap } from "../types.js";

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const toRgb = converter("rgb");

/** Literal colors only: no contextual values, expressions, comments or escapes. */
export function parseToRgb(value: string): RgbaColor | null {
  if (typeof value !== "string") return null;
  const literal = value.trim();
  if (!literal || literal.length > 128 || /[;{}\r\n\\]|\/\*|\b(?:var|env|calc)\s*\(/i.test(literal)) return null;
  // Keep the public format set explicit even if Culori gains more parsers.
  if (!/^(?:#[\da-f]+|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]+\))$/i.test(literal)) return null;
  try {
    const parsed = parse(literal);
    if (!parsed) return null;
    const rgb = toRgb(parsed);
    if (!rgb || ![rgb.r, rgb.g, rgb.b, rgb.alpha ?? 1].every(Number.isFinite)) return null;
    const byte = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 255);
    return { r: byte(rgb.r), g: byte(rgb.g), b: byte(rgb.b), a: Math.max(0, Math.min(1, rgb.alpha ?? 1)) };
  } catch {
    return null;
  }
}

export function isValidCssColor(value: string): boolean {
  return parseToRgb(value) !== null;
}

function relativeLuminance(rgb: { r: number; g: number; b: number }): number {
  const channel = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** Translucent backgrounds have no known backdrop; do not fabricate a report. */
export function contrastRatio(foreground: string, background: string): number | null {
  const fg = parseToRgb(foreground);
  const bg = parseToRgb(background);
  if (!fg || !bg || bg.a !== 1) return null;
  const comp = {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a)
  };
  const l1 = relativeLuminance(comp);
  const l2 = relativeLuminance(bg);
  return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
}

const CONTRAST_PAIRS: ReadonlyArray<{ pair: string; fg: keyof ThemeColorMap; bg: keyof ThemeColorMap; minimum: number }> = [
  { pair: "text / canvas", fg: "text", bg: "canvas", minimum: 4.5 },
  { pair: "text / surface", fg: "text", bg: "surface", minimum: 4.5 },
  { pair: "messageForeground / messageSurface", fg: "messageForeground", bg: "messageSurface", minimum: 4.5 },
  { pair: "accentForeground / accent", fg: "accentForeground", bg: "accent", minimum: 4.5 },
  { pair: "messageActionForeground / messageAction", fg: "messageActionForeground", bg: "messageAction", minimum: 4.5 },
  { pair: "codeForeground / codeBackground", fg: "codeForeground", bg: "codeBackground", minimum: 4.5 },
  { pair: "terminalForeground / terminalBackground", fg: "terminalForeground", bg: "terminalBackground", minimum: 4.5 }
];

export function checkPaletteContrast(
  colors: ThemeColorMap,
  scope: ContrastReport["scope"],
  topLevelFallback?: { canvas?: string; accent?: string }
): ContrastReport[] {
  const reports: ContrastReport[] = [];
  for (const check of CONTRAST_PAIRS) {
    const fg = colors[check.fg];
    const bg = colors[check.bg] ??
      (check.bg === "canvas" ? topLevelFallback?.canvas : undefined) ??
      (check.bg === "accent" ? topLevelFallback?.accent : undefined);
    if (!fg || !bg) continue;
    const ratio = contrastRatio(fg, bg);
    if (ratio === null) continue;
    reports.push({ scope, pair: check.pair, foreground: fg, background: bg, ratio, minimum: check.minimum, passed: ratio >= check.minimum });
  }
  return reports;
}
