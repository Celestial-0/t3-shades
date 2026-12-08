import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export const releasePackages = [
  { directory: "core", name: "@t3-shades/core" },
  { directory: "cli", name: "t3-shades" },
] as const;

export interface ReleasePackage {
  name: string;
  version: string;
  archive: string;
  sizeBytes: number;
  sha256: string;
  integrity: string;
}

export interface CliRelease {
  schemaVersion: 1;
  packages: ReleasePackage[];
}

export function describeArchive(name: string, version: string, archive: string, bytes: Uint8Array): ReleasePackage {
  return {
    name, version, archive, sizeBytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    integrity: `sha512-${createHash("sha512").update(bytes).digest("base64")}`,
  };
}

/** Inspect what a consumer receives, including Bun's rewritten workspace dependency. */
export async function verifyPackageArchive(bytes: Uint8Array, name: string, version: string) {
  const files = await new Bun.Archive(bytes).files();
  const required = ["package.json", "README.md", "LICENSE", "dist/index.js", "dist/index.d.ts"];
  required.push(name === "t3-shades" ? "dist/bin.js" : "dist/registry/palette-defaults.json");
  if (name === "t3-shades") required.push(
    "skills/create-t3-shade/SKILL.md", "skills/create-t3-shade/theme-reference.md",
    "skills/contribute-t3-shade/SKILL.md", "skills/contribute-t3-shade/pr-template.md",
  );
  for (const file of required) {
    if (!files.has(`package/${file}`)) throw new Error(`${name}: missing ${file} in release archive`);
  }
  const manifest = JSON.parse(await files.get("package/package.json")!.text());
  if (manifest.name !== name || manifest.version !== version || manifest.private) {
    throw new Error(`Unexpected release identity for ${name}@${version}`);
  }
  if (manifest.publishConfig?.access !== "public") throw new Error(`${name}: public package access is not configured`);
  for (const dependency of Object.values(manifest.dependencies ?? {})) {
    if (typeof dependency !== "string" || /^(workspace|file|link|catalog):/.test(dependency)) {
      throw new Error(`${name}: workspace-only runtime dependency in release archive`);
    }
  }
  if (name === "t3-shades") {
    if (manifest.dependencies?.["@t3-shades/core"] !== version || manifest.bin?.["t3-shades"] !== "./dist/bin.js") {
      throw new Error("CLI release must use its matching Core version and existing executable");
    }
    if (!(await files.get("package/dist/bin.js")!.text()).startsWith("#!/usr/bin/env bun")) {
      throw new Error("CLI release is missing its Bun executable shebang");
    }
  }
  if (manifest.main !== "./dist/index.js" || manifest.types !== "./dist/index.d.ts" ||
      manifest.exports?.["."]?.import !== "./dist/index.js" || manifest.exports?.["."]?.types !== "./dist/index.d.ts") {
    throw new Error(`${name}: existing package entrypoints changed`);
  }
  return manifest;
}

export async function readCliRelease(filename: string): Promise<CliRelease> {
  const release = JSON.parse(await readFile(filename, "utf8"));
  if (release.schemaVersion !== 1 || !Array.isArray(release.packages) || release.packages.length !== 2) {
    throw new Error("Expected the two-package CLI release manifest");
  }
  for (const [index, expected] of releasePackages.entries()) {
    const pkg = release.packages[index];
    if (pkg?.name !== expected.name || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version) ||
        !/^[a-z0-9.-]+\.tgz$/.test(pkg.archive) || !Number.isSafeInteger(pkg.sizeBytes) || pkg.sizeBytes < 1 ||
        !/^[a-f0-9]{64}$/.test(pkg.sha256) || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(pkg.integrity)) {
      throw new Error(`Invalid release descriptor for ${expected.name}`);
    }
  }
  if (release.packages[0].version !== release.packages[1].version) throw new Error("Core and CLI release versions differ");
  return release;
}
