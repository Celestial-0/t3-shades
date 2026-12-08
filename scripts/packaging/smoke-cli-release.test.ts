import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { cliAsync } from "../../packages/cli/test/support/cli-process";
import { describeArchive } from "./release-packages";
import { linkRuntimeDependencies, safeArchiveFiles, stageCliRelease, type CandidateArchive } from "./stage-cli-release";
import { verifyCliRelease } from "./verify-cli-release";

async function fixture() {
  const temporaryRoot = process.platform === "win32" && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Temp", "opencode") : tmpdir();
  await mkdir(temporaryRoot, { recursive: true });
  const root = await realpath(await mkdtemp(path.join(temporaryRoot, "smoke refusal ")));
  return { root, cleanup: () => rm(root, { recursive: true, force: true }) };
}

async function candidate(coreDependencies: Record<string, string> = {}, cliDependencies: Record<string, string> = {}): Promise<CandidateArchive[]> {
  return Promise.all(["@t3-shades/core", "t3-shades"].map(async (name) => {
    const files: Record<string, string> = {
      "package/package.json": JSON.stringify({ name, version: "1.2.3", type: "module", publishConfig: { access: "public" },
        main: "./dist/index.js", types: "./dist/index.d.ts", exports: { ".": { import: "./dist/index.js", types: "./dist/index.d.ts" } },
        dependencies: name === "t3-shades" ? { "@t3-shades/core": "1.2.3", ...cliDependencies } : coreDependencies,
        ...(name === "t3-shades" ? { bin: { "t3-shades": "./dist/bin.js" } } : {}) }),
      "package/README.md": "Fixture", "package/LICENSE": "MIT", "package/dist/index.js": "export {};",
      "package/dist/index.d.ts": "export {};"
    };
    if (name === "t3-shades") Object.assign(files, {
      // Any attempt to run this structural-only fixture must fail rather than simulate a smoke success.
      "package/dist/bin.js": '#!/usr/bin/env bun\nthrow new Error("structural fixture must not execute");',
      "package/skills/create-t3-shade/SKILL.md": "Create", "package/skills/create-t3-shade/theme-reference.md": "Reference",
      "package/skills/contribute-t3-shade/SKILL.md": "Contribute", "package/skills/contribute-t3-shade/pr-template.md": "Template"
    });
    else files["package/dist/registry/palette-defaults.json"] = "{}";
    const bytes = await new Bun.Archive(files).bytes();
    return { bytes, descriptor: describeArchive(name, "1.2.3", `${name === "t3-shades" ? "cli" : "core"}.tgz`, bytes) };
  }));
}

function unsafeTar(name: string, type: string, link = "") {
  const tar = Buffer.alloc(1536);
  tar.write(name, 0, 100);
  tar.write("00000000000\0", 124);
  tar.write(type, 156);
  tar.write(link, 157, 100);
  tar.fill(32, 148, 156);
  const checksum = [...tar.subarray(0, 512)].reduce((sum, byte) => sum + byte, 0);
  tar.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148);
  return tar;
}

test("archive-only verification stays structural and selected --dir bytes are checked before smoke", async () => {
  const f = await fixture();
  try {
    const archives = await candidate();
    for (const archive of archives) await writeFile(path.join(f.root, archive.descriptor.archive), archive.bytes);
    await writeFile(path.join(f.root, "release.json"), JSON.stringify({ schemaVersion: 1, packages: archives.map((archive) => archive.descriptor) }));
    expect(await verifyCliRelease(f.root)).toEqual({ packagesVerified: 2, publicVerified: false });
    await writeFile(path.join(f.root, "cli.tgz"), "changed selected candidate");
    await expect(verifyCliRelease(f.root, { smoke: true, runtimeRoot: f.root })).rejects.toThrow("Archive differs from release manifest: cli.tgz");
  } finally { await f.cleanup(); }
});

test("tar safety refuses links, special entries and escaping paths hidden by regular-file listings", async () => {
  for (const bytes of [unsafeTar("package/dist/link", "2", "../../outside"), unsafeTar("package/hard", "1", "package/package.json"),
    unsafeTar("package/pipe", "6"), unsafeTar("package/path-metadata", "x")]) {
    await expect(safeArchiveFiles(bytes)).rejects.toThrow("Nonregular archive entry");
  }
  for (const name of ["/absolute", "package/../../outside", "package\\..\\outside", "package/C:/outside", "package/dist/NUL"]) {
    await expect(safeArchiveFiles(unsafeTar(name, "0"))).rejects.toThrow("Unsafe archive entry");
  }
  const duplicate = await new Bun.Archive({ "package/dist/A.js": "a", "package/dist/a.js": "b" }).bytes();
  await expect(safeArchiveFiles(duplicate)).rejects.toThrow("Duplicate archive entry");
});

