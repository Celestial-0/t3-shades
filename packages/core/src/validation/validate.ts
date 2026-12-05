import { readdir, lstat } from "node:fs/promises";
import path from "node:path";
import { checkPaletteContrast, isValidCssColor } from "./color.js";
import {
  CANONICAL_BACKGROUND_FILENAMES,
  GITHUB_USERNAME_REGEX,
  ISO_DATE_REGEX,
  MAX_BACKGROUND_BYTES,
  MAX_DESCRIPTION_LENGTH,
  MAX_TAGLINE_LENGTH,
  MAX_TAGS,
  MAX_THEME_NAME_LENGTH,
  MAX_THEME_BYTES,
  MAX_MANIFEST_BYTES,
  RESERVED_SHADE_IDS,
  SHADE_ID_REGEX,
  TAG_REGEX,
  THEME_COLOR_ROLE_SET,
  WARN_BACKGROUND_BYTES
} from "../constants.js";
import { validateThemeCss } from "./css.js";
import { assertSafeDirectory, readBoundedFile } from "../files.js";
import { validateBackgroundImage } from "./image.js";
import type {
  AllShadesValidationResult,
  ContrastReport,
  ShadeManifest,
  ShadeValidationResult,
  ThemeColorMap,
  ThemeFileV1,
  ValidationIssue
} from "../types.js";

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

export function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048 || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

function isText(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}

export function isReservedShadeId(id: string): boolean {
  const lower = id.toLowerCase();
  return RESERVED_SHADE_IDS.has(lower) || lower.startsWith("t3-") || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9]|conin|conout)$/.test(lower);
}

export function detectImageFormat(buffer: Uint8Array): ".jpg" | ".png" | ".webp" | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return ".jpg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return ".png";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return ".webp";
  }

  return null;
}

function validateColorMap(
  raw: unknown,
  pathPrefix: string,
  issues: ValidationIssue[],
  requireAtLeastOne: boolean
): ThemeColorMap {
  const result: ThemeColorMap = {};

  if (!isPlainObject(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_COLOR_MAP",
      path: pathPrefix,
      message: `${pathPrefix} must be a JSON object mapping T3 color roles to literal CSS colors.`
    });
    return result;
  }

  const entries = Object.entries(raw);
  if (requireAtLeastOne && entries.length === 0) {
    issues.push({
      severity: "error",
      code: "EMPTY_COLORS",
      path: pathPrefix,
      message: `${pathPrefix} must define at least one color role.`
    });
  }

  for (const [role, val] of entries) {
    if (!THEME_COLOR_ROLE_SET.has(role)) {
      issues.push({
        severity: "error",
        code: "UNKNOWN_COLOR_ROLE",
        path: `${pathPrefix}/${role}`,
        message: `"${role}" is not a supported T3 Code color role.`
      });
      continue;
    }

    if (typeof val !== "string" || !isValidCssColor(val)) {
      issues.push({
        severity: "error",
        code: "INVALID_COLOR_VALUE",
        path: `${pathPrefix}/${role}`,
        message: `Color "${role}" has invalid or non-literal value ${JSON.stringify(val)}.`
      });
      continue;
    }

    (result as Record<string, string>)[role] = val;
  }

  return result;
}

