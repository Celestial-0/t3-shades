import { mock } from "bun:test";
import fs, { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFilesystemSnapshot } from "./filesystem-snapshot";

// Isolated process: schedule real source edits without leaking Bun's module mocks.
const originalReadFile = fs.readFile;
const filesystemBytes = createFilesystemSnapshot(originalReadFile);
const files = await import("../../../packages/core/src/files");
const originalReadBoundedFile = files.readBoundedFile;
const root = await mkdtemp(path.join(tmpdir(), "t3-verification-freshness-"));
const scenario = process.argv[2] ?? "manifest-bytes";
let armed = false;
let injected = false;
let before: Record<string, string> | undefined;

async function sourceShade(id: string) {
  const directory = path.join(root, "shades", id);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "shade.json"), JSON.stringify({
    schemaVersion: 1, id, name: "Minimal", tagline: "A simple palette",
    author: { github: "example" }, tags: ["dark"], license: "MIT", createdAt: "2026-12-03",
  }));
  await writeFile(path.join(directory, "theme.json"), JSON.stringify({
    version: 1, name: "Minimal", appearance: "dark", colors: { accent: "#336699" },
  }));
}

mock.module("node:fs/promises", () => ({
  ...fs,
  default: fs,
  readFile: (async (...args: Parameters<typeof readFile>) => {
    if (path.resolve(String(args[0])) === path.join(root, "apps/web/out/marketplace/registry.json")) {
      armed = true;
      if (scenario === "manifest-bytes" && !injected) {
        injected = true;
        const manifest = path.join(root, "shades/minimal/shade.json");
        await writeFile(manifest, Buffer.concat([await originalReadFile(manifest), Buffer.from("\n")]));
        before = await filesystemBytes(root);
      }
    }
    return originalReadFile(...args);
  }) as typeof readFile,
}));
mock.module(fileURLToPath(new URL("../../../packages/core/src/files.ts", import.meta.url)), () => ({
  ...files,
  readBoundedFile: async (file: string, limit: number, containedRoot?: string) => {
    const bytes = await originalReadBoundedFile(file, limit, containedRoot);
    if (scenario === "membership" && armed && !injected && file === path.join(root, "shades/minimal/theme.json")) {
      injected = true;
      await sourceShade("new-shade");
      before = await filesystemBytes(root);
    }
    return bytes;
  },
}));

try {
  await sourceShade("minimal");
  const { prepareMarketplace } = await import("../prepare-marketplace");
  const { verifyMarketplaceExport } = await import("../verify-marketplace-export");
  const { catalog, outputDirectory } = await prepareMarketplace(root);
  const out = path.join(root, "apps/web/out");
  await cp(outputDirectory, path.join(out, "marketplace"), { recursive: true });
  const shade = catalog.shades[0];
  const nav = '<a href="/">Browse</a><a href="/contribute/">Contribute</a>';
  await writeFile(path.join(out, "index.html"), `${nav}<h1>Find your next Shade.</h1><input id="shade-search"><a href="/shades/minimal/">Minimal</a>`);
  await mkdir(path.join(out, "shades/minimal"), { recursive: true });
  await writeFile(path.join(out, "shades/minimal/index.html"), nav + Object.values(shade.assets)
    .filter((asset) => asset && asset !== shade.assets.preview)
    .map((asset) => `<a href="${asset!.path}">${asset!.filename}</a><code>${asset!.sha256}</code>`).join(""));
  for (const route of ["contribute", "install", "about"]) {
    await mkdir(path.join(out, route));
    await writeFile(path.join(out, route, "index.html"), nav);
  }
  await writeFile(path.join(out, "404.html"), nav);
  let error: string | null = null;
  try {
    await verifyMarketplaceExport(root, "");
  } catch (failure) {
    error = (failure as Error).message;
  }
  console.log(JSON.stringify({
    injected,
    error,
    filesPreserved: before !== undefined && JSON.stringify(await filesystemBytes(root)) === JSON.stringify(before),
  }));
} finally {
  await rm(root, { recursive: true, force: true });
}
