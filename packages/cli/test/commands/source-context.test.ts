import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { cli, cliAsync, cliFixture, files, registryServer } from "../support/cli-process.js";

test("local discovery and installation use edited and new bundles without writing generated artifacts", async () => {
  const f = await cliFixture();
  try {
    const built = cli(["build", "--json"], f.repo);
    assert.equal(built.status, 0, built.stderr);
    const indexFile = path.join(f.repo, "registry", "index.json");
    const generated = await readFile(indexFile);
    const manifest = JSON.parse(await readFile(path.join(f.shade, "shade.json"), "utf8"));
    const updated = JSON.stringify({ ...JSON.parse(f.theme), name: "Edited Frost" });
    await writeFile(path.join(f.shade, "theme.json"), updated);
    await writeFile(path.join(f.shade, "shade.json"), JSON.stringify({ ...manifest, name: "Edited Frost" }));
    const newShade = path.join(f.repo, "shades", "alpine-frost");
    await mkdir(newShade);
    await writeFile(path.join(newShade, "theme.json"), JSON.stringify({ ...JSON.parse(f.theme), name: "Alpine Frost" }));
    await writeFile(path.join(newShade, "shade.json"), JSON.stringify({ ...manifest, id: "alpine-frost", name: "Alpine Frost" }));
    const before = await files(f.root);
    const listed = cli(["list", "--local", "--json"], f.repo);
    assert.equal(listed.status, 0, listed.stderr);
    assert.deepEqual(JSON.parse(listed.stdout).map((entry: { name: string }) => entry.name), ["Alpine Frost", "Edited Frost"]);
    const destination = path.join(f.root, "themes");
    const preview = cli(["install", "frost", "--local", "--dir", destination, "--dry-run", "--json"], f.repo);
    assert.equal(preview.status, 0, preview.stderr);
    assert.equal(JSON.parse(preview.stdout).name, "Edited Frost");
    assert.equal(JSON.parse(preview.stdout).source.mode, "local");
    assert.equal(JSON.parse(preview.stdout).source.root, f.repo);
    assert.deepEqual(await files(f.root), before);
    const install = cli(["install", "frost", "--local", "--dir", destination, "--json"], f.repo);
    assert.equal(install.status, 0, install.stderr);
    assert.deepEqual(JSON.parse(install.stdout).source, JSON.parse(preview.stdout).source);
    assert.equal(await readFile(path.join(destination, "frost.json"), "utf8"), updated);
    assert.deepEqual(await readFile(indexFile), generated);
  } finally { await f.cleanup(); }
});

test("local install preview rejects invalid working bundles instead of falling back to a valid generated index", async () => {
  const f = await cliFixture();
  try {
    const built = cli(["build"], f.repo);
    assert.equal(built.status, 0, built.stderr);
    const neighbor = path.join(f.repo, "shades", "invalid-neighbor");
    await mkdir(neighbor);
    await writeFile(path.join(neighbor, "theme.json"), "{}");
    await writeFile(path.join(neighbor, "shade.json"), "{}");
    const before = await files(f.root);
    const result = cli(["install", "frost", "--dir", path.join(f.root, "themes"), "--dry-run", "--local", "--json"], f.repo);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    const { error } = JSON.parse(result.stderr);
    assert.equal(error.code, "SOURCE_INVALID");
    assert.equal(error.details.root, f.repo);
    assert.equal(error.details.effect, "none");
    assert.ok(error.details.validation.results.some((entry: { id: string; valid: boolean }) => entry.id === "invalid-neighbor" && !entry.valid));
    assert.deepEqual(await files(f.root), before);
  } finally { await f.cleanup(); }
});

test("custom-index info and prompt retain literal index context and configured asset authority", async () => {
  const f = await cliFixture();
  const server = await registryServer("{}");
  try {
    const built = cli(["build", "--json"], f.repo);
    assert.equal(built.status, 0, built.stderr);
    const revision = "a".repeat(40);
    server.setBody(JSON.stringify({ ...JSON.parse(built.stdout), repository: "contributor/declared", sourceRevision: revision }));
    const url = `${server.url}?literal=$(whoami);value=\`hostname\``;
    const env = { T3_SHADES_REGISTRY_URL: url, T3_SHADES_REPO: "trusted/shades", T3_SHADES_BRANCH: "reviewed-assets" };
    const before = await files(f.root);
    const preview = "bunx t3-shades@latest install frost --repo trusted/shades --branch reviewed-assets --dry-run";
    const install = "bunx t3-shades@latest install frost --repo trusted/shades --branch reviewed-assets";
    const info = await cliAsync(["info", "frost"], f.root, env);
    assert.equal(info.status, 0, info.stderr);
    const prompted = await cliAsync(["prompt", "frost", "--json"], f.root, env);
    assert.equal(prompted.status, 0, prompted.stderr);
    const result = JSON.parse(prompted.stdout);
    assert.deepEqual(result.source, {
      mode: "remote", registryUrl: url, repository: "trusted/shades", declaredRepository: "contributor/declared", sourceRevision: revision, branch: "reviewed-assets"
    });
    for (const text of [info.stdout, result.prompt]) {
      assert.ok(text.includes(preview), text);
      assert.ok(text.includes(install), text);
      assert.ok(text.includes(JSON.stringify(url)), text);
      assert.ok(text.includes(revision), text);
      assert.ok(text.includes("contributor/declared"), text);
      assert.match(text, /literal environment value/);
      assert.match(text, /never evaluate/i);
      assert.doesNotMatch(text, /raw\.githubusercontent\.com\/contributor\/declared|--local|Celestial-0\/t3-shades/);
      const commandLines = text.split("\n").filter((line: string) => line.includes("bunx"));
      assert.ok(commandLines[0].includes(preview), "the first custom-index command must preview");
      assert.ok(commandLines.every((line: string) => !line.includes("$(whoami)") && !line.includes("`hostname`")));
    }
    assert.ok(result.prompt.includes("https://raw.githubusercontent.com/trusted/shades/reviewed-assets/shades/frost/theme.json"));
    assert.equal(server.requests.length, 2);
    assert.deepEqual(await files(f.root), before);
  } finally { await server.close(); await f.cleanup(); }
});
