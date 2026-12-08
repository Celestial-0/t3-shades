import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describeArchive, releasePackages, verifyPackageArchive, type ReleasePackage } from "./release-packages";

export interface CandidateArchive { descriptor: ReleasePackage; bytes: Uint8Array }
export interface RuntimeDependency { name: string; version: string; realPath: string; requiredBy: string; range: string }

function contained(root: string, filename: string) {
  const relative = path.relative(root, filename);
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function archivePath(name: string) {
  const parts = name.replace(/\/$/, "").split("/");
  if (parts[0] !== "package" || parts.some((part) => !part || part === "." || part === ".." ||
      /[\\:\x00-\x1f<>"|?*]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new Error(`Unsafe archive entry: ${name}`);
  }
  return parts.join("/");
}

/** Bun.Archive.files() omits links. Inspect every tar header before using that file listing.
 * Prepared Bun archives need only regular files/directories; other entry kinds, including
 * metadata extensions which can override paths, are deliberately refused rather than extracted. */
export async function safeArchiveFiles(bytes: Uint8Array) {
  const tar = bytes[0] === 0x1f && bytes[1] === 0x8b
    ? gunzipSync(bytes, { maxOutputLength: 128 * 1024 * 1024 }) : Buffer.from(bytes);
  if (tar.length > 128 * 1024 * 1024 || tar.length % 512) throw new Error("Invalid or oversized tar archive");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const text = (block: Uint8Array) => decoder.decode(block.subarray(0, block.indexOf(0) < 0 ? block.length : block.indexOf(0)));
  const octal = (block: Uint8Array) => {
    const value = text(block).trim();
    if (!/^[0-7]+$/.test(value)) throw new Error("Invalid tar numeric header");
    const number = parseInt(value, 8);
    if (!Number.isSafeInteger(number)) throw new Error("Oversized tar numeric header");
    return number;
  };
  const entries = new Map<string, "file" | "directory">();
  const folded = new Set<string>();
  let ended = false;
  for (let offset = 0; offset < tar.length;) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) {
      if (offset + 1024 > tar.length || !tar.subarray(offset).every((byte) => byte === 0)) throw new Error("Invalid tar terminator");
      ended = true;
      break;
    }
    const checksum = [...header].reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
    if (checksum !== octal(header.subarray(148, 156))) throw new Error("Invalid tar checksum");
    const prefix = text(header.subarray(345, 500));
    const name = archivePath(`${prefix ? `${prefix}/` : ""}${text(header.subarray(0, 100))}`);
    const size = octal(header.subarray(124, 136));
    const kind = header[156];
    if ((kind !== 0 && kind !== 48 && kind !== 53) || text(header.subarray(157, 257)) || (kind === 53 && size !== 0)) {
      throw new Error(`Nonregular archive entry: ${name} (type ${kind})`);
    }
    if (name === "package" && kind !== 53) throw new Error("Archive package root must be a directory");
    if (folded.has(name.toLowerCase())) throw new Error(`Duplicate archive entry: ${name}`);
    folded.add(name.toLowerCase());
    entries.set(name, kind === 53 ? "directory" : "file");
    offset += 512 + Math.ceil(size / 512) * 512;
    if (offset > tar.length) throw new Error(`Truncated archive entry: ${name}`);
  }
  if (!ended) throw new Error("Missing tar terminator");
  for (const name of entries.keys()) {
    for (let parent = path.posix.dirname(name); parent !== "."; parent = path.posix.dirname(parent)) {
      if (entries.get(parent) === "file") throw new Error(`Archive file used as directory: ${parent}`);
    }
  }
  const files = await new Bun.Archive(bytes).files();
  const regular = [...entries].filter(([, kind]) => kind === "file").map(([name]) => name);
  if (files.size !== regular.length || regular.some((name) => !files.has(name))) throw new Error("Archive file listing differs from inspected headers");
  return files;
}

async function packageAtEntry(name: string, entry: string) {
  const resolvedEntry = await realpath(entry);
  for (let root = path.dirname(resolvedEntry); ; root = path.dirname(root)) {
    try {
      const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
      if (manifest.name === name) return { root: await realpath(root), manifest, entry: resolvedEntry };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (path.dirname(root) === root) throw new Error(`No owning package manifest for ${name}: ${entry}`);
  }
}

async function resolvedPackage(name: string, context: string) {
  try { return await packageAtEntry(name, Bun.resolveSync(name, context)); }
  catch (cause) { throw new Error(`Cannot resolve runtime dependency ${name} from ${context}: ${(cause as Error).message}`, { cause }); }
}

/** Resolve declared external roots only; this preserves the installed native/transitive graph.
 * This adapter is intentionally not a dependency installer or a fresh-resolution check. */
export async function linkRuntimeDependencies(
  packages: { name: string; root: string; dependencies?: Record<string, string> }[], runtimeRoot: string,
): Promise<RuntimeDependency[]> {
  const dependencies: RuntimeDependency[] = [];
  for (const pkg of packages) {
    const source = releasePackages.find((item) => item.name === pkg.name);
    if (!source) throw new Error(`Unexpected internal package: ${pkg.name}`);
    for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
      if (name === "@t3-shades/core" && pkg.name === "t3-shades") continue;
      if (name === "t3-shades" || name.startsWith("@t3-shades/") ||
          !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name) ||
          typeof range !== "string" || !range.trim() || /^(workspace|file|link|catalog|https?|git|npm):/.test(range)) {
        throw new Error(`Unsupported packed runtime dependency: ${name}@${range}`);
      }
      const resolved = await resolvedPackage(name, path.join(runtimeRoot, "packages", source.directory));
      if (typeof resolved.manifest.version !== "string" || !Bun.semver.satisfies(resolved.manifest.version, range)) {
        throw new Error(`Runtime dependency ${name}@${resolved.manifest.version} does not satisfy ${range}`);
      }
      if (!resolved.root.split(path.sep).some((part) => part.toLowerCase() === "node_modules") ||
          resolved.manifest.workspaces || resolved.manifest.private || resolved.manifest.dependencies &&
          Object.values(resolved.manifest.dependencies).some((value) => typeof value === "string" && /^(workspace|file|link|catalog):/.test(value))) {
        throw new Error(`Runtime dependency ${name} is a workspace package, not an installed external root`);
      }
      const target = path.join(pkg.root, "node_modules", ...name.split("/"));
      await mkdir(path.dirname(target), { recursive: true });
      await symlink(resolved.root, target, process.platform === "win32" ? "junction" : "dir");
      dependencies.push({ name, version: resolved.manifest.version, realPath: resolved.root, requiredBy: pkg.name, range });
    }
  }
  // Finish the graph before resolving from it: Bun caches directory listings and may
  // retain a missing node_modules lookup if we resolve while still adding links.
  for (const dependency of dependencies) {
    const pkg = packages.find((item) => item.name === dependency.requiredBy)!;
    const linked = await resolvedPackage(dependency.name, pkg.root);
    if (linked.root !== dependency.realPath) throw new Error(`Relocated ${pkg.name} resolves the wrong ${dependency.name}: ${linked.root}`);
  }
  return dependencies;
}

