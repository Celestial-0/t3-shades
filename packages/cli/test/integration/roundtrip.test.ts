import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildRegistryCommand,
  installShade,
  listShades,
  packShade,
  promptShade,
  uninstallShade,
  validateTarget
} from "../../src/index.js";
import { VALID_JPG_BYTES } from "../support/installation-fixture.js";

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
    const packed = await packShade("midnight-frost", {
      dir: sourceThemesDir,
      outRoot: repoDir,
      author: "Celestial-0",
      artworkLicense: "CC0 (test declaration)",
      artworkSource: "Test fixture; not a seed artwork rights assertion",
      tagline: "Deep midnight ice theme."
    });
    assert.equal(packed.validation.valid, true);
    assert.equal(packed.backgroundFile, "background.jpg");
    assert.ok(existsSync(path.join(repoDir, "shades", "midnight-frost", "shade.json")));
    assert.ok(existsSync(path.join(repoDir, "shades", "midnight-frost", "background.jpg")));

    // 2. Build registry index
    const built = await buildRegistryCommand({ repoRoot: repoDir, repository: "Celestial-0/t3-shades" });
    assert.equal(built.index.shadeCount, 1);
    assert.ok(existsSync(path.join(repoDir, "registry", "index.json")));

    // 3. List from local registry
    const listed = await listShades({ local: true, repoRoot: repoDir, tag: "artwork" });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, "midnight-frost");

    // 4. Generate agent prompt
    const prompt = await promptShade("midnight-frost", { local: true, repoRoot: repoDir });
    assert.ok(prompt.includes("midnight-frost.jpg"));

    // 5. Install into target themesDir (normalizing .jpeg -> .jpg)
    const installed = await installShade("midnight-frost", {
      local: true,
      repoRoot: repoDir,
      dir: targetThemesDir
    });
    assert.equal(installed.status, "installed");
    assert.ok(existsSync(path.join(targetThemesDir, "midnight-frost.json")));
    assert.ok(existsSync(path.join(targetThemesDir, "midnight-frost.jpg")));

    // 6. Re-install detects up-to-date state
    const upToDate = await installShade("midnight-frost", {
      local: true,
      repoRoot: repoDir,
      dir: targetThemesDir
    });
    assert.equal(upToDate.status, "up-to-date");

    // 7. Modifying local file blocks overwrite unless --force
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

    // 8. Validate command works on repo
    const valRes = await validateTarget(undefined, { repoRoot: repoDir });
    assert.equal(valRes.valid, true);
    assert.equal(valRes.errorCount, 0);

    // 9. Uninstall removes JSON and background image
    const removed = await uninstallShade("midnight-frost", { dir: targetThemesDir });
    assert.equal(removed.removed.length, 2);
    assert.equal(existsSync(path.join(targetThemesDir, "midnight-frost.json")), false);
    assert.equal(existsSync(path.join(targetThemesDir, "midnight-frost.jpg")), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
