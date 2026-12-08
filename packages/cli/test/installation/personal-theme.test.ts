import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { installShade } from "../../src/index.js";
import { VALID_JPG_BYTES } from "../support/image-fixture.js";
import { sourceFixture } from "../support/installation-fixture.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");

test("invalid personal inputs and destination conflicts preserve existing files", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-personal-invalid-"));
  try {
    const source = path.join(root, "source"), dir = path.join(root, "themes");
    await mkdir(source); await mkdir(dir);
    const themePath = path.join(source, "moon-garden.json"), installedPath = path.join(dir, "moon-garden.json");
    const validTheme = { version: 1, name: "Moon Garden", appearance: "dark", colors: { canvas: "black", text: "white" } };
    const fetcher = async () => { throw new Error("Personal-theme installation must stay offline."); };
    const run = (force = false) => installShade("moon-garden", { from: source, dir, force, fetcher });
    await writeFile(installedPath, "irreplaceable theme");
    await writeFile(themePath, JSON.stringify({ ...validTheme, css: "body { background: url(https://example.com/image.png); }" }));
    await assert.rejects(() => run(true), /validation/);
    await writeFile(themePath, JSON.stringify(validTheme));
    await writeFile(path.join(source, "moon-garden.png"), "not an image");
    await assert.rejects(() => run(true), /image|raster/i);
    await writeFile(path.join(source, "moon-garden.png"), png);
    await writeFile(path.join(source, "moon-garden.webp"), png);
    await assert.rejects(() => run(true), /multiple source sidecars/i);
    assert.equal(await readFile(installedPath, "utf8"), "irreplaceable theme");
    await rm(path.join(source, "moon-garden.webp"));
    await assert.rejects(() => run(), /local differences/);
    assert.equal(await readFile(installedPath, "utf8"), "irreplaceable theme");
    await rm(installedPath);
    await writeFile(path.join(dir, "moon-garden.jpg"), "my old wallpaper");
    await assert.rejects(() => run(), /local differences/);
    assert.equal(await readFile(path.join(dir, "moon-garden.jpg"), "utf8"), "my old wallpaper");
    assert.equal(existsSync(installedPath), false);
    assert.equal((await run(true)).status, "updated");
    assert.deepEqual(await readFile(installedPath), await readFile(themePath));
    assert.deepEqual(await readFile(path.join(dir, "moon-garden.png")), png);
    assert.equal(existsSync(path.join(dir, "moon-garden.jpg")), false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("personal JPEG installation preserves source JSON and warnings before replacing stale artwork", async () => {
  const f = await sourceFixture();
  try {
    const dir = path.join(f.root, "installed");
    const theme = Buffer.from('\n { "version": 1, "name": "  Frost  ", "appearance": "dark", "colors": { "canvas": "black", "text": "white" }, "personalNote": "keep this field" }\n');
    await writeFile(path.join(f.dir, "frost.json"), theme);
    await writeFile(path.join(f.dir, "frost.jpeg"), VALID_JPG_BYTES);
    await writeFile(path.join(f.dir, "background.png"), "unrelated source neighbor");
    const opts = { from: f.dir, dir };
    const installed = await installShade("frost", opts);
    assert.equal(installed.name, "Frost");
    assert.equal(installed.backgroundPath, path.join(dir, "frost.jpg"));
    assert.deepEqual(installed.warnings?.map((issue) => issue.code), ["MISSING_CSS_FOR_BACKGROUND"]);
    assert.deepEqual(await readFile(installed.themePath), theme);
    assert.deepEqual(await readFile(installed.backgroundPath!), VALID_JPG_BYTES);
    assert.equal(existsSync(path.join(dir, "frost.jpeg")), false);
    const preview = await installShade("frost", { ...opts, dryRun: true });
    assert.equal(preview.status, "dry-run");
    assert.deepEqual(preview.warnings, installed.warnings);
    const unchanged = await installShade("frost", opts);
    assert.equal(unchanged.status, "up-to-date");
    assert.deepEqual(unchanged.warnings, installed.warnings);
    await rm(path.join(f.dir, "frost.jpeg"));
    const paletteOnly = await installShade("frost", { ...opts, force: true });
    assert.equal(paletteOnly.status, "updated");
    assert.equal(paletteOnly.backgroundPath, null);
    assert.deepEqual(paletteOnly.warnings, []);
    assert.equal(existsSync(path.join(dir, "frost.jpg")), false);
    assert.deepEqual(await readFile(paletteOnly.themePath), theme);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
