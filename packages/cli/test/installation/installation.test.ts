import assert from "node:assert/strict";
import { existsSync, type PathLike } from "node:fs";
import fs, { mkdir, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test, { mock } from "node:test";
import { createHash } from "node:crypto";
import { buildRegistryCommand, installShade, uninstallShade } from "../../src/index.js";
import { installationFixture } from "../support/installation-fixture.js";

test("installation protects orphaned and stale sidecars even when JSON is absent", async () => {
  const f = await installationFixture();
  try {
    const sidecar = path.join(f.dir, "frost.png");
    await writeFile(sidecar, "my wallpaper");
    await assert.rejects(() => installShade("frost", f.opts), /--force/i);
    assert.equal(await readFile(sidecar, "utf8"), "my wallpaper");
    assert.equal(existsSync(path.join(f.dir, "frost.json")), false);
    assert.equal((await installShade("frost", { ...f.opts, force: true })).status, "updated");
    assert.equal(existsSync(sidecar), false);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("installation rolls back both original files when publishing the second file fails", async () => {
  const f = await installationFixture();
  const originalLink = fs.link;
  try {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
    await writeFile(path.join(f.shadeDir, "background.png"), png);
    const manifestPath = path.join(f.shadeDir, "shade.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.artwork = { file: "background.png", source: "Original test artwork", license: "CC0" };
    await writeFile(manifestPath, JSON.stringify(manifest));
    await buildRegistryCommand({ repoRoot: f.repoRoot });
    await writeFile(path.join(f.dir, "frost.json"), "original theme");
    await writeFile(path.join(f.dir, "frost.png"), "original wallpaper");
    mock.method(fs, "link", async (source: PathLike, destination: PathLike) => {
      if (String(source).endsWith(".new") && String(destination).endsWith("frost.png")) throw new Error("Injected disk publication failure");
      return originalLink(source, destination);
    });
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), /publication failure/);
    assert.equal(await readFile(path.join(f.dir, "frost.json"), "utf8"), "original theme");
    assert.equal(await readFile(path.join(f.dir, "frost.png"), "utf8"), "original wallpaper");
    assert.deepEqual((await readdir(f.dir)).sort(), ["frost.json", "frost.png"]);
  } finally { mock.restoreAll(); await rm(f.root, { recursive: true, force: true }); }
});

test("hostile registries and mismatched payloads cannot change local files even with force", async () => {
  const f = await installationFixture();
  const indexPath = path.join(f.repoRoot, "registry", "index.json");
  try {
    for (const update of [
      { sha256: { theme: "0".repeat(64), background: null } },
      { name: "Different catalog name" }
    ]) {
      const index = structuredClone(f.index);
      Object.assign(index.shades[0], update);
      await writeFile(indexPath, JSON.stringify(index));
      await assert.rejects(() => installShade("frost", f.opts));
      assert.deepEqual(await readdir(f.dir), []);
    }
    const bytes = Buffer.from("not a raster image");
    const index = structuredClone(f.index);
    Object.assign(index.shades[0], { hasBackground: true, backgroundFile: "background.png", backgroundSizeBytes: bytes.length, artwork: { file: "background.png", source: "Test", license: "CC0" } });
    index.shades[0].files.background = "shades/frost/background.png";
    index.shades[0].sha256.background = createHash("sha256").update(bytes).digest("hex");
    await writeFile(path.join(f.shadeDir, "background.png"), bytes);
    await writeFile(indexPath, JSON.stringify(index));
    await assert.rejects(() => installShade("frost", f.opts), /raster|image/i);
    assert.deepEqual(await readdir(f.dir), []);

    const inconsistent = structuredClone(f.index);
    inconsistent.shades[0].swatches.base.canvas = "oklch(0.2 0 0)";
    await writeFile(indexPath, JSON.stringify(inconsistent));
    const originalTheme = Buffer.from("locally edited theme\n");
    const originalSidecar = Buffer.from("locally owned stale sidecar\n");
    await writeFile(path.join(f.dir, "frost.json"), originalTheme);
    await writeFile(path.join(f.dir, "frost.png"), originalSidecar);
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), /metadata\/capabilities differ from registry/);
    assert.deepEqual(await readFile(path.join(f.dir, "frost.json")), originalTheme);
    assert.deepEqual(await readFile(path.join(f.dir, "frost.png")), originalSidecar);
    assert.deepEqual((await readdir(f.dir)).sort(), ["frost.json", "frost.png"]);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("local source and destination junctions and special-file targets are refused even with force", async () => {
  const f = await installationFixture();
  try {
    const outside = path.join(f.root, "outside");
    await mkdir(outside);
    const alias = path.join(f.root, "linked-themes");
    await symlink(outside, alias, "junction");
    await assert.rejects(() => installShade("frost", { ...f.opts, dir: alias, force: true }), /unsafe|link/i);
    await symlink(outside, path.join(f.dir, "frost.png"), "junction");
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), /unsafe|regular|link/i);
    await assert.rejects(() => uninstallShade("frost", { dir: f.dir }), /unsafe|regular|link/i);
    assert.deepEqual(await readdir(outside), []);
    await rm(path.join(f.dir, "frost.png"));
    await rename(f.shadeDir, path.join(outside, "frost"));
    await symlink(path.join(outside, "frost"), f.shadeDir, "junction");
    await assert.rejects(() => installShade("frost", f.opts), /unsafe|link/i);
    assert.deepEqual(await readdir(f.dir), []);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("failed rollback retains a recovery journal and blocks further writes until recovery", async () => {
  const f = await installationFixture();
  try {
    await writeFile(path.join(f.dir, "frost.json"), "irreplaceable original");
    mock.method(fs, "link", async () => { throw new Error("Injected filesystem outage"); });
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), /recovery files retained/i);
    mock.restoreAll();
    const recovery = (await readdir(f.dir)).find((name) => name.startsWith(".t3-shades-recovery-"));
    assert.ok(recovery);
    const journal = JSON.parse(await readFile(path.join(f.dir, recovery, "recovery.json"), "utf8"));
    const original = journal.entries.find((entry: { name: string }) => entry.name === "frost.json").original;
    assert.equal(await readFile(path.join(f.dir, recovery, original), "utf8"), "irreplaceable original");
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), /recovery/i);
    assert.equal(await readFile(path.join(f.dir, recovery, original), "utf8"), "irreplaceable original");
  } finally { mock.restoreAll(); await rm(f.root, { recursive: true, force: true }); }
});
