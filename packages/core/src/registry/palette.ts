import { converter, getMode, parse } from "culori";
import type { RegistryEntry, ShadePreviewColors, ShadeSwatches, ThemeAppearance, ThemeColorMap, ThemeFileV1 } from "../types.js";
import { isValidCssColor } from "../validation/color.js";
import defaults from "./palette-defaults.json" with { type: "json" };

const toOklch = converter("oklch");
const toRgb = converter("rgb");

/** No RGB-byte or hex intermediary; ordinary conversion preserves wide-gamut channels. */
function serializeColor(value: string): string {
  if (!isValidCssColor(value)) throw new Error("Invalid literal palette color");
  const literal = value.trim();
  const parsed = parse(literal)!;
  // CSS missing components have zero used values outside interpolation. Omitted alpha is opaque.
  const channels = Object.fromEntries(getMode(parsed.mode).channels.map((channel) => [
    channel,
    Reflect.get(parsed, channel) ?? (channel === "alpha" && !/\/\s*none\s*\)$/i.test(literal) ? 1 : 0)
  ]));
  const source = { ...parsed, ...channels };
  const bound = (channel: number) => Math.max(0, Math.min(1, channel));
  let color = toOklch(source);
  if (!color || ![color.l, color.c, color.h ?? 0, color.alpha ?? 1].every(Number.isFinite)) {
    // Keep accepted extreme literals usable when the direct floating-point math overflows.
    // Only this fallback bounds RGB; normal wide-gamut values retain the direct result.
    const rgb = toRgb(source);
    color = rgb && toOklch({ mode: "rgb", r: bound(rgb.r), g: bound(rgb.g), b: bound(rgb.b), alpha: rgb.alpha });
  }
  if (!color || ![color.l, color.c, color.h ?? 0, color.alpha ?? 1].every(Number.isFinite)) {
    throw new Error("Invalid numeric palette color");
  }
  const round = (channel: number) => Number(channel.toFixed(6));
  const lightness = round(bound(color.l));
  const chroma = round(Math.max(0, color.c));
  const hue = chroma === 0 ? 0 : round(((color.h ?? 0) % 360 + 360) % 360) % 360;
  const alpha = round(bound(color.alpha ?? 1));
  // Huge finite chroma needs bounded scientific notation to retain the literal safety limit.
  const chromaLiteral = String(chroma).replace("e+", "e");
  return `oklch(${lightness} ${chromaLiteral} ${hue}${alpha === 1 ? "" : ` / ${alpha}`})`;
}

function resolvePalette(theme: ThemeFileV1, appearance: ThemeAppearance, variant: ThemeColorMap = {}): ShadeSwatches {
  const pick = (role: keyof typeof defaults.light): string =>
    variant[role] ?? theme.colors[role] ??
    (role === "canvas" ? theme.canvas : role === "accent" ? theme.accent : undefined) ?? defaults[appearance][role];
  const accent = pick("accent");
  return {
    canvas: serializeColor(pick("canvas")),
    surface: serializeColor(pick("surface")),
    sidebar: serializeColor(pick("sidebar")),
    accent: serializeColor(accent),
    text: serializeColor(pick("text")),
    messageAction: serializeColor(variant.messageAction ?? theme.colors.messageAction ?? accent)
  };
}

/** The caller validates the Theme first; only declared variants are emitted. */
export function resolveSwatches(theme: ThemeFileV1): RegistryEntry["swatches"] {
  return {
    base: resolvePalette(theme, theme.appearance),
    ...(theme.variants?.light ? { light: resolvePalette(theme, "light", theme.variants.light) } : {}),
    ...(theme.variants?.dark ? { dark: resolvePalette(theme, "dark", theme.variants.dark) } : {})
  };
}

/** Same literal-only conversion and variant precedence as registry swatches. Never reads CSS. */
export function resolvePreviewColors(theme: ThemeFileV1): {
  base: ShadePreviewColors;
  light?: ShadePreviewColors;
  dark?: ShadePreviewColors;
} {
  const resolve = (appearance: ThemeAppearance, variant: ThemeColorMap = {}): ShadePreviewColors => {
    const swatches = resolvePalette(theme, appearance, variant);
    const muted = appearance === "dark" ? "oklch(0.705 0.015 286.067)" : "oklch(0.552 0.016 285.938)";
    const border = appearance === "dark" ? "oklch(1 0 0 / 0.1)" : "oklch(0.92 0.004 286.32)";
    const fallbacks: ShadePreviewColors = {
      toolbar: swatches.canvas,
      toolbarForeground: swatches.text,
      toolbarBorder: border,
      toolbarControl: swatches.surface,
      toolbarControlForeground: swatches.text,
      surfaceRaised: swatches.surface,
      surfaceOverlay: swatches.surface,
      textMuted: muted,
      border,
      input: border,
      sidebarForeground: swatches.text,
      sidebarMutedForeground: muted,
      sidebarBorder: border,
      sidebarControlSurface: swatches.surface,
      messageActionForeground: appearance === "dark" ? defaults.dark.canvas : defaults.light.canvas,
    };
    const palette = { ...fallbacks };
    for (const role of Object.keys(fallbacks) as (keyof ShadePreviewColors)[]) {
      palette[role] = serializeColor(variant[role] ?? theme.colors[role] ?? fallbacks[role]);
    }
    return palette;
  };
  return {
    base: resolve(theme.appearance),
    ...(theme.variants?.light ? { light: resolve("light", theme.variants.light) } : {}),
    ...(theme.variants?.dark ? { dark: resolve("dark", theme.variants.dark) } : {}),
  };
}
