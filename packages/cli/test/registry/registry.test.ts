import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { buildRegistryCommand, installShade, loadRegistry } from "../../src/index.js";
import { installationFixture, sourceFixture } from "../support/installation-fixture.js";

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
  await assert.rejects(() => loadRegistry({ registryUrl: "https://registry.invalid/index.json", timeoutMs: 20, fetcher }), /timed out/i);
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
