import { converter, getMode, parse, type Color, type Rgb } from "culori";

interface InterpretedColor {
  source: Color & { alpha: number };
  rgb: Rgb & { alpha: number };
}

const toRgb = converter("rgb");

/** Private literal admission and CSS used values, before projection-specific clipping or rounding. */
export function interpretLiteralColor(value: string): InterpretedColor | null {
  if (typeof value !== "string") return null;
  const literal = value.trim();
  if (!literal || literal.length > 128 || /[;{}\r\n\\]|\/\*|\b(?:var|env|calc)\s*\(/i.test(literal)) return null;
  // Keep the public format set explicit even if Culori gains more parsers.
  if (!/^(?:#[\da-f]+|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]+\))$/i.test(literal)) return null;
  try {
    const parsed = parse(literal);
    if (!parsed) return null;
    const admittedRgb = toRgb(parsed);
    // Check admission before completing channels: missing RGB coordinates remain unsupported.
    if (!admittedRgb || ![admittedRgb.r, admittedRgb.g, admittedRgb.b, admittedRgb.alpha ?? 1].every(Number.isFinite)) return null;
    // Missing components have zero used values outside interpolation; omitted alpha is opaque.
    const alpha = parsed.alpha ?? (/\/\s*none\s*\)$/i.test(literal) ? 0 : 1);
    const channels = Object.fromEntries(getMode(parsed.mode).channels.map((channel) => [channel, Reflect.get(parsed, channel) ?? 0]));
    const source = { ...parsed, ...channels, alpha };
    const rgb = toRgb(source);
    if (!rgb || ![rgb.r, rgb.g, rgb.b, alpha].every(Number.isFinite)) return null;
    return { source, rgb: { ...rgb, alpha } };
  } catch {
    return null;
  }
}
