import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildRegistryCommand,
  installShade,
  packShade,
  uninstallShade
} from "../../src/index.js";
import { VALID_JPG_BYTES } from "../support/image-fixture.js";

test("packShade -> buildRegistry -> installShade -> uninstallShade roundtrip", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-shades-cli-"));
  const sourceThemesDir = path.join(root, "source-themes");
  const targetThemesDir = path.join(root, "target-themes");
  const repoDir = path.join(root, "repo");

  try {
    await mkdir(sourceThemesDir, { recursive: true });
    await mkdir(path.join(repoDir, "shades"), { recursive: true });
    await writeFile(path.join(repoDir, "package.json"), JSON.stringify({ name: "test-repo" }));

    const sampleTheme = {
      version: 1,
      name: "Midnight Frost",
      appearance: "dark",
      canvas: "#07142a",
      accent: "#79d9ff",
      colors: {
        canvas: "#07142a",
        surface: "#0b1b33",
        sidebar: "#061227",
        accent: "#79d9ff",
        accentForeground: "#04121f",
        text: "#e6f2ff",
        messageAction: "#137ac0",
        messageActionForeground: "#ffffff"
      },
      css: `[data-workspace-area="conversation"] { background-image: var(--theme-background-image); }`
    };

    await writeFile(path.join(sourceThemesDir, "midnight-frost.json"), JSON.stringify(sampleTheme, null, 2));
    await writeFile(path.join(sourceThemesDir, "midnight-frost.jpeg"), VALID_JPG_BYTES);

    // 1. Pack from local themesDir into repo/shades/midnight-frost
    await packShade("midnight-frost", {
      dir: sourceThemesDir,
      outRoot: repoDir,
      author: "Celestial-0",
      artworkLicense: "CC0 (test declaration)",
      artworkSource: "Test fixture; not a seed artwork rights assertion",
      tagline: "Deep midnight ice theme."
    });

    // 2. Build registry index
    await buildRegistryCommand({ repoRoot: repoDir, repository: "Celestial-0/t3-shades" });

    // 3. A successful dry run leaves the destination absent.
    const fetcher = async () => { throw new Error("Local Registry installation must stay offline."); };
    const dryRun = await installShade("midnight-frost", {
      local: true,
      repoRoot: repoDir,
      dir: targetThemesDir,
      dryRun: true,
      fetcher
    });
    assert.equal(dryRun.status, "dry-run");
    assert.equal(existsSync(targetThemesDir), false);

    // Install into target themesDir (normalizing .jpeg -> .jpg)
    const installed = await installShade("midnight-frost", {
      local: true,
      repoRoot: repoDir,
      dir: targetThemesDir,
      fetcher
    });
    assert.equal(installed.status, "installed");
    assert.ok(existsSync(path.join(targetThemesDir, "midnight-frost.json")));
    assert.ok(existsSync(path.join(targetThemesDir, "midnight-frost.jpg")));

    // 4. Re-install detects up-to-date state
    const upToDate = await installShade("midnight-frost", {
      local: true,
      repoRoot: repoDir,
      dir: targetThemesDir
    });
    assert.equal(upToDate.status, "up-to-date");
    assert.equal((await installShade("midnight-frost", {
      local: true, repoRoot: repoDir, dir: targetThemesDir, dryRun: true
    })).status, "dry-run");

    // 5. Modifying local file blocks overwrite unless --force
    await writeFile(path.join(targetThemesDir, "midnight-frost.json"), JSON.stringify({ ...sampleTheme, name: "Edited" }));
    await assert.rejects(
      () => installShade("midnight-frost", { local: true, repoRoot: repoDir, dir: targetThemesDir }),
      /--force/i
    );

    const forced = await installShade("midnight-frost", {
      local: true,
      repoRoot: repoDir,
      dir: targetThemesDir,
      force: true
    });
    assert.equal(forced.status, "updated");

    const installedRaw = JSON.parse(await readFile(path.join(targetThemesDir, "midnight-frost.json"), "utf8")) as {
      name: string;
    };
    assert.equal(installedRaw.name, "Midnight Frost");

    // 6. Uninstall previews known files and preserves unrelated neighbors.
    const themeBytes = await readFile(path.join(targetThemesDir, "midnight-frost.json"));
    await writeFile(path.join(targetThemesDir, "my-notes.txt"), "keep my notes");
    const preview = await uninstallShade("midnight-frost", { dir: targetThemesDir, dryRun: true });
    assert.deepEqual(preview.removed, [
      path.join(targetThemesDir, "midnight-frost.json"),
      path.join(targetThemesDir, "midnight-frost.jpg")
    ]);
    assert.deepEqual(await readFile(path.join(targetThemesDir, "midnight-frost.json")), themeBytes);
    assert.deepEqual(await readFile(path.join(targetThemesDir, "midnight-frost.jpg")), VALID_JPG_BYTES);
    const removed = await uninstallShade("midnight-frost", { dir: targetThemesDir });
    assert.deepEqual(removed.removed, preview.removed);
    assert.equal(existsSync(path.join(targetThemesDir, "midnight-frost.json")), false);
    assert.equal(existsSync(path.join(targetThemesDir, "midnight-frost.jpg")), false);
    assert.deepEqual(await readdir(targetThemesDir), ["my-notes.txt"]);
    assert.equal(await readFile(path.join(targetThemesDir, "my-notes.txt"), "utf8"), "keep my notes");
    const absent = path.join(root, "absent-themes");
    assert.deepEqual((await uninstallShade("midnight-frost", { dir: absent, dryRun: true })).removed, []);
    assert.equal(existsSync(absent), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
