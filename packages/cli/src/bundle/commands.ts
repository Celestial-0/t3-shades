import { existsSync } from "node:fs";
import fs, { lstat, mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  CANONICAL_BACKGROUND_FILENAMES,
  isReservedShadeId,
  assertSafeDirectory,
  MAX_THEME_BYTES,
  readBoundedFile,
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
import { readPersonalSidecar } from "../personal-sidecar.js";
import { prepareFileTransaction } from "../transaction.js";
import { CommandError, errorDocument, parseJson } from "../errors.js";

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
      throw new CommandError("INPUT_MISSING", "No target given and no local t3-shades repository found.", { details: { cwd: process.cwd() }, hint: "Pass a theme, Shade or collection path." });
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
  let info;
  try { info = await lstat(resolved); } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") throw new CommandError("INPUT_MISSING", `Validation target does not exist: ${resolved}`, { details: { path: resolved }, cause });
    throw cause;
  }
  if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory())) throw new CommandError("FILE_UNSAFE", "Validation target must be a regular file or directory, never a link/special file.", { details: { path: resolved } });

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

  const raw = parseJson((await readBoundedFile(resolved, MAX_THEME_BYTES)).toString("utf8"), { path: resolved });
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
    throw new CommandError("USAGE", `Invalid or reserved shade id "${id}".`);
  }

  const themesDir = resolveThemesDir(opts?.dir);
  const sourceThemePath = path.join(themesDir, `${id}.json`);
  if (!existsSync(sourceThemePath)) {
    throw new CommandError("INPUT_MISSING", `Could not find ${sourceThemePath}.`, { details: { path: sourceThemePath }, hint: "Create the personal theme file or select an existing --dir." });
  }

  const rawTheme = parseJson((await readBoundedFile(sourceThemePath, MAX_THEME_BYTES, themesDir)).toString("utf8"), { path: sourceThemePath });
  const themeCheck = validateThemeFile(rawTheme);
  if (themeCheck.issues.some((i) => i.severity === "error")) {
    const msgs = themeCheck.issues
      .filter((i) => i.severity === "error")
      .map((i) => i.message)
      .join("; ");
    throw new CommandError("VALIDATION_FAILED", `Source theme ${sourceThemePath} is invalid: ${msgs}`, { details: { path: sourceThemePath, issues: themeCheck.issues } });
  }

  const theme: ThemeFileV1 = { ...themeCheck.theme!, name: opts?.name ?? themeCheck.theme!.name };
  const sidecar = await readPersonalSidecar(themesDir, id, "packing");
  const backgroundBytes = sidecar?.bytes ?? null;
  const targetBgName = sidecar ? `background${sidecar.extension}` : null;
  if (backgroundBytes && (!opts?.artworkLicense?.trim() || !opts?.artworkSource?.trim())) throw new CommandError("VALIDATION_FAILED", "Packing artwork requires explicit --artwork-license and --artwork-source declarations. Do not infer original-artwork or redistribution rights.", { details: { path: themesDir } });

  const repoRoot = opts?.outRoot ?? findRepoRoot() ?? process.cwd();
  const shadesContainer =
    path.basename(repoRoot) === "shades" ? repoRoot : path.join(repoRoot, "shades");
  const outDir = path.join(shadesContainer, id);

  await assertSafeDirectory(outDir);
  let outputExists = false;
  try { outputExists = (await lstat(outDir)).isDirectory(); } catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; }
  if (outputExists && !opts?.force) {
    throw new CommandError("LOCAL_CONFLICT", `Output folder ${outDir} already exists. Re-run with --force to overwrite.`, { details: { path: outDir } });
  }
  const allowedNames = ["theme.json", "shade.json", ...CANONICAL_BACKGROUND_FILENAMES];
  if (outputExists) for (const entry of await readdir(outDir)) {
    if (!allowedNames.includes(entry)) throw new CommandError("LOCAL_CONFLICT", `Unexpected file ${entry} in output; preserve it and resolve the folder manually before repacking.`, { details: { path: path.join(outDir, entry) } });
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
  if (!githubAuthor) throw new CommandError("USAGE", "Packing requires --author with the real GitHub owner (or GITHUB_USER).");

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
  let primary: { error: unknown } | undefined;
  try {
    const stagingDir = path.join(stagingRoot, id);
    await mkdir(stagingDir);
    const themeBytes = Buffer.from(`${JSON.stringify(theme, null, 2)}\n`);
    const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
    await writeFile(path.join(stagingDir, "theme.json"), themeBytes, { flag: "wx" });
    await writeFile(path.join(stagingDir, "shade.json"), manifestBytes, { flag: "wx" });
    if (backgroundBytes && targetBgName) await writeFile(path.join(stagingDir, targetBgName), backgroundBytes, { flag: "wx" });
    const validation = await validateShadeDirectory(stagingDir);
    if (!validation.valid) throw new CommandError("VALIDATION_FAILED", `Pack validation failed: ${validation.issues.filter((i) => i.severity === "error").map((i) => i.message).join("; ")}`, { details: { path: outDir, issues: validation.issues } });
    const desired = new Map<string, Buffer | null>(allowedNames.map((name) => [name, null]));
    desired.set("theme.json", themeBytes); desired.set("shade.json", manifestBytes);
    if (targetBgName && backgroundBytes) desired.set(targetBgName, backgroundBytes);
    const operation = await prepareFileTransaction(outDir, desired);
    await operation.execute();
    return { id, outDir, backgroundFile: targetBgName, validation: { ...validation, dir: outDir } };
  } catch (error) {
    primary = { error };
    throw error;
  } finally {
    try { await fs.rm(stagingRoot, { recursive: true, force: true }); }
    catch (cleanupError) {
      const diagnostic = primary ? errorDocument(primary.error).error : undefined;
      throw new CommandError(diagnostic?.code ?? "CLEANUP_FAILED", `${diagnostic?.message ?? "Bundle published."} Staging cleanup failed at ${stagingRoot}: ${String(cleanupError)}`, {
        effect: diagnostic?.details.effect ?? "published",
        details: { ...diagnostic?.details, path: diagnostic?.details.path ?? outDir,
          stagingPath: stagingRoot, stagingCleanupError: String(cleanupError) },
        hint: diagnostic?.hint ?? "Inspect the reported paths and preserve any originals before removing staging files manually.",
        cause: primary?.error ?? cleanupError
      });
    }
  }
}
