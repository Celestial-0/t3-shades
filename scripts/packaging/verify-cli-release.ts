import { createHash } from "node:crypto";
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

interface PublishedMetadata extends RuntimeMetadata {
  name: string;
  version: string;
  dist?: { integrity?: string; tarball?: string };
}

interface PublicVerificationOptions {
  wait?: (milliseconds: number) => Promise<void>;
}

function normalizedBins(bins: Record<string, string> = {}) {
  return Object.fromEntries(Object.entries(bins).map(([name, target]) => [name, target.replace(/^\.\//, "")]));
}

/** Read-only npm gate. Version and @latest metadata and downloadable archives must match these exact bytes. */
export async function verifyPublishedPackages(
  release: CliRelease,
  expectedMetadata: Record<string, RuntimeMetadata>,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch,
  options: PublicVerificationOptions = {},
) {
  const [{ fetchBytes }, { CommandError }] = await Promise.all([
    import("../../packages/cli/src/download"), import("../../packages/cli/src/errors"),
  ]);
  const tarballs = new Map<string, (typeof release.packages)[number]>();
  for (const pkg of release.packages) {
    const references = [pkg.version, "latest"];
    for (const reference of references) {
      const url = `https://registry.npmjs.org/${encodeURIComponent(pkg.name)}/${reference}`;
      const metadata = JSON.parse((await fetchBytes(url, 1024 * 1024, 15_000, fetcher)).toString("utf8")) as PublishedMetadata;
      const expected = expectedMetadata[pkg.name];
      if (!expected || metadata.name !== pkg.name || metadata.version !== pkg.version || metadata.dist?.integrity !== pkg.integrity ||
          !isDeepStrictEqual(metadata.dependencies ?? {}, expected.dependencies ?? {}) ||
          !isDeepStrictEqual(normalizedBins(metadata.bin), normalizedBins(expected.bin))) {
        throw new Error(`${pkg.name}@${reference} does not match the prepared archive`);
      }
      const tarball = metadata.dist.tarball;
      let parsedTarball: URL;
      try { parsedTarball = new URL(tarball ?? ""); } catch {
        throw new Error(`${pkg.name}@${reference} advertises an invalid npm tarball URL`);
      }
      if (parsedTarball.protocol !== "https:" || parsedTarball.hostname !== "registry.npmjs.org" ||
          parsedTarball.username || parsedTarball.password) {
        throw new Error(`${pkg.name}@${reference} advertises an invalid npm tarball URL`);
      }
      const existing = tarballs.get(parsedTarball.href);
      if (existing && (existing.integrity !== pkg.integrity || existing.sizeBytes !== pkg.sizeBytes)) {
        throw new Error(`${pkg.name}@${reference} advertises a conflicting npm tarball URL`);
      }
      tarballs.set(parsedTarball.href, pkg);
    }
  }

  await Promise.all([...tarballs].map(async ([url, pkg]) => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= 30; attempt++) {
      try {
        const bytes = await fetchBytes(url, pkg.sizeBytes, 15_000, fetcher);
        const integrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
        if (bytes.length !== pkg.sizeBytes || integrity !== pkg.integrity) {
          throw new Error(`${pkg.name}@${pkg.version} tarball differs from the prepared archive`);
        }
        return;
      } catch (error) {
        lastError = error;
        const details = error instanceof CommandError ? error.details : undefined;
        const status = typeof details?.status === "number" ? details.status : undefined;
        const retryable = error instanceof CommandError && (
          error.code === "DOWNLOAD_TIMEOUT" ||
          (error.code === "DOWNLOAD_FAILED" && (
            status === 404 || status === 408 || status === 425 || status === 429 || (status !== undefined && status >= 500) ||
            (status === undefined && details !== undefined && Object.keys(details).every((key) => key === "effect" || key === "url"))
          ))
        );
        if (!retryable || attempt === 30) break;
        await (options.wait ?? Bun.sleep)(10_000);
      }
    }
    throw new Error(`${pkg.name}@${pkg.version} tarball is not publicly available and verified: ${String(lastError)}`, { cause: lastError });
  }));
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
