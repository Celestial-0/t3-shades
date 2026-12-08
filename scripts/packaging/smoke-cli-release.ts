import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { link, lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cliAsync } from "../../packages/cli/test/support/cli-process";
import { VALID_JPG_BYTES } from "../../packages/cli/test/support/image-fixture";
import { stageCliRelease, type CandidateArchive } from "./stage-cli-release";

const bundledSkills = {
  "create-t3-shade": ["SKILL.md", "theme-reference.md"],
  "contribute-t3-shade": ["SKILL.md", "pr-template.md"],
} as const;

/** Use actual hardlinks from the exact archive files to reproduce Bun's shared-inode resource layout. */
async function createHardlinkedSkillLayout(staged: { root: string; cliRoot: string }) {
  const cacheRoot = path.join(staged.root, "bun install hardlink cache", "t3-shades");
  const resources: Array<{ skill: string; file: string; links: number }> = [];
  for (const [skill, filenames] of Object.entries(bundledSkills)) {
    for (const filename of filenames) {
      const packageFile = path.join(staged.cliRoot, "skills", skill, filename);
      const cacheFile = path.join(cacheRoot, "skills", skill, filename);
      await mkdir(path.dirname(cacheFile), { recursive: true });
      await link(packageFile, cacheFile);
      const [installed, cached] = await Promise.all([lstat(packageFile), lstat(cacheFile)]);
      assert.ok(installed.isFile(), `${packageFile} must remain a regular package resource`);
      assert.ok(installed.nlink > 1, `${packageFile} must be backed by a real hardlink`);
      assert.equal(installed.ino, cached.ino, `${packageFile} and its cache entry must share an inode`);
      assert.equal(installed.dev, cached.dev, `${packageFile} and its cache entry must share a device`);
      resources.push({ skill, file: filename, links: installed.nlink });
    }
  }
  return { adapter: "archive-backed-hardlink-layout", resources };
}

/** Executes only the original candidate's declared bin. No production workflow imports,
 * compilation, package installation, or remote source is involved in this journey. */