/** Owns one temporary consumer; the only internal package files come from these retained bytes. */
export async function stageCliRelease(archives: readonly CandidateArchive[], runtimeRoot: string) {
  if (!path.isAbsolute(runtimeRoot)) throw new Error("runtimeRoot must be absolute");
  if (archives.length !== releasePackages.length || archives.some((archive, index) => archive.descriptor.name !== releasePackages[index].name) ||
      archives[0].descriptor.version !== archives[1].descriptor.version) throw new Error("Expected matching Core and CLI candidate archives");
  const inspected = [];
  for (const { descriptor, bytes } of archives) {
    const actual = describeArchive(descriptor.name, descriptor.version, descriptor.archive, bytes);
    if (actual.sizeBytes !== descriptor.sizeBytes || actual.sha256 !== descriptor.sha256 || actual.integrity !== descriptor.integrity) {
      throw new Error(`Archive differs from release manifest at staging: ${descriptor.archive}`);
    }
    const files = await safeArchiveFiles(bytes);
    const manifest = await verifyPackageArchive(bytes, descriptor.name, descriptor.version);
    inspected.push({ descriptor, files, manifest });
  }
  const temporaryRoot = process.platform === "win32" && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Temp", "opencode") : tmpdir();
  await mkdir(temporaryRoot, { recursive: true });
  const root = await realpath(await mkdtemp(path.join(temporaryRoot, "t3 release smoke ")));
  const cleanup = () => rm(root, { recursive: true, force: true });
  try {
    const checkout = await realpath(runtimeRoot);
    if (root === checkout || contained(checkout, root)) throw new Error("Smoke staging must be outside the runtime checkout");
    const packages = [];
    for (const { files, manifest } of inspected) {
      const packageRoot = path.join(root, "consumer", "node_modules", ...manifest.name.split("/"));
      await mkdir(packageRoot, { recursive: true });
      for (const [name, file] of files) {
        const target = path.join(packageRoot, ...name.split("/").slice(1));
        if (!contained(packageRoot, target)) throw new Error(`Unsafe archive destination: ${name}`);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, new Uint8Array(await file.arrayBuffer()), { flag: "wx" });
      }
      packages.push({ name: manifest.name as string, root: packageRoot, dependencies: manifest.dependencies as Record<string, string>, manifest });
    }
    const [core, cli] = packages;
    const runtimeDependencies = await linkRuntimeDependencies(packages, checkout);
    const resolvedCore = await resolvedPackage("@t3-shades/core", cli.root);
    if (resolvedCore.root !== core.root || resolvedCore.manifest.version !== core.manifest.version) throw new Error("CLI does not resolve its extracted matching Core");
    const executable = path.resolve(cli.root, cli.manifest.bin["t3-shades"]);
    if (!contained(cli.root, executable)) throw new Error("Packed bin escapes CLI package");
    return { root, executable, cliRoot: cli.root, coreRoot: core.root, cliVersion: cli.manifest.version as string,
      coreVersion: core.manifest.version as string, runtimeDependencies, cleanup };
  } catch (error) { await cleanup(); throw error; }
}
