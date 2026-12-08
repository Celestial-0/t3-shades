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
import { findShade, sourceContext, type SourceOptions } from "../registry/commands.js";
import { prepareFileTransaction, type FileAction } from "../transaction.js";
import { CommandError, parseJson } from "../errors.js";

function sha256Hex(buffer: Uint8Array): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export interface InstallChange {
  readonly path: string;
  readonly action: FileAction;
}

export interface InstallResult {
  id: string;
  name: string;
  status: "installed" | "updated" | "up-to-date" | "dry-run";
  themesDir: string;
  themePath: string;
  backgroundPath: string | null;
  changes: readonly InstallChange[];
  warnings?: ValidationIssue[];
  source?: ReturnType<typeof sourceContext>;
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
    throw new CommandError("USAGE", `Invalid or reserved shade id "${id}".`);
  }

  if (opts?.verify === false) throw new CommandError("USAGE", "SHA-256 verification is mandatory; --no-verify is not supported.");
  if (opts?.from !== undefined) {
    if (!opts.from.trim()) throw new CommandError("USAGE", "--from requires a source directory.");
    if (opts.local || opts.repoRoot !== undefined || opts.repository !== undefined || opts.branch !== undefined || opts.registryUrl !== undefined) {
      throw new CommandError("USAGE", "--from cannot be combined with registry source options (--local, --repo or --branch).");
    }
    return installPersonalTheme(id, opts.from, opts);
  }

  const { entry, localRoot, repository, branch, source } = await findShade(id, opts);
  const { themeUrl, backgroundUrl } = buildRawAssetUrls(entry, repository, branch);

  const themeBytes = localRoot
     ? await readBoundedFile(path.join(localRoot, entry.files.theme), MAX_THEME_BYTES, localRoot)
    : await fetchBytes(themeUrl, MAX_THEME_BYTES, opts?.timeoutMs, opts?.fetcher);

  {
    const actualHash = sha256Hex(themeBytes);
    if (actualHash !== entry.sha256.theme) {
      throw new CommandError("INTEGRITY_MISMATCH", `SHA-256 mismatch for ${entry.files.theme} (expected ${entry.sha256.theme}, got ${actualHash}).`, { details: { id, path: localRoot ? path.join(localRoot, entry.files.theme) : undefined, url: localRoot ? undefined : themeUrl, expected: entry.sha256.theme, actual: actualHash } });
    }
  }

  const parsedTheme = parseJson(themeBytes.toString("utf8"), localRoot ? { path: path.join(localRoot, entry.files.theme) } : { url: themeUrl });

  const themeCheck = validateThemeFile(parsedTheme, {
    expectsBackgroundImage: Boolean(entry.backgroundFile)
  });
  const errors = themeCheck.issues.filter((i) => i.severity === "error");
  if (errors.length > 0) {
    throw new CommandError("VALIDATION_FAILED", `Downloaded theme.json failed validation: ${errors.map((e) => e.message).join("; ")}`, {
      details: { id, ...(localRoot ? { path: path.join(localRoot, entry.files.theme) } : { url: themeUrl }), issues: themeCheck.issues }
    });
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
        throw new CommandError("INTEGRITY_MISMATCH", `SHA-256 mismatch for ${entry.files.background} (expected ${entry.sha256.background}, got ${actualBgHash}).`, { details: { id, path: localRoot ? path.join(localRoot, entry.files.background) : undefined, url: localRoot ? undefined : backgroundUrl, expected: entry.sha256.background, actual: actualBgHash } });
      }
    }
    if (backgroundBytes.length !== entry.backgroundSizeBytes) throw new CommandError("INTEGRITY_MISMATCH", "Background size differs from registry.", { details: { id, path: localRoot ? path.join(localRoot, entry.files.background!) : undefined, url: localRoot ? undefined : backgroundUrl, expectedBytes: entry.backgroundSizeBytes, actualBytes: backgroundBytes.length } });
    try { await validateBackgroundImage(backgroundBytes, entry.backgroundFile); }
    catch (cause) { throw new CommandError("VALIDATION_FAILED", (cause as Error).message, { details: { id, path: localRoot ? path.join(localRoot, entry.files.background!) : undefined, url: localRoot ? undefined : backgroundUrl }, cause }); }

    const rawExt = path.extname(entry.backgroundFile).toLowerCase();
    targetBgExt = rawExt === ".jpeg" ? ".jpg" : rawExt;
  }

  const theme = themeCheck.theme;
  if (!theme || theme.name !== entry.name || theme.appearance !== entry.appearance ||
      (theme.appearance === "light" || Boolean(theme.variants?.light)) !== entry.supportsLightVariant ||
      (theme.appearance === "dark" || Boolean(theme.variants?.dark)) !== entry.supportsDarkVariant ||
      (theme.css?.length ?? 0) !== entry.cssLength || themeCheck.isAnimated !== entry.isAnimated ||
      Object.keys(theme.colors).length !== entry.colorRoleCount || JSON.stringify(extractSwatches(theme)) !== JSON.stringify(entry.swatches)) {
    throw new CommandError("INTEGRITY_MISMATCH", "Downloaded theme metadata/capabilities differ from registry; rebuild or refresh the registry.", { details: { id, path: localRoot ? path.join(localRoot, entry.files.theme) : undefined, url: localRoot ? undefined : themeUrl } });
  }

  const result = await installFiles(id, entry.name, themeBytes, backgroundBytes, targetBgExt, opts);
  return { ...result, source: sourceContext(source), warnings: themeCheck.issues.filter((issue) => issue.severity === "warning") };
}

