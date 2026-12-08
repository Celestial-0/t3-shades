import assert from "node:assert/strict";
import { existsSync, type PathLike } from "node:fs";
import fs, { link, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test, { mock } from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { installShade, packShade } from "../../src/index.js";
import { sourceFixture } from "../support/installation-fixture.js";
import { VALID_JPG_BYTES } from "../support/image-fixture.js";
import { runCli } from "../../src/runner.js";

test("pack requires artwork declarations, renames both files and removes stale sidecars on forced repack", async () => {
  const f = await sourceFixture();
  try {
    const sourceTheme = Buffer.from('\n { "version": 1, "name": "  Frost  ", "appearance": "dark", "colors": { "canvas": "black", "text": "white" }, "personalNote": "keep this field" }\n');
    await writeFile(path.join(f.dir, "frost.json"), sourceTheme);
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
    const packedTheme = await readFile(path.join(packed.outDir, "theme.json"), "utf8");
    assert.equal(packedTheme, `${JSON.stringify({ version: 1, name: "New Frost", appearance: "dark", colors: { canvas: "black", text: "white" } }, null, 2)}\n`);
    assert.deepEqual(packed.validation.issues.map((issue: { code: string }) => issue.code), ["MISSING_CSS_FOR_BACKGROUND"]);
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

test("unsafe and oversized personal sidecars cannot change existing destinations even with force", async () => {
  const f = await sourceFixture();
  try {
    await writeFile(path.join(f.dir, "frost.json"), await readFile(path.join(f.shadeDir, "theme.json")));
    const dir = path.join(f.root, "installed"), outRoot = path.join(f.root, "packed");
    const outDir = path.join(outRoot, "shades", "frost");
    await mkdir(dir); await mkdir(outDir, { recursive: true });
    await writeFile(path.join(dir, "frost.json"), "irreplaceable installed theme");
    await writeFile(path.join(dir, "frost.jpg"), "irreplaceable installed wallpaper");
    await writeFile(path.join(outDir, "theme.json"), "irreplaceable packed theme");
    await writeFile(path.join(outDir, "shade.json"), "irreplaceable manifest");
    await writeFile(path.join(outDir, "background.jpg"), "irreplaceable packed wallpaper");
    const commands = [
      () => installShade("frost", { from: f.dir, dir, force: true }),
      () => packShade("frost", { dir: f.dir, outRoot, author: "Celestial-0", force: true })
    ];
    const image = path.join(f.dir, "frost.jpg"), outside = path.join(f.root, "outside.jpg");
    await writeFile(outside, VALID_JPG_BYTES);
    await link(outside, image);
    for (const run of commands) await assert.rejects(run, /Unsafe file .*link or non-regular file/i);
    await rm(image);
    await mkdir(image);
    for (const run of commands) await assert.rejects(run, /Unsafe file .*link or non-regular file/i);
    await rm(image, { recursive: true });
    await writeFile(image, Buffer.alloc(16 * 1024 * 1024 + 1));
    for (const run of commands) await assert.rejects(run, /exceeds .* byte limit/i);
    assert.equal(await readFile(path.join(dir, "frost.json"), "utf8"), "irreplaceable installed theme");
    assert.equal(await readFile(path.join(dir, "frost.jpg"), "utf8"), "irreplaceable installed wallpaper");
    assert.equal(await readFile(path.join(outDir, "theme.json"), "utf8"), "irreplaceable packed theme");
    assert.equal(await readFile(path.join(outDir, "shade.json"), "utf8"), "irreplaceable manifest");
    assert.equal(await readFile(path.join(outDir, "background.jpg"), "utf8"), "irreplaceable packed wallpaper");
    assert.deepEqual((await readdir(dir)).sort(), ["frost.jpg", "frost.json"]);
    assert.deepEqual((await readdir(outDir)).sort(), ["background.jpg", "shade.json", "theme.json"]);
    assert.deepEqual(await readFile(outside), VALID_JPG_BYTES);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("pack staging cleanup preserves published files and a primary recovery diagnostic", async () => {
  const f = await sourceFixture();
  const remove = fs.rm, originalLink = fs.link;
  const retainedStaging: string[] = [];
  try {
    await writeFile(path.join(f.dir, "frost.json"), await readFile(path.join(f.shadeDir, "theme.json")));
    const outRoot = path.join(f.root, "packed");
    const argv = ["pack", "frost", "--dir", f.dir, "--out", outRoot, "--author", "Celestial-0", "--force", "--json"];
    mock.method(fs, "rm", async (target: PathLike, options?: Parameters<typeof fs.rm>[1]) => {
      if (path.basename(String(target)).startsWith("t3-shades-pack-")) {
        retainedStaging.push(String(target));
        throw new Error("Injected outer staging cleanup failure");
      }
      return remove(target, options);
    });
    const published = await runCli(argv, { cwd: f.root, env: {} });
    assert.equal(published.exitCode, 1);
    assert.equal(published.stdout, "");
    const first = JSON.parse(published.stderr).error;
    assert.equal(first.code, "CLEANUP_FAILED");
    assert.equal(first.details.effect, "published");
    assert.equal(first.details.stagingPath, retainedStaging[0]);
    const outDir = path.join(outRoot, "shades", "frost");
    const manifest = await readFile(path.join(outDir, "shade.json"));
    const theme = await readFile(path.join(outDir, "theme.json"));
    assert.equal(JSON.parse(manifest.toString()).id, "frost");
    mock.method(fs, "link", async (source: PathLike, destination: PathLike) => {
      if (String(source).endsWith(".original") || String(source).endsWith(".new") && path.basename(String(destination)) === "shade.json") throw new Error("Injected publication/restore failure");
      return originalLink(source, destination);
    });
    const recovery = await runCli(argv, { cwd: f.root, env: {} });
    assert.equal(recovery.exitCode, 1);
    assert.equal(recovery.stdout, "");
    const second = JSON.parse(recovery.stderr).error;
    assert.equal(second.code, "RECOVERY_REQUIRED");
    assert.equal(second.details.effect, "recovery-required");
    assert.equal(second.details.stagingPath, retainedStaging[1]);
    assert.match(second.details.stagingCleanupError, /outer staging cleanup failure/);
    const recoveryPath = path.join(outDir, ".t3-shades-recovery-write");
    assert.equal(second.details.recoveryPath, recoveryPath);
    const journal = JSON.parse(await readFile(path.join(recoveryPath, "recovery.json"), "utf8"));
    for (const [name, bytes] of [["theme.json", theme], ["shade.json", manifest]] as const) {
      const entry = journal.entries.find((entry: { name: string }) => entry.name === name);
      assert.deepEqual(await readFile(path.join(recoveryPath, entry.original)), bytes);
    }
  } finally {
    mock.restoreAll();
    for (const staging of retainedStaging) await remove(staging, { recursive: true, force: true });
    await rm(f.root, { recursive: true, force: true });
  }
});
