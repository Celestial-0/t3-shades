import { expect, test } from "bun:test";
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { buildRegistryIndex } from "../../packages/core/src/registry/registry";
import type { ThemeFileV1 } from "../../packages/core/src/types";
import { prepareMarketplace } from "./prepare-marketplace";

const sourceRoot = fileURLToPath(new URL("../../", import.meta.url));

async function addShade(root: string, id: string, theme: ThemeFileV1) {
  const directory = path.join(root, "shades", id);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "theme.json"), `${JSON.stringify(theme, null, 2)}\n`);
  await writeFile(path.join(directory, "shade.json"), JSON.stringify({
    schemaVersion: 1, id, name: theme.name, tagline: "A palette contract fixture",
    author: { github: "example" }, tags: [theme.appearance], license: "MIT", createdAt: "2026-12-03"
  }));
}

test("preparation shares canonical Registry swatches and preserves every source/ZIP byte deterministically", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-palette-"));
  try {
    await cp(path.join(sourceRoot, "shades"), path.join(root, "shades"), { recursive: true });
    await addShade(root, "sparse-light", {
      version: 1, name: "Sparse light", appearance: "light", colors: { accent: "#336699" },
      variants: { dark: { canvas: "oklch(0.3 0.02 20 / 0.333)", accent: "color(display-p3 1 0 0 / 37%)" } }
    });
    await addShade(root, "sparse-dark", {
      version: 1, name: "Sparse dark", appearance: "dark", colors: { text: "white", accent: "hsl(0 1e100% 1e100%)" }
    });
    const originals = new Map<string, Buffer<ArrayBuffer>>();
    for (const id of await readdir(path.join(root, "shades"))) {
      for (const filename of await readdir(path.join(root, "shades", id))) {
        originals.set(`${id}/${filename}`, await readFile(path.join(root, "shades", id, filename)));
      }
    }
    const { index } = await buildRegistryIndex(root);
    const { catalog, outputDirectory } = await prepareMarketplace(root);
    for (const entry of index.shades) {
      const shade = catalog.shades.find((candidate) => candidate.id === entry.id)!;
      expect(JSON.stringify(shade.swatches)).toBe(JSON.stringify(entry.swatches));
      const archive = unzipSync(await readFile(path.join(outputDirectory, entry.id, shade.assets.bundle.filename)));
      for (const [relative, original] of originals) {
        if (!relative.startsWith(`${entry.id}/`)) continue;
        const filename = relative.slice(entry.id.length + 1);
        const downloaded = filename === "theme.json" ? shade.assets.theme.filename : filename === "shade.json" ? shade.assets.manifest.filename : shade.assets.background!.filename;
        expect(await readFile(path.join(root, "shades", relative))).toEqual(original);
        expect(await readFile(path.join(outputDirectory, entry.id, downloaded))).toEqual(original);
        expect(Buffer.from(archive[downloaded])).toEqual(original);
      }
    }
    const sparseLight = catalog.shades.find((shade) => shade.id === "sparse-light")!;
    expect(sparseLight.swatches.base.canvas).toBe("oklch(1 0 0)");
    expect(sparseLight.swatches.dark?.accent).toBe("oklch(0.648574 0.299485 28.958133 / 0.37)");
    expect(sparseLight.swatches.dark?.messageAction).toBe(sparseLight.swatches.dark?.accent);
    expect(sparseLight.supportsLightVariant).toBe(true);
    expect(sparseLight.supportsDarkVariant).toBe(true);
    const sparseDark = catalog.shades.find((shade) => shade.id === "sparse-dark")!;
    expect(sparseDark.swatches.base.accent).toBe("oklch(0.905399 0.15455 194.76896)");
    expect(sparseDark.supportsLightVariant).toBe(false);
    expect(sparseDark.swatches.light).toBeUndefined();
    expect(sparseDark.supportsDarkVariant).toBe(true);
    const firstCatalog = await readFile(path.join(outputDirectory, "catalog.json"));
    const firstRegistry = await readFile(path.join(root, "registry/index.json"));
    const firstBundles = await Promise.all(catalog.shades.map((shade) => readFile(path.join(outputDirectory, shade.id, shade.assets.bundle.filename))));
    await prepareMarketplace(root);
    expect(await readFile(path.join(outputDirectory, "catalog.json"))).toEqual(firstCatalog);
    expect(await readFile(path.join(root, "registry/index.json"))).toEqual(firstRegistry);
    expect(await Promise.all(catalog.shades.map((shade) => readFile(path.join(outputDirectory, shade.id, shade.assets.bundle.filename))))).toEqual(firstBundles);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
