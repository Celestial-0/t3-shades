import assert from "node:assert/strict";
import { existsSync, type PathLike } from "node:fs";
import fs, { readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test, { mock } from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { packShade } from "../../src/index.js";
import { sourceFixture } from "../support/installation-fixture.js";
import { VALID_JPG_BYTES } from "../support/image-fixture.js";

test("pack requires artwork declarations, renames both files and removes stale sidecars on forced repack", async () => {
  const f = await sourceFixture();
  try {
    await writeFile(path.join(f.dir, "frost.json"), await readFile(path.join(f.shadeDir, "theme.json")));
    await writeFile(path.join(f.dir, "frost.jpeg"), VALID_JPG_BYTES);
    const outRoot = path.join(f.root, "packed");
    const opts = { dir: f.dir, outRoot, author: "Celestial-0", name: "New Frost" };
    await assert.rejects(() => packShade("frost", opts), /artwork/i);
    assert.equal(existsSync(path.join(outRoot, "shades", "frost")), false);
    const bin = fileURLToPath(new URL("../../src/bin.ts", import.meta.url));
    const child = spawnSync(process.execPath, [bin, "pack", "frost", "--dir", f.dir, "--out", outRoot, "--author", opts.author, "--name", opts.name, "--artwork-license", "CC0 (test declaration)", "--artwork-source", "Test fixture", "--json"], { encoding: "utf8" });
    assert.equal(child.status, 0, child.stderr);
    const packed = JSON.parse(child.stdout);
    assert.equal(packed.validation.valid, true);
    const manifest = JSON.parse(await readFile(path.join(packed.outDir, "shade.json"), "utf8"));
    assert.deepEqual(manifest.artwork, { file: "background.jpg", license: "CC0 (test declaration)", source: "Test fixture" });
    assert.deepEqual(await readFile(path.join(packed.outDir, "background.jpg")), VALID_JPG_BYTES);
    assert.equal(packed.validation.theme?.name, "New Frost");
    assert.equal(packed.validation.manifest?.name, "New Frost");
    assert.equal(packed.validation.manifest?.compatibility, undefined);
    await rm(path.join(f.dir, "frost.jpeg"));
    const repacked = await packShade("frost", { ...opts, force: true });
    assert.equal(existsSync(path.join(repacked.outDir, "background.jpg")), false);
    await writeFile(path.join(repacked.outDir, "my-notes.txt"), "preserve me");
    await assert.rejects(() => packShade("frost", { ...opts, force: true }), /unexpected|unknown/i);
    assert.equal(await readFile(path.join(repacked.outDir, "my-notes.txt"), "utf8"), "preserve me");
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("identical forced packing still publishes and rolls back the selected files on failure", async () => {
  const f = await sourceFixture();
  const originalLink = fs.link;
  try {
    await writeFile(path.join(f.dir, "frost.json"), await readFile(path.join(f.shadeDir, "theme.json")));
    const opts = { dir: f.dir, outRoot: path.join(f.root, "packed"), author: "Celestial-0" };
    const packed = await packShade("frost", opts);
    const themeBytes = await readFile(path.join(packed.outDir, "theme.json"));
    const manifestBytes = await readFile(path.join(packed.outDir, "shade.json"));
    mock.method(fs, "link", async (source: PathLike, destination: PathLike) => {
      if (String(source).endsWith(".new") && String(destination).endsWith("shade.json")) throw new Error("Injected repack publication failure");
      return originalLink(source, destination);
    });
    await assert.rejects(() => packShade("frost", { ...opts, force: true }), /publication failure/i);
    mock.restoreAll();
    assert.deepEqual(await readFile(path.join(packed.outDir, "theme.json")), themeBytes);
    assert.deepEqual(await readFile(path.join(packed.outDir, "shade.json")), manifestBytes);
    assert.deepEqual((await readdir(packed.outDir)).sort(), ["shade.json", "theme.json"]);
  } finally { mock.restoreAll(); await rm(f.root, { recursive: true, force: true }); }
});
