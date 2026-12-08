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
      ["skills", "install", "unknown-skill"]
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

test("plural skills help exposes the read and install operations with scoped options", async () => {
  const f = await cliFixture();
  try {
    const rootHelp = cli(["--help"], f.repo);
    assert.equal(rootHelp.status, 0, rootHelp.stderr);
    assert.match(rootHelp.stdout, /t3-shades skills install \[name\]/);
    assert.match(rootHelp.stdout, /help skills install/);
    assert.doesNotMatch(rootHelp.stdout, /t3-shades skill(?:\s|\[)/);

    const skillsHelp = cli(["skills", "--help"], f.repo);
    assert.equal(skillsHelp.status, 0, skillsHelp.stderr);
    assert.match(skillsHelp.stdout, /t3-shades skills \[name\]/);
    assert.doesNotMatch(skillsHelp.stdout, /t3-shades skill(?:\s|\[)/);
    assert.match(skillsHelp.stdout, /skills install \[name\]/);
    assert.match(skillsHelp.stdout, /--dir <path>/);
    assert.match(skillsHelp.stdout, /--dry-run/);
    assert.match(skillsHelp.stdout, /--force/);

    const helpCommands = [
      ["help", "skills", "install", "--json"],
      ["skills", "install", "--help"]
    ];
    for (const argv of helpCommands) {
      const result = cli(argv, f.repo);
      assert.equal(result.status, 0, `${argv.join(" ")}\n${result.stderr}`);
      assert.equal(result.stderr, "");
      const text = argv.includes("--json") ? JSON.parse(result.stdout).help : result.stdout;
      assert.match(text, /Usage: t3-shades skills install \[name\]/);
      assert.match(text, /--dir <path>.*\.agents\/skills/);
      assert.match(text, /--dry-run/);
      assert.match(text, /--force/);
      assert.match(text, /--json/);
    }
    assert.equal(JSON.parse(cli(["help", "skills", "install", "--json"], f.repo).stdout).command, "skills install");
  } finally { await f.cleanup(); }
});

test("plural skills command reads and installs bundles while the removed spelling is unknown", async () => {
  const f = await cliFixture();
  try {
    const defaultRead = cli(["skills"], f.repo);
    assert.equal(defaultRead.status, 0, defaultRead.stderr);
    assert.equal(defaultRead.stderr, "");
    assert.ok(defaultRead.stdout.trim().length > 0);

    const namedRead = cli(["--json", "skills", "contribute-t3-shade"], f.repo);
    assert.equal(namedRead.status, 0, namedRead.stderr);
    const readResult = JSON.parse(namedRead.stdout) as { name: string; content: string };
    assert.equal(readResult.name, "contribute-t3-shade");
    assert.match(readResult.content, /pr-template\.md/);

    const parent = path.join(f.root, "agent skills");
    const beforePreview = await files(f.root);
    const preview = cli(["skills", "install", "--dir", parent, "--dry-run"], f.root);
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /DRY-RUN: create-t3-shade/);
    assert.deepEqual(await files(f.root), beforePreview);

    const installed = cli(["--json", "skills", "install", "contribute-t3-shade", "--dir", parent], f.root);
    assert.equal(installed.status, 0, installed.stderr);
    assert.equal(installed.stderr, "");
    const installResult = JSON.parse(installed.stdout) as { name: string; status: string; directory: string };
    assert.deepEqual(installResult, {
      name: "contribute-t3-shade",
      status: "installed",
      directory: path.join(parent, "contribute-t3-shade")
    });
    assert.ok((await readFile(path.join(installResult.directory, "pr-template.md"), "utf8")).length > 0);

    const singular = cli(["skill", "install", "--help"], f.repo);
    assert.equal(singular.status, 1);
    assert.equal(singular.stdout, "");
    assert.notEqual(singular.stderr, "");
    const singularJson = cli(["--json", "skill", "install"], f.repo);
    assert.equal(singularJson.status, 1);
    assert.equal(singularJson.stdout, "");
    assert.equal(JSON.parse(singularJson.stderr).error.code, "USAGE");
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
