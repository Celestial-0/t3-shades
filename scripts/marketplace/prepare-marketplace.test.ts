import { expect, spyOn, test } from "bun:test";
import fs, {
  mkdtemp,
  cp,
  link,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync, strFromU8 } from "fflate";
import sharp from "sharp";
import { validateShadeDirectory } from "../../packages/core/src/validation/validate";
import { prepareMarketplace } from "./prepare-marketplace";

const sourceRoot = fileURLToPath(new URL("../../", import.meta.url));

test.each(["author", "artwork", "compatibility", "malformed", "invalid"])("preparation rejects manifest metadata changed after validation and preserves previous artifacts: %s", async (scenario) => {
  const child = Bun.spawn([
    process.execPath,
    fileURLToPath(new URL("./test-support/manifest-interleaving.fixture.ts", import.meta.url)),
    scenario,
  ], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ]);
  expect(stderr).toBe("");
  expect(exitCode).toBe(0);
  expect(JSON.parse(stdout)).toEqual({
    injected: true,
    error: "Manifest changed during preparation: minimal",
    outputPreserved: true,
    registryPreserved: true,
    copiedCurrentManifest: false,
  });
});

test("preparation copies formatting-only manifest changes when normalized metadata agrees", async () => {
  const child = Bun.spawn([
    process.execPath,
    fileURLToPath(new URL("./test-support/manifest-interleaving.fixture.ts", import.meta.url)),
    "formatting",
  ], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ]);
  expect(stderr).toBe("");
  expect(exitCode).toBe(0);
  expect(JSON.parse(stdout)).toEqual({
    injected: true, error: null, outputPreserved: false, registryPreserved: true, copiedCurrentManifest: true,
  });
});

async function fixture(root: string, id: string) {
  const directory = path.join(root, "shades", id);
  await mkdir(directory, { recursive: true });
  const manifest = {
    schemaVersion: 1,
    id,
    name: "Fixture",
    tagline: "A test palette",
    author: { github: "example" },
    tags: ["dark"],
    license: "MIT",
    createdAt: "2026-12-03",
  };
  await writeFile(path.join(directory, "shade.json"), JSON.stringify(manifest));
  await writeFile(
    path.join(directory, "theme.json"),
    JSON.stringify({
      version: 1,
      name: "Fixture",
      appearance: "dark",
      colors: { accent: "#336699" },
    }),
  );
  return { directory, manifest };
}