export function validateThemeFile(
  raw: unknown,
  options?: { expectsBackgroundImage?: boolean }
): {
  issues: ValidationIssue[];
  theme?: ThemeFileV1;
  contrast: ContrastReport[];
  isAnimated: boolean;
} {
  const issues: ValidationIssue[] = [];
  const contrast: ContrastReport[] = [];
  let isAnimated = false;

  if (!isPlainObject(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_THEME_JSON",
      path: "theme.json",
      message: "theme.json must be a JSON object."
    });
    return { issues, contrast, isAnimated };
  }

  if (raw.version !== 1) {
    issues.push({
      severity: "error",
      code: "INVALID_THEME_VERSION",
      path: "theme.json#/version",
      message: `theme.json version must be 1 (got ${JSON.stringify(raw.version)}).`
    });
  }

  if (!isText(raw.name, MAX_THEME_NAME_LENGTH)) {
    issues.push({
      severity: "error",
      code: "INVALID_THEME_NAME",
      path: "theme.json#/name",
      message: "theme.json name must be a non-empty string."
    });
  }

  const appearance = raw.appearance;
  if (appearance !== "dark" && appearance !== "light") {
    issues.push({
      severity: "error",
      code: "INVALID_APPEARANCE",
      path: "theme.json#/appearance",
      message: `appearance must be "dark" or "light" (got ${JSON.stringify(appearance)}).`
    });
  }

  if (raw.canvas !== undefined && (typeof raw.canvas !== "string" || !isValidCssColor(raw.canvas))) {
    issues.push({
      severity: "error",
      code: "INVALID_CANVAS",
      path: "theme.json#/canvas",
      message: "top-level canvas must be a valid literal CSS color."
    });
  }

  if (raw.accent !== undefined && (typeof raw.accent !== "string" || !isValidCssColor(raw.accent))) {
    issues.push({
      severity: "error",
      code: "INVALID_ACCENT",
      path: "theme.json#/accent",
      message: "top-level accent must be a valid literal CSS color."
    });
  }

  const colors = validateColorMap(raw.colors, "theme.json#/colors", issues, true);

  let validatedVariants: ThemeFileV1["variants"] | undefined;
  if (raw.variants !== undefined) {
    if (!isPlainObject(raw.variants)) {
      issues.push({
        severity: "error",
        code: "INVALID_VARIANTS",
        path: "theme.json#/variants",
        message: "variants must be an object containing the opposite appearance key."
      });
    } else {
      validatedVariants = {};
      for (const key of Object.keys(raw.variants)) {
        if (key !== "light" && key !== "dark") {
          issues.push({
            severity: "error",
            code: "UNKNOWN_VARIANT_KEY",
            path: `theme.json#/variants/${key}`,
            message: `Unknown variant "${key}"; only "light" or "dark" is allowed.`
          });
          continue;
        }
        if (appearance && key === appearance) {
          issues.push({
            severity: "error",
            code: "SAME_APPEARANCE_VARIANT",
            path: `theme.json#/variants/${key}`,
            message: `A "${appearance}" theme may only define variants for the opposite appearance.`
          });
          continue;
        }
        const map = validateColorMap(raw.variants[key], `theme.json#/variants/${key}`, issues, true);
        validatedVariants[key] = map;
      }
    }
  }

  if (raw.css !== undefined) {
    if (typeof raw.css !== "string") {
      issues.push({
        severity: "error",
        code: "INVALID_CSS_TYPE",
        path: "theme.json#/css",
        message: "css must be a string."
      });
    } else {
      const cssCheck = validateThemeCss(raw.css, {
        expectsBackgroundImage: options?.expectsBackgroundImage
      });
      issues.push(...cssCheck.issues);
      isAnimated = cssCheck.isAnimated;
    }
  } else if (options?.expectsBackgroundImage) {
    issues.push({
      severity: "warning",
      code: "MISSING_CSS_FOR_BACKGROUND",
      path: "theme.json#/css",
      message: "Shade has a background image file, but theme.json has no css using `var(--theme-background-image)`."
    });
  }

  const topFallback = {
    canvas: typeof raw.canvas === "string" ? raw.canvas : undefined,
    accent: typeof raw.accent === "string" ? raw.accent : undefined
  };

  contrast.push(...checkPaletteContrast(colors, "base", topFallback));
  if (validatedVariants?.light) {
    contrast.push(...checkPaletteContrast({ ...colors, ...validatedVariants.light }, "variant.light", topFallback));
  }
  if (validatedVariants?.dark) {
    contrast.push(...checkPaletteContrast({ ...colors, ...validatedVariants.dark }, "variant.dark", topFallback));
  }

  for (const report of contrast) {
    if (!report.passed) {
      issues.push({
        severity: "warning",
        code: "LOW_CONTRAST",
        path: `theme.json (${report.scope})`,
        message: `Low contrast on ${report.pair}: ${report.ratio}:1 (recommended >= ${report.minimum}:1; ${report.foreground} on ${report.background}).`
      });
    }
  }

  const hasError = issues.some((i) => i.severity === "error");
  if (hasError || (appearance !== "dark" && appearance !== "light")) {
    return { issues, contrast, isAnimated };
  }

  const theme: ThemeFileV1 = {
    version: 1,
    name: (raw.name as string).trim(),
    appearance,
    ...(typeof raw.canvas === "string" ? { canvas: raw.canvas } : {}),
    ...(typeof raw.accent === "string" ? { accent: raw.accent } : {}),
    colors,
    ...(validatedVariants && Object.keys(validatedVariants).length > 0 ? { variants: validatedVariants } : {}),
    ...(typeof raw.css === "string" ? { css: raw.css } : {})
  };

  return { issues, theme, contrast, isAnimated };
}

