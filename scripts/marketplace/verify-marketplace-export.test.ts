import { expect, test } from "bun:test";
import {
  appendFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { unzipSync, zipSync } from "fflate";
import { prepareMarketplace } from "./prepare-marketplace";
import { verifyMarketplaceExport } from "./verify-marketplace-export";
import type { CatalogAsset, MarketplaceCatalog } from "../../apps/web/lib/core/catalog/catalog-types";

async function writeCatalog(root: string, catalog: unknown) {
  const bytes = JSON.stringify(catalog);
  for (const directory of ["out", "public"])
    await writeFile(path.join(root, "apps/web", directory, "marketplace/catalog.json"), bytes);
}

async function changeCatalog(
  root: string,
  change: (catalog: MarketplaceCatalog) => void,
) {
  const relative = "marketplace/catalog.json";
  const catalog = JSON.parse(
    await readFile(path.join(root, "apps/web/out", relative), "utf8"),
  ) as MarketplaceCatalog;
  change(catalog);
  await writeCatalog(root, catalog);
}

async function filesystemBytes(directory: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      for (const [relative, bytes] of Object.entries(await filesystemBytes(file)))
        result[`${entry.name}/${relative}`] = bytes;
    } else result[entry.name] = (await readFile(file)).toString("base64");
  }
  return result;
}

async function rehashDownload(root: string, out: string, asset: CatalogAsset, bytes: Uint8Array) {
  const sha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  await writeFile(path.join(out, asset.path.slice(1)), bytes);
  await changeCatalog(root, (catalog) => {
    for (const shade of catalog.shades) {
      for (const candidate of Object.values(shade.assets)) {
        if (candidate?.path === asset.path) Object.assign(candidate, { sizeBytes: bytes.length, sha256 });
      }
    }
  });
  const detail = path.join(out, "shades/minimal/index.html");
  await writeFile(detail, (await readFile(detail, "utf8")).replaceAll(asset.sha256, sha256));
}

async function sourceShade(root: string, id: string, artwork = false, normalized = false) {
  const source = path.join(root, "shades", id);
  await mkdir(source, { recursive: true });
  await writeFile(
    path.join(source, "shade.json"),
    JSON.stringify({
      schemaVersion: 1,
      id,
      name: normalized ? " Minimal " : "Minimal",
      tagline: normalized ? " A simple palette " : "A simple palette",
      author: { github: "example", ...(normalized ? { name: " Example " } : {}) },
      tags: normalized ? ["dark", "dark"] : ["dark"],
      license: normalized ? " MIT " : "MIT",
      createdAt: "2026-12-03",
      ...(normalized ? { description: " A test Shade ", compatibility: { t3CodeVersion: " 0.1 " } } : {}),
      ...(artwork ? { artwork: { file: "background.webp", source: "Original test pixels", credit: "Fixture author", license: "CC0" } } : {}),
    }),
  );
  await writeFile(
    path.join(source, "theme.json"),
    JSON.stringify({
      version: 1,
      name: "Minimal",
      appearance: "dark",
      colors: { accent: "#336699" },
      ...(artwork ? { css: ".app { background-image: var(--theme-background-image); }" } : {}),
    }),
  );
  if (artwork)
    await writeFile(path.join(source, "background.webp"), await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#336699" },
    }).webp({ lossless: true }).toBuffer());
}

