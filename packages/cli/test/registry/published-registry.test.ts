import assert from "node:assert/strict";
import test from "node:test";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { installShade } from "../../src/index.js";
import { installationFixture } from "../support/installation-fixture.js";

test("default discovery installs published bytes from the pinned source in the configured repository", async () => {
  const f = await installationFixture();
  const originalFetch = globalThis.fetch;
  try {
    const sourceRevision = "a".repeat(40);
    const registryUrl = "https://trusted.github.io/shades/marketplace/registry.json";
    const themeUrl = `https://raw.githubusercontent.com/trusted/shades/${sourceRevision}/shades/frost/theme.json`;
    const theme = await readFile(path.join(f.shadeDir, "theme.json"));
    const requests: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      requests.push(String(url));
      if (String(url) === registryUrl) return Response.json({
        ...f.index, repository: "contributor/not-the-authority", sourceRevision,
      });
      if (String(url) === themeUrl) return new Response(theme);
      throw new Error(`Unexpected published download: ${String(url)}`);
    }) as typeof fetch;
    await installShade("frost", { repository: "trusted/shades", dir: f.dir });
    assert.deepEqual(requests, [registryUrl, themeUrl]);
    assert.deepEqual(await readFile(path.join(f.dir, "frost.json")), theme);
  } finally {
    globalThis.fetch = originalFetch;
    await rm(f.root, { recursive: true, force: true });
  }
});

test("an invalid published source revision is rejected before installation", async () => {
  const f = await installationFixture();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => Response.json({ ...f.index, sourceRevision: "main" })) as typeof fetch;
    await assert.rejects(() => installShade("frost", { repository: "trusted/shades", dir: f.dir }), /immutable commit/i);
    await assert.rejects(() => readFile(path.join(f.dir, "frost.json")), /ENOENT/);
  } finally {
    globalThis.fetch = originalFetch;
    await rm(f.root, { recursive: true, force: true });
  }
});
