import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { packShade } from "../../src/index.js";
import { installationFixture, VALID_JPG_BYTES } from "../support/installation-fixture.js";

test("pack requires artwork declarations, renames both files and removes stale sidecars on forced repack", async () => {
  const f = await installationFixture();
  try {
    await writeFile(path.join(f.dir, "frost.json"), await readFile(path.join(f.shadeDir, "theme.json")));
    await writeFile(path.join(f.dir, "frost.jpeg"), VALID_JPG_BYTES);
    const outRoot = path.join(f.root, "packed");
    const opts = { dir: f.dir, outRoot, author: "Celestial-0", name: "New Frost" };
    await assert.rejects(() => packShade("frost", opts), /artwork/i);
    assert.equal(existsSync(path.join(outRoot, "shades", "frost")), false);
    const packed = await packShade("frost", { ...opts, artworkLicense: "CC0 (test declaration)", artworkSource: "Test fixture" });
    assert.equal(packed.validation.valid, true);
    assert.equal(packed.validation.theme?.name, "New Frost");
    assert.equal(packed.validation.manifest?.name, "New Frost");
    assert.equal(packed.validation.manifest?.compatibility, undefined);
    await rm(path.join(f.dir, "frost.jpeg"));
    const repacked = await packShade("frost", { ...opts, force: true });
    assert.equal(repacked.validation.valid, true);
    assert.equal(existsSync(path.join(repacked.outDir, "background.jpg")), false);
    await writeFile(path.join(repacked.outDir, "my-notes.txt"), "preserve me");
    await assert.rejects(() => packShade("frost", { ...opts, force: true }), /unexpected|unknown/i);
    assert.equal(await readFile(path.join(repacked.outDir, "my-notes.txt"), "utf8"), "preserve me");
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("Bun CLI exposes artwork inputs and exits unsuccessfully for invalid pack and appearance arguments", async () => {
  const f = await installationFixture();
  try {
    await writeFile(path.join(f.dir, "frost.json"), await readFile(path.join(f.shadeDir, "theme.json")));
    await writeFile(path.join(f.dir, "frost.jpg"), VALID_JPG_BYTES);
    const bin = fileURLToPath(new URL("../../src/bin.ts", import.meta.url));
    const args = [bin, "pack", "frost", "--dir", f.dir, "--out", path.join(f.root, "cli-pack"), "--author", "Celestial-0", "--artwork-license", "CC0 (test declaration)", "--artwork-source", "Test fixture", "--json"];
    const packed = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(packed.status, 0, packed.stderr);
    assert.equal(JSON.parse(packed.stdout).validation.valid, true);
    const invalid = spawnSync(process.execPath, [...args, "--force", "--name", "x".repeat(49)], { encoding: "utf8" });
    assert.equal(invalid.status, 1, invalid.stderr);
    const appearance = spawnSync(process.execPath, [bin, "list", "--appearance", "purple"], { encoding: "utf8" });
    assert.equal(appearance.status, 1, appearance.stderr);
    assert.match(appearance.stderr, /appearance/i);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
