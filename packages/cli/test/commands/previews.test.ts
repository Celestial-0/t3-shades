import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { cli, cliFixture, files } from "../support/cli-process.js";
import { VALID_JPG_BYTES } from "../support/image-fixture.js";

test("blocked previews retain every change and conflict while forced previews stay descriptive and write-free", async () => {
  const f = await cliFixture();
  try {
    const destination = path.join(f.root, "themes");
    const themePath = path.join(destination, "frost.json");
    const backgroundPath = path.join(destination, "frost.jpg");
    const stalePath = path.join(destination, "frost.png");
    await writeFile(path.join(f.source, "frost.jpg"), VALID_JPG_BYTES);
    await mkdir(destination);
    await writeFile(themePath, "locally edited theme");
    await writeFile(stalePath, "locally owned wallpaper");
    await writeFile(path.join(destination, "neighbor.txt"), "keep neighbor");
    const argv = ["install", "frost", "--from", f.source, "--dir", destination];
    const changes = [
      { path: themePath, action: "update" },
      { path: backgroundPath, action: "create" },
      { path: stalePath, action: "remove" }
    ];
    const before = await files(f.root);
    const blocked = cli([...argv, "--dry-run", "--json"], f.root);
    assert.equal(blocked.status, 1);
    assert.equal(blocked.stdout, "");
    const { error } = JSON.parse(blocked.stderr);
    assert.equal(error.code, "LOCAL_CONFLICT");
    assert.equal(error.details.effect, "none");
    assert.equal(error.details.path, themePath);
    assert.deepEqual(error.details.changes, changes);
    assert.deepEqual(error.details.conflictingPaths, [themePath, stalePath]);

    const forced = cli([...argv, "--force", "--dry-run", "--json"], f.root);
    assert.equal(forced.status, 0, forced.stderr);
    assert.equal(forced.stderr, "");
    assert.equal(JSON.parse(forced.stdout).status, "dry-run");
    assert.deepEqual(JSON.parse(forced.stdout).changes, changes);
    assert.deepEqual(await files(f.root), before);

    const installed = cli([...argv, "--force", "--json"], f.root);
    assert.equal(installed.status, 0, installed.stderr);
    assert.equal(installed.stderr, "");
    assert.equal(JSON.parse(installed.stdout).status, "updated");
    assert.deepEqual(JSON.parse(installed.stdout).changes, changes);
    assert.equal(await readFile(themePath, "utf8"), f.theme);
    assert.deepEqual(await readFile(backgroundPath), VALID_JPG_BYTES);
    assert.deepEqual(Object.keys(await files(destination)).sort(), ["frost.jpg", "frost.json", "neighbor.txt"]);
    assert.equal(await readFile(path.join(destination, "neighbor.txt"), "utf8"), "keep neighbor");

    const cleanPreview = cli([...argv, "--dry-run", "--json"], f.root);
    assert.equal(cleanPreview.status, 0, cleanPreview.stderr);
    assert.deepEqual(JSON.parse(cleanPreview.stdout).changes, [
      { path: themePath, action: "unchanged" }, { path: backgroundPath, action: "unchanged" }
    ]);
    await writeFile(themePath, "edit after successful preview");
    const changed = await files(f.root);
    const retry = cli([...argv, "--json"], f.root);
    assert.equal(retry.status, 1);
    assert.equal(retry.stdout, "");
    assert.equal(JSON.parse(retry.stderr).error.code, "LOCAL_CONFLICT");
    assert.deepEqual(await files(f.root), changed);
  } finally { await f.cleanup(); }
});
