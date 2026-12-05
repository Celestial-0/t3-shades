import { existsSync } from "node:fs";
import { lstat, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  ALLOWED_BACKGROUND_EXTENSIONS,
  CANONICAL_BACKGROUND_FILENAMES,
  isReservedShadeId,
  assertSafeDirectory,
  MAX_BACKGROUND_BYTES,
  MAX_THEME_BYTES,
  readBoundedFile,
  regularFileInfo,
  validateBackgroundImage,
  SHADE_ID_REGEX,
  validateAllShades,
  validateShadeDirectory,
  validateThemeFile,
  type AllShadesValidationResult,
  type ShadeManifest,
  type ShadeValidationResult,
  type ThemeFileV1,
  type ValidationIssue
} from "@t3-shades/core";
import { findRepoRoot, resolveThemesDir } from "../paths.js";
import { applyFileTransaction, snapshotFiles } from "../transaction.js";

export interface ValidateCommandResult {
  mode: "all" | "shade" | "theme-file";
  valid: boolean;
  errorCount: number;
  warningCount: number;
  all?: AllShadesValidationResult;
  shade?: ShadeValidationResult;
  issues?: ValidationIssue[];
}

export async function validateTarget(
  target?: string,
  opts?: { repoRoot?: string; strict?: boolean }
): Promise<ValidateCommandResult> {
  if (!target) {
    const root = opts?.repoRoot ?? findRepoRoot();
    if (!root) {
      throw new Error("No target given and no local t3-shades repository found.");
    }
    const all = await validateAllShades(path.join(root, "shades"));
    const strictValid = opts?.strict ? all.errorCount === 0 && all.warningCount === 0 : all.valid;
    return {
      mode: "all",
      valid: strictValid,
      errorCount: all.errorCount,
      warningCount: all.warningCount,
      all
    };
  }

  const resolved = path.resolve(target);
  await assertSafeDirectory(path.dirname(resolved));
  const info = await lstat(resolved);
  if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory())) throw new Error("Validation target must be a regular file or directory, never a link/special file.");

  if (info.isDirectory()) {
    // If target points to repo root or shades/ container, validate all shades inside it.
    if (existsSync(path.join(resolved, "shades")) && !existsSync(path.join(resolved, "theme.json"))) {
      const all = await validateAllShades(path.join(resolved, "shades"));
      const strictValid = opts?.strict ? all.errorCount === 0 && all.warningCount === 0 : all.valid;
      return {
        mode: "all",
        valid: strictValid,
        errorCount: all.errorCount,
        warningCount: all.warningCount,
        all
      };
    }

    const hasThemeJson = existsSync(path.join(resolved, "theme.json"));
    const hasShadeJson = existsSync(path.join(resolved, "shade.json"));
    if (!hasThemeJson && !hasShadeJson) {
      const all = await validateAllShades(resolved);
      const strictValid = opts?.strict ? all.errorCount === 0 && all.warningCount === 0 : all.valid;
      return {
        mode: "all",
        valid: strictValid,
        errorCount: all.errorCount,
        warningCount: all.warningCount,
        all
      };
    }

    const shade = await validateShadeDirectory(resolved);
    const errorCount = shade.issues.filter((i) => i.severity === "error").length;
    const warningCount = shade.issues.filter((i) => i.severity === "warning").length;
    const strictValid = opts?.strict ? errorCount === 0 && warningCount === 0 : shade.valid;
    return {
      mode: "shade",
      valid: strictValid,
      errorCount,
      warningCount,
      shade
    };
  }

  const raw = JSON.parse((await readBoundedFile(resolved, MAX_THEME_BYTES)).toString("utf8")) as unknown;
  const check = validateThemeFile(raw);
  const errorCount = check.issues.filter((i) => i.severity === "error").length;
  const warningCount = check.issues.filter((i) => i.severity === "warning").length;
  const valid = opts?.strict ? errorCount === 0 && warningCount === 0 : errorCount === 0;

  return {
    mode: "theme-file",
    valid,
    errorCount,
    warningCount,
    issues: check.issues
  };
}

export interface PackResult {
  id: string;
  outDir: string;
  backgroundFile: string | null;
  validation: ShadeValidationResult;
}

