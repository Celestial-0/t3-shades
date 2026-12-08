import { createHash } from "node:crypto";
import path from "node:path";
import {
  ALLOWED_BACKGROUND_EXTENSIONS,
  buildRawAssetUrls,
  extractSwatches,
  isReservedShadeId,
  MAX_BACKGROUND_BYTES,
  MAX_THEME_BYTES,
  readBoundedFile,
  SHADE_ID_REGEX,
  validateBackgroundImage,
  validateThemeFile,
  type ValidationIssue
} from "@t3-shades/core";
import { fetchBytes } from "../download.js";
import { resolveThemesDir } from "../paths.js";
import { readPersonalSidecar } from "../personal-sidecar.js";
import { findShade, type SourceOptions } from "../registry/commands.js";
import { prepareFileTransaction } from "../transaction.js";

function sha256Hex(buffer: Uint8Array): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export interface InstallResult {
  id: string;
  name: string;
  status: "installed" | "updated" | "up-to-date" | "dry-run";
  themesDir: string;
  themePath: string;
  backgroundPath: string | null;
  warnings?: ValidationIssue[];
}

interface InstallOptions {
  dir?: string;
  force?: boolean;
  dryRun?: boolean;
  verify?: boolean;
  /** Read personal <id>.json and optional <id>.<image-extension> files. */
  from?: string;
}

export async function installShade(
  id: string,
  opts?: SourceOptions & InstallOptions
): Promise<InstallResult> {
  if (!SHADE_ID_REGEX.test(id) || isReservedShadeId(id)) {
    throw new Error(`Invalid or reserved shade id "${id}".`);
  }

  if (opts?.verify === false) throw new Error("SHA-256 verification is mandatory; --no-verify is not supported.");
  if (opts?.from !== undefined) {
    if (!opts.from.trim()) throw new Error("--from requires a source directory.");
    if (opts.local || opts.repoRoot !== undefined || opts.repository !== undefined || opts.branch !== undefined || opts.registryUrl !== undefined) {
      throw new Error("--from cannot be combined with registry source options (--local, --repo or --branch).");
    }
    return installPersonalTheme(id, opts.from, opts);
  }

  const { entry, localRoot, repository, branch } = await findShade(id, opts);
  const { themeUrl, backgroundUrl } = buildRawAssetUrls(entry, repository, branch);

  const themeBytes = localRoot
     ? await readBoundedFile(path.join(localRoot, entry.files.theme), MAX_THEME_BYTES, localRoot)
    : await fetchBytes(themeUrl, MAX_THEME_BYTES, opts?.timeoutMs, opts?.fetcher);

  {
    const actualHash = sha256Hex(themeBytes);
    if (actualHash !== entry.sha256.theme) {
      throw new Error(`SHA-256 mismatch for ${entry.files.theme} (expected ${entry.sha256.theme}, got ${actualHash}).`);
    }
  }

  let parsedTheme: unknown;
  try {
    parsedTheme = JSON.parse(themeBytes.toString("utf8"));
  } catch (err) {
    throw new Error(`Downloaded theme.json for "${id}" is not valid JSON: ${(err as Error).message}`);
  }

  const themeCheck = validateThemeFile(parsedTheme, {
    expectsBackgroundImage: Boolean(entry.backgroundFile)
  });
  const errors = themeCheck.issues.filter((i) => i.severity === "error");
  if (errors.length > 0) {
    throw new Error(`Downloaded theme.json failed validation: ${errors.map((e) => e.message).join("; ")}`);
  }

  let backgroundBytes: Buffer | null = null;
  let targetBgExt: string | null = null;

  if (entry.files.background && entry.backgroundFile) {
    backgroundBytes = localRoot
      ? await readBoundedFile(path.join(localRoot, entry.files.background), MAX_BACKGROUND_BYTES, localRoot)
      : await fetchBytes(backgroundUrl!, MAX_BACKGROUND_BYTES, opts?.timeoutMs, opts?.fetcher);

    {
      const actualBgHash = sha256Hex(backgroundBytes);
      if (actualBgHash !== entry.sha256.background) {
        throw new Error(
          `SHA-256 mismatch for ${entry.files.background} (expected ${entry.sha256.background}, got ${actualBgHash}).`
        );
      }
    }
    if (backgroundBytes.length !== entry.backgroundSizeBytes) throw new Error("Background size differs from registry.");
    await validateBackgroundImage(backgroundBytes, entry.backgroundFile);

    const rawExt = path.extname(entry.backgroundFile).toLowerCase();
    targetBgExt = rawExt === ".jpeg" ? ".jpg" : rawExt;
  }

  const theme = themeCheck.theme;
  if (!theme || theme.name !== entry.name || theme.appearance !== entry.appearance ||
      (theme.appearance === "light" || Boolean(theme.variants?.light)) !== entry.supportsLightVariant ||
      (theme.appearance === "dark" || Boolean(theme.variants?.dark)) !== entry.supportsDarkVariant ||
      (theme.css?.length ?? 0) !== entry.cssLength || themeCheck.isAnimated !== entry.isAnimated ||
      Object.keys(theme.colors).length !== entry.colorRoleCount || JSON.stringify(extractSwatches(theme)) !== JSON.stringify(entry.swatches)) {
    throw new Error("Downloaded theme metadata/capabilities differ from registry; rebuild or refresh the registry.");
  }

  return installFiles(id, entry.name, themeBytes, backgroundBytes, targetBgExt, opts);
}

