import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { VALID_PNG_BYTES } from "./image-fixture.js";

const { mock } = createRequire(import.meta.url)("bun:test");

const root = await mkdtemp(path.join(tmpdir(), "t3-source-coherence-"));
const directory = path.join(root, "shades/minimal");
const scenario = process.argv[2] ?? "theme";
const hasImage = scenario !== "theme";
const themeA = Buffer.from(JSON.stringify({ version: 1, name: "Minimal", appearance: "dark", colors: { accent: "oklch(0.5 0.1 250)" } }));
const themeB = Buffer.from(JSON.stringify({ version: 1, name: "Minimal", appearance: "light", colors: { accent: "#ff6600", canvas: "#ffffff" } }));
const imageB = scenario === "image" ? await sharp({ create: { width: 8, height: 9, channels: 3, background: "#ff6600" } }).png({ compressionLevel: 0 }).toBuffer() : null;
const corruptImage = Buffer.from(VALID_PNG_BYTES);
corruptImage.fill(0, 40, 55);
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const files = await import("../../src/files.js");
const readOriginal = files.readBoundedFile;
let injected = false;
mock.module(fileURLToPath(new URL("../../src/files.ts", import.meta.url)), () => ({
  ...files,
  readBoundedFile: async (file: string, limit: number, containedRoot?: string) => {
    const target = path.join(directory, hasImage ? "background.png" : "theme.json");
    if (!injected && file === target && scenario === "image") {
      // Replacement between the size preflight and the accepted bounded read.
      injected = true;
      await writeFile(file, imageB!);
    }
    const bytes = await readOriginal(file, limit, containedRoot);
    if (!injected && file === target) {
      injected = true;
      await writeFile(file, hasImage ? corruptImage : themeB);
    }
    return bytes;
  }
}));

try {
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "shade.json"), JSON.stringify({
    schemaVersion: 1, id: "minimal", name: "Minimal", tagline: "Temporary palette",
    author: { github: "example" }, tags: ["dark"], license: "MIT", createdAt: "2026-12-07",
    ...(hasImage ? { artwork: { file: "background.png", source: "Original temporary test pixels", license: "CC0" } } : {})
  }));
  await writeFile(path.join(directory, "theme.json"), themeA);
  if (hasImage) await writeFile(path.join(directory, "background.png"), VALID_PNG_BYTES);
  const { buildRegistryIndex, validateBackgroundImage } = await import("../../src/index.js");
  const { index, validation } = await buildRegistryIndex(root);
  assert.equal(injected, true);
  assert.equal(validation.valid, true);
  const entry = index.shades[0];
  // A's capabilities and palette must never be paired with B's hash.
  assert.equal(entry.appearance, "dark");
  assert.equal(entry.colorRoleCount, 1);
  assert.equal(entry.sha256.theme, hash(themeA));
  assert.equal(entry.swatches.base.accent, "oklch(0.5 0.1 250)");
  if (hasImage) {
    const accepted = scenario === "image" ? imageB! : VALID_PNG_BYTES;
    assert.equal(entry.backgroundSizeBytes, accepted.length);
    assert.equal(validation.results[0].backgroundSizeBytes, accepted.length);
    assert.equal(entry.sha256.background, hash(accepted));
    if (scenario === "corrupt-image") await assert.rejects(() => validateBackgroundImage(corruptImage, "background.png"));
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
