import assert from "node:assert/strict";
import { link, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { FileError, readBoundedFile, readBoundedPackageResource } from "../src/index.js";

async function resourceFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-package-resource-"));
  const packageRoot = path.join(root, "package-resources");
  const externalCopy = path.join(root, "resource-copy.md");
  const packageResource = path.join(packageRoot, "resource.md");
  await mkdir(packageRoot);
  await writeFile(externalCopy, "bundled resource bytes");
  await link(externalCopy, packageResource);
  return { root, packageRoot, externalCopy, packageResource, cleanup: () => rm(root, { recursive: true, force: true }) };
}

test("package-resource reads accept hardlinks while strict reads and size bounds remain enforced", async () => {
  const f = await resourceFixture();
  try {
    assert.deepEqual(await readBoundedPackageResource(f.packageResource, 64, f.packageRoot), Buffer.from("bundled resource bytes"));
    await assert.rejects(() => readBoundedFile(f.packageResource, 64, f.packageRoot),
      (error) => error instanceof FileError && error.reason === "unsafe");
    await assert.rejects(() => readBoundedPackageResource(f.packageResource, 4, f.packageRoot),
      (error) => error instanceof FileError && error.reason === "too-large");
  } finally { await f.cleanup(); }
});

test("package-resource reads stay inside their root and refuse directory symlinks", async () => {
  const f = await resourceFixture();
  try {
    await assert.rejects(() => readBoundedPackageResource(f.externalCopy, 64, f.packageRoot),
      (error) => error instanceof FileError && error.reason === "unsafe");
    const linkedDirectory = path.join(f.root, "linked-package-resources");
    await symlink(f.packageRoot, linkedDirectory, "junction");
    await assert.rejects(() => readBoundedPackageResource(path.join(linkedDirectory, "resource.md"), 64, linkedDirectory),
      (error) => error instanceof FileError && error.reason === "unsafe");
  } finally { await f.cleanup(); }
});
