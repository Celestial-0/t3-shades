import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { cli, cliFixture, files } from "../support/cli-process.js";

test("unsupported forced pack preview refuses before changing existing output", async () => {
  const f = await cliFixture();
  try {
    const existing = path.join(f.root, "existing", "shades", "frost");
    await mkdir(existing, { recursive: true });
    await writeFile(path.join(existing, "theme.json"), "irreplaceable theme");
    await writeFile(path.join(existing, "shade.json"), "irreplaceable metadata");
    await writeFile(path.join(existing, "background.jpg"), "irreplaceable wallpaper");
    const before = await files(f.root);
    const result = cli(["pack", "frost", "--dir", f.source, "--out", path.join(f.root, "existing"), "--author", "Celestial-0", "--force", "--dry-run"], f.repo);
    assert.equal(result.status, 1, result.stdout);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /--dry-run.*pack|pack.*--dry-run/i);
    assert.deepEqual(await files(f.root), before);
  } finally { await f.cleanup(); }
});

test("personal installation preserves literal paths, idempotent booleans and environment destination precedence", async () => {
  const f = await cliFixture();
  try {
    const source = path.join(f.root, " personal files");
    await mkdir(source);
    await writeFile(path.join(source, "frost.json"), f.theme);
    const destination = path.join(f.root, " installed files");
    const before = await files(f.root);
    const env = { T3_SHADES_REPO: "invalid repo", T3_SHADES_BRANCH: "invalid revision", T3_SHADES_REGISTRY_URL: "invalid URL", T3_THEMES_DIR: path.join(f.root, "unused") };
    const preview = cli(["--json", "install", "frost", "--from", " personal files", "--dir", " installed files", "--force", "--force", "--dry-run", "--dry-run"], f.root, env);
    assert.equal(preview.status, 0, preview.stderr);
    assert.equal(preview.stderr, "");
    assert.equal(JSON.parse(preview.stdout).status, "dry-run");
    assert.equal(JSON.parse(preview.stdout).themesDir, destination);
    assert.deepEqual(await files(f.root), before);
    const installed = cli(["install", "frost", "--from", " personal files", "--dir", " installed files", "--json"], f.root, env);
    assert.equal(installed.status, 0, installed.stderr);
    assert.equal(installed.stderr, "");
    assert.equal(JSON.parse(installed.stdout).themePath, path.join(destination, "frost.json"));
    assert.equal(await readFile(path.join(destination, "frost.json"), "utf8"), f.theme);
    for (const [environment, expected] of [
      [{ T3_THEMES_DIR: " chosen themes", T3_USERDATA_DIR: "unused-data" }, " chosen themes"],
      [{ T3_THEMES_DIR: "  ", T3_USERDATA_DIR: " chosen userdata" }, path.join(" chosen userdata", "themes")]
    ] as const) {
      const result = cli(["install", "frost", "--from", source, "--json"], f.root, environment);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(JSON.parse(result.stdout).themesDir, path.join(f.root, expected));
      assert.equal(await readFile(path.join(f.root, expected, "frost.json"), "utf8"), f.theme);
    }
  } finally { await f.cleanup(); }
});

test("supplied blanks and malformed values are rejected even when help waives missing requirements", async () => {
  const f = await cliFixture();
  try {
    const before = await files(f.root);
    const invalid = [
      ["install", "frost", "--from", f.source, "--dir", ""],
      ["validate", " "],
      ["list", "--appearance", "sepia"],
      ["pack", "frost", "--author", "@invalid"],
      ["pack", "frost", "--name", "x".repeat(49)],
      ["pack", "frost", "--tagline", "bad\u0007text"],
      ["pack", "frost", "--artwork-source", "javascript:bad"],
      ["info", "../bad-id"],
      ["skill", "install", "unknown-skill"]
    ];
    for (const argv of invalid) {
      const result = cli([...argv, "--help"], f.repo);
      assert.equal(result.status, 1, `${argv.join(" ")}\n${result.stdout}`);
      assert.equal(result.stdout, "");
      assert.notEqual(result.stderr, "");
      assert.deepEqual(await files(f.root), before);
    }
    const missingAuthor = cli(["pack", "frost", "--dir", path.join(f.root, "missing-source")], f.repo);
    assert.equal(missingAuthor.status, 1);
    assert.match(missingAuthor.stderr, /author|GITHUB_USER/);
    assert.deepEqual(await files(f.root), before);
  } finally { await f.cleanup(); }
});

test("the whole invocation is rejected before workflows can consume extra operands or irrelevant controls", async () => {
  const f = await cliFixture();
  try {
    const destination = path.join(f.root, "installed");
    await mkdir(destination);
    await writeFile(path.join(destination, "frost.json"), "keep installed bytes");
    const before = await files(f.root);
    const invalid = [
      ["build", "--dry-run"],
      ["install", "frost", "another", "--from", f.source, "--dir", destination, "--force"],
      ["--json"],
      ["install", "frost", "--from", f.source, "--local"],
      ["list", "--local", "--repo", "owner/repository"],
      ["install", "frost", "--no-verify", "--help"],
      ["install", "frost", "--from", f.source, "--dir", destination, "--dir", destination, "--force"]
    ];
    for (const argv of invalid) {
      const result = cli(argv, f.repo);
      assert.equal(result.status, 1, `${argv.join(" ")}\n${result.stdout}`);
      assert.equal(result.stdout, "", argv.join(" "));
      if (argv.includes("--json")) {
        const diagnostic = JSON.parse(result.stderr);
        assert.equal(diagnostic.schemaVersion, 1, argv.join(" "));
        assert.equal(diagnostic.error.code, "USAGE", argv.join(" "));
      } else assert.match(result.stderr, /Error:/);
      assert.deepEqual(await files(f.root), before, argv.join(" "));
    }
  } finally { await f.cleanup(); }
});
