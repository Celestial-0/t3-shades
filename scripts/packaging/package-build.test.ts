import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyCliRelease } from "./verify-cli-release";

const sourceRoot = fileURLToPath(new URL("../../", import.meta.url));
const packageNames = ["core", "cli"] as const;
const retiredModule = "retired-build-fixture";
const outputSuffixes = [".js", ".js.map", ".d.ts", ".d.ts.map"];

async function command(root: string, args: string[]) {
  const child = Bun.spawn([process.execPath, ...args], {
    cwd: root,
    env: { ...process.env, TURBO_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1" },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  const output = stdout + stderr;
  if (exitCode !== 0) throw new Error(`bun ${args.join(" ")} failed:\n${output}`);
  return output;
}

async function fixture() {
  const temporaryRoot =
    process.platform === "win32" && process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "Temp", "opencode")
      : tmpdir();
  await mkdir(temporaryRoot, { recursive: true });
  const root = await mkdtemp(path.join(temporaryRoot, "t3-package-build-"));
  try {
    const manifest = JSON.parse(await readFile(path.join(sourceRoot, "package.json"), "utf8"));
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "t3-package-build-fixture",
      private: true,
      packageManager: manifest.packageManager,
      workspaces: ["packages/*"],
    }));
    for (const file of ["tsconfig.base.json", "bun.lock"]) {
      await cp(path.join(sourceRoot, file), path.join(root, file));
    }
    await writeFile(path.join(root, ".gitignore"), "node_modules/\n.turbo/\ndist/\ndist-test/\n");
    await symlink(path.join(sourceRoot, "node_modules"), path.join(root, "node_modules"), "junction");
    for (const name of packageNames) {
      const target = path.join(root, "packages", name);
      await mkdir(target, { recursive: true });
      for (const file of ["src", "package.json", "tsconfig.json", "README.md", "LICENSE"]) {
        await cp(path.join(sourceRoot, "packages", name, file), path.join(target, file), { recursive: true });
      }
      await mkdir(path.join(target, "dist-test"));
      await writeFile(path.join(target, "dist-test", "keep.txt"), "unrelated test output\n");
    }
    const cliModules = path.join(root, "packages/cli/node_modules/@t3-shades");
    await mkdir(cliModules, { recursive: true });
    await symlink(path.join(root, "packages/core"), path.join(cliModules, "core"), "junction");
    return root;
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

async function outputTree(directory: string, prefix = ""): Promise<Record<string, string>> {
  const tree: Record<string, string> = {};
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix + entry.name;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      Object.assign(tree, await outputTree(absolute, relative + "/"));
    } else {
      tree[relative] = createHash("sha256").update(await readFile(absolute)).digest("hex");
    }
  }
  return tree;
}

async function buildPackages(root: string) {
  for (const name of packageNames) {
    await command(path.join(root, "packages", name), ["run", "build"]);
  }
}

async function expectCurrentPackage(root: string, name: typeof packageNames[number]) {
  const directory = path.join(root, "packages", name);
  const tree = await outputTree(path.join(directory, "dist"));
  const files = Object.keys(tree);
  for (const suffix of outputSuffixes) {
    expect(files).toContain(`index${suffix}`);
    expect(files).not.toContain(`${retiredModule}${suffix}`);
    expect(files).not.toContain(`obsolete-flat-fixture${suffix}`);
    if (name === "cli") expect(files).toContain(`bin${suffix}`);
  }
  expect(await readFile(path.join(directory, "dist-test/keep.txt"), "utf8")).toBe("unrelated test output\n");
  const listing = await command(directory, ["pm", "pack", "--dry-run", "--ignore-scripts"]);
  expect(listing).toContain("dist/index.js");
  expect(listing).toContain("dist/index.d.ts");
  if (name === "cli") expect(listing).toContain("dist/bin.js");
  expect(listing).not.toContain(retiredModule);
  expect(listing).not.toContain("obsolete-flat-fixture");
  expect((await readdir(directory)).filter((file) => file.endsWith(".tgz"))).toEqual([]);
  return tree;
}