async function exportPages(root: string, basePath = "", source?: { repository?: string; sourceRevision?: string }) {
  const { catalog, outputDirectory } = await prepareMarketplace(root, source);
  const out = path.join(root, "apps/web/out");
  await rm(out, { recursive: true, force: true });
  await cp(outputDirectory, path.join(out, "marketplace"), { recursive: true });
  const nav = `<a href="${basePath}/">Browse</a><a href="${basePath}/contribute/">Contribute</a>`;
  await writeFile(
    path.join(out, "index.html"),
    `${nav}<h1>Find your next Shade.</h1><input id="shade-search">` + catalog.shades.map((shade) =>
      `<a href="${basePath}/shades/${shade.id}/">${shade.name}</a><button>Copy Bun install</button><button>Copy for agent</button>${shade.assets.preview ? `<img src="${basePath}${shade.assets.preview.path}">` : ""}`,
    ).join(""),
  );
  for (const shade of catalog.shades) {
    const detailDirectory = path.join(out, "shades", shade.id);
    await mkdir(detailDirectory, { recursive: true });
    const detail = `${nav}<h1>${shade.name}</h1>` + Object.values(shade.assets)
      .filter((asset) => asset && asset !== shade.assets.preview)
      .map((asset) => `<a href="${basePath}${asset!.path}" download="${asset!.filename}">${asset!.filename}</a><code>${asset!.sha256}</code>`)
      .join("");
    await writeFile(path.join(detailDirectory, "index.html"), detail);
  }
  await mkdir(path.join(out, "contribute"));
  await writeFile(path.join(out, "contribute/index.html"), `${nav}<h1>Publish a Shade</h1>`);
  for (const route of ["install", "about"]) {
    await mkdir(path.join(out, route));
    await writeFile(path.join(out, route, "index.html"), nav);
  }
  await writeFile(path.join(out, "404.html"), `${nav}<h1>Shade not found</h1>`);
  return { out, catalog };
}

