import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { buildRegistryCommand, installShade, loadRegistry } from "../../src/index.js";
import { installationFixture } from "../support/installation-fixture.js";

test("palette migration installs regenerated Registry and safely rejects mismatched client policies", async () => {
  const f = await installationFixture();
  try {
    const themePath = path.join(f.shadeDir, "theme.json");
    const indexPath = path.join(f.repoRoot, "registry", "index.json");
    const themeBytes = Buffer.from(`${JSON.stringify({
      version: 1,
      name: "Frost",
      appearance: "dark",
      colors: {
        canvas: "oklch(0.25 0.03 240 / 33.3%)",
        accent: "color(display-p3 1 0 0 / 37%)"
      },
      variants: { light: { text: "oklch(0.14 0.005 285.8)" } }
    }, null, 2)}\n`);
    await writeFile(themePath, themeBytes);
    const { index } = await buildRegistryCommand({ repoRoot: f.repoRoot });
    assert.deepEqual(index.shades[0].swatches, {
      base: {
        canvas: "oklch(0.25 0.03 240 / 0.333)",
        surface: "oklch(0.21 0.006 285.885)",
        sidebar: "oklch(0.21 0.006 285.885)",
        accent: "oklch(0.648574 0.299485 28.958133 / 0.37)",
        text: "oklch(0.985 0 0)",
        messageAction: "oklch(0.648574 0.299485 28.958133 / 0.37)"
      },
      light: {
        canvas: "oklch(0.25 0.03 240 / 0.333)",
        surface: "oklch(1 0 0)",
        sidebar: "oklch(0.985 0 0)",
        accent: "oklch(0.648574 0.299485 28.958133 / 0.37)",
        text: "oklch(0.14 0.005 285.8)",
        messageAction: "oklch(0.648574 0.299485 28.958133 / 0.37)"
      }
    });
    const themeHash = createHash("sha256").update(themeBytes).digest("hex");
    assert.equal(index.shades[0].sha256.theme, themeHash);

    // The updated client and regenerated Registry agree without rewriting source literals.
    assert.equal((await installShade("frost", f.opts)).status, "installed");
    assert.deepEqual(await readFile(path.join(f.dir, "frost.json")), themeBytes);
    assert.equal((await installShade("frost", f.opts)).status, "up-to-date");

    // Frozen output of the pre-migration resolver for this exact theme. This models
    // its strict swatch policy, not every behavior of a historical CLI binary.
    const legacySwatches = {
      base: {
        canvas: "oklch(0.25 0.03 240 / 33.3%)",
        surface: "#141821",
        sidebar: "#090b10",
        accent: "color(display-p3 1 0 0 / 37%)",
        text: "#f1f5f9",
        messageAction: "color(display-p3 1 0 0 / 37%)"
      },
      light: {
        canvas: "oklch(0.25 0.03 240 / 33.3%)",
        surface: "#f1f5f9",
        sidebar: "#f8fafc",
        accent: "color(display-p3 1 0 0 / 37%)",
        text: "oklch(0.14 0.005 285.8)",
        messageAction: "color(display-p3 1 0 0 / 37%)"
      }
    };
    const legacyIndex = structuredClone(index);
    legacyIndex.shades[0].swatches = legacySwatches;
    await writeFile(indexPath, JSON.stringify(legacyIndex));
    const loadedLegacy = (await loadRegistry(f.opts)).index;
    assert.deepEqual(loadedLegacy.shades[0].swatches, legacySwatches);
    assert.equal(loadedLegacy.shades[0].sha256.theme, themeHash);

    const originalTheme = Buffer.from("locally edited theme\n");
    const originalSidecar = Buffer.from("locally owned stale sidecar\n");
    await writeFile(path.join(f.dir, "frost.json"), originalTheme);
    await writeFile(path.join(f.dir, "frost.png"), originalSidecar);
    await assert.rejects(
      () => installShade("frost", { ...f.opts, force: true }),
      /Downloaded theme metadata\/capabilities differ from registry; rebuild or refresh the registry\./
    );
    assert.deepEqual(await readFile(path.join(f.dir, "frost.json")), originalTheme);
    assert.deepEqual(await readFile(path.join(f.dir, "frost.png")), originalSidecar);
    assert.deepEqual((await readdir(f.dir)).sort(), ["frost.json", "frost.png"]);
    assert.deepEqual(await readFile(themePath), themeBytes);

    // Same strict equality used by the legacy install gate: its raw control agrees,
    // while the canonical Registry fails even though theme bytes/hashes still agree.
    const legacyPolicyAccepts = (swatches: unknown) =>
      JSON.stringify(legacySwatches) === JSON.stringify(swatches);
    assert.equal(legacyPolicyAccepts(loadedLegacy.shades[0].swatches), true);
    await writeFile(indexPath, JSON.stringify(index));
    const regenerated = (await loadRegistry(f.opts)).index;
    assert.equal(regenerated.shades[0].sha256.theme, themeHash);
    assert.equal(legacyPolicyAccepts(regenerated.shades[0].swatches), false);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
