import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import * as core from "@t3-shades/core";
import { CommandError, installShade, promptShade } from "../../src/index.js";
import { runCli } from "../../src/runner.js";
import { installationFixture } from "./installation-fixture.js";

const f = await installationFixture();
try {
  if (process.argv[2] === "local") {
    const { mock } = createRequire(import.meta.url)("bun:test");
    const build = core.buildRegistryIndex;
    let replaced = false;
    mock.module("@t3-shades/core", () => ({
      ...core,
      buildRegistryIndex: async (...args: Parameters<typeof build>) => {
        const captured = await build(...args);
        await writeFile(path.join(f.shadeDir, "theme.json"), JSON.stringify({ version: 1, name: "Changed after capture", appearance: "dark", colors: { canvas: "black", text: "white" } }));
        replaced = true;
        return captured;
      }
    }));
    const original = Buffer.from("keep original destination bytes\n");
    await writeFile(path.join(f.dir, "frost.json"), original);
    await assert.rejects(() => installShade("frost", { ...f.opts, force: true }),
      (error) => error instanceof CommandError && error.code === "INTEGRITY_MISMATCH" && error.details.effect === "none");
    assert.equal(replaced, true);
    assert.deepEqual(await readFile(path.join(f.dir, "frost.json")), original);
    assert.deepEqual(await readdir(f.dir), ["frost.json"]);
  } else {
    const indexUrl = "https://trusted.github.io/shades/marketplace/registry.json";
    const theme = await readFile(path.join(f.shadeDir, "theme.json"));
    for (const scenario of [
      { sourceRevision: "a".repeat(40), expected: "a".repeat(40) },
      { sourceRevision: "a".repeat(40), envBranch: "environment-assets", expected: "environment-assets" },
      { sourceRevision: "a".repeat(40), envBranch: "environment-assets", branch: "explicit-assets", expected: "explicit-assets" },
      { expected: "main" }
    ]) {
      process.env.T3_SHADES_REPO = "trusted/shades";
      process.env.T3_SHADES_REGISTRY_URL = indexUrl;
      if (scenario.envBranch === undefined) delete process.env.T3_SHADES_BRANCH;
      else process.env.T3_SHADES_BRANCH = scenario.envBranch;
      const requests: string[] = [];
      const themeUrl = `https://raw.githubusercontent.com/trusted/shades/${scenario.expected}/shades/frost/theme.json`;
      const fetcher = async (url: string) => {
        requests.push(url);
        if (url === indexUrl) {
          await Promise.resolve();
          process.env.T3_SHADES_REPO = "changed/authority";
          process.env.T3_SHADES_BRANCH = "changed-assets";
          process.env.T3_SHADES_REGISTRY_URL = "https://changed.invalid/index.json";
          return Response.json({ ...f.index, repository: "contributor/declared", sourceRevision: scenario.sourceRevision });
        }
        if (url === themeUrl) return new Response(theme);
        throw new Error(`Unexpected source request: ${url}`);
      };
      const result = await installShade("frost", { dir: f.dir, branch: scenario.branch, fetcher, dryRun: true });
      assert.equal(result.status, "dry-run");
      assert.deepEqual(result.source, { mode: "remote", registryUrl: indexUrl, repository: "trusted/shades", declaredRepository: "contributor/declared", sourceRevision: scenario.sourceRevision ?? null, branch: scenario.expected });
      assert.deepEqual(requests, [indexUrl, themeUrl]);
      assert.deepEqual(await readdir(f.dir), []);
    }

    // The runner's explicit context must own discovery and copied guidance even
    // when both that context and ambient process settings change during fetch.
    let env: NodeJS.ProcessEnv;
    const server = createServer((_request, response) => {
      env.T3_SHADES_REPO = "changed/authority";
      env.T3_SHADES_BRANCH = "changed-assets";
      env.T3_SHADES_REGISTRY_URL = "https://changed.invalid/index.json";
      response.end(JSON.stringify({ ...f.index, repository: "contributor/declared", sourceRevision: "a".repeat(40) }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const registryUrl = `http://127.0.0.1:${address.port}/index.json`;
      env = { T3_SHADES_REPO: "trusted/shades", T3_SHADES_BRANCH: "captured-assets", T3_SHADES_REGISTRY_URL: registryUrl };
      const result = await runCli(["prompt", "frost", "--json"], { cwd: f.root, env });
      assert.equal(result.exitCode, 0, result.stderr);
      const prompted = JSON.parse(result.stdout);
      assert.deepEqual(prompted.source, { mode: "remote", registryUrl, repository: "trusted/shades", declaredRepository: "contributor/declared", sourceRevision: "a".repeat(40), branch: "captured-assets" });
      assert.ok(prompted.prompt.includes("--repo trusted/shades --branch captured-assets"));
      assert.ok(prompted.prompt.includes(JSON.stringify(registryUrl)));
      assert.equal(typeof await promptShade("frost", { local: true, repoRoot: f.repoRoot }), "string");
      const missing = await runCli(["list", "--local", "--json"], { cwd: f.root, env: {} });
      assert.equal(missing.exitCode, 1);
      assert.equal(JSON.parse(missing.stderr).error.details.path, path.join(f.root, "shades"));
    } finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
  }
} finally { await rm(f.root, { recursive: true, force: true }); }