async function exportedMarketplace(
  basePath = "",
  { ids = ["minimal"], artwork = false, normalized = false } = {},
) {
  const root = await mkdtemp(path.join(tmpdir(), "t3-export-"));
  try {
    await mkdir(path.join(root, "shades"));
    for (const id of ids) await sourceShade(root, id, artwork, normalized);
    const { catalog, out } = await exportPages(root, basePath);
    const shade = catalog.shades[0];
    return { root, out, shade };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

test("publication exports the pinned registry with its site and rejects mismatched release data", async () => {
  const { root, out } = await exportedMarketplace();
  try {
    const source = { repository: "trusted/shades", sourceRevision: "a".repeat(40) };
    await exportPages(root, "", source);
    const registryPath = path.join(out, "marketplace/registry.json");
    const registry = JSON.parse(await readFile(registryPath, "utf8"));
    expect(registry).toMatchObject({ ...source, shadeCount: 1 });
    await expect(verifyMarketplaceExport(root, "", source)).resolves.toMatchObject({ shades: 1 });
    const staleRegistry = JSON.stringify({ ...registry, sourceRevision: "b".repeat(40) });
    await writeFile(registryPath, staleRegistry);
    await writeFile(path.join(root, "apps/web/public/marketplace/registry.json"), staleRegistry);
    await expect(verifyMarketplaceExport(root, "", source)).rejects.toThrow(/registry differs from.*source revision/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([
  ["new source", "missing=[third], unexpected=[], duplicates=[]"],
  ["duplicate", "missing=[], unexpected=[], duplicates=[minimal]"],
  ["unexpected alias", "missing=[], unexpected=[ghost], duplicates=[]"],
  ["same-count alias", "missing=[minimal], unexpected=[ghost], duplicates=[]"],
])("export verification enforces exact source membership: %s", async (scenario, diagnostic) => {
  const { root } = await exportedMarketplace("", { ids: ["minimal", "second"] });
  try {
    await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 2, verifiedAssets: 10 });
    if (scenario === "new source") await sourceShade(root, "third");
    else await changeCatalog(root, (catalog) => {
      if (scenario === "duplicate") catalog.shades.push(structuredClone(catalog.shades[0]));
      if (scenario === "unexpected alias") catalog.shades.push({ ...structuredClone(catalog.shades[0]), id: "ghost" });
      if (scenario === "same-count alias") catalog.shades[0].id = "ghost";
    });
    await expect(verifyMarketplaceExport(root, "")).rejects.toThrow(`Catalog/source mismatch: ${diagnostic}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("export verification rejects invalid current sources instead of omitting them", async () => {
  const { root } = await exportedMarketplace();
  try {
    await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 1 });
    await mkdir(path.join(root, "shades", "unfinished"));
    await expect(verifyMarketplaceExport(root, "")).rejects.toThrow("MISSING_OR_INVALID_SHADE_JSON");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test(
  "export verification rejects noncanonical background references even when they resolve to the same bytes",
  async () => {
    const { root } = await exportedMarketplace("", { artwork: true });
    try {
      await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 1, verifiedAssets: 7 });
      await changeCatalog(root, (catalog) => {
        const shade = catalog.shades[0];
        shade.files.background = shade.files.background!.replace("minimal/", "minimal/../minimal/");
      });
      await expect(verifyMarketplaceExport(root, "")).rejects.toThrow("Noncanonical source path: minimal.files.background");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("export verification rejects source manifest byte drift even when normalized metadata is unchanged", async () => {
  const { root } = await exportedMarketplace();
  try {
    await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 1 });
    await appendFile(path.join(root, "shades/minimal/shade.json"), "\n");
    await expect(verifyMarketplaceExport(root, "")).rejects.toThrow(
      "Exported manifest differs from source: minimal (shades/minimal/shade.json)",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("export verification rejects a manifest snapshot changed after source validation even when downloads agree", async () => {
  const child = Bun.spawn([
    process.execPath,
    fileURLToPath(new URL("./test-support/manifest-interleaving.fixture.ts", import.meta.url)),
    "verification",
  ], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ]);
  expect(stderr).toBe("");
  expect(exitCode).toBe(0);
  expect(JSON.parse(stdout)).toEqual({
    injected: true,
    error: "Manifest changed during verification: minimal (shades/minimal/shade.json)",
    artifactsPreserved: true,
  });
});

test(
  "export verification compares normalized artwork metadata with current source",
  async () => {
    const { root } = await exportedMarketplace("", { artwork: true, normalized: true });
    try {
      await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 1 });
      await changeCatalog(root, (catalog) => {
        const shade = catalog.shades[0];
        shade.artwork!.credit = "Changed credit";
      });
      await expect(verifyMarketplaceExport(root, "")).rejects.toThrow("Catalog metadata differs from source: minimal");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each(["raw", "rehashed", "consistent ZIP"])(
  "export verification rejects %s manifest download corruption against unchanged source",
  async (scenario) => {
    const { root, out, shade } = await exportedMarketplace();
    try {
      await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 1 });
      const manifest = JSON.parse(await readFile(path.join(root, "shades/minimal/shade.json"), "utf8"));
      const bytes = Buffer.from(JSON.stringify({ ...manifest, author: { github: "different-owner" } }));
      if (scenario === "raw") await writeFile(path.join(out, shade.assets.manifest.path.slice(1)), bytes);
      else {
        await rehashDownload(root, out, shade.assets.manifest, bytes);
        if (scenario === "consistent ZIP") {
          const zip = unzipSync(await readFile(path.join(out, shade.assets.bundle.path.slice(1))));
          zip[shade.assets.manifest.filename] = bytes;
          await rehashDownload(root, out, shade.assets.bundle, zipSync(zip));
        }
      }
      const before = await filesystemBytes(root);
      const diagnostic = scenario === "raw" ? "Bad exported bytes" : scenario === "rehashed"
        ? "Bundle member differs from individual download" : "Exported manifest differs from source: minimal";
      await expect(verifyMarketplaceExport(root, "")).rejects.toThrow(diagnostic);
      expect(await filesystemBytes(root)).toEqual(before);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test.each(["theme", "sidecar"])("export verification retains source %s byte checks", async (kind) => {
  const { root } = await exportedMarketplace("", { artwork: true });
  try {
    await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 1 });
    if (kind === "theme") {
      const file = path.join(root, "shades/minimal/theme.json");
      const theme = JSON.parse(await readFile(file, "utf8"));
      theme.colors.accent = "#445566";
      await writeFile(file, JSON.stringify(theme));
    } else await writeFile(path.join(root, "shades/minimal/background.webp"), await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#445566" },
    }).webp({ lossless: true }).toBuffer());
    await expect(verifyMarketplaceExport(root, "")).rejects.toThrow(`Exported ${kind} differs from source`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("export verification rejects omitted artwork downloads and missing required ZIP members", async () => {
  const { root, out, shade } = await exportedMarketplace("", { artwork: true });
  try {
    await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 1 });
    await changeCatalog(root, (catalog) => { catalog.shades[0].assets.background = null; });
    await expect(verifyMarketplaceExport(root, "")).rejects.toThrow("Exported sidecar presence differs from source: minimal");
    await changeCatalog(root, (catalog) => { catalog.shades[0].assets.background = shade.assets.background; });
    const zip = unzipSync(await readFile(path.join(out, shade.assets.bundle.path.slice(1))));
    delete zip["ATTRIBUTION.txt"];
    await rehashDownload(root, out, shade.assets.bundle, zipSync(zip));
    await expect(verifyMarketplaceExport(root, "")).rejects.toThrow("Incomplete exported bundle");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([null, { schemaVersion: 2, shades: [] }, { schemaVersion: 1, shades: {} }, { schemaVersion: 1, shades: [{ id: "Bad_Name" }] }])(
  "export verification rejects malformed matching catalogs: %j",
  async (catalog) => {
    const { root } = await exportedMarketplace();
    try {
      await writeCatalog(root, catalog);
      await expect(verifyMarketplaceExport(root, "")).rejects.toThrow("Invalid marketplace catalog");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("export verification preserves stale exported catalog rejection", async () => {
  const { root } = await exportedMarketplace();
  try {
    await appendFile(path.join(root, "apps/web/out/marketplace/catalog.json"), "\n");
    await expect(verifyMarketplaceExport(root, "")).rejects.toThrow("Export contains a stale catalog");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("export verification preserves normalized artwork bundles at a hosting prefix without changing files", async () => {
  const basePath = "/t3-shades";
  const { root } = await exportedMarketplace(basePath, { ids: ["shade", "preview", "manifest"], artwork: true, normalized: true });
  try {
    const before = await filesystemBytes(root);
    await expect(verifyMarketplaceExport(root, basePath)).resolves.toEqual({ shades: 3, verifiedAssets: 21, basePath });
    expect(await filesystemBytes(root)).toEqual(before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("export verification accepts withdrawal of all current sources after regeneration", async () => {
  const { root } = await exportedMarketplace("", { ids: ["minimal", "second"] });
  try {
    await rm(path.join(root, "shades/second"), { recursive: true });
    await rm(path.join(root, "shades/minimal"), { recursive: true });
    await exportPages(root);
    await expect(verifyMarketplaceExport(root, "")).resolves.toMatchObject({ shades: 0 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("export verification refuses broken local links and links that omit the hosting prefix", async () => {
  const { root, out } = await exportedMarketplace("/t3-shades");
  try {
    await expect(
      verifyMarketplaceExport(root, "/t3-shades"),
    ).resolves.toMatchObject({ shades: 1, basePath: "/t3-shades" });
    await appendFile(
      path.join(out, "contribute/index.html"),
      '<a href="/t3-shades/marketplace/minimal/missing.txt">Instructions</a>',
    );
    await expect(verifyMarketplaceExport(root, "/t3-shades")).rejects.toThrow();
    await writeFile(
      path.join(out, "contribute/index.html"),
      '<a href="/t3-shades/">Browse</a><a href="/marketplace/minimal/minimal.json">Theme</a>',
    );
    await expect(verifyMarketplaceExport(root, "/t3-shades")).rejects.toThrow(
      "prefix",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
