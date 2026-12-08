import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { verifyPublishedPackages } from "./verify-cli-release";
import type { CliRelease } from "./release-packages";

const archiveBytes = new Map([
  ["@t3-shades/core", Buffer.from("Core release archive")],
  ["t3-shades", Buffer.from("CLI release archive")],
]);
const release: CliRelease = {
  schemaVersion: 1,
  packages: [...archiveBytes].map(([name, bytes]) => ({
    name, version: "0.0.3", archive: "fixture.tgz", sizeBytes: bytes.length, sha256: "a".repeat(64),
    integrity: `sha512-${createHash("sha512").update(bytes).digest("base64")}`,
  })),
};
const expectedMetadata = {
  "@t3-shades/core": { dependencies: { culori: "^4.0.2", sharp: "^0.35.6" } },
  "t3-shades": { dependencies: { "@t3-shades/core": "0.0.3" }, bin: { "t3-shades": "./dist/bin.js" } },
};

function metadata(name: string, changes = {}) {
  const packageName = name.split("/").at(-1)!;
  const pkg = release.packages.find((candidate) => candidate.name === name)!;
  return { name, version: "0.0.3", dist: {
    integrity: pkg.integrity,
    tarball: `https://registry.npmjs.org/${encodeURIComponent(name)}/-/${packageName}-0.0.3.tgz`,
  }, ...expectedMetadata[name as keyof typeof expectedMetadata],
    ...(name === "t3-shades" ? { bin: { "t3-shades": "dist/bin.js" } } : {}), ...changes };
}

test("public readiness checks package archives and latest tags, retrying a temporary tarball 404", async () => {
  const metadataRequests: string[] = [];
  const tarballRequests: string[] = [];
  const firstAttempts = new Set<string>();
  let waits = 0;
  await verifyPublishedPackages(release, expectedMetadata, async (url, init) => {
    expect(init?.redirect).toBe("error");
    if (url.endsWith(".tgz")) {
      tarballRequests.push(url);
      if (!firstAttempts.has(url)) {
        firstAttempts.add(url);
        return new Response("Not available yet", { status: 404 });
      }
      const name = url.includes("%2F") ? "@t3-shades/core" : "t3-shades";
      return new Response(archiveBytes.get(name)!);
    }
    metadataRequests.push(url);
    return Response.json(metadata(url.includes("%2F") ? "@t3-shades/core" : "t3-shades"));
  }, { wait: async (milliseconds) => { expect(milliseconds).toBe(10_000); waits++; } });
  expect(metadataRequests).toEqual([
    "https://registry.npmjs.org/%40t3-shades%2Fcore/0.0.3",
    "https://registry.npmjs.org/%40t3-shades%2Fcore/latest",
    "https://registry.npmjs.org/t3-shades/0.0.3",
    "https://registry.npmjs.org/t3-shades/latest",
  ]);
  expect(tarballRequests).toHaveLength(4);
  expect(waits).toBe(2);
});

test("public readiness fails when a published version has different bytes", async () => {
  await expect(verifyPublishedPackages(release, expectedMetadata, async () => Response.json(metadata("@t3-shades/core", {
    dist: { integrity: "sha512-different" },
  })))).rejects.toThrow("does not match the prepared archive");
});

test("public readiness fails when latest would execute a different CLI version", async () => {
  await expect(verifyPublishedPackages(release, expectedMetadata, async (url) => Response.json(metadata(
    url.includes("%2F") ? "@t3-shades/core" : "t3-shades",
    url.endsWith("/latest") ? { version: "0.0.2" } : {},
  )))).rejects.toThrow("does not match the prepared archive");
});

test("public readiness checks registry dependency metadata used by package installation", async () => {
  await expect(verifyPublishedPackages(release, expectedMetadata, async () => Response.json(metadata("@t3-shades/core", {
    dependencies: {},
  })))).rejects.toThrow("does not match the prepared archive");
});

test("public readiness fails after bounded retries when metadata is ready but the tarball stays missing", async () => {
  const singlePackage = { ...release, packages: [release.packages[0]!] };
  let tarballAttempts = 0;
  let waits = 0;
  await expect(verifyPublishedPackages(singlePackage, expectedMetadata, async (url) => {
    if (url.endsWith(".tgz")) {
      tarballAttempts++;
      return new Response("Not found", { status: 404 });
    }
    return Response.json(metadata("@t3-shades/core"));
  }, { wait: async () => { waits++; } })).rejects.toThrow("tarball is not publicly available and verified");
  expect(tarballAttempts).toBe(31);
  expect(waits).toBe(30);
});

test("public readiness rejects downloaded bytes that disagree with metadata without retrying", async () => {
  const singlePackage = { ...release, packages: [release.packages[0]!] };
  let tarballAttempts = 0;
  let waits = 0;
  await expect(verifyPublishedPackages(singlePackage, expectedMetadata, async (url) => {
    if (url.endsWith(".tgz")) {
      tarballAttempts++;
      return new Response(Buffer.alloc(singlePackage.packages[0]!.sizeBytes));
    }
    return Response.json(metadata("@t3-shades/core"));
  }, { wait: async () => { waits++; } })).rejects.toThrow("tarball differs from the prepared archive");
  expect(tarballAttempts).toBe(1);
  expect(waits).toBe(0);
});

test("public readiness rejects missing tarball URLs and URLs outside npm", async () => {
  for (const tarball of [undefined, "https://untrusted.example/fixture.tgz"]) {
    await expect(verifyPublishedPackages(release, expectedMetadata, async () => Response.json(metadata("@t3-shades/core", {
      dist: { integrity: release.packages[0]!.integrity, tarball },
    })))).rejects.toThrow("invalid npm tarball URL");
  }
});
