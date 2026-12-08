import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { planNpmRelease, publishCliRelease } from "./publish-cli-release";
import { describeArchive, type CliRelease, type ReleasePackage } from "./release-packages";

const version = "0.0.3";
const release: CliRelease = { schemaVersion: 1, packages: ["@t3-shades/core", "t3-shades"].map((name) => ({
  name, version, archive: `${name.includes("/") ? "core" : "cli"}.tgz`, sizeBytes: 1,
  sha256: "a".repeat(64), integrity: `sha512-${"A".repeat(86)}==`,
})) };

function metadata(pkg: ReleasePackage, overrides = {}) {
  return { name: pkg.name, version: pkg.version, dist: { integrity: pkg.integrity }, ...overrides };
}

function registryFixture(packages: ReleasePackage[] = [], latestVersion?: string) {
  const published = new Map(packages.map((pkg) => [pkg.name, metadata(pkg)]));
  const fetcher = async (url: string, init?: RequestInit) => {
    expect(init?.redirect).toBe("error");
    const [name, reference] = new URL(url).pathname.slice(1).split("/").map(decodeURIComponent);
    const pkg = published.get(name!);
    if (reference === "latest" && latestVersion) {
      return Response.json({ name, version: latestVersion, dist: { integrity: "previous-integrity" } });
    }
    return pkg ? Response.json(pkg) : new Response("Not found", { status: 404 });
  };
  return { published, fetcher };
}

test("ordinary pushes skip an existing pair without moving any distribution tag", async () => {
  const registry = registryFixture(release.packages);
  // Current source can differ after a published version; a version bump is required to ship it.
  const changed = { ...release, packages: release.packages.map((pkg) => ({ ...pkg, integrity: "different-source" })) };
  expect(await planNpmRelease(changed, registry.fetcher)).toEqual({ status: "already-published", packages: [] });
});

test("a partial release with conflicting existing bytes stops before any publication", async () => {
  const registry = registryFixture([{ ...release.packages[0]!, integrity: "conflicting-integrity" }]);
  await expect(planNpmRelease(release, registry.fetcher)).rejects.toThrow("published bytes differ");
});

test("a newer npm latest can never be replaced by an older automatic release", async () => {
  for (const latest of ["0.0.4", "0.1.0", "10.0.0"]) {
    await expect(planNpmRelease(release, registryFixture([], latest).fetcher)).rejects.toThrow("refusing to move latest backwards");
  }
});

test("automatic latest rejects prereleases and mismatched workspace versions", async () => {
  const fetcher = async () => { throw new Error("No registry request should occur"); };
  for (const versions of [["0.0.3-beta.1", "0.0.3-beta.1"], ["0.0.3", "0.0.4"]]) {
    await expect(planNpmRelease({ ...release, packages: release.packages.map((pkg, index) => ({
      ...pkg, version: versions[index]!,
    })) }, fetcher)).rejects.toThrow("matching stable");
  }
});

test("registry failures and invalid metadata cannot be mistaken for an unpublished version", async () => {
  await expect(planNpmRelease(release, async () => new Response("unavailable", { status: 503 })))
    .rejects.toThrow("HTTP 503");
  await expect(planNpmRelease(release, async () => Response.json({ name: "wrong-package", version })))
    .rejects.toThrow("unexpected npm metadata");
});

