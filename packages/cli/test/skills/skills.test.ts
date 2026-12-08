import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, link, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { cli as executeCli } from "../support/cli-process.js";

const cli = fileURLToPath(new URL("../../src/bin.ts", import.meta.url));

test("users can install the default create-t3-shade skill without overwriting their edits or unrelated skills", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-skill-"));
  try {
    const parent = path.join(root, "agent skills"), skill = path.join(parent, "create-t3-shade");
    // Keep the unnamed creation read/install route covered.
    const run = (...args: string[]) => spawnSync(process.execPath, [cli, "skills", "install", "--dir", parent, "--json", ...args], { cwd: root, encoding: "utf8" });
    const dryRun = run("--dry-run");
    assert.equal(dryRun.status, 0, dryRun.stderr);
    assert.equal(JSON.parse(dryRun.stdout.toString()).status, "dry-run");
    assert.equal(existsSync(parent), false);
    const installed = run();
    assert.equal(installed.status, 0, installed.stderr);
    assert.equal(JSON.parse(installed.stdout.toString()).name, "create-t3-shade");
    assert.equal(JSON.parse(installed.stdout.toString()).status, "installed");
    const reference = await readFile(path.join(skill, "theme-reference.md"));
    assert.ok(reference.length > 0);
    assert.equal(JSON.parse(run().stdout.toString()).status, "up-to-date");
    await writeFile(path.join(skill, "SKILL.md"), "my custom instructions");
    await writeFile(path.join(parent, "neighbor.txt"), "keep me");
    assert.notEqual(run().status, 0);
    assert.equal(await readFile(path.join(skill, "SKILL.md"), "utf8"), "my custom instructions");
    assert.deepEqual(await readFile(path.join(skill, "theme-reference.md")), reference);
    const updated = run("--force");
    assert.equal(updated.status, 0, updated.stderr);
    assert.equal(JSON.parse(updated.stdout.toString()).status, "updated");
    assert.equal(await readFile(path.join(parent, "neighbor.txt"), "utf8"), "keep me");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("the relocated CLI reads and installs both skills from hardlinked package resources", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-skill-hardlinks-"));
  try {
    const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
    const relocated = path.join(root, "relocated-cli");
    const resourceCopies = path.join(root, "resource-copies");
    await mkdir(relocated);
    await mkdir(resourceCopies);
    await cp(path.join(packageRoot, "dist"), path.join(relocated, "dist"), { recursive: true });
    await cp(path.join(packageRoot, "package.json"), path.join(relocated, "package.json"));

    const names = {
      "create-t3-shade": ["SKILL.md", "theme-reference.md"],
      "contribute-t3-shade": ["SKILL.md", "pr-template.md"]
    } as const;
    for (const [skill, files] of Object.entries(names)) {
      const source = path.join(resourceCopies, skill);
      const bundled = path.join(relocated, "skills", skill);
      await mkdir(source, { recursive: true });
      await mkdir(bundled, { recursive: true });
      for (const filename of files) {
        const fixture = path.join(source, filename);
        const packageFile = path.join(bundled, filename);
        await cp(path.join(packageRoot, "skills", skill, filename), fixture);
        await link(fixture, packageFile);
        assert.ok((await lstat(packageFile)).nlink > 1, `${packageFile} must be a real hardlink fixture`);
      }
    }

    const namespace = path.join(relocated, "node_modules", "@t3-shades");
    await mkdir(namespace, { recursive: true });
    await symlink(fileURLToPath(new URL("../../../core/", import.meta.url)), path.join(namespace, "core"), process.platform === "win32" ? "junction" : "dir");
    const bin = path.join(relocated, "dist", "bin.js");
    for (const [skill, files] of Object.entries(names)) {
      const read = executeCli(["skills", skill, "--json"], root, {}, bin);
      assert.equal(read.status, 0, read.stderr);
      assert.equal(read.stderr, "");
      const printed = JSON.parse(read.stdout) as { name: string; content: string };
      assert.equal(printed.name, skill);
      for (const filename of files) {
        const expected = await readFile(path.join(resourceCopies, skill, filename), "utf8");
        assert.ok(printed.content.includes(expected), `${skill} output should include ${filename}`);
      }

      const parent = path.join(root, "installed");
      const install = executeCli(["skills", "install", skill, "--dir", parent, "--json"], root, {}, bin);
      assert.equal(install.status, 0, install.stderr);
      assert.equal(JSON.parse(install.stdout).status, "installed");
      for (const filename of files) {
        assert.deepEqual(await readFile(path.join(parent, skill, filename)), await readFile(path.join(resourceCopies, skill, filename)));
      }
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
