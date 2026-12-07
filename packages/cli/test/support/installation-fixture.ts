import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildRegistryCommand } from "../../src/index.js";

export async function sourceFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-shades-security-"));
  const repoRoot = path.join(root, "repo");
  const dir = path.join(root, "themes");
  const shadeDir = path.join(repoRoot, "shades", "frost");
  await mkdir(shadeDir, { recursive: true });
  await mkdir(dir);
  await writeFile(path.join(shadeDir, "theme.json"), JSON.stringify({ version: 1, name: "Frost", appearance: "dark", colors: { canvas: "black", text: "white" }, variants: { light: { canvas: "white", text: "black" } } }));
  await writeFile(path.join(shadeDir, "shade.json"), JSON.stringify({ schemaVersion: 1, id: "frost", name: "Frost", tagline: "Cold blue", author: { github: "Celestial-0" }, tags: ["dark"], license: "MIT", createdAt: "2026-12-03" }));
  return { root, repoRoot, dir, shadeDir, opts: { local: true, repoRoot, dir } };
}

export async function installationFixture() {
  const fixture = await sourceFixture();
  const { index } = await buildRegistryCommand({ repoRoot: fixture.repoRoot });
  return { ...fixture, index };
}
