import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../src/bin.ts", import.meta.url));

for (const [name, referenceName] of [
  ["create-t3-shade", "theme-reference.md"],
  ["contribute-t3-shade", "pr-template.md"],
] as const) test(`users can install ${name} without overwriting their edits or unrelated skills`, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-skill-"));
  try {
    const parent = path.join(root, "agent skills"), skill = path.join(parent, name);
    // Keep the original unnamed creation command covered for compatibility.
    const selection = name === "create-t3-shade" ? [] : [name];
    const run = (...args: string[]) => spawnSync(process.execPath, [cli, "skill", "install", ...selection, "--dir", parent, "--json", ...args], { cwd: root, encoding: "utf8" });
    const dryRun = run("--dry-run");
    assert.equal(dryRun.status, 0, dryRun.stderr);
    assert.equal(JSON.parse(dryRun.stdout.toString()).status, "dry-run");
    assert.equal(existsSync(parent), false);
    const installed = run();
    assert.equal(installed.status, 0, installed.stderr);
    assert.equal(JSON.parse(installed.stdout.toString()).name, name);
    assert.equal(JSON.parse(installed.stdout.toString()).status, "installed");
    const reference = await readFile(path.join(skill, referenceName));
    assert.ok(reference.length > 0);
    assert.equal(JSON.parse(run().stdout.toString()).status, "up-to-date");
    await writeFile(path.join(skill, "SKILL.md"), "my custom instructions");
    await writeFile(path.join(parent, "neighbor.txt"), "keep me");
    assert.notEqual(run().status, 0);
    assert.equal(await readFile(path.join(skill, "SKILL.md"), "utf8"), "my custom instructions");
    assert.deepEqual(await readFile(path.join(skill, referenceName)), reference);
    const updated = run("--force");
    assert.equal(updated.status, 0, updated.stderr);
    assert.equal(JSON.parse(updated.stdout.toString()).status, "updated");
    assert.equal(await readFile(path.join(parent, "neighbor.txt"), "utf8"), "keep me");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("named skill output includes its complete instructions and rejects unknown names", () => {
  for (const name of ["create-t3-shade", "contribute-t3-shade"]) {
    const result = spawnSync(process.execPath, [cli, "skill", name, "--json"], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.name, name);
    assert.ok(output.content.includes(`name: ${name}`));
    assert.ok(output.content.includes(name === "create-t3-shade" ? "<!-- theme-reference.md -->" : "<!-- pr-template.md -->"));
  }
  for (const args of [["../unknown"], ["install", "unknown"], ["install", "contribute-t3-shade", "extra"]]) {
    assert.notEqual(spawnSync(process.execPath, [cli, "skill", ...args], { encoding: "utf8" }).status, 0);
  }
});
