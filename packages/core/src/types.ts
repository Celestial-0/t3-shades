import type { THEME_COLOR_ROLES } from "./constants.js";

export type ThemeAppearance = "dark" | "light";

export type ThemeColorRole = (typeof THEME_COLOR_ROLES)[number];

export type ThemeColorMap = Partial<Record<ThemeColorRole, string>>;

export interface ThemeFileV1 {
  version: 1;
  name: string;
  appearance: ThemeAppearance;
  canvas?: string;
  accent?: string;
  colors: ThemeColorMap;
  variants?: {
    light?: ThemeColorMap;
    dark?: ThemeColorMap;
  };
  css?: string;
}

export interface ShadeAuthor {
  github: string;
  name?: string;
  url?: string;
}

export interface ShadeArtwork {
  file: string;
  source?: string;
  license: string;
  credit?: string;
}

export interface ShadeCompatibility {
  t3CodeVersion?: string;
}

export interface ShadeManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  tagline: string;
  description?: string;
  author: ShadeAuthor;
  tags: string[];
  license: string;
  artwork?: ShadeArtwork;
  compatibility?: ShadeCompatibility;
  createdAt: string;
}

export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  severity: ValidationSeverity;
  code: string;
  message: string;
  path?: string;
}

export interface ContrastReport {
  scope: "base" | "variant.light" | "variant.dark";
  pair: string;
  foreground: string;
  background: string;
  ratio: number;
  minimum: number;
  passed: boolean;
}

export interface ShadeValidationResult {
  id: string;
  dir: string;
  valid: boolean;
  issues: ValidationIssue[];
  contrast: ContrastReport[];
  theme?: ThemeFileV1;
  manifest?: ShadeManifest;
  backgroundFile: string | null;
  backgroundSizeBytes: number | null;
  isAnimated: boolean;
}

export interface AllShadesValidationResult {
  valid: boolean;
  shadeCount: number;
  errorCount: number;
  warningCount: number;
  results: ShadeValidationResult[];
}

export interface ShadeSwatches {
  canvas: string;
  surface: string;
  sidebar: string;
  accent: string;
  text: string;
  messageAction: string;
}

/** Additional prepared roles used by the web illustration, outside the registry contract. */
export interface ShadePreviewColors {
  toolbar: string;
  toolbarForeground: string;
  toolbarBorder: string;
  toolbarControl: string;
  toolbarControlForeground: string;
  surfaceRaised: string;
  surfaceOverlay: string;
  textMuted: string;
  border: string;
  input: string;
  sidebarForeground: string;
  sidebarMutedForeground: string;
  sidebarBorder: string;
  sidebarControlSurface: string;
  messageActionForeground: string;
}

export interface RegistryEntry {
  id: string;
  name: string;
  tagline: string;
  description?: string;
  author: ShadeAuthor;
  tags: string[];
  license: string;
  artwork?: ShadeArtwork;
  compatibility?: ShadeCompatibility;
  createdAt: string;
  appearance: ThemeAppearance;
  supportsLightVariant: boolean;
  supportsDarkVariant: boolean;
  hasCss: boolean;
  cssLength: number;
  isAnimated: boolean;
  hasBackground: boolean;
  backgroundFile: string | null;
  backgroundSizeBytes: number | null;
  colorRoleCount: number;
  swatches: {
    base: ShadeSwatches;
    light?: ShadeSwatches;
    dark?: ShadeSwatches;
  };
  files: {
    shade: string;
    theme: string;
    background: string | null;
  };
  sha256: {
    theme: string;
    background: string | null;
  };
}

export interface RegistryIndex {
  schemaVersion: 1;
  repository: string;
  /** Immutable approved source for a deployed registry; never changes repository authority. */
  sourceRevision?: string;
  shadeCount: number;
  shades: RegistryEntry[];
}