async function installPersonalTheme(id: string, source: string, opts: InstallOptions): Promise<InstallResult> {
  const sourceDir = path.resolve(source);
  const themePath = path.join(sourceDir, `${id}.json`);
  const themeBytes = await readBoundedFile(themePath, MAX_THEME_BYTES, sourceDir);
  const sidecar = await readPersonalSidecar(sourceDir, id, "installing");
  const check = validateThemeFile(parseJson(themeBytes.toString("utf8"), { path: themePath }), { expectsBackgroundImage: sidecar !== null });
  const errors = check.issues.filter((issue) => issue.severity === "error");
  if (!check.theme || errors.length) throw new CommandError("VALIDATION_FAILED", `Source theme failed validation: ${errors.map((issue) => issue.message).join("; ")}`, { details: { path: themePath, issues: check.issues } });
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
  const changes = Object.freeze(operation.changes.map(({ name, action }) => Object.freeze({ path: path.join(themesDir, name), action })));
  const conflict = operation.changedExistingNames[0];
  if (conflict && !opts?.force) throw new CommandError("LOCAL_CONFLICT", `File ${path.join(themesDir, conflict)} has local differences. Re-run with --force to overwrite or remove it.`, {
    details: { path: path.join(themesDir, conflict), id, changes, conflictingPaths: Object.freeze(operation.changedExistingNames.map((name) => path.join(themesDir, name))) },
    hint: "Preserve the existing file or explicitly review the operation with --force."
  });

  if (opts?.dryRun) {
    return {
      id,
      name,
      status: "dry-run",
      themesDir,
      themePath,
      backgroundPath,
      changes
    };
  }

  if (!operation.changed) return { id, name, status: "up-to-date", themesDir, themePath, backgroundPath, changes };
  await operation.execute();

  return {
    id,
    name,
    status: operation.existingNames.length ? "updated" : "installed",
    themesDir,
    themePath,
    backgroundPath,
    changes
  };
}

export async function uninstallShade(
  id: string,
  opts?: { dir?: string; dryRun?: boolean }
): Promise<{ id: string; themesDir: string; removed: string[] }> {
  if (!SHADE_ID_REGEX.test(id) || isReservedShadeId(id)) {
    throw new CommandError("USAGE", `Invalid or reserved shade id "${id}".`);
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
