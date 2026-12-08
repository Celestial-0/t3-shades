import { MAX_BACKGROUND_BYTES, MAX_CSS_LENGTH, MAX_REGISTRY_ENTRIES, THEME_COLOR_ROLES } from "../constants.js";
import { isValidCssColor } from "../validation/color.js";
import { isPlainObject, validateShadeManifest } from "../validation/content.js";
import type { RegistryEntry, RegistryIndex, ShadeSwatches, ValidationIssue } from "../types.js";

export function validateRepository(repository: string): string {
  if (typeof repository !== "string" || !/^[a-z\d](?:[a-z\d-]{0,38})\/[a-z\d][a-z\d._-]{0,99}$/i.test(repository) || repository.endsWith(".")) {
    throw new Error("Invalid GitHub repository; expected owner/repository.");
  }
  return repository;
}

export function validateRevision(revision: string): string {
  if (typeof revision !== "string" || revision.length > 200 || !/^[a-z\d][a-z\d._/-]*$/i.test(revision) ||
      revision.split("/").some((part) => !part || part === "." || part === "..") || revision.includes("..")) {
    throw new Error("Invalid GitHub branch or revision.");
  }
  return revision.split("/").map(encodeURIComponent).join("/");
}

export function validateRegistryIndex(raw: unknown): { index?: RegistryIndex; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const fail = (message: string, path = "registry/index.json") => issues.push({ severity: "error", code: "INVALID_REGISTRY", path, message });
  if (!isPlainObject(raw) || raw.schemaVersion !== 1 || !Array.isArray(raw.shades)) {
    fail("Registry must have schemaVersion 1 and a shades array.");
    return { issues };
  }
  try { validateRepository(raw.repository as string); } catch (err) { fail((err as Error).message); }
  if (raw.sourceRevision !== undefined && (typeof raw.sourceRevision !== "string" || !/^[a-f0-9]{40}$/.test(raw.sourceRevision))) {
    fail("Published source revision must be an immutable commit SHA.");
  }
  if (raw.shades.length > MAX_REGISTRY_ENTRIES || raw.shadeCount !== raw.shades.length) {
    fail("Registry shadeCount is inconsistent or exceeds the entry limit.");
    return { issues };
  }
  const shades: RegistryEntry[] = [];
  const ids = new Set<string>();
  for (const [i, item] of raw.shades.entries()) {
    const prefix = `registry/index.json#/shades/${i}`;
    if (!isPlainObject(item)) { fail("Registry entry must be an object.", prefix); continue; }
    const { manifest, issues: metadataIssues } = validateShadeManifest({ ...item, schemaVersion: 1 });
    issues.push(...metadataIssues);
    if (!manifest) continue;
    const { id } = manifest;
    if (ids.has(id)) fail(`Duplicate Shade ID ${id}.`, prefix);
    ids.add(id);
    const integer = (v: unknown, max: number, min = 0) => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max;
    const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
    const files = isPlainObject(item.files) ? item.files : {};
    const sha = isPlainObject(item.sha256) ? item.sha256 : {};
    if (files.theme !== `shades/${id}/theme.json` || files.shade !== `shades/${id}/shade.json` || !hash(sha.theme)) fail("Noncanonical theme/manifest path or missing SHA-256.", prefix);
    for (const key of ["hasBackground", "hasCss", "isAnimated", "supportsLightVariant", "supportsDarkVariant"]) {
      if (typeof item[key] !== "boolean") fail(`${key} must be boolean.`, prefix);
    }
    if (item.appearance !== "dark" && item.appearance !== "light") fail("Invalid appearance.", prefix);
    if ((item.appearance === "dark" && item.supportsDarkVariant !== true) || (item.appearance === "light" && item.supportsLightVariant !== true)) fail("Base appearance capability is missing.", prefix);
    if (!integer(item.cssLength, MAX_CSS_LENGTH) || item.hasCss !== ((item.cssLength as number) > 0) || (item.isAnimated && !item.hasCss)) fail("Inconsistent CSS flags/length.", prefix);
    if (!integer(item.colorRoleCount, THEME_COLOR_ROLES.length, 1)) fail("Invalid color role count.", prefix);
    if (item.hasBackground) {
      if (!manifest.artwork || item.backgroundFile !== manifest.artwork.file || files.background !== `shades/${id}/${manifest.artwork.file}` ||
          !hash(sha.background) || !integer(item.backgroundSizeBytes, MAX_BACKGROUND_BYTES, 1)) fail("Inconsistent sidecar path, artwork, size or SHA-256.", prefix);
    } else if (manifest.artwork || item.backgroundFile !== null || item.backgroundSizeBytes !== null || files.background !== null || sha.background !== null) {
      fail("A background-free Shade must have null sidecar fields and no artwork block.", prefix);
    }
    const swatches = isPlainObject(item.swatches) ? item.swatches : {};
    const readSwatches = (value: unknown): ShadeSwatches | undefined => {
      if (!isPlainObject(value)) { fail("Missing palette swatches.", prefix); return; }
      const clean: Record<string, string> = {};
      for (const key of ["canvas", "surface", "sidebar", "accent", "text", "messageAction"]) {
        if (typeof value[key] !== "string" || !isValidCssColor(value[key])) fail(`Invalid ${key} swatch.`, prefix);
        else clean[key] = value[key];
      }
      return clean as unknown as ShadeSwatches;
    };
    const base = readSwatches(swatches.base);
    for (const mode of ["light", "dark"] as const) {
      const supported = item[mode === "light" ? "supportsLightVariant" : "supportsDarkVariant"];
      if ((mode !== item.appearance && supported) !== (swatches[mode] !== undefined)) fail("Inconsistent variant swatches/capabilities.", prefix);
    }
    const light = swatches.light === undefined ? undefined : readSwatches(swatches.light);
    const dark = swatches.dark === undefined ? undefined : readSwatches(swatches.dark);
    const { schemaVersion: _schema, ...metadata } = manifest;
    shades.push({ ...metadata, appearance: item.appearance, supportsLightVariant: item.supportsLightVariant, supportsDarkVariant: item.supportsDarkVariant,
      hasCss: item.hasCss, cssLength: item.cssLength, isAnimated: item.isAnimated, hasBackground: item.hasBackground,
      backgroundFile: item.backgroundFile, backgroundSizeBytes: item.backgroundSizeBytes, colorRoleCount: item.colorRoleCount,
      files: { shade: files.shade, theme: files.theme, background: files.background }, sha256: { theme: sha.theme, background: sha.background },
      swatches: { base, ...(light ? { light } : {}), ...(dark ? { dark } : {}) }
    } as RegistryEntry);
  }
  if (issues.some((issue) => issue.severity === "error")) return { issues };
  return { issues, index: { schemaVersion: 1, repository: raw.repository as string,
    ...(raw.sourceRevision !== undefined ? { sourceRevision: raw.sourceRevision as string } : {}),
    shadeCount: shades.length, shades } };
}

export function parseRegistryIndex(raw: unknown): RegistryIndex {
  const result = validateRegistryIndex(raw);
  if (!result.index) throw new RegistryIndexError(result.issues);
  return result.index;
}

export class RegistryIndexError extends Error {
  constructor(readonly issues: ValidationIssue[]) {
    super(`Registry validation failed: ${issues.map((issue) => issue.message).join("; ")}`);
    this.name = "RegistryIndexError";
  }
}

export function supportsAppearance(entry: RegistryEntry, appearance: "light" | "dark"): boolean {
  return appearance === "light" ? entry.supportsLightVariant : entry.supportsDarkVariant;
}