export async function packShade(
  id: string,
  opts?: {
    dir?: string;
    outRoot?: string;
    author?: string;
    name?: string;
    tagline?: string;
    tags?: string[];
    license?: string;
    artworkLicense?: string;
    artworkSource?: string;
    force?: boolean;
  }
): Promise<PackResult> {
  if (!SHADE_ID_REGEX.test(id) || isReservedShadeId(id)) {
    throw new Error(`Invalid or reserved shade id "${id}".`);
  }

  const themesDir = resolveThemesDir(opts?.dir);
  const sourceThemePath = path.join(themesDir, `${id}.json`);
  if (!existsSync(sourceThemePath)) {
    throw new Error(`Could not find ${sourceThemePath}.`);
  }

  const rawTheme = JSON.parse((await readBoundedFile(sourceThemePath, MAX_THEME_BYTES, themesDir)).toString("utf8")) as unknown;
  const themeCheck = validateThemeFile(rawTheme);
  if (themeCheck.issues.some((i) => i.severity === "error")) {
    const msgs = themeCheck.issues
      .filter((i) => i.severity === "error")
      .map((i) => i.message)
      .join("; ");
    throw new Error(`Source theme ${sourceThemePath} is invalid: ${msgs}`);
  }

  const theme: ThemeFileV1 = { ...themeCheck.theme!, name: opts?.name ?? themeCheck.theme!.name };
  let backgroundBytes: Buffer | null = null;
  let targetBgName: string | null = null;
  for (const ext of ALLOWED_BACKGROUND_EXTENSIONS) {
    const candidate = path.join(themesDir, `${id}${ext}`);
    if (await regularFileInfo(candidate)) {
      if (targetBgName) throw new Error("Multiple source sidecars; keep exactly one background image before packing.");
      backgroundBytes = await readBoundedFile(candidate, MAX_BACKGROUND_BYTES, themesDir);
      await validateBackgroundImage(backgroundBytes, candidate);
      targetBgName = ext === ".jpeg" ? "background.jpg" : `background${ext}`;
    }
  }
  if (backgroundBytes && (!opts?.artworkLicense?.trim() || !opts?.artworkSource?.trim())) throw new Error("Packing artwork requires explicit --artwork-license and --artwork-source declarations. Do not infer original-artwork or redistribution rights.");

  const repoRoot = opts?.outRoot ?? findRepoRoot() ?? process.cwd();
  const shadesContainer =
    path.basename(repoRoot) === "shades" ? repoRoot : path.join(repoRoot, "shades");
  const outDir = path.join(shadesContainer, id);

  await assertSafeDirectory(outDir);
  let outputExists = false;
  try { outputExists = (await lstat(outDir)).isDirectory(); } catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; }
  if (outputExists && !opts?.force) {
    throw new Error(`Output folder ${outDir} already exists. Re-run with --force to overwrite.`);
  }
  const allowedNames = ["theme.json", "shade.json", ...CANONICAL_BACKGROUND_FILENAMES];
  if (outputExists) for (const entry of await readdir(outDir)) {
    if (!allowedNames.includes(entry)) throw new Error(`Unexpected file ${entry} in output; preserve it and resolve the folder manually before repacking.`);
  }

  const inferredTags = new Set<string>(opts?.tags ?? []);
  if (inferredTags.size === 0) {
    inferredTags.add(theme.appearance);
    if (theme.variants?.light) inferredTags.add("light-variant");
    if (theme.variants?.dark) inferredTags.add("dark-variant");
    if (theme.css && theme.css.length > 0) inferredTags.add("custom-css");
    if (themeCheck.isAnimated) inferredTags.add("animated");
    if (targetBgName) inferredTags.add("artwork");
  }

  const displayName = theme.name;
  const githubAuthor = opts?.author ?? process.env.GITHUB_USER;
  if (!githubAuthor) throw new Error("Packing requires --author with the real GitHub owner (or GITHUB_USER).");

  const manifest: ShadeManifest = {
    schemaVersion: 1,
    id,
    name: displayName,
    tagline: opts?.tagline ?? `${displayName} custom theme for T3 Code.`,
    author: {
      github: githubAuthor
    },
    tags: [...inferredTags],
    license: opts?.license ?? "MIT",
    ...(targetBgName
      ? {
          artwork: {
            file: targetBgName,
            source: opts!.artworkSource!,
            license: opts!.artworkLicense!
          }
        }
      : {}),
    createdAt: new Date().toISOString().slice(0, 10)
  };

  const stagingRoot = await mkdtemp(path.join(os.tmpdir(), "t3-shades-pack-"));
  try {
    const stagingDir = path.join(stagingRoot, id);
    await mkdir(stagingDir);
    const themeBytes = Buffer.from(`${JSON.stringify(theme, null, 2)}\n`);
    const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
    await writeFile(path.join(stagingDir, "theme.json"), themeBytes, { flag: "wx" });
    await writeFile(path.join(stagingDir, "shade.json"), manifestBytes, { flag: "wx" });
    if (backgroundBytes && targetBgName) await writeFile(path.join(stagingDir, targetBgName), backgroundBytes, { flag: "wx" });
    const validation = await validateShadeDirectory(stagingDir);
    if (!validation.valid) throw new Error(`Pack validation failed: ${validation.issues.filter((i) => i.severity === "error").map((i) => i.message).join("; ")}`);
    const before = await snapshotFiles(outDir, allowedNames);
    const desired = new Map<string, Buffer | null>(allowedNames.map((name) => [name, null]));
    desired.set("theme.json", themeBytes); desired.set("shade.json", manifestBytes);
    if (targetBgName && backgroundBytes) desired.set(targetBgName, backgroundBytes);
    await applyFileTransaction(outDir, desired, before);
    return { id, outDir, backgroundFile: targetBgName, validation: { ...validation, dir: outDir } };
  } finally { await rm(stagingRoot, { recursive: true, force: true }); }
}
