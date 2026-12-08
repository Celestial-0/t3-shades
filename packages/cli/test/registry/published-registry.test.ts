import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildRegistryCommand, CommandError, installShade } from "../../src/index.js";
import { installationFixture, sourceFixture } from "../support/installation-fixture.js";
import { VALID_JPG_BYTES } from "../support/image-fixture.js";

test("source capture survives asynchronous environment changes and retains revision precedence", () => {
  const child = spawnSync(process.execPath, [fileURLToPath(new URL("../support/source-interleaving.fixture.ts", import.meta.url))], { encoding: "utf8", timeout: 8_000 });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr || child.stdout);
});

test("a local source replacement after discovery fails hash verification before forced writes", () => {
  const child = spawnSync(process.execPath, [fileURLToPath(new URL("../support/source-interleaving.fixture.ts", import.meta.url)), "local"], { encoding: "utf8", timeout: 8_000 });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr || child.stdout);
});

async function publishedFixture(backgroundFile: "background.jpg" | "background.png", background: Buffer, suffix: string) {
  const f = await sourceFixture();
  const theme = Buffer.concat([await readFile(path.join(f.shadeDir, "theme.json")), Buffer.from(suffix)]);
  await writeFile(path.join(f.shadeDir, "theme.json"), theme);
  await writeFile(path.join(f.shadeDir, backgroundFile), background);
  const manifestPath = path.join(f.shadeDir, "shade.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.artwork = { file: backgroundFile, source: "Original test artwork", license: "CC0" };
  await writeFile(manifestPath, JSON.stringify(manifest));
  const { index } = await buildRegistryCommand({ repoRoot: f.repoRoot });
  return { ...f, index, theme, background, backgroundFile };
}

test("overlapping invocations install their own published bundle bytes from the pinned configured repository", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const fixtures = await Promise.all([
    publishedFixture("background.jpg", VALID_JPG_BYTES, "\n"),
    publishedFixture("background.png", png, "\n\n")
  ]);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let bothStarted!: () => void;
  const ready = new Promise<void>((resolve) => { bothStarted = resolve; });
  let started = 0;
  const installs: ReturnType<typeof installShade>[] = [];
  try {
    const registryUrl = "https://trusted.github.io/shades/marketplace/registry.json";
    const invocations = fixtures.map((f, i) => {
      const sourceRevision = (i === 0 ? "a" : "b").repeat(40);
      const themeUrl = `https://raw.githubusercontent.com/trusted/shades/${sourceRevision}/shades/frost/theme.json`;
      const backgroundUrl = `https://raw.githubusercontent.com/trusted/shades/${sourceRevision}/shades/frost/${f.backgroundFile}`;
      const requests: string[] = [];
      const fetcher = async (url: string, init?: RequestInit) => {
        assert.equal(init?.redirect, "error");
        requests.push(url);
        if (url === registryUrl) {
          if (++started === 2) bothStarted();
          await Promise.race([gate, new Promise<never>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
          })]);
          return Response.json({ ...f.index, repository: "contributor/not-the-authority", sourceRevision });
        }
        if (url === themeUrl) return new Response(f.theme);
        if (url === backgroundUrl) return new Response(f.background);
        throw new Error(`Unexpected published download: ${url}`);
      };
      installs.push(installShade("frost", { repository: "trusted/shades", dir: f.dir, fetcher }));
      return { requests, themeUrl, backgroundUrl };
    });
    const completed = Promise.all(installs);
    await Promise.race([ready, completed.then(() => { throw new Error("Installs completed before both discovery requests were gated."); })]);
    for (const [i, f] of fixtures.entries()) {
      assert.deepEqual(invocations[i].requests, [registryUrl]);
      assert.deepEqual(await readdir(f.dir), []);
    }
    release();
    const results = await completed;
    for (const [i, f] of fixtures.entries()) {
      assert.equal(results[i].status, "installed");
      assert.deepEqual(results[i].source, {
        mode: "remote", registryUrl, repository: "trusted/shades", declaredRepository: "contributor/not-the-authority", sourceRevision: (i === 0 ? "a" : "b").repeat(40), branch: (i === 0 ? "a" : "b").repeat(40)
      });
      assert.deepEqual(invocations[i].requests, [registryUrl, invocations[i].themeUrl, invocations[i].backgroundUrl]);
      assert.deepEqual(await readFile(path.join(f.dir, "frost.json")), f.theme);
      assert.deepEqual(await readFile(path.join(f.dir, `frost${path.extname(f.backgroundFile)}`)), f.background);
    }
  } finally {
    release();
    await Promise.allSettled(installs);
    await Promise.all(fixtures.map((f) => rm(f.root, { recursive: true, force: true })));
  }
});

test("an invalid published source revision is rejected before installation", async () => {
  const f = await installationFixture();
  try {
    const fetcher = async () => Response.json({ ...f.index, sourceRevision: "main" });
    await assert.rejects(() => installShade("frost", { repository: "trusted/shades", dir: f.dir, fetcher }), /immutable commit/i);
    await assert.rejects(() => readFile(path.join(f.dir, "frost.json")), /ENOENT/);
  } finally {
    await rm(f.root, { recursive: true, force: true });
  }
});

test("a late sidecar transport failure preserves every destination file even with force", async () => {
  const f = await publishedFixture("background.jpg", VALID_JPG_BYTES, "\n");
  try {
    const originals = new Map([
      ["frost.json", Buffer.from("my original theme\n")],
      ["frost.jpg", Buffer.from("my original wallpaper\n")],
      ["frost.png", Buffer.from("my stale wallpaper\n")],
      ["notes.txt", Buffer.from("keep these notes\n")]
    ]);
    for (const [name, bytes] of originals) await writeFile(path.join(f.dir, name), bytes);
    const sourceRevision = "a".repeat(40);
    const registryUrl = "https://trusted.github.io/shades/marketplace/registry.json";
    const themeUrl = `https://raw.githubusercontent.com/trusted/shades/${sourceRevision}/shades/frost/theme.json`;
    const backgroundUrl = `https://raw.githubusercontent.com/trusted/shades/${sourceRevision}/shades/frost/background.jpg`;
    const failure = new Error("Injected sidecar transport failure");
    const requests: string[] = [];
    const fetcher = async (url: string) => {
      requests.push(url);
      if (url === registryUrl) return Response.json({ ...f.index, sourceRevision });
      if (url === themeUrl) return new Response(f.theme);
      if (url === backgroundUrl) throw failure;
      throw new Error(`Unexpected published download: ${url}`);
    };
    await assert.rejects(() => installShade("frost", { repository: "trusted/shades", dir: f.dir, force: true, fetcher }),
      (error) => error instanceof CommandError && error.code === "DOWNLOAD_FAILED" && error.cause === failure && error.details.url === backgroundUrl);
    assert.deepEqual(requests, [registryUrl, themeUrl, backgroundUrl]);
    assert.deepEqual((await readdir(f.dir)).sort(), [...originals.keys()].sort());
    for (const [name, bytes] of originals) assert.deepEqual(await readFile(path.join(f.dir, name)), bytes);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