test.each(["shade", "preview", "manifest"])(
  "valid ID %s preserves distinct source, preview and ZIP assets",
  async (id) => {
    const root = await mkdtemp(
      path.join(tmpdir(), "t3-marketplace-filenames-"),
    );
    try {
      const { directory, manifest } = await fixture(root, id);
      const background = await sharp({
        create: { width: 16, height: 16, channels: 3, background: "#336699" },
      })
        .webp({ lossless: true })
        .toBuffer();
      await writeFile(path.join(directory, "background.webp"), background);
      const theme = JSON.parse(
        await readFile(path.join(directory, "theme.json"), "utf8"),
      );
      theme.css = ".app { background-image: var(--theme-background-image); }";
      await writeFile(
        path.join(directory, "theme.json"),
        JSON.stringify(theme),
      );
      await writeFile(
        path.join(directory, "shade.json"),
        JSON.stringify({
          ...manifest,
          artwork: {
            file: "background.webp",
            source: "Original test pixels",
            license: "CC0",
          },
        }),
      );
      expect((await validateShadeDirectory(directory)).issues).toEqual([]);
      const { catalog, outputDirectory } = await prepareMarketplace(root);
      const shade = catalog.shades[0];
      const assets = Object.values(shade.assets).filter(
        (asset) => asset !== null,
      );
      expect(
        new Set(assets.map((asset) => asset.path.toLowerCase())).size,
      ).toBe(assets.length);
      const archive = unzipSync(
        await readFile(
          path.join(outputDirectory, id, shade.assets.bundle.filename),
        ),
      );
      for (const asset of assets) {
        const bytes = await readFile(
          path.join(outputDirectory, id, asset.filename),
        );
        expect(new Bun.CryptoHasher("sha256").update(bytes).digest("hex")).toBe(
          asset.sha256,
        );
        if (asset !== shade.assets.bundle && asset !== shade.assets.preview)
          expect(Buffer.from(archive[asset.filename])).toEqual(bytes);
      }
      expect(Buffer.from(archive[shade.assets.theme.filename])).toEqual(
        await readFile(path.join(directory, "theme.json")),
      );
      expect(Buffer.from(archive[shade.assets.manifest.filename])).toEqual(
        await readFile(path.join(directory, "shade.json")),
      );
      expect(Buffer.from(archive[shade.assets.background!.filename])).toEqual(
        background,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("marketplace accepts metadata at the documented core limits", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-metadata-"));
  try {
    const { directory, manifest } = await fixture(root, "metadata");
    const author = {
      ...manifest.author,
      name: "a".repeat(120),
      url: `https://example.com/${"a".repeat(2028)}`,
    };
    expect(author.url.length).toBe(2048);
    const compatibility = { t3CodeVersion: "v".repeat(120) };
    await writeFile(
      path.join(directory, "shade.json"),
      JSON.stringify({ ...manifest, author, compatibility }),
    );
    expect((await validateShadeDirectory(directory)).issues).toEqual([]);
    const { catalog } = await prepareMarketplace(root);
    expect(catalog.shades[0].author).toEqual(author);
    expect(catalog.shades[0].compatibility).toEqual(compatibility);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("prepares fresh install-ready same-origin files and complete deterministic bundles without changing sources", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-"));
  try {
    await cp(path.join(sourceRoot, "shades"), path.join(root, "shades"), {
      recursive: true,
    });
    const original = await readFile(path.join(root, "shades/doctor-doom/theme.json"));
    const expectedShadeIds = (await readdir(path.join(root, "shades"), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const { catalog, outputDirectory } = await prepareMarketplace(root);
    expect(catalog.shades.map((s) => s.id)).toEqual(expectedShadeIds);
    const doctorDoom = catalog.shades.find((shade) => shade.id === "doctor-doom")!;
    expect(doctorDoom.assets.theme.path).toBe("/marketplace/doctor-doom/doctor-doom.json");
    expect(doctorDoom.assets.background?.filename).toBe("doctor-doom.jpg");
    const archiveBytes = await readFile(
      path.join(outputDirectory, "doctor-doom/doctor-doom.zip"),
    );
    const zip = unzipSync(archiveBytes);
    expect(Object.keys(zip).sort()).toEqual([
      "ATTRIBUTION.txt",
      "INSTALL.txt",
      "_manifest.json",
      "doctor-doom.jpg",
      "doctor-doom.json",
    ]);
    expect(Buffer.from(zip["doctor-doom.json"])).toEqual(original);
    expect(strFromU8(zip["ATTRIBUTION.txt"])).toContain(
      "Personal / fan-art desktop customization",
    );
    expect(strFromU8(zip["ATTRIBUTION.txt"])).toContain("not established");
    expect(strFromU8(zip["INSTALL.txt"])).toContain("back up");
    const instructions = strFromU8(zip["INSTALL.txt"]);
    expect(instructions).toContain("Primary release command: bunx t3-shades@latest install doctor-doom");
    expect(instructions).toContain("bunx t3-shades@latest install doctor-doom --dry-run");
    expect(instructions).toContain("Package publication is not confirmed");
    expect(instructions).toContain("bun packages/cli/dist/bin.js install doctor-doom --local --dry-run");
    expect(instructions).toContain("Stop on any package, registry, hash or validation failure");
    expect(doctorDoom.assets.theme.sha256).toBe(
      new Bun.CryptoHasher("sha256").update(original).digest("hex"),
    );
    expect(doctorDoom.assets.preview?.path).toBe("/marketplace/doctor-doom/_preview.webp");
    expect(await readdir(path.join(outputDirectory, "doctor-doom"))).not.toContain(
      "theme.css",
    );
    await writeFile(path.join(outputDirectory, "stale.json"), "stale");
    await writeFile(path.join(root, "registry/index.json"), '{"stale":true}');
    await prepareMarketplace(root);
    expect(await readdir(outputDirectory)).not.toContain("stale.json");
    expect(await readFile(path.join(outputDirectory, "doctor-doom/doctor-doom.zip"))).toEqual(
      archiveBytes,
    );
    expect(
      JSON.parse(await readFile(path.join(root, "registry/index.json"), "utf8"))
        .shadeCount,
    ).toBe(expectedShadeIds.length);
    expect(await readFile(path.join(root, "shades/doctor-doom/theme.json"))).toEqual(
      original,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("sparse light palettes get light fallbacks and variant inheritance", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-sparse-"));
  try {
    await mkdir(path.join(root, "shades/minimal"), { recursive: true });
    await writeFile(
      path.join(root, "shades/minimal/shade.json"),
      JSON.stringify({
        schemaVersion: 1,
        id: "minimal",
        name: "Minimal",
        tagline: "A sparse palette",
        author: { github: "example" },
        tags: ["light"],
        license: "MIT",
        createdAt: "2026-12-03",
      }),
    );
    await writeFile(
      path.join(root, "shades/minimal/theme.json"),
      JSON.stringify({
        version: 1,
        name: "Minimal",
        appearance: "light",
        colors: { accent: "#336699" },
        variants: { dark: { canvas: "#111111", text: "#eeeeee" } },
      }),
    );
    const { catalog } = await prepareMarketplace(root);
    expect(catalog.shades[0].swatches.base.canvas).toBe("oklch(1 0 0)");
    expect(catalog.shades[0].swatches.base.text).toBe("oklch(0.141 0.005 285.823)");
    expect(catalog.shades[0].swatches.dark?.accent).toBe("oklch(0.499314 0.098664 250.433057)");
    expect(catalog.shades[0].assets.background).toBeNull();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("artifact preparation refuses a linked registry destination and preserves the original file", async () => {
  const root = await mkdtemp(
    path.join(tmpdir(), "t3-marketplace-linked-output-"),
  );
  try {
    await cp(path.join(sourceRoot, "shades"), path.join(root, "shades"), {
      recursive: true,
    });
    await mkdir(path.join(root, "registry"));
    const original = path.join(root, "preserve.json");
    await writeFile(original, "preserve existing work");
    await link(original, path.join(root, "registry/index.json"));
    await expect(prepareMarketplace(root)).rejects.toThrow();
    expect(await readFile(original, "utf8")).toBe("preserve existing work");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a registry destination that becomes unsafe after the public swap restores the previous artifacts", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-rollback-"));
  const originalRename = fs.rename;
  let failure: ReturnType<typeof spyOn> | undefined;
  try {
    await cp(path.join(sourceRoot, "shades"), path.join(root, "shades"), {
      recursive: true,
    });
    const { outputDirectory } = await prepareMarketplace(root);
    const registryFile = path.join(root, "registry/index.json");
    const originalIndex = await readFile(registryFile);
    await writeFile(
      path.join(outputDirectory, "previous-output.txt"),
      "preserve previous output",
    );
    let injected = false;
    failure = spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        await originalRename(source, destination);
        if (destination === outputDirectory && !injected) {
          injected = true;
          await link(registryFile, path.join(root, "preserve-index.json"));
        }
      },
    );
    await expect(prepareMarketplace(root)).rejects.toThrow("Unsafe file");
    expect(
      await readFile(path.join(outputDirectory, "previous-output.txt"), "utf8"),
    ).toBe("preserve previous output");
    expect(await readFile(registryFile)).toEqual(originalIndex);
  } finally {
    failure?.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
});

test("failed marketplace rollback retains recovery files and blocks another preparation", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-recovery-"));
  const originalRename = fs.rename;
  let failure: ReturnType<typeof spyOn> | undefined;
  try {
    await cp(path.join(sourceRoot, "shades"), path.join(root, "shades"), {
      recursive: true,
    });
    const { outputDirectory } = await prepareMarketplace(root);
    const publicRoot = path.dirname(outputDirectory);
    const registryFile = path.join(root, "registry/index.json");
    await writeFile(
      path.join(outputDirectory, "previous-output.txt"),
      "preserve previous output",
    );
    let injected = false;
    failure = spyOn(fs, "rename").mockImplementation(
      async (source, destination) => {
        if (String(source).endsWith("-previous"))
          throw new Error("Injected restore failure");
        await originalRename(source, destination);
        if (destination === outputDirectory && !injected) {
          injected = true;
          await link(registryFile, path.join(root, "preserve-index.json"));
        }
      },
    );
    await expect(prepareMarketplace(root)).rejects.toThrow(
      "recovery directories",
    );
    failure.mockRestore();
    const backup = (await readdir(publicRoot)).find((name) =>
      name.endsWith("-previous"),
    );
    expect(backup).toBeTruthy();
    expect(
      await readFile(
        path.join(publicRoot, backup!, "previous-output.txt"),
        "utf8",
      ),
    ).toBe("preserve previous output");
    await rm(path.join(root, "preserve-index.json"));
    await expect(prepareMarketplace(root)).rejects.toThrow(
      "Pending marketplace recovery",
    );
  } finally {
    failure?.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects malformed non-preview colors before publishing any new artifacts", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-color-"));
  try {
    await cp(path.join(sourceRoot, "shades"), path.join(root, "shades"), {
      recursive: true,
    });
    const { outputDirectory } = await prepareMarketplace(root);
    const previous = await readFile(path.join(outputDirectory, "catalog.json"));
    const file = path.join(root, "shades/doctor-doom/theme.json");
    const theme = JSON.parse(await readFile(file, "utf8"));
    theme.colors.focus = "rgb(bogus)";
    await writeFile(file, JSON.stringify(theme));
    await expect(prepareMarketplace(root)).rejects.toThrow();
    expect(await readFile(path.join(outputDirectory, "catalog.json"))).toEqual(
      previous,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.each([
  "missing-sidecar",
  "truncated-raster",
  "malformed-metadata",
  "invalid-date",
  "extra-file",
  "oversized-json",
])("artifact preparation rejects %s", async (scenario) => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-reject-"));
  try {
    await cp(path.join(sourceRoot, "shades"), path.join(root, "shades"), {
      recursive: true,
    });
    const dir = path.join(root, "shades/doctor-doom");
    if (scenario === "missing-sidecar")
      await rm(path.join(dir, "background.jpg"));
    if (scenario === "truncated-raster")
      await writeFile(
        path.join(dir, "background.jpg"),
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(12).fill(0)]),
      );
    if (scenario === "extra-file")
      await writeFile(
        path.join(dir, "injected.html"),
        "<script>alert(1)</script>",
      );
    if (scenario === "oversized-json")
      await writeFile(
        path.join(dir, "theme.json"),
        " ".repeat(1024 * 1024 + 1),
      );
    if (scenario === "malformed-metadata" || scenario === "invalid-date") {
      const manifest = JSON.parse(
        await readFile(path.join(dir, "shade.json"), "utf8"),
      );
      if (scenario === "malformed-metadata")
        manifest.artwork.source = { unsafe: true };
      else manifest.createdAt = "2026-02-31";
      await writeFile(path.join(dir, "shade.json"), JSON.stringify(manifest));
    }
    await expect(prepareMarketplace(root)).rejects.toThrow();
    expect(
      await readdir(path.join(root, "apps/web/public")).catch(() => []),
    ).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
