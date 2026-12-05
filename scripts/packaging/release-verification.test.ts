import { expect, test } from "bun:test";
import { verifyPublishedPackages } from "./verify-cli-release";
import type { CliRelease } from "./release-packages";

const integrity = `sha512-${"A".repeat(86)}==`;
const release: CliRelease = {
  schemaVersion: 1,
  packages: ["@t3-shades/core", "t3-shades"].map((name) => ({
    name, version: "0.0.1", archive: "fixture.tgz", sizeBytes: 1, sha256: "a".repeat(64), integrity,
  })),
};
const expectedMetadata = {
  "@t3-shades/core": { dependencies: { culori: "^4.0.2", sharp: "^0.35.6" } },
  "t3-shades": { dependencies: { "@t3-shades/core": "0.0.1" }, bin: { "t3-shades": "./dist/bin.js" } },
};

function metadata(name: string, changes = {}) {
  return { name, version: "0.0.1", dist: { integrity }, ...expectedMetadata[name as keyof typeof expectedMetadata],
    ...(name === "t3-shades" ? { bin: { "t3-shades": "dist/bin.js" } } : {}), ...changes };
}

test("public readiness requires both exact package archives and the CLI latest tag", async () => {
  const requests: string[] = [];
  await verifyPublishedPackages(release, expectedMetadata, async (url, init) => {
    expect(init?.redirect).toBe("error");
    requests.push(url);
    return Response.json(metadata(url.includes("%2F") ? "@t3-shades/core" : "t3-shades"));
  });
  expect(requests).toEqual([
    "https://registry.npmjs.org/%40t3-shades%2Fcore/0.0.1",
    "https://registry.npmjs.org/t3-shades/0.0.1",
    "https://registry.npmjs.org/t3-shades/latest",
  ]);
});

test("public readiness fails for unpublished packages", async () => {
  await expect(verifyPublishedPackages(release, expectedMetadata, async () => new Response("Not found", { status: 404 })))
    .rejects.toThrow("HTTP 404");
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