async function currentPackages(root: string) {
  const trees = [];
  for (const name of packageNames) trees.push(await expectCurrentPackage(root, name));
  return trees;
}

test("direct package builds remove retired modules and preserve current package contents", async () => {
  const root = await fixture();
  try {
    for (const name of packageNames) {
      await writeFile(path.join(root, "packages", name, "src", `${retiredModule}.ts`), "export const retired = true;\n");
    }
    await buildPackages(root);
    for (const name of packageNames) {
      const directory = path.join(root, "packages", name);
      expect(await readFile(path.join(directory, "dist", `${retiredModule}.js`), "utf8")).toContain("retired");
      await rm(path.join(directory, "src", `${retiredModule}.ts`));
    }
    await buildPackages(root);
    const reused = await currentPackages(root);
    await buildPackages(root);
    expect(await currentPackages(root)).toEqual(reused);
    for (const name of packageNames) await rm(path.join(root, "packages", name, "dist"), { recursive: true });
    await buildPackages(root);
    expect(await currentPackages(root)).toEqual(reused);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);

test("release archives install and run outside the workspace with complete verified Shade bytes", async () => {
  const root = await fixture();
  const consumer = await mkdtemp(path.join(path.dirname(root), "t3-packed-consumer-"));
  const sourceFiles = new Map<string, Uint8Array>();
  for (const relative of ["registry/index.json", "shades/doctor-doom/theme.json", "shades/doctor-doom/background.jpg"]) {
    sourceFiles.set(`/${relative}`, await readFile(path.join(sourceRoot, relative)));
  }
  const requested: string[] = [];
  let corruptTheme = false;
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
    const relative = new URL(request.url).pathname.replace("/Celestial-0/t3-shades/main", "");
    requested.push(relative);
    const bytes = sourceFiles.get(relative);
    if (!bytes) return new Response("Not found", { status: 404 });
    return new Response(corruptTheme && relative.endsWith("theme.json") ? "{}" : new Uint8Array(bytes));
  } });
  try {
    await command(root, [path.join(sourceRoot, "scripts/packaging/prepare-cli-release.ts")]);
    const output = path.join(root, "dist/releases");
    const release = JSON.parse(await readFile(path.join(output, "release.json"), "utf8"));
    expect(release.packages.map((pkg: { name: string }) => pkg.name)).toEqual(["@t3-shades/core", "t3-shades"]);
    expect(release.packages.map((pkg: { version: string }) => pkg.version)).toEqual(["0.0.1", "0.0.1"]);
    const archives = release.packages.map((pkg: { archive: string }) => path.join(output, pkg.archive));
    const verifier = path.join(sourceRoot, "scripts/packaging/verify-cli-release.ts");
    expect(JSON.parse(await command(root, [verifier])).publicVerified).toBe(false);
    const originalArchive = await readFile(archives[1]);
    try {
      await writeFile(archives[1], "tampered archive");
      await expect(command(root, [verifier])).rejects.toThrow("Archive differs from release manifest");
    } finally {
      await writeFile(archives[1], originalArchive);
    }
    const publishedRevision = "d".repeat(40);
    const publishedRegistry = JSON.parse(Buffer.from(sourceFiles.get("/registry/index.json")!).toString("utf8"));
    publishedRegistry.shades = publishedRegistry.shades.filter((shade: { id: string }) => shade.id === "doctor-doom");
    publishedRegistry.shadeCount = 1;
    publishedRegistry.sourceRevision = publishedRevision;
    const publishedMetadata: Record<string, unknown> = {};
    for (const pkg of release.packages) {
      const files = await new Bun.Archive(await readFile(path.join(output, pkg.archive))).files();
      publishedMetadata[pkg.name] = { ...JSON.parse(await files.get("package/package.json")!.text()), dist: { integrity: pkg.integrity } };
    }
    const originalFetch = globalThis.fetch;
    const publicRequests: string[] = [];
    try {
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        publicRequests.push(url);
        if (url.startsWith("https://registry.npmjs.org/")) {
          return Response.json(publishedMetadata[url.includes("%2F") ? "@t3-shades/core" : "t3-shades"]);
        }
        if (url === "https://celestial-0.github.io/t3-shades/marketplace/registry.json") return Response.json(publishedRegistry);
        const prefix = `https://raw.githubusercontent.com/Celestial-0/t3-shades/${publishedRevision}`;
        const bytes = url.startsWith(prefix) ? sourceFiles.get(url.slice(prefix.length)) : undefined;
        if (!bytes) throw new Error(`Public verification selected an unpublished source: ${url}`);
        return new Response(new Uint8Array(bytes));
      }) as typeof fetch;
      expect((await verifyCliRelease(output, { public: true, repository: "Celestial-0/t3-shades" })).publicVerified).toBe(true);
      expect(publicRequests).toContain(`https://raw.githubusercontent.com/Celestial-0/t3-shades/${publishedRevision}/shades/doctor-doom/theme.json`);
    } finally {
      globalThis.fetch = originalFetch;
    }
    await writeFile(path.join(consumer, "package.json"), JSON.stringify({
      name: "isolated-shade-consumer", private: true, type: "module",
      dependencies: { "t3-shades": `file:${archives[1].replaceAll("\\", "/")}` },
      overrides: { "@t3-shades/core": `file:${archives[0].replaceAll("\\", "/")}` },
    }));
    await command(consumer, ["install", "--production", "--ignore-scripts", "--no-progress", "--registry=https://registry.npmjs.org"]);
    const { realpath } = await import("node:fs/promises");
    for (const name of ["t3-shades", "@t3-shades/core"]) {
      const installed = path.join(consumer, "node_modules", name);
      expect((await realpath(installed)).startsWith(consumer + path.sep)).toBe(true);
      expect((await readFile(path.join(installed, "LICENSE"), "utf8"))).toContain("MIT License");
      expect((await readFile(path.join(installed, "README.md"), "utf8"))).toContain(name);
    }
    const installedCli = JSON.parse(await readFile(path.join(consumer, "node_modules/t3-shades/package.json"), "utf8"));
    expect(installedCli.dependencies["@t3-shades/core"]).toBe("0.0.1");
    expect(await command(consumer, ["--bun", "t3-shades", "--help"])).toContain("T3 Shades CLI");
    expect((await command(consumer, ["-e", 'import { installShade } from "t3-shades"; import { parseRegistryIndex } from "@t3-shades/core"; console.log(typeof installShade, typeof parseRegistryIndex);'])).trim()).toBe("function function");
    const preload = path.join(consumer, "source-fixture.ts");
    await writeFile(preload, `const original = globalThis.fetch; globalThis.fetch = (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.origin === "https://raw.githubusercontent.com") return original(new URL(url.pathname, ${JSON.stringify(server.url.origin)}), init);
      return original(input, init);
    };`);
    const binary = path.join(consumer, "node_modules/t3-shades/dist/bin.js");
    const themes = path.join(consumer, "themes");
    async function invoke(args: string[]) {
      const child = Bun.spawn([process.execPath, "--preload", preload, binary, ...args], {
        cwd: consumer,
        env: { ...process.env, NODE_PATH: "", T3_SHADES_REPO: "Celestial-0/t3-shades", T3_SHADES_BRANCH: "main", T3_SHADES_REGISTRY_URL: `${server.url.origin}/registry/index.json` },
        stdout: "pipe", stderr: "pipe",
      });
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
      ]);
      return { stdout, stderr, exitCode };
    }
    expect((await invoke(["--help"])).exitCode).toBe(0);
    const info = await invoke(["info", "doctor-doom"]);
    expect(info.exitCode, info.stderr).toBe(0);
    expect(info.stdout).toContain("Primary release command: bunx t3-shades@latest install doctor-doom");
    const prompt = await invoke(["prompt", "doctor-doom"]);
    expect(prompt.exitCode, prompt.stderr).toBe(0);
    expect(prompt.stdout).toContain("First run: bunx t3-shades@latest install doctor-doom");
    expect(prompt.stdout).toContain("Stop on any package, registry, hash or validation failure");
    const args = ["install", "doctor-doom", "--dir", themes, "--json"];
    corruptTheme = true;
    const invalid = await invoke([...args, "--dry-run"]);
    expect(invalid.exitCode).toBe(1);
    expect(invalid.stderr).toContain("SHA-256 mismatch");
    expect(await Bun.file(path.join(themes, "doctor-doom.json")).exists()).toBe(false);
    corruptTheme = false;
    const dryRun = await invoke([...args, "--dry-run"]);
    expect(dryRun.exitCode, dryRun.stderr).toBe(0);
    expect(JSON.parse(dryRun.stdout).status).toBe("dry-run");
    expect(await Bun.file(path.join(themes, "doctor-doom.json")).exists()).toBe(false);
    await expect(readdir(themes)).rejects.toThrow();
    const installed = await invoke(args);
    expect(installed.exitCode, installed.stderr).toBe(0);
    expect(JSON.parse(installed.stdout).status).toBe("installed");
    expect(await readFile(path.join(themes, "doctor-doom.json"))).toEqual(Buffer.from(sourceFiles.get("/shades/doctor-doom/theme.json")!));
    expect(await readFile(path.join(themes, "doctor-doom.jpg"))).toEqual(Buffer.from(sourceFiles.get("/shades/doctor-doom/background.jpg")!));
    expect(JSON.parse((await invoke(args)).stdout).status).toBe("up-to-date");
    await writeFile(path.join(themes, "doctor-doom.json"), "user changes\n");
    const overwrite = await invoke(args);
    expect(overwrite.exitCode).toBe(1);
    expect(overwrite.stderr).toContain("local differences");
    expect(await readFile(path.join(themes, "doctor-doom.json"), "utf8")).toBe("user changes\n");
    await writeFile(path.join(themes, "unrelated.json"), "keep me\n");
    const removed = await invoke(["uninstall", "doctor-doom", "--dir", themes, "--json"]);
    expect(removed.exitCode, removed.stderr).toBe(0);
    expect(JSON.parse(removed.stdout).removed).toHaveLength(2);
    expect(await readFile(path.join(themes, "unrelated.json"), "utf8")).toBe("keep me\n");
    expect(requested).toContain("/shades/doctor-doom/theme.json");
    expect(requested).toContain("/shades/doctor-doom/background.jpg");
    const firstRelease = await outputTree(output);
    const cliManifestFile = path.join(root, "packages/cli/package.json");
    const cliManifest = await readFile(cliManifestFile, "utf8");
    try {
      await writeFile(cliManifestFile, JSON.stringify({ ...JSON.parse(cliManifest), version: "0.0.2" }));
      await expect(command(root, [path.join(sourceRoot, "scripts/packaging/prepare-cli-release.ts")]))
        .rejects.toThrow("matching public Core and CLI release versions");
      expect(await outputTree(output)).toEqual(firstRelease);
    } finally {
      await writeFile(cliManifestFile, cliManifest);
    }
    await command(root, [path.join(sourceRoot, "scripts/packaging/prepare-cli-release.ts")]);
    expect(await outputTree(output)).toEqual(firstRelease);
  } finally {
    await server.stop(true);
    await rm(consumer, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);

test("direct package packing builds current output through prepack hooks", async () => {
  const root = await fixture();
  const output = path.join(root, "archives");
  try {
    await mkdir(output);
    for (const name of packageNames) {
      const directory = path.join(root, "packages", name);
      expect(await Bun.file(path.join(directory, "dist/index.js")).exists()).toBe(false);
      await command(directory, ["pm", "pack", "--destination", output]);
      expect(await Bun.file(path.join(directory, "dist/index.js")).exists()).toBe(true);
    }
    expect((await readdir(output)).sort()).toEqual(["t3-shades-0.0.1.tgz", "t3-shades-core-0.0.1.tgz"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);

async function turboBuild(root: string) {
  const summaryDirectory = path.join(root, ".turbo/runs");
  await mkdir(summaryDirectory, { recursive: true });
  const previous = new Set(await readdir(summaryDirectory));
  const output = await command(root, [
    "--bun",
    path.join(sourceRoot, "node_modules/turbo/bin/turbo"),
    "run", "build", "--cache=local:rw", "--summarize",
  ]);
  const summaries = (await readdir(summaryDirectory)).filter((file) => file.endsWith(".json") && !previous.has(file));
  if (summaries.length !== 1) throw new Error(`Expected one new Turbo run summary:\n${output}`);
  const summary = JSON.parse(await readFile(path.join(summaryDirectory, summaries[0]), "utf8"));
  const tasks = summary.tasks as {
    taskId: string;
    dependencies: string[];
    cache: { status: string };
  }[];
  return { output, tasks };
}

test("Turbo cache restoration prunes reused package output and retains upstream build ordering", async () => {
  const root = await fixture();
  try {
    await writeFile(path.join(root, "record-build.ts"), `import { appendFileSync } from "node:fs";
      const name = process.argv[2];
      const log = new URL("./build-order.log", import.meta.url);
      appendFileSync(log, name + ":start\\n");
      const child = Bun.spawn([process.execPath, "run", "build:actual"], { stdout: "inherit", stderr: "inherit" });
      const code = await child.exited;
      if (code === 0) appendFileSync(log, name + ":end\\n");
      process.exitCode = code;
    `);
    for (const name of packageNames) {
      const filename = path.join(root, "packages", name, "package.json");
      const manifest = JSON.parse(await readFile(filename, "utf8"));
      manifest.scripts["build:actual"] = manifest.scripts.build;
      manifest.scripts.build = `bun ../../record-build.ts ${name}`;
      await writeFile(filename, JSON.stringify(manifest));
    }
    const config = JSON.parse(await readFile(path.join(sourceRoot, "turbo.json"), "utf8"));
    // An untracked fixture has no Git inventory. Explicit source inputs keep
    // output pollution from changing the cache key we are testing.
    config.tasks.build.inputs = [
      "src/**", "package.json", "tsconfig.json", "$TURBO_ROOT$/tsconfig.base.json",
    ];
    await writeFile(path.join(root, "turbo.json"), JSON.stringify(config));
    for (const name of packageNames) {
      const directory = path.join(root, "packages", name, "dist");
      await mkdir(directory);
      for (const suffix of outputSuffixes) {
        await writeFile(path.join(directory, `obsolete-flat-fixture${suffix}`), "obsolete\n");
      }
    }
    const cold = await turboBuild(root);
    for (const taskId of ["@t3-shades/core#build", "t3-shades#build"]) {
      expect(cold.tasks.find((task) => task.taskId === taskId)?.cache.status).toBe("MISS");
    }
    const coreBuild = cold.tasks.find((task) => task.taskId === "@t3-shades/core#build")!;
    const cliBuild = cold.tasks.find((task) => task.taskId === "t3-shades#build")!;
    expect(cliBuild.dependencies).toContain(coreBuild.taskId);
    const buildOrder = await readFile(path.join(root, "build-order.log"), "utf8");
    expect(buildOrder.split("\n").filter(Boolean)).toEqual(["core:start", "core:end", "cli:start", "cli:end"]);
    const cleanTrees = await currentPackages(root);
    for (const name of packageNames) {
      const directory = path.join(root, "packages", name, "dist");
      // A warm build must restore missing current files as well as remove files
      // that were never part of the cached output.
      await rm(path.join(directory, "index.js"));
      for (const suffix of outputSuffixes) {
        await writeFile(path.join(directory, `obsolete-flat-fixture${suffix}`), "obsolete\n");
      }
    }
    const warm = await turboBuild(root);
    for (const taskId of ["@t3-shades/core#build", "t3-shades#build"]) {
      expect(warm.tasks.find((task) => task.taskId === taskId)?.cache.status).toBe("HIT");
    }
    expect(await readFile(path.join(root, "build-order.log"), "utf8")).toBe(buildOrder);
    expect(await currentPackages(root)).toEqual(cleanTrees);
    console.info("Package Turbo fixture: core/CLI cold MISS, warm HIT; restored trees match clean outputs.");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