export function validateShadeManifest(
  raw: unknown,
  expectedDirId?: string
): { issues: ValidationIssue[]; manifest?: ShadeManifest } {
  const issues: ValidationIssue[] = [];

  if (!isPlainObject(raw)) {
    issues.push({
      severity: "error",
      code: "INVALID_SHADE_JSON",
      path: "shade.json",
      message: "shade.json must be a JSON object."
    });
    return { issues };
  }

  if (raw.schemaVersion !== 1) {
    issues.push({
      severity: "error",
      code: "INVALID_SHADE_SCHEMA_VERSION",
      path: "shade.json#/schemaVersion",
      message: `shade.json schemaVersion must be 1 (got ${JSON.stringify(raw.schemaVersion)}).`
    });
  }

  if (typeof raw.id !== "string" || !SHADE_ID_REGEX.test(raw.id)) {
    issues.push({
      severity: "error",
      code: "INVALID_SHADE_ID",
      path: "shade.json#/id",
      message: "id must match ^[a-z0-9][a-z0-9-]{0,47}$."
    });
  } else {
    if (isReservedShadeId(raw.id)) {
      issues.push({
        severity: "error",
        code: "RESERVED_SHADE_ID",
        path: "shade.json#/id",
        message: `id "${raw.id}" is reserved by T3 Code.`
      });
    }
    if (expectedDirId && raw.id !== expectedDirId) {
      issues.push({
        severity: "error",
        code: "SHADE_ID_MISMATCH",
        path: "shade.json#/id",
        message: `shade.json id "${raw.id}" must match folder name "${expectedDirId}".`
      });
    }
  }

  if (!isText(raw.name, MAX_THEME_NAME_LENGTH)) {
    issues.push({
      severity: "error",
      code: "INVALID_SHADE_NAME",
      path: "shade.json#/name",
      message: `name must be 1..${MAX_THEME_NAME_LENGTH} characters.`
    });
  }

  if (!isText(raw.tagline, MAX_TAGLINE_LENGTH)) {
    issues.push({
      severity: "error",
      code: "INVALID_TAGLINE",
      path: "shade.json#/tagline",
      message: `tagline must be 1..${MAX_TAGLINE_LENGTH} characters.`
    });
  }

  if (raw.description !== undefined && !isText(raw.description, MAX_DESCRIPTION_LENGTH)) {
    issues.push({
      severity: "error",
      code: "INVALID_DESCRIPTION",
      path: "shade.json#/description",
      message: `description must be a string up to ${MAX_DESCRIPTION_LENGTH} characters.`
    });
  }

  if (!isPlainObject(raw.author)) {
    issues.push({
      severity: "error",
      code: "INVALID_AUTHOR",
      path: "shade.json#/author",
      message: "author must be an object with at least `github`."
    });
  } else {
    if (typeof raw.author.github !== "string" || !GITHUB_USERNAME_REGEX.test(raw.author.github)) {
      issues.push({
        severity: "error",
        code: "INVALID_AUTHOR_GITHUB",
        path: "shade.json#/author/github",
        message: "author.github must be a valid GitHub username."
      });
    }
    if (raw.author.name !== undefined && !isText(raw.author.name, 120)) {
      issues.push({
        severity: "error",
        code: "INVALID_AUTHOR_NAME",
        path: "shade.json#/author/name",
        message: "author.name must be a non-empty string when provided."
      });
    }
    if (raw.author.url !== undefined && !isHttpUrl(raw.author.url)) {
      issues.push({
        severity: "error",
        code: "INVALID_AUTHOR_URL",
        path: "shade.json#/author/url",
        message: "author.url must be a well-formed HTTP(S) URL without credentials."
      });
    }
  }

  if (!Array.isArray(raw.tags) || raw.tags.length === 0 || raw.tags.length > MAX_TAGS) {
    issues.push({
      severity: "error",
      code: "INVALID_TAGS",
      path: "shade.json#/tags",
      message: `tags must be an array of 1..${MAX_TAGS} lowercase slug tags.`
    });
  } else {
    const seen = new Set<string>();
    for (const tag of raw.tags) {
      if (typeof tag !== "string" || !TAG_REGEX.test(tag)) {
        issues.push({
          severity: "error",
          code: "INVALID_TAG_ITEM",
          path: "shade.json#/tags",
          message: `Tag ${JSON.stringify(tag)} must match ${TAG_REGEX.source}.`
        });
      } else if (seen.has(tag)) {
        issues.push({
          severity: "warning",
          code: "DUPLICATE_TAG",
          path: "shade.json#/tags",
          message: `Duplicate tag "${tag}" in shade.json.`
        });
      }
      if (typeof tag === "string") seen.add(tag);
    }
  }

  if (!isText(raw.license, 200)) {
    issues.push({
      severity: "error",
      code: "INVALID_LICENSE",
      path: "shade.json#/license",
      message: "license must be a non-empty string (for example MIT)."
    });
  }

  if (raw.artwork !== undefined) {
    if (!isPlainObject(raw.artwork)) {
      issues.push({
        severity: "error",
        code: "INVALID_ARTWORK",
        path: "shade.json#/artwork",
        message: "artwork must be an object when provided."
      });
    } else {
      if (
        typeof raw.artwork.file !== "string" ||
        !(CANONICAL_BACKGROUND_FILENAMES as readonly string[]).includes(raw.artwork.file)
      ) {
        issues.push({
          severity: "error",
          code: "INVALID_ARTWORK_FILE",
          path: "shade.json#/artwork/file",
          message: `artwork.file must be one of: ${CANONICAL_BACKGROUND_FILENAMES.join(", ")}.`
        });
      }
      if (!isText(raw.artwork.license, 200)) {
        issues.push({
          severity: "error",
          code: "INVALID_ARTWORK_LICENSE",
          path: "shade.json#/artwork/license",
          message: "artwork.license must describe the background artwork license or rights."
        });
      }
      if (!isText(raw.artwork.source, 400) ||
          (typeof raw.artwork.source === "string" && /^[a-z][a-z\d+.-]*:/i.test(raw.artwork.source.trim()) && !isHttpUrl(raw.artwork.source))) {
        issues.push({ severity: "error", code: "INVALID_ARTWORK_SOURCE", path: "shade.json#/artwork/source", message: "artwork.source must identify the real source in 1..400 characters; links must be HTTP(S)." });
      }
      if (raw.artwork.credit !== undefined && !isText(raw.artwork.credit, 400)) {
        issues.push({ severity: "error", code: "INVALID_ARTWORK_CREDIT", path: "shade.json#/artwork/credit", message: "artwork.credit must be text in 1..400 characters." });
      }
    }
  }

  if (raw.compatibility !== undefined && (!isPlainObject(raw.compatibility) ||
      (raw.compatibility.t3CodeVersion !== undefined && !isText(raw.compatibility.t3CodeVersion, 120)) ||
      Object.keys(raw.compatibility).some((key) => key !== "t3CodeVersion"))) {
    issues.push({ severity: "error", code: "INVALID_COMPATIBILITY", path: "shade.json#/compatibility", message: "compatibility may contain only a bounded t3CodeVersion text declaration." });
  }

  if (typeof raw.createdAt !== "string" || !ISO_DATE_REGEX.test(raw.createdAt) ||
      !Number.isFinite(Date.parse(`${raw.createdAt}T00:00:00.000Z`)) ||
      new Date(`${raw.createdAt}T00:00:00.000Z`).toISOString().slice(0, 10) !== raw.createdAt) {
    issues.push({
      severity: "error",
      code: "INVALID_CREATED_AT",
      path: "shade.json#/createdAt",
      message: "createdAt must be an ISO date string formatted as YYYY-MM-DD."
    });
  }

  const hasError = issues.some((i) => i.severity === "error");
  if (hasError) {
    return { issues };
  }

  return {
    issues,
    manifest: {
      schemaVersion: 1, id: raw.id as string, name: (raw.name as string).trim(), tagline: (raw.tagline as string).trim(),
      ...(typeof raw.description === "string" ? { description: raw.description.trim() } : {}),
      author: {
        github: (raw.author as Record<string, string>).github,
        ...(typeof (raw.author as Record<string, unknown>).name === "string" ? { name: (raw.author as Record<string, string>).name.trim() } : {}),
        ...(typeof (raw.author as Record<string, unknown>).url === "string" ? { url: (raw.author as Record<string, string>).url } : {})
      },
      tags: [...new Set(raw.tags as string[])], license: (raw.license as string).trim(),
      ...(isPlainObject(raw.artwork) ? { artwork: {
        file: raw.artwork.file as string, license: (raw.artwork.license as string).trim(), source: (raw.artwork.source as string).trim(),
        ...(typeof raw.artwork.credit === "string" ? { credit: raw.artwork.credit.trim() } : {})
      } } : {}),
      ...(isPlainObject(raw.compatibility) ? { compatibility: {
        ...(typeof raw.compatibility.t3CodeVersion === "string" ? { t3CodeVersion: raw.compatibility.t3CodeVersion.trim() } : {})
      } } : {}),
      createdAt: raw.createdAt as string
    }
  };
}

