import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { buildRegistryCommand, installShade, loadRegistry } from "../../src/index.js";
import { installationFixture } from "../support/installation-fixture.js";

test("downloads enforce streamed registry and theme limits before writes, without trusting Content-Length", async () => {
  const f = await installationFixture();
  const originalFetch = globalThis.fetch;
  try {
    const source = { dir: f.dir, registryUrl: "https://registry.invalid/index.json" };
    globalThis.fetch = (async () => new Response("", { headers: { "content-length": String(8 * 1024 * 1024 + 1) } })) as typeof fetch;
    await assert.rejects(() => loadRegistry(source), /byte limit/i);
    globalThis.fetch = (async () => new Response(Buffer.alloc(8 * 1024 * 1024 + 1))) as typeof fetch;
    await assert.rejects(() => loadRegistry(source), /byte limit/i);
    globalThis.fetch = (async (url: string | URL | Request) => String(url).includes("registry.invalid")
      ? new Response(JSON.stringify(f.index))
      : new Response(Buffer.alloc(512 * 1024 + 1))) as typeof fetch;
    await assert.rejects(() => installShade("frost", source), /byte limit/i);
    assert.deepEqual(await readdir(f.dir), []);
  } finally { globalThis.fetch = originalFetch; await rm(f.root, { recursive: true, force: true }); }
});

test("download deadlines abort stalled registry requests", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = ((_url: unknown, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
    })) as typeof fetch;
    const start = Date.now();
    await assert.rejects(() => loadRegistry({ registryUrl: "https://registry.invalid/index.json", timeoutMs: 20 }), /timed out/i);
    assert.ok(Date.now() - start < 1000);
  } finally { globalThis.fetch = originalFetch; }
});

test("registry generation refuses linked output directories without overwriting unrelated files", async () => {
  const f = await installationFixture();
  try {
    const outside = path.join(f.root, "unrelated");
    await mkdir(outside);
    await writeFile(path.join(outside, "index.json"), "keep my data");
    await rename(path.join(f.repoRoot, "registry"), path.join(f.repoRoot, "original-registry"));
    await symlink(outside, path.join(f.repoRoot, "registry"), "junction");
    await assert.rejects(() => buildRegistryCommand({ repoRoot: f.repoRoot }), /unsafe|link/i);
    assert.equal(await readFile(path.join(outside, "index.json"), "utf8"), "keep my data");
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
