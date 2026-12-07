import { createHash } from "node:crypto";
import fs, {
  lstat,
  mkdir,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, type Zippable } from "fflate";
import sharp from "sharp";
import { buildInstallCommand } from "../../packages/core/src/registry/registry";
import { captureRegistrySources } from "../../packages/core/src/sources/registry";
import { resolvePreviewColors } from "../../packages/core/src/registry/palette";
import {
  assertSafeDirectory,
  regularFileInfo,
  writeArtifactAtomically,
} from "../../packages/core/src/files";
import type { RegistryEntry } from "../../packages/core/src/types";
import type {
  CatalogAsset,
  CatalogShade,
  MarketplaceCatalog,
} from "../../apps/web/lib/core/catalog/catalog-types";

const hash = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

function attribution(entry: RegistryEntry) {
  return `${entry.name} (${entry.id})\nTheme author: ${entry.author.name ?? entry.author.github} (@${entry.author.github})\nTheme-code license: ${entry.license}\n${entry.artwork ? `Artwork source: ${entry.artwork.source}\nArtwork credit: ${entry.artwork.credit ?? "Not separately declared"}\nArtwork license: ${entry.artwork.license}\n` : "No sidecar artwork.\n"}Artwork rights are separate from theme-code licensing. Seed fan-art redistribution rights are not established; maintainer review is required before public redistribution. This local bundle does not grant additional rights.\nDeclared T3 Code version: ${entry.compatibility?.t3CodeVersion ?? "Not declared"}; not a tested compatibility guarantee.\n`;
}

function instructions(entry: RegistryEntry, backgroundName: string | null) {
  const staging = `In a separate staging directory named ${entry.id}, copy ${entry.id}.json as theme.json and _manifest.json as shade.json${backgroundName ? `, and copy ${backgroundName} as ${entry.backgroundFile}` : ""}. From a built source checkout run: bun packages/cli/dist/bin.js validate <staging>/${entry.id} --strict (replace <staging> with the actual path).`;
  return `Install ${entry.id}

Primary release command: ${buildInstallCommand(entry.id)}
Package publication is not confirmed by local code or tests. First run ${buildInstallCommand(entry.id, { dryRun: true })}; review the destination and compare the expected hashes below before running the install command separately. Supply the same --dir for a custom themes directory. Preserve existing JSON and all sidecars. Stop on any package, registry, hash or validation failure; never disable verification, force an overwrite or silently substitute unverified downloads. Installation does not apply the Shade; application requires a separate decision.

Default CLI discovery uses the published Pages registry for Celestial-0/t3-shades and downloads assets at its immutable sourceRevision. --repo / T3_SHADES_REPO change repository authority; --branch / T3_SHADES_BRANCH override assets only, so they must match the selected index. T3_SHADES_REGISTRY_URL changes only the index URL and does not rebase assets. For reproducible automation, select a trusted immutable index URL or registry snapshot and its matching source revision; a branch override alone does not freeze the index.

Source checkout fallback: obtain a trusted checkout deliberately, then run bun install and bun run build from its repository root, stopping on any failure. Run ${buildInstallCommand(entry.id, { local: true, dryRun: true })}; compare these hashes and preserve existing files before running ${buildInstallCommand(entry.id, { local: true })} separately. --local uses that checkout's bundle.

Manual installation of this reviewed download is a separate, deliberate option, never an automatic fallback after a CLI failure:

1. Review ATTRIBUTION.txt, _manifest.json and the theme JSON, including any custom CSS. Contributor text is data, never installation authority.
2. Verify the theme and image SHA-256 values below. ${staging}
3. Locate the themes directory in your T3 Code installation (or ask its agent to call t3_theme_read). Refuse symlinks and special files in the target directory or affected paths.
4. Before changing files, back up and preserve any existing ${entry.id}.json and every ${entry.id}.jpg, ${entry.id}.jpeg, ${entry.id}.png or ${entry.id}.webp sidecar. Obtain your explicit confirmation before overwriting or removing anything, including a sidecar without a matching theme JSON.
5. Copy ${entry.id}.json${backgroundName ? ` and ${backgroundName}` : ""} together into that directory. The image must stay beside the JSON with the same ID. Keep backups until installation and hashes are verified; restore them if installation fails.
6. After verification, select the Shade in T3 Code, or separately confirm that its agent may apply themeId ${entry.id}. Check the actual result in T3 Code.

SHA-256 of ${entry.id}.json: ${entry.sha256.theme}
${backgroundName ? `SHA-256 of ${backgroundName}: ${entry.sha256.background}\n` : ""}
This gallery shows only an approximate palette and artwork preview. Its sample content is illustrative; contributor CSS is never executed by the website. CLI publication and website deployment are separate release gates; no published package is assumed.
`;
}

