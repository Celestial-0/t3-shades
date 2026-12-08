import assert from "node:assert/strict";
import type { PathLike } from "node:fs";
import fs, { mkdir, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test, { mock } from "node:test";
import { createHash } from "node:crypto";
import { buildRegistryCommand, installShade, uninstallShade } from "../../src/index.js";
import { CommandError } from "../../src/index.js";
import { installationFixture, sourceFixture } from "../support/installation-fixture.js";

async function retainedOriginalPath(directory: string, name: string): Promise<string> {
  const recovery = (await readdir(directory)).find((entry) => entry.startsWith(".t3-shades-recovery-"));
  assert.ok(recovery);
  const journal = JSON.parse(await readFile(path.join(directory, recovery, "recovery.json"), "utf8"));
  const original = journal.entries.find((entry: { name: string }) => entry.name === name).original;
  return path.join(directory, recovery, original);
}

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
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), (error) => error instanceof CommandError && error.code === "TRANSACTION_FAILED" && error.details.effect === "rolled-back");
    assert.equal(await readFile(path.join(f.dir, "frost.json"), "utf8"), "original theme");
    assert.equal(await readFile(path.join(f.dir, "frost.png"), "utf8"), "original wallpaper");
    assert.deepEqual((await readdir(f.dir)).sort(), ["frost.json", "frost.png"]);
  } finally { mock.restoreAll(); await rm(f.root, { recursive: true, force: true }); }
});

test("hostile registries and mismatched payloads cannot change local files even with force", async () => {
  const f = await installationFixture();
  try {
    const theme = await readFile(path.join(f.shadeDir, "theme.json"));
    const registryUrl = "https://trusted.github.io/shades/marketplace/registry.json";
    const themeUrl = "https://raw.githubusercontent.com/trusted/shades/main/shades/frost/theme.json";
    const backgroundUrl = "https://raw.githubusercontent.com/trusted/shades/main/shades/frost/background.png";
    const originalTheme = Buffer.from("locally edited theme\n");
    const originalSidecar = Buffer.from("locally owned stale sidecar\n");
    await writeFile(path.join(f.dir, "frost.json"), originalTheme);
    await writeFile(path.join(f.dir, "frost.png"), originalSidecar);
    const preserved = async () => {
      assert.deepEqual(await readFile(path.join(f.dir, "frost.json")), originalTheme);
      assert.deepEqual(await readFile(path.join(f.dir, "frost.png")), originalSidecar);
      assert.deepEqual((await readdir(f.dir)).sort(), ["frost.json", "frost.png"]);
    };
    const remote = (index: typeof f.index, background?: Buffer) => ({
      repository: "trusted/shades", registryUrl, dir: f.dir, force: true,
      fetcher: async (url: string) => {
        if (url === registryUrl) return Response.json(index);
        if (url === themeUrl) return new Response(theme);
        if (url === backgroundUrl && background) return new Response(background);
        throw new Error(`Unexpected hostile-registry request: ${url}`);
      }
    });
    for (const update of [
      { sha256: { theme: "0".repeat(64), background: null } },
      { name: "Different catalog name" }
    ]) {
      const index = structuredClone(f.index);
      Object.assign(index.shades[0], update);
      await assert.rejects(() => installShade("frost", remote(index)), (error) => error instanceof CommandError && error.code === "INTEGRITY_MISMATCH" && error.details.effect === "none");
      await preserved();
    }
    const bytes = Buffer.from("not a raster image");
    const index = structuredClone(f.index);
    Object.assign(index.shades[0], { hasBackground: true, backgroundFile: "background.png", backgroundSizeBytes: bytes.length, artwork: { file: "background.png", source: "Test", license: "CC0" } });
    index.shades[0].files.background = "shades/frost/background.png";
    index.shades[0].sha256.background = createHash("sha256").update(bytes).digest("hex");
    await assert.rejects(() => installShade("frost", remote(index, bytes)), /raster|image/i);
    await preserved();

    const inconsistent = structuredClone(f.index);
    inconsistent.shades[0].swatches.base.canvas = "oklch(0.2 0 0)";
    await assert.rejects(() => installShade("frost", remote(inconsistent)), /metadata\/capabilities differ from registry/);
    await preserved();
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
  const f = await sourceFixture();
  try {
    await writeFile(path.join(f.dir, "frost.json"), "irreplaceable original");
    mock.method(fs, "link", async () => { throw new Error("Injected filesystem outage"); });
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), (error) => error instanceof CommandError && error.code === "RECOVERY_REQUIRED" && error.details.effect === "recovery-required" && typeof error.details.recoveryPath === "string");
    mock.restoreAll();
    const original = await retainedOriginalPath(f.dir, "frost.json");
    assert.equal(await readFile(original, "utf8"), "irreplaceable original");
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), /recovery/i);
    assert.equal(await readFile(original, "utf8"), "irreplaceable original");
  } finally { mock.restoreAll(); await rm(f.root, { recursive: true, force: true }); }
});

test("a competing destination is preserved with the original recoverable and retries blocked", async () => {
  const f = await installationFixture();
  const originalLink = fs.link;
  try {
    await writeFile(path.join(f.dir, "frost.json"), "original local theme");
    mock.method(fs, "link", async (source: PathLike, destination: PathLike) => {
      if (String(source).endsWith(".new") && String(destination).endsWith("frost.json")) {
        await writeFile(destination, "competing writer", { flag: "wx" });
      }
      return originalLink(source, destination);
    });
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), /recovery files retained/i);
    mock.restoreAll();
    assert.equal(await readFile(path.join(f.dir, "frost.json"), "utf8"), "competing writer");
    const original = await retainedOriginalPath(f.dir, "frost.json");
    assert.equal(await readFile(original, "utf8"), "original local theme");
    await assert.rejects(() => uninstallShade("frost", { dir: f.dir }), /recovery/i);
    assert.equal(await readFile(path.join(f.dir, "frost.json"), "utf8"), "competing writer");
  } finally { mock.restoreAll(); await rm(f.root, { recursive: true, force: true }); }
});

test("backup cleanup failure reports installed files and does not roll back partial cleanup", async () => {
  const f = await installationFixture();
  const originalRm = fs.rm;
  try {
    await writeFile(path.join(f.dir, "frost.json"), "original local theme");
    mock.method(fs, "rm", async (target: PathLike, options?: Parameters<typeof fs.rm>[1]) => {
      if (String(target).endsWith(".t3-shades-recovery-write")) {
        for (const name of await readdir(target)) {
          if (name.endsWith(".original")) await originalRm(path.join(String(target), name));
        }
        throw new Error("Injected partial backup cleanup failure");
      }
      return originalRm(target, options);
    });
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }), (error) => error instanceof CommandError && error.code === "CLEANUP_FAILED" && error.details.effect === "published" && typeof error.details.recoveryPath === "string");
    mock.restoreAll();
    assert.deepEqual(await readFile(path.join(f.dir, "frost.json")), await readFile(path.join(f.shadeDir, "theme.json")));
    await assert.rejects(() => uninstallShade("frost", { dir: f.dir }), /recovery/i);
  } finally { mock.restoreAll(); await rm(f.root, { recursive: true, force: true }); }
});
