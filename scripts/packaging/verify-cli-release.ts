import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import type { SourceOptions } from "../../packages/cli/src/registry/commands";
import { describeArchive, readCliRelease, verifyPackageArchive, type CliRelease } from "./release-packages";
import type { CandidateArchive } from "./stage-cli-release";

interface RuntimeMetadata {
  dependencies?: Record<string, string>;
  bin?: Record<string, string>;
}

function normalizedBins(bins: Record<string, string> = {}) {
  return Object.fromEntries(Object.entries(bins).map(([name, target]) => [name, target.replace(/^\.\//, "")]));
}

/** Read-only npm gate. A published version and the advertised @latest must match these exact bytes. */
export async function verifyPublishedPackages(
  release: CliRelease,
  expectedMetadata: Record<string, RuntimeMetadata>,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch,
) {
  const { fetchBytes } = await import("../../packages/cli/src/download");
  for (const pkg of release.packages) {
    const references = [pkg.version, "latest"];
    for (const reference of references) {
      const url = `https://registry.npmjs.org/${encodeURIComponent(pkg.name)}/${reference}`;
      const metadata = JSON.parse((await fetchBytes(url, 1024 * 1024, 15_000, fetcher)).toString("utf8"));
      const expected = expectedMetadata[pkg.name];
      if (!expected || metadata.name !== pkg.name || metadata.version !== pkg.version || metadata.dist?.integrity !== pkg.integrity ||
          !isDeepStrictEqual(metadata.dependencies ?? {}, expected.dependencies ?? {}) ||
          !isDeepStrictEqual(normalizedBins(metadata.bin), normalizedBins(expected.bin))) {
        throw new Error(`${pkg.name}@${reference} does not match the prepared archive`);
      }
    }
  }
}

export async function verifyCliRelease(directory: string, options: SourceOptions & { public?: boolean; smoke?: boolean; runtimeRoot?: string } = {}) {
  const release = await readCliRelease(path.join(directory, "release.json"));
  const expectedMetadata: Record<string, RuntimeMetadata> = {};
  const archives: CandidateArchive[] = [];
  for (const pkg of release.packages) {
    const bytes = await readFile(path.join(directory, pkg.archive));
    const actual = describeArchive(pkg.name, pkg.version, pkg.archive, bytes);
    if (actual.sizeBytes !== pkg.sizeBytes || actual.sha256 !== pkg.sha256 || actual.integrity !== pkg.integrity) {
      throw new Error(`Archive differs from release manifest: ${pkg.archive}`);
    }
    expectedMetadata[pkg.name] = await verifyPackageArchive(bytes, pkg.name, pkg.version);
    if (options.smoke) archives.push({ descriptor: pkg, bytes });
  }
  const smoke = options.smoke
    ? await (await import("./smoke-cli-release")).smokeCliRelease(archives,
      options.runtimeRoot ?? fileURLToPath(new URL("../../", import.meta.url))) : undefined;
  if (!options.public) return { packagesVerified: release.packages.length, publicVerified: false, ...(smoke ? { smoke } : {}) };

  await verifyPublishedPackages(release, expectedMetadata);
  const [{ installShade }, { listShades }, { DEFAULT_GITHUB_REPOSITORY }] = await Promise.all([
    import("../../packages/cli/src/installation/commands"), import("../../packages/cli/src/registry/commands"),
    import("../../packages/core/src/constants")
  ]);
  const source = {
    repository: options.repository ?? process.env.T3_SHADES_REPO ?? DEFAULT_GITHUB_REPOSITORY,
    branch: options.branch ?? process.env.T3_SHADES_BRANCH,
    registryUrl: options.registryUrl ?? process.env.T3_SHADES_REGISTRY_URL,
  };
  const shades = await listShades(source);
  if (!shades.length) throw new Error("The public registry contains no Shades");
  const temporaryRoot = process.platform === "win32" && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Temp", "opencode") : tmpdir();
  await mkdir(temporaryRoot, { recursive: true });
  const disposable = await mkdtemp(path.join(temporaryRoot, "t3-release-dry-run-"));
  try {
    for (const shade of shades) {
      await installShade(shade.id, { ...source, dir: path.join(disposable, "themes"), dryRun: true });
    }
  } finally {
    await rm(disposable, { recursive: true, force: true });
  }
  return { packagesVerified: release.packages.length, publicVerified: true, shadesVerified: shades.length, source, ...(smoke ? { smoke } : {}) };
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({ options: {
      dir: { type: "string" }, public: { type: "boolean", default: false },
      smoke: { type: "boolean", default: false },
      repo: { type: "string" }, branch: { type: "string" },
    }, allowPositionals: false });
    const directory = values.dir ? path.resolve(values.dir) : path.join(process.cwd(), "dist/releases");
    const result = await verifyCliRelease(directory, { public: values.public, smoke: values.smoke, repository: values.repo, branch: values.branch });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
