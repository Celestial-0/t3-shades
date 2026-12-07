import { createHash } from "node:crypto";
import { lstat, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { CANONICAL_BACKGROUND_FILENAMES, MAX_BACKGROUND_BYTES, MAX_MANIFEST_BYTES, MAX_THEME_BYTES, SHADE_ID_REGEX, WARN_BACKGROUND_BYTES } from "../constants.js";
import { assertSafeDirectory, readBoundedFile } from "../files.js";
import { validateShadeManifest, validateThemeFile } from "../validation/content.js";
import { validateBackgroundImage } from "../validation/image.js";
import type { AllShadesValidationResult, ContrastReport, ShadeManifest, ShadeValidationResult, ThemeFileV1, ValidationIssue } from "../types.js";

/** Repository-internal consumption only. Every buffer and nested fact is detached. */
export interface ShadeSourceBundle {
  validation: ShadeValidationResult & { manifest: ShadeManifest; theme: ThemeFileV1 };
  originals: { shade: Buffer; theme: Buffer; background: Buffer | null };
}

interface Fingerprint { name: string; limit: number; length: number; sha256: string }
interface BundleCheckpoint { directory: string; inventory: string[]; files: Fingerprint[] }

const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const inventory = (entries: Awaited<ReturnType<typeof readEntries>>) => entries.map((entry) =>
  `${entry.isDirectory() ? "directory" : entry.isFile() ? "file" : "unsafe"}:${entry.name}`
).sort();
const readEntries = (directory: string) => readdir(directory, { withFileTypes: true });

async function assertContainedDirectory(directory: string, containedRoot: string): Promise<void> {
  await assertSafeDirectory(directory);
  await assertSafeDirectory(containedRoot);
  const relative = path.relative(await realpath(containedRoot), await realpath(directory));
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error(`Directory escapes source root: ${directory}`);
}

async function captureDirectory(shadeDir: string, containedRoot: string) {
  const id = path.basename(shadeDir);
  const issues: ValidationIssue[] = [];
  const contrast: ContrastReport[] = [];
  if (!SHADE_ID_REGEX.test(id)) issues.push({ severity: "error", code: "INVALID_SHADE_DIR_NAME", path: shadeDir, message: `Shade folder "${id}" must match ${SHADE_ID_REGEX.source}.` });

  try { await assertSafeDirectory(shadeDir); } catch (err) {
    issues.push({ severity: "error", code: "UNSAFE_SHADE_DIRECTORY", path: shadeDir, message: (err as Error).message });
    return { validation: { id, dir: shadeDir, valid: false, issues, contrast, backgroundFile: null, backgroundSizeBytes: null, isAnimated: false } satisfies ShadeValidationResult };
  }
  const entries = await readEntries(shadeDir);
  const backgroundCandidates: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      issues.push({ severity: "error", code: "UNSAFE_SHADE_FILE", path: path.join(shadeDir, entry.name), message: "Bundle entries must be regular files, never links, directories or special files." });
    } else if (entry.name === "theme.json" || entry.name === "shade.json") {
      continue;
    } else if ((CANONICAL_BACKGROUND_FILENAMES as readonly string[]).includes(entry.name)) {
      backgroundCandidates.push(entry.name);
    } else {
      issues.push({ severity: "error", code: "UNEXPECTED_FILE", path: path.join(shadeDir, entry.name), message: `Unexpected file "${entry.name}". Allowed files: shade.json, theme.json, and one background.(jpg|jpeg|png|webp).` });
    }
  }
  if (backgroundCandidates.length > 1) issues.push({ severity: "error", code: "MULTIPLE_BACKGROUND_FILES", path: shadeDir, message: `Only one background file is allowed per shade (found: ${backgroundCandidates.join(", ")}).` });

  const backgroundFile = backgroundCandidates[0] ?? null;
  let backgroundSizeBytes: number | null = null;
  let background: Buffer | null = null;
  if (backgroundFile) {
    const bgPath = path.join(shadeDir, backgroundFile);
    const bgStat = await lstat(bgPath);
    backgroundSizeBytes = bgStat.size;
    if (bgStat.size > MAX_BACKGROUND_BYTES) {
      issues.push({ severity: "error", code: "BACKGROUND_TOO_LARGE", path: bgPath, message: `${backgroundFile} exceeds T3 Code's 16 MB limit (${(bgStat.size / (1024 * 1024)).toFixed(2)} MB).` });
    } else try {
      background = await readBoundedFile(bgPath, MAX_BACKGROUND_BYTES, containedRoot);
      // Facts and diagnostics for an accepted image use the same bytes as the decoder.
      backgroundSizeBytes = background.length;
      if (background.length === 0) issues.push({ severity: "error", code: "EMPTY_BACKGROUND_FILE", path: bgPath, message: `${backgroundFile} is empty.` });
      else if (background.length > WARN_BACKGROUND_BYTES) issues.push({ severity: "warning", code: "LARGE_BACKGROUND_FILE", path: bgPath, message: `${backgroundFile} is ${(background.length / (1024 * 1024)).toFixed(2)} MB; consider compressing below 4 MB for fast CLI installs.` });
      await validateBackgroundImage(background, backgroundFile);
    } catch (err) { issues.push({ severity: "error", code: "INVALID_IMAGE_BYTES", path: bgPath, message: (err as Error).message }); }
  }

  let shade: Buffer | undefined;
  let manifest: ShadeManifest | undefined;
  try {
    shade = await readBoundedFile(path.join(shadeDir, "shade.json"), MAX_MANIFEST_BYTES, containedRoot);
    const res = validateShadeManifest(JSON.parse(shade.toString("utf8")) as unknown, id);
    issues.push(...res.issues);
    manifest = res.manifest;
  } catch (err) {
    issues.push({ severity: "error", code: "MISSING_OR_INVALID_SHADE_JSON", path: path.join(shadeDir, "shade.json"), message: `Unable to read/parse shade.json: ${(err as Error).message}` });
  }

  let themeBytes: Buffer | undefined;
  let theme: ThemeFileV1 | undefined;
  let isAnimated = false;
  try {
    themeBytes = await readBoundedFile(path.join(shadeDir, "theme.json"), MAX_THEME_BYTES, containedRoot);
    const res = validateThemeFile(JSON.parse(themeBytes.toString("utf8")) as unknown, { expectsBackgroundImage: backgroundFile !== null });
    issues.push(...res.issues);
    contrast.push(...res.contrast);
    theme = res.theme;
    isAnimated = res.isAnimated;
  } catch (err) {
    issues.push({ severity: "error", code: "MISSING_OR_INVALID_THEME_JSON", path: path.join(shadeDir, "theme.json"), message: `Unable to read/parse theme.json: ${(err as Error).message}` });
  }

  if (manifest && theme && manifest.name !== theme.name) issues.push({ severity: "error", code: "NAME_MISMATCH", path: shadeDir, message: `shade.json name "${manifest.name}" does not match theme.json name "${theme.name}".` });
  if (manifest?.artwork && backgroundFile === null) issues.push({ severity: "error", code: "MISSING_ARTWORK_FILE", path: path.join(shadeDir, manifest.artwork.file), message: `shade.json specifies artwork.file "${manifest.artwork.file}", but no background file exists.` });
  if (manifest?.artwork && backgroundFile && manifest.artwork.file !== backgroundFile) issues.push({ severity: "error", code: "ARTWORK_FILE_MISMATCH", path: path.join(shadeDir, "shade.json"), message: `shade.json artwork.file "${manifest.artwork.file}" does not match actual file "${backgroundFile}".` });
  if (backgroundFile && manifest && !manifest.artwork) issues.push({ severity: "error", code: "MISSING_ARTWORK_METADATA", path: path.join(shadeDir, "shade.json"), message: `Shade includes "${backgroundFile}" without an artwork metadata/license block in shade.json.` });

  const validation: ShadeValidationResult = { id, dir: shadeDir, valid: !issues.some((issue) => issue.severity === "error"), issues, contrast, theme, manifest, backgroundFile, backgroundSizeBytes, isAnimated };
  if (!validation.valid || !manifest || !theme || !shade || !themeBytes) return { validation };
  const originals = { shade, theme: themeBytes, background };
  const files: Fingerprint[] = [
    { name: "shade.json", limit: MAX_MANIFEST_BYTES, length: shade.length, sha256: hash(shade) },
    { name: "theme.json", limit: MAX_THEME_BYTES, length: themeBytes.length, sha256: hash(themeBytes) },
    ...(background && backgroundFile ? [{ name: backgroundFile, limit: MAX_BACKGROUND_BYTES, length: background.length, sha256: hash(background) }] : [])
  ];
  return { validation, originals, checkpoint: { directory: shadeDir, inventory: inventory(entries), files } satisfies BundleCheckpoint };
}

