import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { describeArchive, readCliRelease, verifyPackageArchive, type CliRelease, type ReleasePackage } from "./release-packages";

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
interface PublishedPackage {
  name: string;
  version: string;
  dist: { integrity: string };
}
const registry = "https://registry.npmjs.org";
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

async function publishedPackage(pkg: ReleasePackage, reference: string, fetcher: Fetcher): Promise<PublishedPackage | null> {
  const response = await fetcher(`${registry}/${encodeURIComponent(pkg.name)}/${reference}`, {
    redirect: "error", signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json" },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${pkg.name}@${reference}: npm registry returned HTTP ${response.status}`);
  const metadata = await response.json() as PublishedPackage;
  if (metadata.name !== pkg.name || typeof metadata.version !== "string" || typeof metadata.dist?.integrity !== "string" ||
      (reference !== "latest" && metadata.version !== reference)) {
    throw new Error(`${pkg.name}@${reference}: unexpected npm metadata`);
  }
  return metadata;
}

function newerVersion(candidate: string, target: string) {
  if (!stableVersion.test(candidate)) throw new Error(`Unexpected non-stable latest version: ${candidate}`);
  const parts = candidate.split(".").map(BigInt);
  const expected = target.split(".").map(BigInt);
  for (let index = 0; index < parts.length; index++) {
    if (parts[index] !== expected[index]) return parts[index]! > expected[index]!;
  }
  return false;
}

/** Preflight both packages before any write, including a retry after only Core was published. */
export async function planNpmRelease(release: CliRelease, fetcher: Fetcher = fetch) {
  const version = release.packages[0]!.version;
  if (!stableVersion.test(version) || release.packages.some((pkg) => pkg.version !== version)) {
    throw new Error("Automatic latest releases require matching stable Core and CLI versions");
  }
  const published = await Promise.all(release.packages.map((pkg) => publishedPackage(pkg, pkg.version, fetcher)));
  // Ordinary pushes must not republish an immutable version or change its tags.
  if (published.every(Boolean)) return { status: "already-published" as const, packages: [] as ReleasePackage[] };
  const pending: ReleasePackage[] = [];
  for (const [index, pkg] of release.packages.entries()) {
    if (published[index] && published[index]!.dist.integrity !== pkg.integrity) {
      throw new Error(`${pkg.name}@${version}: published bytes differ from the prepared archive; bump both package versions`);
    }
    const latest = await publishedPackage(pkg, "latest", fetcher);
    if (latest && newerVersion(latest.version, version)) {
      throw new Error(`${pkg.name}: refusing to move latest backwards from ${latest.version} to ${version}`);
    }
    if (!published[index]) pending.push(pkg);
  }
  return { status: "publish" as const, packages: pending };
}

interface PublishOptions {
  publish?: boolean;
  fetcher?: Fetcher;
  publishArchive?: (filename: string) => Promise<void>;
  wait?: (milliseconds: number) => Promise<void>;
}

async function npmPublish(filename: string) {
  const child = Bun.spawn(["npm", "publish", filename, "--access", "public", "--tag", "latest",
    "--ignore-scripts", "--registry", registry], { stdout: "inherit", stderr: "inherit" });
  if (await child.exited !== 0) throw new Error(`npm publication failed for ${path.basename(filename)}`);
}

/** Verify all input bytes before publishing; Core must be visible before the CLI is published. */
export async function publishCliRelease(directory: string, options: PublishOptions = {}) {
  const release = await readCliRelease(path.join(directory, "release.json"));
  for (const pkg of release.packages) {
    const bytes = await readFile(path.join(directory, pkg.archive));
    const actual = describeArchive(pkg.name, pkg.version, pkg.archive, bytes);
    if (actual.sizeBytes !== pkg.sizeBytes || actual.sha256 !== pkg.sha256 || actual.integrity !== pkg.integrity) {
      throw new Error(`Archive differs from release manifest: ${pkg.archive}`);
    }
    await verifyPackageArchive(bytes, pkg.name, pkg.version);
  }
  const fetcher = options.fetcher ?? fetch;
  const plan = await planNpmRelease(release, fetcher);
  if (!options.publish || plan.status === "already-published") {
    return { ...plan, published: false, version: release.packages[0]!.version };
  }
  for (const pkg of plan.packages) {
    await (options.publishArchive ?? npmPublish)(path.join(directory, pkg.archive));
    // npm processing can take minutes after accepting a publish. Retry reads, never the write.
    let visible = false;
    const visibilityDeadline = Date.now() + 5 * 60_000;
    for (let attempt = 0; attempt < 31; attempt++) {
      if (attempt > 0 && Date.now() >= visibilityDeadline) break;
      const metadata = await publishedPackage(pkg, pkg.version, fetcher);
      if (metadata) {
        if (metadata.dist.integrity !== pkg.integrity) throw new Error(`${pkg.name}: published archive integrity differs`);
        visible = true;
        break;
      }
      const remaining = visibilityDeadline - Date.now();
      if (attempt < 30 && remaining > 0) {
        await (options.wait ?? Bun.sleep)(Math.min(10_000, remaining));
      } else break;
    }
    if (!visible) throw new Error(`${pkg.name}@${pkg.version} is not visible on npm yet; retry this workflow`);
  }
  return { ...plan, published: true, version: release.packages[0]!.version };
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({ options: {
      dir: { type: "string" }, publish: { type: "boolean", default: false },
    }, allowPositionals: false });
    const result = await publishCliRelease(path.resolve(values.dir ?? "dist/releases"), { publish: values.publish });
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `published=${result.published}\n`);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