async function installPersonalTheme(id: string, source: string, opts: InstallOptions): Promise<InstallResult> {
  const sourceDir = path.resolve(source);
  const themeBytes = await readBoundedFile(path.join(sourceDir, `${id}.json`), MAX_THEME_BYTES, sourceDir);
  const sidecar = await readPersonalSidecar(sourceDir, id, "installing");
  const check = validateThemeFile(JSON.parse(themeBytes.toString("utf8")) as unknown, { expectsBackgroundImage: sidecar !== null });
  const errors = check.issues.filter((issue) => issue.severity === "error");
  if (!check.theme || errors.length) throw new Error(`Source theme failed validation: ${errors.map((issue) => issue.message).join("; ")}`);
  const result = await installFiles(id, check.theme.name, themeBytes, sidecar?.bytes ?? null, sidecar?.extension ?? null, opts);
  return { ...result, warnings: check.issues.filter((issue) => issue.severity === "warning") };
}

async function installFiles(id: string, name: string, themeBytes: Buffer, backgroundBytes: Buffer | null, targetBgExt: string | null, opts?: InstallOptions): Promise<InstallResult> {
  const themesDir = resolveThemesDir(opts?.dir);
  const themePath = path.join(themesDir, `${id}.json`);
  const backgroundPath = targetBgExt ? path.join(themesDir, `${id}${targetBgExt}`) : null;
  const names = [`${id}.json`, ...ALLOWED_BACKGROUND_EXTENSIONS.map((ext) => `${id}${ext}`)];
  const desired = new Map<string, Buffer | null>(names.map((file) => [file, null]));
  desired.set(`${id}.json`, themeBytes);
  if (backgroundPath && backgroundBytes) desired.set(path.basename(backgroundPath), backgroundBytes);
  const operation = await prepareFileTransaction(themesDir, desired);
  const conflict = operation.changedExistingNames[0];
  if (conflict && !opts?.force) throw new Error(`File ${path.join(themesDir, conflict)} has local differences. Re-run with --force to overwrite or remove it.`);

  if (opts?.dryRun) {
    return {
      id,
      name,
      status: "dry-run",
      themesDir,
      themePath,
      backgroundPath
    };
  }

  if (!operation.changed) return { id, name, status: "up-to-date", themesDir, themePath, backgroundPath };
  await operation.execute();

  return {
    id,
    name,
    status: operation.existingNames.length ? "updated" : "installed",
    themesDir,
    themePath,
    backgroundPath
  };
}

export async function uninstallShade(
  id: string,
  opts?: { dir?: string; dryRun?: boolean }
): Promise<{ id: string; themesDir: string; removed: string[] }> {
  if (!SHADE_ID_REGEX.test(id) || isReservedShadeId(id)) {
    throw new Error(`Invalid or reserved shade id "${id}".`);
  }

  const themesDir = resolveThemesDir(opts?.dir);
  const names = [
    `${id}.json`,
    ...ALLOWED_BACKGROUND_EXTENSIONS.map((ext) => `${id}${ext}`)
  ];

  const operation = await prepareFileTransaction(themesDir, new Map(names.map((name) => [name, null])));
  const removed = operation.existingNames.map((name) => path.join(themesDir, name));
  if (removed.length && !opts?.dryRun) await operation.execute();

  return { id, themesDir, removed };
}
