import { expect, test } from "bun:test";
import { verifyPublishedPackages } from "./verify-cli-release";
import { verifyPackageArchive, type CliRelease } from "./release-packages";

const integrity = `sha512-${"A".repeat(86)}==`;
const release: CliRelease = {
  schemaVersion: 1,
  packages: ["@t3-shades/core", "t3-shades"].map((name) => ({
    name, version: "0.0.3", archive: "fixture.tgz", sizeBytes: 1, sha256: "a".repeat(64), integrity,
  })),
};
const expectedMetadata = {
  "@t3-shades/core": { dependencies: { culori: "^4.0.2", sharp: "^0.35.6" } },
  "t3-shades": { dependencies: { "@t3-shades/core": "0.0.3" }, bin: { "t3-shades": "./dist/bin.js" } },
};

function metadata(name: string, changes = {}) {
  return { name, version: "0.0.3", dist: { integrity }, ...expectedMetadata[name as keyof typeof expectedMetadata],
    ...(name === "t3-shades" ? { bin: { "t3-shades": "dist/bin.js" } } : {}), ...changes };
}

test("public readiness requires both exact package archives and both latest tags", async () => {
  const requests: string[] = [];
  await verifyPublishedPackages(release, expectedMetadata, async (url, init) => {
    expect(init?.redirect).toBe("error");
    requests.push(url);
    return Response.json(metadata(url.includes("%2F") ? "@t3-shades/core" : "t3-shades"));
  });
  expect(requests).toEqual([
    "https://registry.npmjs.org/%40t3-shades%2Fcore/0.0.3",
    "https://registry.npmjs.org/%40t3-shades%2Fcore/latest",
    "https://registry.npmjs.org/t3-shades/0.0.3",
    "https://registry.npmjs.org/t3-shades/latest",
  ]);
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

test("CLI archives require the complete contribution skill, including its PR template", async () => {
  const files: Record<string, string> = {
    "package/package.json": JSON.stringify({
      name: "t3-shades", version: "0.0.4", publishConfig: { access: "public" },
      main: "./dist/index.js", types: "./dist/index.d.ts",
      exports: { ".": { import: "./dist/index.js", types: "./dist/index.d.ts" } },
      dependencies: { "@t3-shades/core": "0.0.4" }, bin: { "t3-shades": "./dist/bin.js" },
    }),
    "package/README.md": "Fixture", "package/LICENSE": "MIT",
    "package/dist/index.js": "export {};", "package/dist/index.d.ts": "export {};",
    "package/dist/bin.js": "#!/usr/bin/env bun\n",
    "package/skills/create-t3-shade/SKILL.md": "Creation instructions",
    "package/skills/create-t3-shade/theme-reference.md": "Theme reference",
    "package/skills/contribute-t3-shade/SKILL.md": "Contribution instructions",
    "package/skills/contribute-t3-shade/pr-template.md": "PR template",
  };
  await verifyPackageArchive(await new Bun.Archive(files).bytes(), "t3-shades", "0.0.4");
  for (const missing of ["SKILL.md", "pr-template.md"]) {
    const incomplete = { ...files };
    delete incomplete[`package/skills/contribute-t3-shade/${missing}`];
    await expect(verifyPackageArchive(await new Bun.Archive(incomplete).bytes(), "t3-shades", "0.0.4"))
      .rejects.toThrow(`missing skills/contribute-t3-shade/${missing}`);
  }
});
