import assert from "node:assert/strict";
import { cp, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { cli, cliFixture } from "../support/cli-process.js";

test("the built executable reads its relocated package metadata rather than a checkout version", async () => {
  const f = await cliFixture();
  try {
    const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
    const relocated = path.join(f.root, "relocated-cli");
    await mkdir(relocated);
    // The build is an explicit prerequisite. A missing dist must fail, never use source instead.
    await cp(path.join(packageRoot, "dist"), path.join(relocated, "dist"), { recursive: true });
    const manifest = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8"));
    manifest.version = "7.8.9-relocated-test";
    await writeFile(path.join(relocated, "package.json"), JSON.stringify(manifest));
    // This is only a metadata/layout check with existing declared Core, not an archive release smoke.
    const namespace = path.join(relocated, "node_modules", "@t3-shades");
    await mkdir(namespace, { recursive: true });
    await symlink(fileURLToPath(new URL("../../../core/", import.meta.url)), path.join(namespace, "core"), process.platform === "win32" ? "junction" : "dir");
    const bin = path.join(relocated, "dist", "bin.js");
    const version = cli(["--version", "--json"], f.root, {}, bin);
    assert.equal(version.status, 0, version.stderr);
    assert.equal(version.stderr, "");
    assert.deepEqual(JSON.parse(version.stdout), { name: "t3-shades", version: "7.8.9-relocated-test" });
    const help = cli(["help", "skills", "install", "--json"], f.root, {}, bin);
    assert.equal(help.status, 0, help.stderr);
    assert.equal(help.stderr, "");
    assert.equal(JSON.parse(help.stdout).command, "skills install");
    assert.match(JSON.parse(help.stdout).help, /\.agents\/skills/);
  } finally { await f.cleanup(); }
});