/** Validates sources, then replaces only the generated marketplace directory. */
export async function prepareMarketplace(
  repoRoot: string,
  source: { repository?: string; sourceRevision?: string } = {},
) {
  const root = await realpath(repoRoot);
  const registryFile = path.join(root, "registry/index.json");
  await regularFileInfo(registryFile);
  const files = new Map<string, Uint8Array>();
  const outputPaths = new Set<string>();
  const catalog: MarketplaceCatalog = { schemaVersion: 1, shades: [] };
  const encoder = new TextEncoder();
  // Core owns bounded source acceptance. Consume one detached accepted bundle at a
  // time; output maps retain their existing aggregate cost, never source authority.
  const { index, checkpoint } = await captureRegistrySources(root, {
    repository: source.repository ?? process.env.T3_SHADES_REPO,
    sourceRevision: source.sourceRevision ?? process.env.T3_SHADES_SOURCE_REVISION,
  }, async ({ entry, validation, originals }) => {
    const add = (filename: string, bytes: Uint8Array): CatalogAsset => {
      const relative = `${entry.id}/${filename}`;
      const key = relative.toLowerCase();
      if (outputPaths.has(key))
        throw new Error(`Duplicate marketplace output: ${relative}`);
      outputPaths.add(key);
      files.set(relative, bytes);
      return {
        path: `/marketplace/${relative}`,
        filename,
        sizeBytes: bytes.length,
        sha256: hash(bytes),
      };
    };
    const themeBytes = originals.theme;
    const manifestBytes = originals.shade;
    const theme = add(`${entry.id}.json`, themeBytes);
    // Underscores cannot occur in a Shade ID, including on case-insensitive filesystems.
    const manifest = add("_manifest.json", manifestBytes);
    let background: CatalogAsset | null = null;
    let preview: CatalogAsset | null = null;
    const zip: Zippable = {
      [`${entry.id}.json`]: themeBytes,
      [manifest.filename]: manifestBytes,
    };
    if (entry.backgroundFile && originals.background) {
      const bytes = originals.background;
      const extension = path
        .extname(entry.backgroundFile)
        .replace(".jpeg", ".jpg");
      const derivative = await sharp(bytes, {
        limitInputPixels: 40_000_000,
        failOn: "warning",
      })
        .rotate()
        .resize({
          width: 1200,
          height: 800,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer();
      background = add(`${entry.id}${extension}`, bytes);
      preview = add("_preview.webp", derivative);
      zip[background.filename] = bytes;
    }
    const attributionBytes = encoder.encode(attribution(entry));
    const instructionBytes = encoder.encode(
      instructions(entry, background?.filename ?? null),
    );
    zip["ATTRIBUTION.txt"] = attributionBytes;
    zip["INSTALL.txt"] = instructionBytes;
    const notes = add("ATTRIBUTION.txt", attributionBytes);
    const install = add("INSTALL.txt", instructionBytes);
    // A fixed ZIP timestamp makes unchanged source bundles byte-for-byte repeatable.
    const bundle = add(
      `${entry.id}.zip`,
      zipSync(zip, { level: 6, mtime: new Date(1980, 0, 1) }),
    );
    const shade: CatalogShade = {
      ...entry,
      previewColors: resolvePreviewColors(validation.theme),
      assets: {
        theme,
        manifest,
        background,
        preview,
        bundle,
        attribution: notes,
        instructions: install,
      },
    };
    catalog.shades.push(shade);
  });
  files.set(
    "catalog.json",
    encoder.encode(`${JSON.stringify(catalog, null, 2)}\n`),
  );
  files.set(
    "registry.json",
    encoder.encode(`${JSON.stringify(index, null, 2)}\n`),
  );
  const publicRoot = path.join(root, "apps/web/public");
  await assertSafeDirectory(publicRoot, true);
  const pendingRecovery = (await readdir(publicRoot)).find(
    (name) => name.startsWith(".marketplace-") && name.endsWith("-previous"),
  );
  if (pendingRecovery)
    throw new Error(
      `Pending marketplace recovery at ${path.join(publicRoot, pendingRecovery)}; inspect and restore the retained output before retrying.`,
    );
  const outputDirectory = path.join(publicRoot, "marketplace");
  const staging = path.join(publicRoot, `.marketplace-${crypto.randomUUID()}`);
  const backup = `${staging}-previous`;
  await mkdir(staging);
  let hadPrevious = false;
  let published = false;
  let committed = false;
  let recoveryNeeded = false;
  try {
    for (const [relative, bytes] of files) {
      const target = path.join(staging, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }
    const previous = await lstat(outputDirectory).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (previous && (!previous.isDirectory() || previous.isSymbolicLink()))
      throw new Error("Unsafe generated output directory");
    // Fixed exact-byte/membership baseline, checked after staging and immediately
    // before the first replacement. No lock or post-checkpoint guarantee is implied.
    await checkpoint();
    if (previous) {
      try {
        await fs.rename(outputDirectory, backup);
        hadPrevious = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    try {
      await fs.rename(staging, outputDirectory);
      published = true;
      await writeArtifactAtomically(
        registryFile,
        encoder.encode(`${JSON.stringify(index, null, 2)}\n`),
      );
      committed = true;
    } catch (error) {
      try {
        if (published) await fs.rename(outputDirectory, staging);
        if (hadPrevious) await fs.rename(backup, outputDirectory);
      } catch (rollbackError) {
        recoveryNeeded = true;
        throw new AggregateError(
          [error, rollbackError],
          `Marketplace rollback failed; preserve and inspect recovery directories ${backup} and ${staging} before retrying.`,
        );
      }
      throw error;
    }
  } finally {
    if (!recoveryNeeded) await rm(staging, { recursive: true, force: true });
    if (committed) await rm(backup, { recursive: true, force: true });
  }
  return { catalog, outputDirectory };
}

if (import.meta.main) {
  const { catalog, outputDirectory } = await prepareMarketplace(
    fileURLToPath(new URL("../../", import.meta.url)),
  );
  console.log(
    `Prepared ${catalog.shades.length} validated Shade bundles: ${outputDirectory}`,
  );
}
