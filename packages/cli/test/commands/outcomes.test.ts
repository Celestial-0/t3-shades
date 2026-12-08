import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { cli, cliAsync, cliFixture, files, registryServer } from "../support/cli-process.js";

test("parser failures honor JSON intent without treating inline values or operands as flags", async () => {
  const f = await cliFixture();
  try {
    const before = await files(f.root);
    const result = cli(["list", "--query", "--json"], f.repo);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    const diagnostic = JSON.parse(result.stderr);
    assert.equal(diagnostic.schemaVersion, 1);
    assert.equal(diagnostic.error.code, "USAGE");
    assert.equal(diagnostic.error.details.effect, "none");
    assert.match(diagnostic.error.message, /query/);
    for (const argv of [["list", "--query=--json", "--unknown"], ["list", "--", "--json"]]) {
      const human = cli(argv, f.repo);
      assert.equal(human.status, 1);
      assert.equal(human.stdout, "");
      assert.match(human.stderr, /^Error:/);
    }
    assert.deepEqual(await files(f.root), before);
  } finally { await f.cleanup(); }
});

test("an invalid selected registry reports source context without hiding malformed JSON", async () => {
  const f = await cliFixture();
  const server = await registryServer("{}");
  try {
    for (const [bytes, code] of [["{}", "SOURCE_INVALID"], ["{", "INVALID_JSON"]]) {
      server.setBody(bytes);
      const before = await files(f.root);
      const result = await cliAsync(["list", "--json"], f.repo, { T3_SHADES_REGISTRY_URL: server.url });
      assert.equal(result.status, 1);
      assert.equal(result.stdout, "");
      const { error } = JSON.parse(result.stderr);
      assert.equal(error.code, code);
      assert.equal(error.details.url, server.url);
      assert.equal(error.details.effect, "none");
      assert.deepEqual(await files(f.root), before);
    }
  } finally { await server.close(); await f.cleanup(); }
});

test("strict warning-only Shade and collection JSON reports fail without changing issue severity", async () => {
  const f = await cliFixture();
  try {
    const theme = JSON.parse(f.theme);
    theme.colors.text = "black";
    await writeFile(path.join(f.shade, "theme.json"), JSON.stringify(theme));
    const before = await files(f.root);
    for (const target of [f.shade, f.repo]) {
      const json = cli(["validate", target, "--strict", "--json"], f.root);
      assert.equal(json.status, 1);
      assert.equal(json.stderr, "");
      const report = JSON.parse(json.stdout);
      assert.equal(report.valid, false);
      assert.equal(report.errorCount, 0);
      assert.ok(report.warningCount > 0);
      const shade = report.shade ?? report.all.results[0];
      assert.equal(shade.valid, true);
      assert.ok(shade.issues.every((issue: { severity: string }) => issue.severity === "warning"));
    }
    assert.deepEqual(await files(f.root), before);
  } finally { await f.cleanup(); }
});

test("schema failures retain complete stdout reports for validation and coded issues for installation", async () => {
  const f = await cliFixture();
  try {
    const file = path.join(f.source, "frost.json");
    await writeFile(file, '{"version":999}');
    const before = await files(f.root);
    const report = cli(["validate", file, "--json"], f.root);
    assert.equal(report.status, 1);
    assert.equal(report.stderr, "");
    const data = JSON.parse(report.stdout);
    assert.equal(data.mode, "theme-file");
    assert.equal(data.valid, false);
    assert.ok(data.issues.length > 0);
    assert.ok(data.issues.every((issue: { severity: string; code: string }) => issue.severity === "error" && issue.code));
    const install = cli(["install", "frost", "--from", f.source, "--dir", path.join(f.root, "themes"), "--json"], f.root);
    assert.equal(install.status, 1);
    assert.equal(install.stdout, "");
    const { error } = JSON.parse(install.stderr);
    assert.equal(error.code, "VALIDATION_FAILED");
    assert.equal(error.details.path, file);
    assert.deepEqual(error.details.issues, data.issues);
    assert.equal(error.details.effect, "none");
    assert.deepEqual(await files(f.root), before);
  } finally { await f.cleanup(); }
});

test("a missing personal input reports its path without publishing destination files", async () => {
  const f = await cliFixture();
  try {
    const before = await files(f.root);
    const source = path.join(f.root, "missing-source");
    const result = cli(["install", "frost", "--from", source, "--dir", path.join(f.root, "themes"), "--json"], f.root);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    const { error } = JSON.parse(result.stderr);
    assert.equal(error.code, "INPUT_MISSING");
    assert.equal(error.details.path, path.join(source, "frost.json"));
    assert.equal(error.details.effect, "none");
    assert.deepEqual(await files(f.root), before);
  } finally { await f.cleanup(); }
});

test("build retains complete source-validation and configuration diagnostics before writing", async () => {
  const f = await cliFixture();
  try {
    await writeFile(path.join(f.shade, "theme.json"), '{"version":999}');
    const before = await files(f.root);
    const result = cli(["build", "--json"], f.repo);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    const diagnostic = JSON.parse(result.stderr).error;
    assert.equal(diagnostic.code, "SOURCE_INVALID");
    assert.equal(diagnostic.details.root, f.repo);
    assert.equal(diagnostic.details.effect, "none");
    assert.equal(diagnostic.details.validation.valid, false);
    assert.ok(diagnostic.details.validation.errorCount > 0);
    assert.equal(diagnostic.details.validation.results[0].id, "frost");
    assert.deepEqual(await files(f.root), before);
    await writeFile(path.join(f.shade, "theme.json"), f.theme);
    const configBefore = await files(f.root);
    const config = cli(["build", "--json"], f.repo, { T3_SHADES_REPO: "invalid repository" });
    assert.equal(config.status, 1);
    assert.equal(config.stdout, "");
    const { error } = JSON.parse(config.stderr);
    assert.equal(error.code, "SOURCE_CONFIG_INVALID");
    assert.equal(error.details.repository, "invalid repository");
    assert.equal(error.details.effect, "none");
    assert.deepEqual(await files(f.root), configBefore);
  } finally { await f.cleanup(); }
});
