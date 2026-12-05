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
  validateThemeFile
} from "@t3-shades/core";
import { fetchBytes } from "../download.js";
import { resolveThemesDir } from "../paths.js";
import { findShade, type SourceOptions } from "../registry/commands.js";
import { applyFileTransaction, snapshotFiles } from "../transaction.js";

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
}

export async function installShade(
  id: string,
  opts?: SourceOptions & {
    dir?: string;
    force?: boolean;
    dryRun?: boolean;
    verify?: boolean;
  }
): Promise<InstallResult> {
  if (!SHADE_ID_REGEX.test(id) || isReservedShadeId(id)) {
    throw new Error(`Invalid or reserved shade id "${id}".`);
  }

  const { entry, localRoot, repository, branch } = await findShade(id, opts);
  const themesDir = resolveThemesDir(opts?.dir);
  const { themeUrl, backgroundUrl } = buildRawAssetUrls(entry, repository, branch);

  const themeBytes = localRoot
     ? await readBoundedFile(path.join(localRoot, entry.files.theme), MAX_THEME_BYTES, localRoot)
    : await fetchBytes(themeUrl, MAX_THEME_BYTES, opts?.timeoutMs);

  if (opts?.verify === false) throw new Error("SHA-256 verification is mandatory; --no-verify is not supported.");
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
      : await fetchBytes(backgroundUrl!, MAX_BACKGROUND_BYTES, opts?.timeoutMs);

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

  const themePath = path.join(themesDir, `${id}.json`);
  const backgroundPath = targetBgExt ? path.join(themesDir, `${id}${targetBgExt}`) : null;

  const names = [`${id}.json`, ...ALLOWED_BACKGROUND_EXTENSIONS.map((ext) => `${id}${ext}`)];
  const before = await snapshotFiles(themesDir, names);
  const desired = new Map<string, Buffer | null>(names.map((name) => [name, null]));
  desired.set(`${id}.json`, themeBytes);
  if (backgroundPath && backgroundBytes) desired.set(path.basename(backgroundPath), backgroundBytes);
  let changed = false;
  let existing = false;
  for (const [name, bytes] of desired) {
    const original = before.get(name)!.bytes;
    existing ||= original !== null;
    const differs = original === null ? bytes !== null : bytes === null || !original.equals(bytes);
    changed ||= differs;
    if (differs && original && !opts?.force) throw new Error(`File ${path.join(themesDir, name)} has local differences. Re-run with --force to overwrite or remove it.`);
  }
  const theme = themeCheck.theme;
  if (!theme || theme.name !== entry.name || theme.appearance !== entry.appearance ||
      (theme.appearance === "light" || Boolean(theme.variants?.light)) !== entry.supportsLightVariant ||
      (theme.appearance === "dark" || Boolean(theme.variants?.dark)) !== entry.supportsDarkVariant ||
      (theme.css?.length ?? 0) !== entry.cssLength || themeCheck.isAnimated !== entry.isAnimated ||
      Object.keys(theme.colors).length !== entry.colorRoleCount || JSON.stringify(extractSwatches(theme)) !== JSON.stringify(entry.swatches)) {
    throw new Error("Downloaded theme metadata/capabilities differ from registry; rebuild or refresh the registry.");
  }

  if (opts?.dryRun) {
    return {
      id,
      name: entry.name,
      status: "dry-run",
      themesDir,
      themePath,
      backgroundPath
    };
  }

  if (!changed) return { id, name: entry.name, status: "up-to-date", themesDir, themePath, backgroundPath };
  await applyFileTransaction(themesDir, desired, before);

  return {
    id,
    name: entry.name,
    status: existing ? "updated" : "installed",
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
  const candidates = [
    path.join(themesDir, `${id}.json`),
    ...ALLOWED_BACKGROUND_EXTENSIONS.map((ext) => path.join(themesDir, `${id}${ext}`))
  ];

  const before = await snapshotFiles(themesDir, candidates.map((file) => path.basename(file)));
  const removed = candidates.filter((file) => before.get(path.basename(file))!.info !== null);
  if (removed.length && !opts?.dryRun) await applyFileTransaction(themesDir, new Map(candidates.map((file) => [path.basename(file), null])), before);

  return { id, themesDir, removed };
}
