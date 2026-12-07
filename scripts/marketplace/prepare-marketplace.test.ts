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
import { prepareMarketplace } from "./prepare-marketplace";

const sourceRoot = fileURLToPath(new URL("../../", import.meta.url));

async function runInterleaving(scenario: string) {
  const child = Bun.spawn([
    process.execPath,
    fileURLToPath(new URL("./test-support/preparation-interleaving.fixture.ts", import.meta.url)),
    scenario,
  ], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ]);
  expect(stderr).toBe("");
  expect(exitCode).toBe(0);
  expect(stdout.trim()).toBe("passed");
}

test("late byte-only manifest drift preserves previous artifacts and a fresh attempt keeps the new originals", async () => {
  await runInterleaving("manifest-bytes");
});

test.each(["artwork", "malformed"])("preparation rejects manifest metadata changed after validation and preserves previous artifacts: %s", async (scenario) => {
  await runInterleaving(scenario);
});

test.each(["theme-drift", "image-drift"])("preparation refuses persistent valid source interleaving before replacing artifacts: %s", async (scenario) => {
  await runInterleaving(scenario);
});

test("preparation derives downloads, ZIPs and preview facts from the same accepted raster", async () => {
  await runInterleaving("image-accepted");
});

test("a late change in Shade membership preserves previous marketplace and Registry output", async () => {
  await runInterleaving("membership");
});

test.each(["read-failure", "derivative-failure"])("failed source consumption preserves previous marketplace and Registry output: %s", async (scenario) => {
  await runInterleaving(scenario);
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

test("prepares fresh install-ready same-origin files and complete deterministic bundles without changing sources", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-"));
  try {
    await mkdir(path.join(root, "shades"));
    await cp(path.join(sourceRoot, "shades/doctor-doom"), path.join(root, "shades/doctor-doom"), {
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
    expect(strFromU8(zip["ATTRIBUTION.txt"])).toContain("not established");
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

test("artifact preparation refuses a linked registry destination and preserves the original file", async () => {
  const root = await mkdtemp(
    path.join(tmpdir(), "t3-marketplace-linked-output-"),
  );
  try {
    await fixture(root, "minimal");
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
    await fixture(root, "minimal");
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
    await fixture(root, "minimal");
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

test.each([
  "extra-file",
  "oversized-json",
])("artifact preparation rejects %s", async (scenario) => {
  const root = await mkdtemp(path.join(tmpdir(), "t3-marketplace-reject-"));
  try {
    await fixture(root, "doctor-doom");
    const dir = path.join(root, "shades/doctor-doom");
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
    await expect(prepareMarketplace(root)).rejects.toThrow();
    expect(
      await readdir(path.join(root, "apps/web/public")).catch(() => []),
    ).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
