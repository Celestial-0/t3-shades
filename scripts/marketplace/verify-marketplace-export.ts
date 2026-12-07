import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { captureRegistrySources } from "../../packages/core/src/sources/registry";
import { parseRegistryIndex } from "../../packages/core/src/registry/registry-schema";
import { unzipSync } from "fflate";
import type { MarketplaceCatalog } from "../../apps/web/lib/core/catalog/catalog-types";
import { assetPath } from "../../apps/web/lib/core/catalog/asset-path";
import { SHADE_ID_REGEX } from "../../packages/core/src/constants";
import {
  isReservedShadeId,
  validateShadeManifest,
} from "../../packages/core/src/validation/validate";

export async function verifyMarketplaceExport(
  root: string,
  basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "",
  source: { repository?: string; sourceRevision?: string } = {},
) {
  const out = path.join(root, "apps/web/out");
  const prepared = await readFile(
    path.join(root, "apps/web/public/marketplace/catalog.json"),
  );
  const exported = await readFile(path.join(out, "marketplace/catalog.json"));
  if (!prepared.equals(exported))
    throw new Error("Export contains a stale catalog");
  const catalog = JSON.parse(exported.toString("utf8")) as MarketplaceCatalog;
  if (
    !catalog ||
    catalog.schemaVersion !== 1 ||
    !Array.isArray(catalog.shades) ||
    catalog.shades.some(
      (shade) =>
        !shade ||
        typeof shade.id !== "string" ||
        !SHADE_ID_REGEX.test(shade.id) ||
        isReservedShadeId(shade.id),
    )
  )
    throw new Error("Invalid marketplace catalog schema or Shade ID");
  const ids = new Set<string>();
  const duplicates = new Set<string>();
  for (const shade of catalog.shades) {
    if (ids.has(shade.id)) duplicates.add(shade.id);
    ids.add(shade.id);
  }
  const shades = new Map(catalog.shades.map((shade) => [shade.id, shade]));
  const pages: string[] = [];
  let gallery: string | undefined;
  const readGallery = async () => {
    if (gallery !== undefined) return gallery;
    const html = await readFile(path.join(out, "index.html"), "utf8");
    if (
      !html.includes("Find your next Shade.") ||
      !html.includes('id="shade-search"')
    )
      throw new Error("Missing prerendered gallery");
    if (html.includes("srcDoc=") || html.includes("messages-timeline-scroll"))
      throw new Error("Contributed CSS/HTML reached the gallery");
    pages.push(html);
    gallery = html;
    return html;
  };
  let verifiedAssets = 0;
  // This operation owns fresh source evidence, independent of preparation and its artifacts.
  // Compare originals while each checked bundle is owned; do not retain all sidecar bytes.
  const { index: expectedRegistry, checkpoint } = await captureRegistrySources(root, {
    repository: source.repository ?? process.env.T3_SHADES_REPO,
    sourceRevision: source.sourceRevision ?? process.env.T3_SHADES_SOURCE_REVISION,
  }, async ({ validation: source, originals }) => {
    const shade = shades.get(source.id);
    // The complete source inventory below diagnoses omissions, aliases and duplicates.
    if (!shade || duplicates.size) return;
    const html = await readGallery();
    const expectedFiles = {
      shade: `shades/${source.id}/shade.json`,
      theme: `shades/${source.id}/theme.json`,
      background: source.backgroundFile
        ? `shades/${source.id}/${source.backgroundFile}`
        : null,
    };
    for (const kind of ["shade", "theme", "background"] as const) {
      if (shade.files?.[kind] !== expectedFiles[kind])
        throw new Error(`Noncanonical source path: ${shade.id}.files.${kind}`);
    }
    if (Boolean(shade.assets.background) !== Boolean(source.backgroundFile))
      throw new Error(
        `Exported sidecar presence differs from source: ${shade.id}`,
      );
    const detail = `${basePath}/shades/${shade.id}/`;
    if (!html.includes(`href="${detail}"`))
      throw new Error(`Missing base-path-aware detail link: ${detail}`);
    const detailHtml = await readFile(
      path.join(out, "shades", shade.id, "index.html"),
      "utf8",
    );
    pages.push(detailHtml);
    for (const [kind, asset] of Object.entries(shade.assets)) {
      if (
        asset &&
        kind !== "preview" &&
        (!detailHtml.includes(`href="${assetPath(asset.path, basePath)}"`) ||
          !detailHtml.includes(asset.sha256))
      )
        throw new Error(
          `Missing detail download or SHA-256: ${shade.id}/${asset.filename}`,
        );
    }
    for (const asset of Object.values(shade.assets)) {
      if (!asset) continue;
      assetPath(asset.path, basePath);
      const bytes = await readFile(path.join(out, asset.path.slice(1)));
      if (
        bytes.length !== asset.sizeBytes ||
        createHash("sha256").update(bytes).digest("hex") !== asset.sha256
      )
        throw new Error(`Bad exported bytes: ${asset.path}`);
      verifiedAssets++;
    }
    if (
      !detailHtml.includes(`href="${assetPath(shade.assets.bundle.path, basePath)}"`)
    )
      throw new Error("Missing bundle download");
    if (
      shade.assets.preview &&
      !html.includes(assetPath(shade.assets.preview.path, basePath))
    )
      throw new Error("Missing local raster preview");
    const zip = unzipSync(
      await readFile(path.join(out, shade.assets.bundle.path.slice(1))),
    );
    if (
      !zip[shade.assets.theme.filename] ||
      !zip[shade.assets.manifest.filename] ||
      !zip["ATTRIBUTION.txt"] ||
      !zip["INSTALL.txt"] ||
      (shade.assets.background && !zip[shade.assets.background.filename])
    )
      throw new Error("Incomplete exported bundle");
    for (const [kind, asset] of Object.entries(shade.assets)) {
      if (!asset || kind === "bundle" || kind === "preview") continue;
      const individual = await readFile(path.join(out, asset.path.slice(1)));
      if (
        !zip[asset.filename] ||
        !Buffer.from(zip[asset.filename]).equals(individual)
      )
        throw new Error(
          `Bundle member differs from individual download: ${asset.filename}`,
        );
    }
    if (!Buffer.from(zip[shade.assets.manifest.filename]).equals(originals.shade))
      throw new Error(
        `Exported manifest differs from source: ${shade.id} (${expectedFiles.shade})`,
      );
    const metadata = validateShadeManifest(
      { ...shade, schemaVersion: 1 }, source.id,
    );
    if (!metadata.manifest || !isDeepStrictEqual(metadata.manifest, source.manifest))
      throw new Error(
        `Catalog metadata differs from source: ${source.id} (${expectedFiles.shade})`,
      );
    if (!Buffer.from(zip[shade.assets.theme.filename]).equals(originals.theme))
      throw new Error("Exported theme differs from source");
    if (shade.assets.background && originals.background) {
      if (!Buffer.from(zip[shade.assets.background.filename]).equals(originals.background))
        throw new Error("Exported sidecar differs from source");
    }
  });
  // The current independently captured tree supplies membership, including empty collections.
  const sources = new Set(expectedRegistry.shades.map((shade) => shade.id));
  const missing = [...sources].filter((id) => !ids.has(id)).sort();
  const unexpected = [...ids].filter((id) => !sources.has(id)).sort();
  if (missing.length || unexpected.length || duplicates.size)
    throw new Error(
      `Catalog/source mismatch: missing=[${missing}], unexpected=[${unexpected}], duplicates=[${[...duplicates].sort()}]`,
    );
  await readGallery();
  const guide = await readFile(path.join(out, "contribute/index.html"), "utf8");
  if (!guide.includes(`href="${basePath}/"`))
    throw new Error("Contributor guide must link back to the gallery");
  const notFound = await readFile(path.join(out, "404.html"), "utf8");
  if (!notFound.includes(`href="${basePath}/"`))
    throw new Error("Static 404 must offer gallery recovery");
  pages.push(guide, notFound);
  for (const route of ["install", "about"]) {
    pages.push(await readFile(path.join(out, route, "index.html"), "utf8"));
  }
  const links = new Set(
    pages.flatMap((page) =>
      [...page.matchAll(/\bhref="([^"\s]+)"/g)].map((match) => match[1]),
    ),
  );
  for (const href of links) {
    if (!href.startsWith("/") || href.startsWith("//")) continue;
    const pathname = decodeURIComponent(
      new URL(href, "https://marketplace.invalid").pathname,
    );
    if (!pathname.startsWith(`${basePath}/`))
      throw new Error(`Local link omits hosting prefix: ${href}`);
    const relative = pathname.slice(basePath.length + 1);
    if (relative.includes("\\") || relative.split("/").includes(".."))
      throw new Error(`Unsafe local link: ${href}`);
    const file = path.join(
      out,
      relative,
      pathname.endsWith("/") ? "index.html" : "",
    );
    try {
      await readFile(file);
    } catch {
      throw new Error(`Broken local export link: ${href}`);
    }
  }
  const registryBytes = await readFile(path.join(out, "marketplace/registry.json"));
  const preparedRegistry = await readFile(path.join(root, "apps/web/public/marketplace/registry.json"));
  if (!registryBytes.equals(preparedRegistry)) throw new Error("Export contains a stale published registry");
  const publishedRegistry = parseRegistryIndex(JSON.parse(registryBytes.toString("utf8")));
  if (!isDeepStrictEqual(publishedRegistry, expectedRegistry)) throw new Error("Published registry differs from the verified source revision");
  // Fixed-baseline observation only: no lock, atomic snapshot, exhaustive restored-edit
  // detection or post-checkpoint guarantee. Publishing still owns revision authority.
  await checkpoint();
  return {
    shades: catalog.shades.length,
    verifiedAssets,
    basePath: basePath || "/",
  };
}

if (import.meta.main)
  console.log(
    await verifyMarketplaceExport(
      fileURLToPath(new URL("../../", import.meta.url)),
    ),
  );
