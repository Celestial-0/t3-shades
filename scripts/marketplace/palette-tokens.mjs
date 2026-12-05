import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const scriptPath = fileURLToPath(import.meta.url);
const defaultsPath = new URL(
  "../../packages/core/src/registry/palette-defaults.json",
  import.meta.url,
);
const outputPath = new URL(
  "../../apps/web/app/palette-defaults.generated.css",
  import.meta.url,
);
const appearances = ["dark", "light"];
const roles = ["accent", "canvas", "sidebar", "surface", "text"];
const colorPattern =
  /^oklch\(((?:0|1)(?:\.\d{0,5}[1-9])?) ((?:0|[1-9]\d*)(?:\.\d{0,5}[1-9])?) ((?:0|[1-9]\d*)(?:\.\d{0,5}[1-9])?)\)$/;

/** @param {unknown} value @returns {value is string} */
function isCanonicalDefaultColor(value) {
  if (typeof value !== "string") return false;
  const match = colorPattern.exec(value);
  if (!match) return false;

  const [lightness, chroma, hue] = match.slice(1).map(Number);
  return (
    Number.isFinite(lightness) &&
    lightness >= 0 &&
    lightness <= 1 &&
    Number.isFinite(chroma) &&
    chroma >= 0 &&
    Number.isFinite(hue) &&
    hue >= 0 &&
    hue < 360
  );
}

/**
 * @typedef {{ canvas: string, surface: string, sidebar: string, accent: string, text: string }} PaletteDefaults
 * @typedef {{ light: PaletteDefaults, dark: PaletteDefaults }} PaletteDefaultsRecord
 * @typedef {{ source?: URL, destination?: URL }} WriteOptions
 */

/** @param {unknown} defaults @returns {PaletteDefaultsRecord} */
function assertPaletteDefaults(defaults) {
  if (
    !defaults ||
    typeof defaults !== "object" ||
    Object.keys(defaults).sort().join(",") !== appearances.join(",")
  ) {
    throw new Error("invalid palette defaults");
  }

  const record = /** @type {Record<string, unknown>} */ (defaults);
  for (const appearance of appearances) {
    const palette = record[appearance];
    if (
      !palette ||
      typeof palette !== "object" ||
      Object.keys(palette).sort().join(",") !== roles.join(",") ||
      !Object.values(palette).every(isCanonicalDefaultColor)
    ) {
      throw new Error("invalid palette defaults");
    }
  }

  return /** @type {PaletteDefaultsRecord} */ (defaults);
}

/** @param {unknown} defaults */
export function renderPaletteDefaultsCss(defaults) {
  const { light, dark } = assertPaletteDefaults(defaults);
  /** @param {PaletteDefaults} palette */
  const semanticDeclarations = (palette) => [
    `  --background: ${palette.canvas};`,
    `  --foreground: ${palette.text};`,
    `  --card: ${palette.surface};`,
    `  --card-foreground: ${palette.text};`,
    `  --primary: ${palette.accent};`,
    `  --sidebar: ${palette.sidebar};`,
    `  --sidebar-foreground: ${palette.text};`,
  ];

  return [
    ":root {",
    ...semanticDeclarations(light),
    `  --palette-light-underlay: ${light.canvas};`,
    `  --palette-dark-underlay: ${dark.canvas};`,
    "}",
    ".dark {",
    ...semanticDeclarations(dark),
    "}",
    "@theme inline {",
    "  --color-palette-light-underlay: var(--palette-light-underlay);",
    "  --color-palette-dark-underlay: var(--palette-dark-underlay);",
    "}",
    "",
  ].join("\n");
}

/** @param {WriteOptions} [options] */
export function writePaletteDefaultsCss({
  source = defaultsPath,
  destination = outputPath,
} = {}) {
  const defaults = JSON.parse(readFileSync(source, "utf8"));
  const css = renderPaletteDefaultsCss(defaults);
  const current = existsSync(destination)
    ? readFileSync(destination, "utf8")
    : "";
  if (current !== css) writeFileSync(destination, css);
  return css;
}

if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href ===
    pathToFileURL(scriptPath).href
) {
  writePaletteDefaultsCss();
}
