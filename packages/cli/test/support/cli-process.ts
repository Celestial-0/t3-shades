import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Set this to the built bin to run the same executable contract after the ordinary build.
const bin = process.env.T3_SHADES_TEST_BIN ?? fileURLToPath(new URL("../../src/bin.ts", import.meta.url));
let runtimeCache: string | undefined;

function cacheDirectory(temporaryRoot: string) {
  if (!runtimeCache) {
    runtimeCache = realpathSync(mkdtempSync(path.join(temporaryRoot, "t3 cli runtime cache ")));
    const owned = runtimeCache;
    process.once("exit", () => rmSync(owned, { recursive: true, force: true }));
  }
  return runtimeCache;
}

function processContext(env: NodeJS.ProcessEnv) {
  const isolated = { ...process.env };
  for (const key of Object.keys(isolated)) {
    const upper = key.toUpperCase();
    if (upper.startsWith("T3_SHADES_") || upper.startsWith("BUN_") || upper.startsWith("TS_NODE_") || upper.startsWith("TSX_") ||
        ["T3_THEMES_DIR", "T3_USERDATA_DIR", "GITHUB_USER", "NODE_OPTIONS", "NODE_PATH", "NPM_CONFIG_NODE_OPTIONS", "NPM_PACKAGE_VERSION",
          "LD_PRELOAD", "LD_AUDIT", "LD_LIBRARY_PATH", "DYLD_INSERT_LIBRARIES", "DYLD_LIBRARY_PATH", "DYLD_FRAMEWORK_PATH"].includes(upper)) delete isolated[key];
  }
  const temporaryRoot = process.platform === "win32" && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Temp", "opencode") : os.tmpdir();
  mkdirSync(temporaryRoot, { recursive: true });
  const root = realpathSync(mkdtempSync(path.join(temporaryRoot, "t3 cli process ")));
  const home = path.join(root, "home");
  const cache = cacheDirectory(temporaryRoot);
  mkdirSync(home);
  return {
    env: { ...isolated, HOME: home, USERPROFILE: home, HOMEDRIVE: path.parse(home).root.replace(/[\\/]$/, ""),
      HOMEPATH: home.slice(path.parse(home).root.length - 1), APPDATA: home, LOCALAPPDATA: home,
      XDG_CONFIG_HOME: home, XDG_DATA_HOME: home, XDG_STATE_HOME: home, XDG_CACHE_HOME: cache,
      TMP: root, TEMP: root, TMPDIR: root, BUN_RUNTIME_TRANSPILER_CACHE_PATH: cache, BUN_INSTALL_CACHE_DIR: cache,
      T3_THEMES_DIR: path.join(root, "themes"), T3_USERDATA_DIR: path.join(root, "userdata"), ...env },
    cleanup: () => rmSync(root, { recursive: true, force: true })
  };
}

export function cli(argv: string[], cwd: string, env: NodeJS.ProcessEnv = {}, executable = bin) {
  const context = processContext(env);
  try {
    const child = spawnSync(process.execPath, [executable, ...argv], {
      cwd, env: context.env, encoding: "utf8", timeout: 8_000, killSignal: "SIGKILL", maxBuffer: 2 * 1024 * 1024
    });
    assert.ifError(child.error);
    assert.equal(child.signal, null, child.stderr);
    assert.ok(Number.isInteger(child.status), "CLI harness: missing process status");
    return { status: child.status, stdout: child.stdout, stderr: child.stderr };
  } finally { context.cleanup(); }
}

// Keep the parent event loop available to serve a controlled index response.
export function cliAsync(argv: string[], cwd: string, env: NodeJS.ProcessEnv = {}, executable = bin,
  bounds: { timeoutMs?: number; maxBuffer?: number } = {}): Promise<{ status: number; stdout: string; stderr: string }> {
  const context = processContext(env);
  return new Promise((resolve, reject) => {
    try {
      const timeoutMs = bounds.timeoutMs ?? 8_000;
      const maxBuffer = bounds.maxBuffer ?? 2 * 1024 * 1024;
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || !Number.isSafeInteger(maxBuffer) || maxBuffer <= 0) throw new Error("Invalid child process bounds");
      execFile(process.execPath, [executable, ...argv], {
        cwd, env: context.env, encoding: "utf8", timeout: timeoutMs, killSignal: "SIGKILL", maxBuffer
      }, (error, stdout, stderr) => {
        context.cleanup();
        // The callback runs after the process is reaped and both streams are closed.
        if (error && (error.killed || error.signal || typeof error.code !== "number")) {
          reject(new Error(`CLI harness failed (${executable} ${argv.join(" ")}): ${error.message}\n${stdout}${stderr}`, { cause: error }));
        } else resolve({ status: typeof error?.code === "number" ? error.code : 0, stdout, stderr });
      });
    } catch (cause) {
      context.cleanup();
      reject(new Error(`CLI harness failed (${executable} ${argv.join(" ")}): ${(cause as Error).message}`, { cause }));
    }
  });
}

export async function registryServer(initialBody: string) {
  let body = initialBody;
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url!);
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return {
    url: `http://127.0.0.1:${address.port}/registry.json`, requests,
    setBody(value: string) { body = value; },
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  };
}

export async function cliFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-shades-command-"));
  const repo = path.join(root, "repo");
  const source = path.join(root, "personal");
  const shade = path.join(repo, "shades", "frost");
  await mkdir(shade, { recursive: true });
  await mkdir(source);
  const theme = JSON.stringify({ version: 1, name: "Frost", appearance: "dark", colors: { canvas: "black", text: "white" } });
  await writeFile(path.join(source, "frost.json"), theme);
  await writeFile(path.join(shade, "theme.json"), theme);
  await writeFile(path.join(shade, "shade.json"), JSON.stringify({ schemaVersion: 1, id: "frost", name: "Frost", tagline: "Cold blue", author: { github: "Celestial-0" }, tags: ["dark"], license: "MIT", createdAt: "2026-12-03" }));
  await writeFile(path.join(repo, "package.json"), '{"name":"fixture"}');
  return { root, repo, source, shade, theme, cleanup: () => rm(root, { recursive: true, force: true }) };
}

export async function files(root: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      result[`${entry.name}/`] = "directory";
      for (const [name, bytes] of Object.entries(await files(path.join(root, entry.name)))) result[`${entry.name}/${name}`] = bytes;
    } else result[entry.name] = (await readFile(path.join(root, entry.name))).toString("base64");
  }
  return result;
}