export async function smokeCliRelease(archives: readonly CandidateArchive[], runtimeRoot: string) {
  const staged = await stageCliRelease(archives, runtimeRoot);
  try {
    const resourceLayout = await createHardlinkedSkillLayout(staged);
    const cwd = path.join(staged.root, "outside repository");
    const repo = path.join(staged.root, "fixture repo");
    const shade = path.join(repo, "shades", "release-fixture");
    const destination = path.join(staged.root, "absent themes");
    await mkdir(cwd);
    await mkdir(shade, { recursive: true });
    await writeFile(path.join(cwd, "package.json"), '{"name":"unrelated-cwd","version":"99.88.77"}');
    await writeFile(path.join(repo, "package.json"), '{"name":"synthetic-release-fixture","private":true}');
    const theme = JSON.stringify({ version: 1, name: "Release Fixture", appearance: "dark",
      colors: { canvas: "#07142a", text: "#e6f2ff" },
      css: '[data-workspace-area="conversation"] { background-image: var(--theme-background-image); }' });
    const metadata = JSON.stringify({ schemaVersion: 1, id: "release-fixture", name: "Release Fixture",
      tagline: "Synthetic packaged-command fixture", author: { github: "Celestial-0" }, tags: ["dark"],
      license: "MIT", createdAt: "2026-12-08",
      artwork: { file: "background.jpg", license: "CC0 (owned test pixel)", source: "Owned one-pixel release smoke fixture" } });
    await writeFile(path.join(shade, "theme.json"), theme);
    await writeFile(path.join(shade, "shade.json"), metadata);
    await writeFile(path.join(shade, "background.jpg"), VALID_JPG_BYTES);

    const deadline = performance.now() + 60_000;
    async function run(argv: string[], commandCwd = cwd) {
      const remaining = Math.floor(deadline - performance.now());
      if (remaining <= 0) throw new Error("Packed CLI smoke journey exceeded its deadline");
      try {
        return await cliAsync(argv, commandCwd, { npm_package_version: "99.88.77" }, staged.executable,
          { timeoutMs: Math.min(8_000, remaining) });
      } catch (cause) { throw new Error(`Packed CLI smoke: ${argv.join(" ")}: ${(cause as Error).message}`, { cause }); }
    }
    async function success(argv: string[], commandCwd = cwd) {
      const result = await run(argv, commandCwd);
      assert.equal(result.status, 0, `${argv.join(" ")}: ${result.stderr}\n${result.stdout}`);
      assert.equal(result.stderr, "", `${argv.join(" ")}: unexpected diagnostic`);
      return result.stdout;
    }
    assert.equal((await success(["--version"])).trim(), staged.cliVersion);
    assert.deepEqual(JSON.parse(await success(["--version", "--json"])), { name: "t3-shades", version: staged.cliVersion });
    const rootHelp = await success(["--help"]);
    assert.match(rootHelp, /Usage: t3-shades/);
    assert.match(rootHelp, /t3-shades skills install \[name\]/);
    assert.doesNotMatch(rootHelp, /t3-shades skill(?:\s|\[)/);
    const skillsHelp = await success(["skills", "--help"]);
    assert.match(skillsHelp, /Usage: t3-shades skills \[name\]/);
    assert.match(skillsHelp, /skills install \[name\]/);
    const installHelp = JSON.parse(await success(["help", "skills", "install", "--json"]));
    assert.equal(installHelp.command, "skills install");
    assert.match(installHelp.help, /Usage: t3-shades skills install \[name\]/);
    for (const flag of [/--dir <path>/, /--dry-run/, /--force/, /--json/]) assert.match(installHelp.help, flag);

    const defaultSkill = JSON.parse(await success(["skills", "--json"]));
    assert.equal(defaultSkill.name, "create-t3-shade");
    for (const [name, filenames] of Object.entries(bundledSkills)) {
      const skill = JSON.parse(await success(["skills", name, "--json"]));
      assert.equal(skill.name, name);
      // Both sections must contain the archived content, not just a section heading.
      for (const filename of filenames) {
        const content = await readFile(path.join(staged.cliRoot, "skills", name, filename), "utf8");
        assert.ok(content.trim().length > 0);
        assert.ok(skill.content.includes(`<!-- ${filename} -->\n${content}`), `${name}: missing ${filename} section`);
      }

      const parent = path.join(staged.root, `installed skills for ${name}`);
      const target = path.join(parent, name);
      const install = ["skills", "install", name, "--dir", parent, "--json"];
      const preview = JSON.parse(await success([...install, "--dry-run"]));
      assert.equal(preview.status, "dry-run");
      assert.equal(preview.name, name);
      assert.equal(preview.directory, target);
      assert.equal(existsSync(parent), false, `${name}: preview must not create its destination`);

      const installed = JSON.parse(await success(install));
      assert.equal(installed.status, "installed");
      assert.equal(installed.directory, target);
      for (const filename of filenames) {
        assert.deepEqual(await readFile(path.join(target, filename)), await readFile(path.join(staged.cliRoot, "skills", name, filename)),
          `${name}: installed ${filename} must match exact candidate bytes`);
      }
      const beforeExistingPreview = await Promise.all(filenames.map(async (filename) =>
        [filename, await readFile(path.join(target, filename))] as const));
      const existingPreview = JSON.parse(await success([...install, "--dry-run"]));
      assert.equal(existingPreview.status, "dry-run");
      for (const [filename, bytes] of beforeExistingPreview) {
        assert.deepEqual(await readFile(path.join(target, filename)), bytes,
          `${name}: preview must not change an existing destination`);
      }
      assert.equal(JSON.parse(await success(install)).status, "up-to-date", `${name}: repeat install must be up-to-date`);

      const edited = path.join(target, "SKILL.md");
      const localEdit = `local edit for ${name}`;
      const neighbor = path.join(target, "neighbor.txt");
      await writeFile(edited, localEdit);
      await writeFile(neighbor, `keep neighbor for ${name}`);
      const conflict = await run(install);
      assert.equal(conflict.status, 1, `${name}: conflicting install without force must fail`);
      assert.equal(conflict.stdout, "");
      const conflictError = JSON.parse(conflict.stderr);
      assert.equal(conflictError.error.code, "LOCAL_CONFLICT");
      assert.equal(await readFile(edited, "utf8"), localEdit, `${name}: conflict must preserve local edits`);
      assert.equal(await readFile(neighbor, "utf8"), `keep neighbor for ${name}`, `${name}: conflict must preserve neighboring files`);

      const forced = JSON.parse(await success([...install, "--force"]));
      assert.equal(forced.status, "updated");
      for (const filename of filenames) {
        assert.deepEqual(await readFile(path.join(target, filename)), await readFile(path.join(staged.cliRoot, "skills", name, filename)),
          `${name}: forced install must restore exact candidate bytes for ${filename}`);
      }
      assert.equal(await readFile(neighbor, "utf8"), `keep neighbor for ${name}`, `${name}: force must preserve neighboring files`);
    }
    const removedSpelling = await run(["skill", "create-t3-shade", "--json"]);
    assert.equal(removedSpelling.status, 1);
    assert.equal(removedSpelling.stdout, "");
    assert.equal(JSON.parse(removedSpelling.stderr).error.code, "USAGE");

    const shadeHelp = JSON.parse(await success(["help", "install", "--json"]));
    assert.equal(shadeHelp.command, "install");
    assert.match(shadeHelp.help, /--dry-run/);
    assert.match(shadeHelp.help, /--dir/);
    const index = JSON.parse(await success(["build", "--json"], repo));
    assert.equal(index.shadeCount, 1);
    assert.equal(index.shades[0].id, "release-fixture");
    assert.equal(index.shades[0].hasBackground, true);
    assert.equal(index.shades[0].backgroundSizeBytes, VALID_JPG_BYTES.length);
    for (const role of ["canvas", "text", "surface", "sidebar", "accent", "messageAction"]) {
      assert.match(index.shades[0].swatches.base[role], /^oklch\(/, `Build must populate ${role}, including omitted palette defaults`);
    }
    const preview = JSON.parse(await success(["install", "release-fixture", "--local", "--dir", destination, "--dry-run", "--json"], repo));
    assert.equal(preview.status, "dry-run");
    assert.equal(preview.source.mode, "local");
    assert.equal(preview.source.root, repo);
    assert.equal(preview.source.repository, index.repository);
    assert.equal(preview.themesDir, destination);
    assert.equal(preview.backgroundPath, path.join(destination, "release-fixture.jpg"));
    assert.deepEqual(preview.changes.map((change: { path: string; action: string }) => ({ path: change.path, action: change.action })).sort((a: { path: string }, b: { path: string }) => a.path.localeCompare(b.path)), [
      { path: path.join(destination, "release-fixture.jpg"), action: "create" },
      { path: path.join(destination, "release-fixture.json"), action: "create" }
    ].sort((a, b) => a.path.localeCompare(b.path)));
    assert.equal(existsSync(destination), false, "A preview must leave its destination absent");

    const malformed = path.join(cwd, "malformed.json");
    await writeFile(malformed, "{malformed fixture");
    const failure = await run(["validate", malformed, "--json"]);
    assert.equal(failure.status, 1);
    assert.equal(failure.stdout, "");
    const diagnostic = JSON.parse(failure.stderr);
    assert.equal(diagnostic.schemaVersion, 1);
    assert.equal(diagnostic.error.code, "INVALID_JSON");
    assert.equal(diagnostic.error.details.path, malformed);
    assert.equal(diagnostic.error.details.effect, "none");
    assert.equal(await readFile(malformed, "utf8"), "{malformed fixture");
    assert.equal(await readFile(path.join(shade, "theme.json"), "utf8"), theme);
    assert.equal(await readFile(path.join(shade, "shade.json"), "utf8"), metadata);
    assert.deepEqual(await readFile(path.join(shade, "background.jpg")), VALID_JPG_BYTES);
    assert.equal(existsSync(destination), false);
    return {
      executed: true, dependencyMode: "reused-installed", executable: staged.executable,
      cli: { version: staged.cliVersion, path: staged.cliRoot }, core: { version: staged.coreVersion, path: staged.coreRoot },
      runtime: { executable: process.execPath, bunVersion: Bun.version, platform: process.platform, arch: process.arch },
      runtimeRoot, runtimeDependencies: staged.runtimeDependencies, resourceLayout,
      checks: [
        "archive-version", "parent-and-scoped-help", "both-skills-and-companions", "skill-preview-install-repeat-conflict-force",
        "removed-singular-route", "image-backed-build", "palette-defaults", "native-image-preview", "absent-destination",
        "unchanged-destination-preview", "json-failure"
      ],
      stagingRemoved: true
    };
  } finally { await staged.cleanup(); }
}
