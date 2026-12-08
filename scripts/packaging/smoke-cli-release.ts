import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cliAsync } from "../../packages/cli/test/support/cli-process";
import { VALID_JPG_BYTES } from "../../packages/cli/test/support/image-fixture";
import { stageCliRelease, type CandidateArchive } from "./stage-cli-release";

/** Executes only the original candidate's declared bin. No production workflow imports,
 * compilation, package installation, or remote source is involved in this journey. */
export async function smokeCliRelease(archives: readonly CandidateArchive[], runtimeRoot: string) {
  const staged = await stageCliRelease(archives, runtimeRoot);
  try {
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
    assert.match(await success(["--help"]), /Usage: t3-shades/);
    const help = JSON.parse(await success(["help", "install", "--json"]));
    assert.equal(help.command, "install");
    assert.match(help.help, /--dry-run/);
    assert.match(help.help, /--dir/);
    for (const [name, companion] of [["create-t3-shade", "theme-reference.md"], ["contribute-t3-shade", "pr-template.md"]]) {
      const skill = JSON.parse(await success(["skill", name, "--json"]));
      assert.equal(skill.name, name);
      // Both sections must contain the archived content, not just a section heading.
      for (const filename of ["SKILL.md", companion]) {
        const content = await readFile(path.join(staged.cliRoot, "skills", name, filename), "utf8");
        assert.ok(content.trim().length > 0);
        assert.ok(skill.content.includes(`<!-- ${filename} -->\n${content}`), `${name}: missing ${filename} section`);
      }
    }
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
      runtimeRoot, runtimeDependencies: staged.runtimeDependencies,
      checks: ["archive-version", "root-and-scoped-help", "both-skills-and-companions", "image-backed-build", "palette-defaults", "native-image-preview", "absent-destination", "json-failure"],
      stagingRemoved: true
    };
  } finally { await staged.cleanup(); }
}
