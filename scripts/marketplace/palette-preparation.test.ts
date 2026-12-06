import { expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ThemeFileV1 } from "../../packages/core/src/types";
import { prepareMarketplace } from "./prepare-marketplace";

async function addShade(root: string, id: string, theme: ThemeFileV1) {
  const directory = path.join(root, "shades", id);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "theme.json"), `${JSON.stringify(theme, null, 2)}\n`);
  await writeFile(path.join(directory, "shade.json"), JSON.stringify({
    schemaVersion: 1, id, name: theme.name, tagline: "A palette contract fixture",
    author: { github: "example" }, tags: [theme.appearance], license: "MIT", createdAt: "2026-12-03"
  }));
}

test("preparation publishes sparse preview roles and variant fallbacks", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-palette-"));
  try {
    await addShade(root, "sparse-light", {
      version: 1, name: "Sparse light", appearance: "light", colors: { accent: "#336699", toolbar: "oklch(0.9 0.02 250)", sidebarMutedForeground: "oklch(0.5 0.02 250)" },
      variants: { dark: { canvas: "oklch(0.3 0.02 20 / 0.333)", accent: "color(display-p3 1 0 0 / 37%)", toolbar: "oklch(0.2 0.02 250)", surfaceRaised: "oklch(0.25 0.02 250)", surfaceOverlay: "oklch(0.28 0.02 250)" } }
    });
    await addShade(root, "sparse-dark", {
      version: 1, name: "Sparse dark", appearance: "dark", colors: { text: "white", accent: "hsl(0 1e100% 1e100%)" }
    });
    const { catalog } = await prepareMarketplace(root);
    const sparseLight = catalog.shades.find((shade) => shade.id === "sparse-light")!;
    expect(sparseLight.previewColors.base.toolbar).toBe("oklch(0.9 0.02 250)");
    expect(sparseLight.previewColors.dark?.toolbar).toBe("oklch(0.2 0.02 250)");
    expect(sparseLight.previewColors.dark?.surfaceRaised).toBe("oklch(0.25 0.02 250)");
    expect(sparseLight.previewColors.dark?.surfaceOverlay).toBe("oklch(0.28 0.02 250)");
    expect(sparseLight.previewColors.dark?.sidebarMutedForeground).toBe("oklch(0.5 0.02 250)");
    expect(sparseLight.previewColors.base.surfaceRaised).toBe(sparseLight.swatches.base.surface);
    expect(sparseLight.previewColors.base.surfaceOverlay).toBe(sparseLight.swatches.base.surface);
    expect(sparseLight.previewColors.base.toolbarForeground).toBe(sparseLight.swatches.base.text);
    const sparseDark = catalog.shades.find((shade) => shade.id === "sparse-dark")!;
    expect(sparseDark.previewColors.base.toolbar).toBe(sparseDark.swatches.base.canvas);
    expect(sparseDark.previewColors.light).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