test("staging preserves original internal bytes and resolves multiple external roots from archived Core", async () => {
  const f = await fixture();
  try {
    for (const name of ["smoke-external-one", "smoke-external-two"]) {
      const root = path.join(f.root, "packages", "core", "node_modules", name);
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "package.json"), JSON.stringify({ name, version: "1.0.0", type: "module", exports: "./entry.js" }));
      await writeFile(path.join(root, "entry.js"), "export {};");
    }
    const archives = await candidate({ "smoke-external-one": "^1.0.0", "smoke-external-two": "^1.0.0" });
    const staged = await stageCliRelease(archives, f.root);
    try {
      expect(path.relative(f.root, staged.root).startsWith("..")).toBe(true);
      expect(staged.root).toContain("t3 release smoke ");
      for (const [index, packageRoot] of [staged.coreRoot, staged.cliRoot].entries()) {
        const files = await new Bun.Archive(archives[index].bytes).files();
        for (const [name, file] of files) {
          expect(await readFile(path.join(packageRoot, ...name.split("/").slice(1)))).toEqual(Buffer.from(await file.arrayBuffer()));
        }
      }
      expect(await realpath(Bun.resolveSync("@t3-shades/core", staged.cliRoot))).toBe(path.join(staged.coreRoot, "dist", "index.js"));
      expect(staged.runtimeDependencies.map((item) => item.name)).toEqual(["smoke-external-one", "smoke-external-two"]);
    } finally { await staged.cleanup(); }
    expect(existsSync(staged.root)).toBe(false);
  } finally { await f.cleanup(); }
});

test("an apparently external dependency cannot link a public workspace package into the consumer", async () => {
  const f = await fixture();
  try {
    const workspace = path.join(f.root, "packages", "extra");
    const target = path.join(f.root, "packages", "core", "node_modules", "smoke-workspace");
    await mkdir(workspace, { recursive: true });
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(path.join(workspace, "package.json"), '{"name":"smoke-workspace","version":"1.0.0","type":"module","exports":"./entry.js"}');
    await writeFile(path.join(workspace, "entry.js"), "export {};");
    await symlink(workspace, target, process.platform === "win32" ? "junction" : "dir");
    await expect(stageCliRelease(await candidate({ "smoke-workspace": "^1.0.0" }), f.root)).rejects.toThrow("workspace package");
  } finally { await f.cleanup(); }
});

test("external resolution checks the real owning manifest and packed semver before linking", async () => {
  const f = await fixture();
  try {
    const root = path.join(f.root, "runtime", "packages", "core", "node_modules", "smoke-dependency");
    const extracted = path.join(f.root, "extracted core");
    await mkdir(root, { recursive: true });
    await mkdir(extracted);
    // Exports deliberately hide package.json; resolution must walk from the real entry.
    await writeFile(path.join(root, "package.json"), JSON.stringify({ name: "smoke-dependency", version: "2.0.0", type: "module", exports: "./entry.js" }));
    await writeFile(path.join(root, "entry.js"), "export {};");
    const pkg = { name: "@t3-shades/core", root: extracted, dependencies: { "smoke-dependency": "^1.0.0" } };
    await expect(linkRuntimeDependencies([pkg], path.join(f.root, "runtime"))).rejects.toThrow("does not satisfy ^1.0.0");
    expect(existsSync(path.join(extracted, "node_modules"))).toBe(false);
    pkg.dependencies["smoke-dependency"] = "^2.0.0";
    const result = await linkRuntimeDependencies([pkg], path.join(f.root, "runtime"));
    expect(result).toEqual([{ name: "smoke-dependency", version: "2.0.0", realPath: root, requiredBy: "@t3-shades/core", range: "^2.0.0" }]);
    expect(await realpath(Bun.resolveSync("smoke-dependency", extracted))).toBe(path.join(root, "entry.js"));
  } finally { await f.cleanup(); }
});

test("child environment strips inherited loaders/source and owns home, cache and destinations", async () => {
  const f = await fixture();
  const keys = ["NODE_OPTIONS", "NODE_PATH", "BUN_OPTIONS", "TS_NODE_PROJECT", "TSX_TSCONFIG_PATH", "T3_SHADES_REPO", "T3_SHADES_SOURCE_REVISION",
    "LD_PRELOAD", "DYLD_INSERT_LIBRARIES"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    const executable = path.join(f.root, "environment.ts");
    const observed = [...keys, "HOME", "USERPROFILE", "XDG_CACHE_HOME", "BUN_RUNTIME_TRANSPILER_CACHE_PATH", "T3_THEMES_DIR", "T3_USERDATA_DIR"];
    await writeFile(executable, `console.log(JSON.stringify(Object.fromEntries(${JSON.stringify(observed)}.map(key => [key, process.env[key]]))));`);
    for (const key of keys) process.env[key] = "must be removed";
    const result = await cliAsync([], f.root, {}, executable);
    expect(result.status).toBe(0);
    const env = JSON.parse(result.stdout);
    for (const key of keys) expect(env[key]).toBeUndefined();
    expect(env.HOME).toBe(env.USERPROFILE);
    expect(env.XDG_CACHE_HOME).toBe(env.BUN_RUNTIME_TRANSPILER_CACHE_PATH);
    expect(path.dirname(env.HOME)).toBe(path.dirname(env.T3_THEMES_DIR));
    expect(path.dirname(env.HOME)).toBe(path.dirname(env.T3_USERDATA_DIR));
    expect(existsSync(env.HOME)).toBe(false);
  } finally {
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
    await f.cleanup();
  }
});