export async function captureShadeDirectory(shadeDir: string): Promise<ShadeValidationResult> {
  return (await captureDirectory(shadeDir, shadeDir)).validation;
}

/** One bundle at a time; consumers may retain copies, never the source authority. */
export async function captureShadeSources(
  shadesRoot: string,
  options: { containedRoot?: string; consume?: (bundle: ShadeSourceBundle) => Promise<void> } = {}
): Promise<{ validation: AllShadesValidationResult; checkpoint: () => Promise<void> }> {
  const containedRoot = options.containedRoot ?? shadesRoot;
  await assertContainedDirectory(shadesRoot, containedRoot);
  const entries = await readEntries(shadesRoot);
  const rootInventory = inventory(entries);
  const results: ShadeValidationResult[] = [];
  const checkpoints: BundleCheckpoint[] = [];
  for (const entry of entries.filter((entry) => !entry.isDirectory())) {
    results.push({ id: entry.name, dir: path.join(shadesRoot, entry.name), valid: false,
      issues: [{ severity: "error", code: "UNSAFE_SHADE_ENTRY", path: path.join(shadesRoot, entry.name), message: "Every entry in shades/ must be a regular Shade directory; links and stray files are refused." }],
      contrast: [], backgroundFile: null, backgroundSizeBytes: null, isAnimated: false });
  }
  const directories = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort((a, b) => a.localeCompare(b));
  for (const name of directories) {
    const captured = await captureDirectory(path.join(shadesRoot, name), containedRoot);
    results.push(structuredClone(captured.validation));
    if (captured.originals && captured.checkpoint) {
      checkpoints.push(captured.checkpoint);
      if (options.consume) await options.consume({
        validation: structuredClone(captured.validation) as ShadeSourceBundle["validation"],
        originals: {
          shade: Buffer.from(captured.originals.shade),
          theme: Buffer.from(captured.originals.theme),
          background: captured.originals.background ? Buffer.from(captured.originals.background) : null
        }
      });
    }
  }
  let errorCount = 0;
  let warningCount = 0;
  for (const result of results) for (const issue of result.issues) {
    if (issue.severity === "error") errorCount++;
    else warningCount++;
  }

  // Only compact fingerprints/inventories survive traversal. This detects observed
  // drift, not an atomic snapshot, restored transient edits, or post-checkpoint writes.
  const checkpoint = async () => {
    const compareInventory = async (directory: string, expected: string[]) => {
      await assertContainedDirectory(directory, containedRoot);
      const actual = inventory(await readEntries(directory));
      if (actual.length !== expected.length || actual.some((entry, i) => entry !== expected[i])) throw new Error(`Source membership changed: ${directory}`);
    };
    await compareInventory(shadesRoot, rootInventory);
    for (const bundle of checkpoints) {
      await compareInventory(bundle.directory, bundle.inventory);
      for (const file of bundle.files) {
        const source = path.join(bundle.directory, file.name);
        const bytes = await readBoundedFile(source, file.limit, containedRoot);
        if (bytes.length !== file.length || hash(bytes) !== file.sha256) throw new Error(`Source bytes changed: ${source}`);
      }
      await compareInventory(bundle.directory, bundle.inventory);
    }
    await compareInventory(shadesRoot, rootInventory);
  };
  return { validation: { valid: errorCount === 0, shadeCount: results.length, errorCount, warningCount, results }, checkpoint };
}
