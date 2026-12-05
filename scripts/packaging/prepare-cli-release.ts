import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { describeArchive, releasePackages, verifyPackageArchive, type CliRelease } from "./release-packages";

async function command(cwd: string, args: string[]) {
  const child = Bun.spawn([process.execPath, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
  ]);
  if (code !== 0) throw new Error(`bun ${args.join(" ")} failed:\n${stdout}${stderr}`);
}

export async function prepareCliRelease(root: string, output = path.join(root, "dist/releases")): Promise<CliRelease> {
  const manifests = await Promise.all(releasePackages.map(async (pkg) =>
    JSON.parse(await readFile(path.join(root, "packages", pkg.directory, "package.json"), "utf8")),
  ));
  const version = manifests[0].version;
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version) || manifests.some((pkg, index) =>
    pkg.name !== releasePackages[index].name || pkg.version !== version || pkg.private)) {
    throw new Error("Expected matching public Core and CLI release versions");
  }
  await mkdir(output, { recursive: true });
  const staging = await mkdtemp(path.join(output, ".preparing-"));
  try {
    const release: CliRelease = { schemaVersion: 1, packages: [] };
    for (const pkg of releasePackages) {
      const directory = path.join(root, "packages", pkg.directory);
      await command(directory, ["run", "build"]);
      const archive = `${pkg.name.replace(/^@/, "").replace("/", "-")}-${version}.tgz`;
      const filename = path.join(staging, archive);
      // The exact sources were just rebuilt; avoid running lifecycle scripts twice.
      await command(directory, ["pm", "pack", "--ignore-scripts", "--filename", filename]);
      const bytes = await readFile(filename);
      await verifyPackageArchive(bytes, pkg.name, version);
      release.packages.push(describeArchive(pkg.name, version, archive, bytes));
    }
    await writeFile(path.join(staging, "release.json"), JSON.stringify(release, null, 2) + "\n");
    for (const pkg of release.packages) await rename(path.join(staging, pkg.archive), path.join(output, pkg.archive));
    // Commit the hash manifest last; a partial replacement cannot pass verification.
    await rename(path.join(staging, "release.json"), path.join(output, "release.json"));
    return release;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({ options: { out: { type: "string" } }, allowPositionals: false });
    const root = process.cwd();
    const output = values.out ? path.resolve(values.out) : path.join(root, "dist/releases");
    const release = await prepareCliRelease(root, output);
    console.log(JSON.stringify({ output, ...release, published: false }, null, 2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
