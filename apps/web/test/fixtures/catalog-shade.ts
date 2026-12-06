import type { CatalogShade } from "../../lib/core/catalog/catalog-types"

const asset = {
  path: "/marketplace/example/example.json",
  filename: "example.json",
  sizeBytes: 2,
  sha256: "a".repeat(64),
}
const palette = {
  canvas: "oklch(0.141 0.005 285.823)",
  surface: "oklch(0.21 0.006 285.885)",
  sidebar: "oklch(0.21 0.006 285.885)",
  text: "oklch(0.985 0 0)",
  accent: "oklch(0.72 0.14 250)",
  messageAction: "oklch(0.55 0.14 250)",
}
const previewColors = {
  toolbar: "oklch(0.18 0.01 250)",
  toolbarForeground: palette.text,
  toolbarBorder: "oklch(0.3 0.02 250)",
  toolbarControl: palette.surface,
  toolbarControlForeground: palette.text,
  surfaceRaised: "oklch(0.25 0.02 250)",
  surfaceOverlay: "oklch(0.28 0.02 250)",
  textMuted: "oklch(0.7 0.02 250)",
  border: "oklch(0.3 0.02 250)",
  input: "oklch(0.35 0.02 250)",
  sidebarForeground: palette.text,
  sidebarMutedForeground: "oklch(0.65 0.02 250)",
  sidebarBorder: "oklch(0.28 0.02 250)",
  sidebarControlSurface: palette.surface,
  messageActionForeground: "oklch(1 0 0)",
}

export const catalogShade: CatalogShade = {
  id: "example",
  name: "Example Shade",
  tagline: "An illustrative test Shade",
  description: "A complete local bundle",
  author: { github: "example" },
  tags: ["minimal"],
  license: "MIT",
  createdAt: "2026-12-03",
  appearance: "dark",
  supportsDarkVariant: true,
  supportsLightVariant: true,
  hasBackground: false,
  hasCss: true,
  cssLength: 24,
  isAnimated: false,
  backgroundFile: null,
  backgroundSizeBytes: null,
  colorRoleCount: 6,
  previewColors: {
    base: previewColors,
    light: {
      ...previewColors,
      toolbar: "oklch(0.95 0.01 250)",
      surfaceRaised: "oklch(1 0 0)",
      sidebarForeground: "oklch(0.21 0.006 285.885)",
    },
  },
  swatches: {
    base: palette,
    light: {
      ...palette,
      canvas: "oklch(0.985 0 0)",
      text: "oklch(0.21 0.006 285.885)",
    },
  },
  files: {
    theme: "shades/example/theme.json",
    shade: "shades/example/shade.json",
    background: null,
  },
  sha256: { theme: asset.sha256, background: null },
  assets: {
    theme: asset,
    manifest: { ...asset, path: "/marketplace/example/shade.json" },
    background: null,
    preview: null,
    bundle: {
      ...asset,
      path: "/marketplace/example/example.zip",
      filename: "example.zip",
    },
    attribution: { ...asset, path: "/marketplace/example/ATTRIBUTION.txt" },
    instructions: { ...asset, path: "/marketplace/example/INSTALL.txt" },
  },
}