async function archiveFixture() {
  const temporaryRoot = process.platform === "win32" && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Temp", "opencode") : tmpdir();
  await mkdir(temporaryRoot, { recursive: true });
  const directory = await mkdtemp(path.join(temporaryRoot, "t3-npm-release-"));
  try {
    const prepared: CliRelease = { schemaVersion: 1, packages: [] };
    for (const pkg of release.packages) {
      const manifest = {
        name: pkg.name, version, publishConfig: { access: "public" },
        main: "./dist/index.js", types: "./dist/index.d.ts",
        exports: { ".": { import: "./dist/index.js", types: "./dist/index.d.ts" } },
        ...(pkg.name === "t3-shades" ? {
          dependencies: { "@t3-shades/core": version }, bin: { "t3-shades": "./dist/bin.js" },
        } : {}),
      };
      const bytes = await new Bun.Archive({
        "package/package.json": JSON.stringify(manifest), "package/README.md": "Fixture",
        "package/LICENSE": "MIT", "package/dist/index.js": "export {};",
        "package/dist/index.d.ts": "export {};", "package/dist/bin.js": "#!/usr/bin/env bun\n",
        "package/dist/registry/palette-defaults.json": "{}",
        "package/skills/create-t3-shade/SKILL.md": "Fixture skill instructions",
        "package/skills/create-t3-shade/theme-reference.md": "Fixture theme reference",
        "package/skills/contribute-t3-shade/SKILL.md": "Fixture contribution instructions",
        "package/skills/contribute-t3-shade/pr-template.md": "Fixture PR template",
      }).bytes();
      await writeFile(path.join(directory, pkg.archive), bytes);
      prepared.packages.push(describeArchive(pkg.name, version, pkg.archive, bytes));
    }
    await writeFile(path.join(directory, "release.json"), JSON.stringify(prepared));
    return { directory, release: prepared };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

test("publication waits through delayed npm processing before publishing the dependent CLI", async () => {
  const fixture = await archiveFixture();
  const registry = registryFixture();
  const published: string[] = [];
  let coreVisibilityDelay = 7;
  let waited = 0;
  try {
    const result = await publishCliRelease(fixture.directory, {
      publish: true,
      fetcher: async (url, init) => {
        if (url.includes("%2F") && registry.published.has("@t3-shades/core") && coreVisibilityDelay-- > 0) {
          return new Response("Not found yet", { status: 404 });
        }
        return registry.fetcher(url, init);
      },
      wait: async (milliseconds) => {
        expect(milliseconds).toBeGreaterThan(0);
        expect(milliseconds).toBeLessThanOrEqual(10_000);
        waited++;
      },
      publishArchive: async (filename) => {
        const pkg = fixture.release.packages.find((pkg) => path.join(fixture.directory, pkg.archive) === filename)!;
        expect(describeArchive(pkg.name, version, pkg.archive, await readFile(filename))).toEqual(pkg);
        if (pkg.name === "t3-shades") {
          expect(registry.published.has("@t3-shades/core")).toBe(true);
          expect(waited).toBe(7);
        }
        published.push(pkg.name);
        registry.published.set(pkg.name, metadata(pkg));
      },
    });
    expect(published).toEqual(["@t3-shades/core", "t3-shades"]);
    expect(result.published).toBe(true);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("a read-only release plan never invokes npm and a complete retry does not republish", async () => {
  const fixture = await archiveFixture();
  try {
    const publishArchive = async () => { throw new Error("Must not publish"); };
    expect((await publishCliRelease(fixture.directory, { fetcher: registryFixture().fetcher, publishArchive })).published).toBe(false);
    const result = await publishCliRelease(fixture.directory, {
      publish: true, fetcher: registryFixture(fixture.release.packages).fetcher, publishArchive,
    });
    expect(result.status).toBe("already-published");
    expect(result.published).toBe(false);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("a retry after a successful Core publication writes only the CLI", async () => {
  const fixture = await archiveFixture();
  const registry = registryFixture([fixture.release.packages[0]!]);
  const published: string[] = [];
  try {
    await publishCliRelease(fixture.directory, {
      publish: true, fetcher: registry.fetcher,
      publishArchive: async (filename) => {
        const pkg = fixture.release.packages.find((pkg) => filename.endsWith(pkg.archive))!;
        published.push(pkg.name);
        registry.published.set(pkg.name, metadata(pkg));
      },
    });
    expect(published).toEqual(["t3-shades"]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("tampered CLI bytes prevent even Core from being published", async () => {
  const fixture = await archiveFixture();
  let writes = 0;
  try {
    await writeFile(path.join(fixture.directory, fixture.release.packages[1]!.archive), "tampered");
    await expect(publishCliRelease(fixture.directory, {
      publish: true, fetcher: registryFixture().fetcher, publishArchive: async () => { writes++; },
    })).rejects.toThrow("Archive differs");
    expect(writes).toBe(0);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("Core visibility failures stop the CLI publication after bounded read retries", async () => {
  const fixture = await archiveFixture();
  const published: string[] = [];
  let waits = 0;
  try {
    await expect(publishCliRelease(fixture.directory, {
      publish: true, fetcher: registryFixture().fetcher, wait: async () => { waits++; },
      publishArchive: async (filename) => { published.push(path.basename(filename)); },
    })).rejects.toThrow("not visible on npm yet");
    expect(published).toEqual([fixture.release.packages[0]!.archive]);
    expect(waits).toBe(30);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("a failed npm command is not retried and prevents the dependent CLI publish", async () => {
  const fixture = await archiveFixture();
  let attempts = 0;
  try {
    await expect(publishCliRelease(fixture.directory, {
      publish: true, fetcher: registryFixture().fetcher,
      publishArchive: async () => { attempts++; throw new Error("npm authentication failed"); },
    })).rejects.toThrow("npm authentication failed");
    expect(attempts).toBe(1);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("an integrity mismatch after publishing Core stops before CLI publication", async () => {
  const fixture = await archiveFixture();
  const registry = registryFixture();
  const published: string[] = [];
  try {
    await expect(publishCliRelease(fixture.directory, {
      publish: true, fetcher: registry.fetcher,
      publishArchive: async (filename) => {
        const pkg = fixture.release.packages.find((pkg) => filename.endsWith(pkg.archive))!;
        published.push(pkg.name);
        registry.published.set(pkg.name, metadata(pkg, { dist: { integrity: "unexpected-bytes" } }));
      },
    })).rejects.toThrow("published archive integrity differs");
    expect(published).toEqual(["@t3-shades/core"]);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("npm publication is gated by main validation and isolated from PR builds", async () => {
  const config = Bun.YAML.parse(await Bun.file(new URL("../../.github/workflows/validate-pr.yml", import.meta.url)).text()) as any;
  expect(config.on.push.branches).toEqual(["main"]);
  expect(config.concurrency["cancel-in-progress"]).toBe("${{ github.event_name == 'pull_request' }}");
  const validation = config.jobs.validate;
  expect(validation.permissions).toEqual({ contents: "read" });
  const artifact = validation.steps.find((step: any) => step.uses?.startsWith("actions/upload-artifact"));
  expect(artifact.if).toContain("github.event_name == 'push'");
  expect(artifact.with.name).toBe("npm-release-${{ github.sha }}");
  const publish = config.jobs["publish-npm"];
  expect(publish.needs).toEqual(["validate"]);
  // A skipped PR-only ancestor must not activate GitHub's implicit success() gate.
  expect(publish.if).toContain("!cancelled()");
  expect(publish.if).toContain("needs.validate.result == 'success'");
  expect(publish.if).toContain("github.event_name == 'push'");
  expect(publish.if).toContain("refs/heads/main");
  expect(publish.if).toContain("github.repository == 'Celestial-0/t3-shades'");
  expect(publish.permissions).toEqual({ contents: "read", "id-token": "write" });
  const commands = publish.steps.map((step: any) => step.run ?? "").join("\n");
  expect(commands).toContain("bun run publish:cli --publish");
  expect(commands).not.toMatch(/bun install|bun run (build|check|test)|npm install|npm ci/);
  expect(publish.steps.find((step: any) => step.uses?.startsWith("actions/download-artifact"))?.with.name).toBe(artifact.with.name);
  expect(publish.steps.find((step: any) => step.uses?.startsWith("actions/checkout"))?.with).toEqual({
    ref: "${{ github.sha }}", "persist-credentials": false,
  });
  const verify = config.jobs["verify-npm"];
  expect(verify.needs).toEqual(["publish-npm"]);
  expect(verify.if).toContain("!cancelled()");
  expect(verify.if).toContain("needs.publish-npm.result == 'success'");
  expect(verify.if).toContain("outputs.published == 'true'");
  expect(verify.permissions).toEqual({ contents: "read" });
  expect(verify.steps.at(-1).run).toBe("bun run verify:cli-release --public");
  const publishStep = publish.steps.find((step: any) => step.id === "publish");
  expect(publishStep.env).toBeUndefined();
  const tokenSteps = Object.values(config.jobs).flatMap((job: any) => job.steps ?? [])
    .filter((step: any) => JSON.stringify(step).match(/NPM_TOKEN|NODE_AUTH_TOKEN/));
  expect(tokenSteps).toEqual([]);
  expect(config.env).toBeUndefined();
  for (const job of Object.values(config.jobs) as any[]) expect(job.env).toBeUndefined();
});
