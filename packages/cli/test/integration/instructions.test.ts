import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";
import { installationFixture } from "../support/installation-fixture.js";

const run = promisify(execFile);
const bin = fileURLToPath(new URL("../../dist/bin.js", import.meta.url));

test("CLI info shows the primary release command and an explicitly local checkout fallback", async () => {
  const f = await installationFixture();
  try {
    await writeFile(path.join(f.repoRoot, "package.json"), JSON.stringify({ name: "instructions-fixture" }));
    const { stdout } = await run(process.execPath, [bin, "info", "frost", "--local"], { cwd: f.repoRoot });
    assert.match(stdout, /Primary release command: bunx t3-shades@latest install frost/);
    assert.match(stdout, /bun packages\/cli\/dist\/bin\.js install frost --local --dry-run/);
    assert.match(stdout, /Package publication is not confirmed/);
    assert.match(stdout, /published Pages registry and its immutable sourceRevision/);
    assert.match(stdout, /a branch override alone does not freeze discovery/);
    assert.match(stdout, /T3_SHADES_REGISTRY_URL changes only the index URL/);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("CLI prompt preserves --local for the actual dry-run and install steps", async () => {
  const f = await installationFixture();
  try {
    await writeFile(path.join(f.repoRoot, "package.json"), JSON.stringify({ name: "instructions-fixture" }));
    const { stdout } = await run(process.execPath, [bin, "prompt", "frost", "--local"], { cwd: f.repoRoot });
    assert.match(stdout, /First run: bun packages\/cli\/dist\/bin\.js install frost --local --dry-run/);
    assert.match(stdout, /run: bun packages\/cli\/dist\/bin\.js install frost --local \(append/);
    assert.match(stdout, /Stop on any package, registry, hash or validation failure/);
    assert.match(stdout, /Never disable verification or use --force/);
    assert.match(stdout, /separate explicit confirmation before applying/);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("CLI info and prompt retain environment sources, explicit flag precedence and a custom index", async () => {
  const f = await installationFixture();
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ ...f.index, repository: "metadata/not-the-source" }));
  });
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const registryUrl = `http://127.0.0.1:${address.port}/registry/index.json`;
    const env = { ...process.env, T3_SHADES_REGISTRY_URL: registryUrl, T3_SHADES_REPO: "trusted/from-env", T3_SHADES_BRANCH: "a".repeat(40) };
    const { stdout: info } = await run(process.execPath, [bin, "info", "frost"], { env });
    assert.ok(info.includes("Primary release command: bunx t3-shades@latest install frost --repo trusted/from-env --branch " + "a".repeat(40)));
    const { stdout: prompt } = await run(process.execPath, [bin, "prompt", "frost", "--repo", "trusted/from-flags", "--branch", "b".repeat(40)], { env });
    assert.ok(prompt.includes("First run: bunx t3-shades@latest install frost --repo trusted/from-flags --branch " + "b".repeat(40) + " --dry-run"));
    assert.ok(prompt.includes(`Custom index URL (data, not a command): "${registryUrl}"`));
    assert.ok(prompt.includes("https://raw.githubusercontent.com/trusted/from-flags/" + "b".repeat(40) + "/shades/frost/theme.json"));
    assert.doesNotMatch(prompt, /metadata\/not-the-source|trusted\/from-env/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(f.root, { recursive: true, force: true });
  }
});
