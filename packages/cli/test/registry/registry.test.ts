import assert from "node:assert/strict";
import fs, { mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import type { PathLike } from "node:fs";
import path from "node:path";
import test, { mock } from "node:test";
import { buildRegistryCommand, CommandError, installShade, loadRegistry } from "../../src/index.js";
import { installationFixture, sourceFixture } from "../support/installation-fixture.js";
import { runCli } from "../../src/runner.js";

test("downloads enforce streamed registry and theme limits before writes, without trusting Content-Length", async () => {
  const f = await installationFixture();
  try {
    const source = { dir: f.dir, registryUrl: "http://127.0.0.1:1/index.json" };
    const declared = { ...source, fetcher: async () => new Response("", { headers: { "content-length": String(8 * 1024 * 1024 + 1) } }) };
    await assert.rejects(() => loadRegistry(declared), /byte limit/i);
    const streamed = { ...source, fetcher: async () => new Response(Buffer.alloc(8 * 1024 * 1024 + 1)) };
    await assert.rejects(() => loadRegistry(streamed), /byte limit/i);
    const oversizedTheme = { ...source, fetcher: async (url: string) => url === source.registryUrl
      ? new Response(JSON.stringify(f.index))
      : new Response(Buffer.alloc(512 * 1024 + 1)) };
    await assert.rejects(() => installShade("frost", oversizedTheme), /byte limit/i);
    assert.deepEqual(await readdir(f.dir), []);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("download deadlines abort stalled registry requests", async () => {
  const fetcher = (_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
  });
  const start = Date.now();
  await assert.rejects(() => loadRegistry({ registryUrl: "https://registry.invalid/index.json", timeoutMs: 20, fetcher }), (error) => error instanceof CommandError && error.code === "DOWNLOAD_TIMEOUT" && error.details.url === "https://registry.invalid/index.json" && error.details.effect === "none");
  assert.ok(Date.now() - start < 1000);
});

test("registry generation refuses linked output directories without overwriting unrelated files", async () => {
  const f = await sourceFixture();
  try {
    const outside = path.join(f.root, "unrelated");
    await mkdir(outside);
    await writeFile(path.join(outside, "index.json"), "keep my data");
    await symlink(outside, path.join(f.repoRoot, "registry"), "junction");
    await assert.rejects(() => buildRegistryCommand({ repoRoot: f.repoRoot }), /unsafe|link/i);
    assert.equal(await readFile(path.join(outside, "index.json"), "utf8"), "keep my data");
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("registry staging cleanup retains publication state or a primary changed-output failure", async () => {
  const f = await sourceFixture();
  const remove = fs.rm, originalRename = fs.rename;
  const retainedStaging: string[] = [];
  try {
    await writeFile(path.join(f.repoRoot, "package.json"), '{"name":"registry-cleanup-fixture"}');
    mock.method(fs, "rm", async (target: PathLike, options?: Parameters<typeof fs.rm>[1]) => {
      if (path.basename(String(target)).startsWith(".t3-shades-artifact-")) {
        retainedStaging.push(String(target));
        throw new Error("Injected registry staging cleanup failure");
      }
      return remove(target, options);
    });
    const published = await runCli(["build", "--json"], { cwd: f.repoRoot, env: {} });
    assert.equal(published.exitCode, 1);
    assert.equal(published.stdout, "");
    const first = JSON.parse(published.stderr).error;
    assert.equal(first.code, "CLEANUP_FAILED");
    assert.equal(first.details.effect, "published");
    assert.equal(first.details.stagingPath, retainedStaging[0]);
    const output = path.join(f.repoRoot, "registry", "index.json");
    const registry = await readFile(output);
    assert.equal(JSON.parse(registry.toString()).shades[0].id, "frost");
    mock.method(fs, "rename", async (source: PathLike, destination: PathLike) => {
      if (String(source).includes(".t3-shades-artifact-")) {
        // Preserve the normal typed origin while injecting the outer cleanup fault.
        const { FileError } = await import("@t3-shades/core");
        throw new FileError("changed", output, "Injected changed registry output");
      }
      return originalRename(source, destination);
    });
    const failed = await runCli(["build", "--json"], { cwd: f.repoRoot, env: {} });
    assert.equal(failed.exitCode, 1);
    assert.equal(failed.stdout, "");
    const second = JSON.parse(failed.stderr).error;
    assert.equal(second.code, "FILE_CHANGED");
    assert.equal(second.details.effect, "none");
    assert.equal(second.details.path, output);
    assert.equal(second.details.stagingPath, retainedStaging[1]);
    assert.match(second.details.stagingCleanupError, /registry staging cleanup failure/);
    assert.deepEqual(await readFile(output), registry);
  } finally {
    mock.restoreAll();
    for (const staging of retainedStaging) await remove(staging, { recursive: true, force: true });
    await rm(f.root, { recursive: true, force: true });
  }
});
