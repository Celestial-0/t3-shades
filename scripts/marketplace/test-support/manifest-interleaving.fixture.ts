import { mock } from "bun:test";
import fs, {
  cp, mkdir, mkdtemp, readFile, rm, writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { createFilesystemSnapshot } from "./filesystem-snapshot";
import type { prepareMarketplace as PrepareMarketplace } from "../prepare-marketplace";

// This fixture always runs in a child process: Bun module mocks persist across imports.
const originalReadFile = fs.readFile;
const outputBytes = createFilesystemSnapshot(originalReadFile);
let trigger: string | undefined;
let target = "";
let replacement = "";
let injected = false;
mock.module("node:fs/promises", () => ({
  ...fs,
  default: fs,
  readFile: (async (...args: Parameters<typeof readFile>) => {
    if (!injected && trigger && path.resolve(String(args[0])) === trigger) {
      injected = true;
      await writeFile(target, replacement);
    }
    return originalReadFile(...args);
  }) as typeof readFile,
}));
const { prepareMarketplace } = await import("../prepare-marketplace");
const { verifyMarketplaceExport } = await import("../verify-marketplace-export");

async function exportPages(
  root: string,
  prepared: Awaited<ReturnType<typeof PrepareMarketplace>>,
) {
  const out = path.join(root, "apps/web/out");
  await rm(out, { recursive: true, force: true });
  await cp(prepared.outputDirectory, path.join(out, "marketplace"), {
    recursive: true,
  });
  const shade = prepared.catalog.shades[0];
  const nav = '<a href="/">Browse</a><a href="/contribute/">Contribute</a>';
  await writeFile(
    path.join(out, "index.html"),
    `${nav}<h1>Find your next Shade.</h1><input id="shade-search"><a href="/shades/minimal/">Minimal</a><a href="${shade.assets.bundle.path}">Download</a><img src="${shade.assets.preview!.path}">`,
  );
  await mkdir(path.join(out, "shades/minimal"), { recursive: true });
  await writeFile(
    path.join(out, "shades/minimal/index.html"),
    nav + Object.values(shade.assets)
      .filter((asset) => asset && asset !== shade.assets.preview)
      .map((asset) => `<a href="${asset!.path}">${asset!.filename}</a><code>${asset!.sha256}</code>`)
      .join(""),
  );
  await mkdir(path.join(out, "contribute"));
  await writeFile(path.join(out, "contribute/index.html"), nav);
  for (const route of ["install", "about"]) {
    await mkdir(path.join(out, route));
    await writeFile(path.join(out, route, "index.html"), nav);
  }
  await writeFile(path.join(out, "404.html"), nav);
  return out;
}

const root = await mkdtemp(path.join(tmpdir(), "t3-manifest-interleaving-"));
try {
  const directory = path.join(root, "shades/minimal");
  await mkdir(directory, { recursive: true });
  const manifest = {
    schemaVersion: 1,
    id: "minimal",
    name: "Minimal",
    tagline: "A simple palette",
    author: { github: "example", name: "Example" },
    tags: ["dark"],
    license: "MIT",
    createdAt: "2026-12-03",
    artwork: {
      file: "background.webp",
      source: "Original test pixels",
      credit: "Fixture author",
      license: "CC0",
    },
    compatibility: { t3CodeVersion: "0.1" },
  };
  target = path.join(directory, "shade.json");
  await writeFile(target, JSON.stringify(manifest));
  await writeFile(
    path.join(directory, "theme.json"),
    JSON.stringify({
      version: 1,
      name: "Minimal",
      appearance: "dark",
      colors: { accent: "#336699" },
      css: ".app { background-image: var(--theme-background-image); }",
    }),
  );
  await writeFile(
    path.join(directory, "background.webp"),
    await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#336699" },
    }).webp({ lossless: true }).toBuffer(),
  );
  const previous = await prepareMarketplace(root);
  await exportPages(root, previous);
  await verifyMarketplaceExport(root, "");
  replacement = JSON.stringify({
    ...manifest, author: { github: "different-owner" },
  });
  await writeFile(target, replacement);
  const out = await exportPages(root, await prepareMarketplace(root));
  await verifyMarketplaceExport(root, "");
  await writeFile(target, JSON.stringify(manifest));
  const before = await outputBytes(path.join(root, "apps"));
  trigger = path.resolve(path.join(out, "index.html"));
  let error: string | null = null;
  try {
    await verifyMarketplaceExport(root, "");
  } catch (failure) {
    error = (failure as Error).message;
  }
  console.log(JSON.stringify({
    injected,
    error,
    artifactsPreserved:
      JSON.stringify(await outputBytes(path.join(root, "apps"))) === JSON.stringify(before),
  }));
} finally {
  await rm(root, { recursive: true, force: true });
}
