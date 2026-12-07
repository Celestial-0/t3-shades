import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mock, spyOn } from "bun:test";
import fs, { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import sharp from "sharp";
import { createFilesystemSnapshot } from "./filesystem-snapshot";

// Isolated process: schedule a source edit while output is still being staged.
const originalWriteFile = fs.writeFile;
const outputBytes = createFilesystemSnapshot(fs.readFile);
let edit: (() => Promise<void>) | undefined;
let capturedEdit: ((file: string, read: () => Promise<Buffer>) => Promise<Buffer>) | undefined;
let injected = false;
mock.module("node:fs/promises", () => ({
  ...fs,
  default: fs,
  writeFile: (async (...args: Parameters<typeof writeFile>) => {
    await originalWriteFile(...args);
    const file = String(args[0]);
    if (!injected && edit && path.basename(file) === "catalog.json" && path.basename(path.dirname(file)).startsWith(".marketplace-")) {
      injected = true;
      await edit();
    }
  }) as typeof writeFile,
}));
const files = await import("../../../packages/core/src/files");
const originalRead = files.readBoundedFile;
mock.module(fileURLToPath(new URL("../../../packages/core/src/files.ts", import.meta.url)), () => ({
  ...files,
  readBoundedFile: (file: string, limit: number, containedRoot?: string) => {
    const read = () => originalRead(file, limit, containedRoot);
    return capturedEdit ? capturedEdit(file, read) : read();
  },
}));
const { prepareMarketplace } = await import("../prepare-marketplace");

const root = await mkdtemp(path.join(tmpdir(), "t3-preparation-interleaving-"));
let failure: ReturnType<typeof spyOn> | undefined;
try {
  const scenario = process.argv[2] ?? "manifest-bytes";
  const directory = path.join(root, "shades/minimal");
  await mkdir(directory, { recursive: true });
  const manifest = Buffer.from(JSON.stringify({
    schemaVersion: 1, id: "minimal", name: "Minimal", tagline: "Temporary palette",
    author: { github: "example" }, tags: ["dark"], license: "MIT", createdAt: "2026-12-07",
    contributorNote: "Retain unknown source fields",
    artwork: { file: "background.png", source: "Original temporary test pixels", credit: "Fixture author", license: "CC0" },
  }));
  const manifestFile = path.join(directory, "shade.json");
  const themeFile = path.join(directory, "theme.json");
  const imageFile = path.join(directory, "background.png");
  const themeA = Buffer.from(JSON.stringify({
    version: 1, name: "Minimal", appearance: "dark",
    colors: { accent: "oklch(0.5 0.1 250)", toolbar: "oklch(0.2 0.02 250)" },
    css: ".app { background-image: var(--theme-background-image); }",
    contributorNote: "Keep source bytes",
  }));
  const themeB = Buffer.from(JSON.stringify({
    ...JSON.parse(themeA.toString()), appearance: "light",
    colors: { accent: "oklch(0.7 0.12 30)", toolbar: "oklch(0.8 0.03 30)" },
  }));
  const imageA = await sharp({ create: { width: 2, height: 3, channels: 3, background: "#336699" } }).png().toBuffer();
  const imageB = await sharp({ create: { width: 8, height: 9, channels: 3, background: "#ff6600" } }).png({ compressionLevel: 0 }).toBuffer();
  assert.notEqual(imageA.length, imageB.length);
  await writeFile(manifestFile, manifest);
  await writeFile(themeFile, themeA);
  await writeFile(imageFile, imageA);
  const previous = await prepareMarketplace(root);
  await writeFile(path.join(previous.outputDirectory, "preserve.txt"), "previous output");
  const output = await outputBytes(previous.outputDirectory);
  const registryFile = path.join(root, "registry/index.json");
  const registry = await readFile(registryFile);
  const replacement = Buffer.concat([manifest, Buffer.from("\n \n")]);
  if (scenario === "manifest-bytes") edit = () => originalWriteFile(manifestFile, replacement);
  else if (scenario === "membership") edit = () => mkdir(path.join(root, "shades/new-shade")).then(() => {});
  else if (scenario === "artwork" || scenario === "malformed") edit = () => originalWriteFile(manifestFile,
    scenario === "malformed" ? "{" : JSON.stringify({ ...JSON.parse(manifest.toString()), artwork: { ...JSON.parse(manifest.toString()).artwork, credit: "Different credit" } }));
  else if (scenario === "derivative-failure") failure = spyOn(sharp.prototype, "webp").mockImplementation(() => {
    injected = true;
    throw new Error("Injected derivative failure");
  });
  else capturedEdit = async (file, read) => {
    const target = scenario.startsWith("image") ? imageFile : themeFile;
    if (injected || file !== target) return read();
    injected = true;
    if (scenario === "read-failure") throw new Error("Injected source read failure");
    if (scenario === "image-accepted") await originalWriteFile(imageFile, imageB);
    const bytes = await read();
    if (scenario !== "image-accepted") await originalWriteFile(target, scenario === "theme-drift" ? themeB : imageB);
    return bytes;
  };
  if (scenario === "image-accepted") {
    const prepared = await prepareMarketplace(root);
    const shade = prepared.catalog.shades[0];
    const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
    const download = (name: string) => readFile(path.join(prepared.outputDirectory, "minimal", name));
    const zip = unzipSync(await download("minimal.zip"));
    const index = JSON.parse(await readFile(registryFile, "utf8"));
    const { assets, previewColors, ...entry } = shade;
    assert.deepEqual(index.shades, [entry]);
    assert.deepEqual(await download("_manifest.json"), manifest);
    assert.deepEqual(await download("minimal.json"), themeA);
    assert.deepEqual(await download("minimal.png"), imageB);
    assert.deepEqual(Buffer.from(zip["_manifest.json"]), manifest);
    assert.deepEqual(Buffer.from(zip["minimal.json"]), themeA);
    assert.deepEqual(Buffer.from(zip["minimal.png"]), imageB);
    assert.equal(shade.sha256.theme, hash(themeA));
    assert.equal(shade.sha256.background, hash(imageB));
    assert.equal(shade.backgroundSizeBytes, imageB.length);
    assert.equal(assets.background?.sizeBytes, imageB.length);
    assert.equal(assets.background?.sha256, hash(imageB));
    assert.equal(shade.appearance, "dark");
    assert.equal(shade.swatches.base.accent, "oklch(0.5 0.1 250)");
    assert.equal(previewColors.base.toolbar, "oklch(0.2 0.02 250)");
    assert.equal(shade.artwork?.credit, "Fixture author");
    const preview = await sharp(await download("_preview.webp")).metadata();
    assert.equal(preview.width, 8);
    assert.equal(preview.height, 9);
    assert.equal(JSON.stringify(prepared.catalog).includes("background-image"), false);
  } else {
    await assert.rejects(() => prepareMarketplace(root),
      scenario === "membership" ? /Source membership changed/ :
      scenario === "derivative-failure" ? /Injected derivative failure/ :
      scenario === "read-failure" ? /Injected source read failure/ : /Source bytes changed/);
    assert.deepEqual(await outputBytes(previous.outputDirectory), output);
    assert.deepEqual(await readFile(registryFile), registry);
    assert.deepEqual((await readdir(path.dirname(previous.outputDirectory))).sort(), ["marketplace"]);
  }
  assert.equal(injected, true);
  if (scenario === "manifest-bytes") {
    const retried = await prepareMarketplace(root);
    assert.deepEqual(await readFile(path.join(retried.outputDirectory, "minimal/_manifest.json")), replacement);
    const zip = unzipSync(await readFile(path.join(retried.outputDirectory, "minimal/minimal.zip")));
    assert.deepEqual(Buffer.from(zip["_manifest.json"]), replacement);
  }
  console.log("passed");
} finally {
  failure?.mockRestore();
  await rm(root, { recursive: true, force: true });
}