export async function validateShadeDirectory(shadeDir: string): Promise<ShadeValidationResult> {
  const id = path.basename(shadeDir);
  const issues: ValidationIssue[] = [];
  const contrast: ContrastReport[] = [];

  if (!SHADE_ID_REGEX.test(id)) {
    issues.push({
      severity: "error",
      code: "INVALID_SHADE_DIR_NAME",
      path: shadeDir,
      message: `Shade folder "${id}" must match ${SHADE_ID_REGEX.source}.`
    });
  }

  try { await assertSafeDirectory(shadeDir); } catch (err) {
    issues.push({ severity: "error", code: "UNSAFE_SHADE_DIRECTORY", path: shadeDir, message: (err as Error).message });
    return { id, dir: shadeDir, valid: false, issues, contrast, backgroundFile: null, backgroundSizeBytes: null, isAnimated: false };
  }
  const entries = await readdir(shadeDir, { withFileTypes: true });
  const backgroundCandidates: string[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) {
      issues.push({ severity: "error", code: "UNSAFE_SHADE_FILE", path: path.join(shadeDir, entry.name), message: "Bundle entries must be regular files, never links, directories or special files." });
      continue;
    }
    if (entry.name === "theme.json" || entry.name === "shade.json") {
      continue;
    }

    if ((CANONICAL_BACKGROUND_FILENAMES as readonly string[]).includes(entry.name)) {
      backgroundCandidates.push(entry.name);
      continue;
    }

    issues.push({
      severity: "error",
      code: "UNEXPECTED_FILE",
      path: path.join(shadeDir, entry.name),
      message: `Unexpected file "${entry.name}". Allowed files: shade.json, theme.json, and one background.(jpg|jpeg|png|webp).`
    });
  }

  if (backgroundCandidates.length > 1) {
    issues.push({
      severity: "error",
      code: "MULTIPLE_BACKGROUND_FILES",
      path: shadeDir,
      message: `Only one background file is allowed per shade (found: ${backgroundCandidates.join(", ")}).`
    });
  }

  const backgroundFile = backgroundCandidates[0] ?? null;
  let backgroundSizeBytes: number | null = null;

  if (backgroundFile) {
    const bgPath = path.join(shadeDir, backgroundFile);
    const bgStat = await lstat(bgPath);
    backgroundSizeBytes = bgStat.size;

    if (bgStat.size === 0) {
      issues.push({
        severity: "error",
        code: "EMPTY_BACKGROUND_FILE",
        path: bgPath,
        message: `${backgroundFile} is empty.`
      });
    } else if (bgStat.size > MAX_BACKGROUND_BYTES) {
      issues.push({
        severity: "error",
        code: "BACKGROUND_TOO_LARGE",
        path: bgPath,
        message: `${backgroundFile} exceeds T3 Code's 16 MB limit (${(bgStat.size / (1024 * 1024)).toFixed(2)} MB).`
      });
    } else if (bgStat.size > WARN_BACKGROUND_BYTES) {
      issues.push({
        severity: "warning",
        code: "LARGE_BACKGROUND_FILE",
        path: bgPath,
        message: `${backgroundFile} is ${(bgStat.size / (1024 * 1024)).toFixed(2)} MB; consider compressing below 4 MB for fast CLI installs.`
      });
    }

    if (bgStat.size <= MAX_BACKGROUND_BYTES) try {
      await validateBackgroundImage(await readBoundedFile(bgPath, MAX_BACKGROUND_BYTES, shadeDir), backgroundFile);
    } catch (err) { issues.push({ severity: "error", code: "INVALID_IMAGE_BYTES", path: bgPath, message: (err as Error).message }); }
  }

  // Parse & validate shade.json
  let manifest: ShadeManifest | undefined;
  try {
    const rawShade = JSON.parse((await readBoundedFile(path.join(shadeDir, "shade.json"), MAX_MANIFEST_BYTES, shadeDir)).toString("utf8")) as unknown;
    const res = validateShadeManifest(rawShade, id);
    issues.push(...res.issues);
    manifest = res.manifest;
  } catch (err) {
    issues.push({
      severity: "error",
      code: "MISSING_OR_INVALID_SHADE_JSON",
      path: path.join(shadeDir, "shade.json"),
      message: `Unable to read/parse shade.json: ${(err as Error).message}`
    });
  }

  // Parse & validate theme.json
  let theme: ThemeFileV1 | undefined;
  let isAnimated = false;
  try {
    const rawTheme = JSON.parse((await readBoundedFile(path.join(shadeDir, "theme.json"), MAX_THEME_BYTES, shadeDir)).toString("utf8")) as unknown;
    const res = validateThemeFile(rawTheme, {
      expectsBackgroundImage: backgroundFile !== null
    });
    issues.push(...res.issues);
    contrast.push(...res.contrast);
    theme = res.theme;
    isAnimated = res.isAnimated;
  } catch (err) {
    issues.push({
      severity: "error",
      code: "MISSING_OR_INVALID_THEME_JSON",
      path: path.join(shadeDir, "theme.json"),
      message: `Unable to read/parse theme.json: ${(err as Error).message}`
    });
  }

  // Cross-file checks
  if (manifest && theme && manifest.name !== theme.name) {
    issues.push({
      severity: "error",
      code: "NAME_MISMATCH",
      path: shadeDir,
      message: `shade.json name "${manifest.name}" does not match theme.json name "${theme.name}".`
    });
  }

  if (manifest?.artwork && backgroundFile === null) {
    issues.push({
      severity: "error",
      code: "MISSING_ARTWORK_FILE",
      path: path.join(shadeDir, manifest.artwork.file),
      message: `shade.json specifies artwork.file "${manifest.artwork.file}", but no background file exists.`
    });
  }

  if (manifest?.artwork && backgroundFile && manifest.artwork.file !== backgroundFile) {
    issues.push({
      severity: "error",
      code: "ARTWORK_FILE_MISMATCH",
      path: path.join(shadeDir, "shade.json"),
      message: `shade.json artwork.file "${manifest.artwork.file}" does not match actual file "${backgroundFile}".`
    });
  }

  if (backgroundFile && manifest && !manifest.artwork) {
    issues.push({
      severity: "error",
      code: "MISSING_ARTWORK_METADATA",
      path: path.join(shadeDir, "shade.json"),
      message: `Shade includes "${backgroundFile}" without an artwork metadata/license block in shade.json.`
    });
  }

  const valid = !issues.some((i) => i.severity === "error");

  return {
    id,
    dir: shadeDir,
    valid,
    issues,
    contrast,
    theme,
    manifest,
    backgroundFile,
    backgroundSizeBytes,
    isAnimated
  };
}

export async function validateAllShades(shadesRoot: string): Promise<AllShadesValidationResult> {
  await assertSafeDirectory(shadesRoot);
  const entries = await readdir(shadesRoot, { withFileTypes: true });
  const dirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const results: ShadeValidationResult[] = [];
  for (const entry of entries.filter((e) => !e.isDirectory())) {
    results.push({ id: entry.name, dir: path.join(shadesRoot, entry.name), valid: false,
      issues: [{ severity: "error", code: "UNSAFE_SHADE_ENTRY", path: path.join(shadesRoot, entry.name), message: "Every entry in shades/ must be a regular Shade directory; links and stray files are refused." }],
      contrast: [], backgroundFile: null, backgroundSizeBytes: null, isAnimated: false });
  }
  for (const dirName of dirs) {
    results.push(await validateShadeDirectory(path.join(shadesRoot, dirName)));
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const res of results) {
    for (const issue of res.issues) {
      if (issue.severity === "error") errorCount++;
      else warningCount++;
    }
  }

  return {
    valid: errorCount === 0,
    shadeCount: results.length,
    errorCount,
    warningCount,
    results
  };
}
