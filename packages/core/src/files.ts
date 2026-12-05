import { constants } from "node:fs";
import { lstat, mkdir, mkdtemp, open, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";

function missing(err: unknown): boolean { return (err as NodeJS.ErrnoException).code === "ENOENT"; }

/** Check every existing component, including ancestors of an explicitly chosen root. */
export async function assertSafeDirectory(directory: string, create = false): Promise<void> {
  const absolute = path.resolve(directory);
  const root = path.parse(absolute).root;
  let current = root;
  for (const component of absolute.slice(root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, component);
    let info;
    try { info = await lstat(current); } catch (err) {
      if (!missing(err)) throw err;
      if (!create) return;
      try { await mkdir(current); } catch (mkdirErr) { if ((mkdirErr as NodeJS.ErrnoException).code !== "EEXIST") throw mkdirErr; }
      info = await lstat(current);
    }
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error(`Unsafe directory (symlink or special file): ${current}`);
  }
}

export async function regularFileInfo(file: string) {
  await assertSafeDirectory(path.dirname(file));
  try {
    const info = await lstat(file);
    if (info.isSymbolicLink() || !info.isFile() || info.nlink > 1) throw new Error(`Unsafe file (link or non-regular file): ${file}`);
    return info;
  } catch (err) { if (missing(err)) return null; throw err; }
}

export async function readBoundedFile(file: string, maxBytes: number, containedRoot?: string): Promise<Buffer> {
  const before = await regularFileInfo(file);
  if (!before) throw new Error(`Missing file: ${file}`);
  if (before.size > maxBytes) throw new Error(`File exceeds ${maxBytes} byte limit: ${file}`);
  if (containedRoot) {
    await assertSafeDirectory(containedRoot);
    const relative = path.relative(await realpath(containedRoot), await realpath(file));
    if (relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) throw new Error(`File escapes source root: ${file}`);
  }
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.nlink > 1 || opened.ino !== before.ino || opened.dev !== before.dev || opened.size > maxBytes) throw new Error(`File changed or exceeds size limit: ${file}`);
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const chunk = Buffer.alloc(Math.min(64 * 1024, maxBytes + 1 - total));
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
      if (!bytesRead) break;
      total += bytesRead;
      if (total > maxBytes) throw new Error(`File exceeds ${maxBytes} byte limit: ${file}`);
      chunks.push(chunk.subarray(0, bytesRead));
    }
    const after = await regularFileInfo(file);
    if (!after || after.ino !== opened.ino || after.dev !== opened.dev || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs) throw new Error(`File changed while reading: ${file}`);
    return Buffer.concat(chunks, total);
  } finally { await handle.close(); }
}

/** Regenerated artifacts may replace a regular file, but never follow a link. */
export async function writeArtifactAtomically(file: string, bytes: Uint8Array): Promise<void> {
  await assertSafeDirectory(path.dirname(file), true);
  const before = await regularFileInfo(file);
  const staging = await mkdtemp(path.join(path.dirname(file), ".t3-shades-artifact-"));
  try {
    const stagedFile = path.join(staging, "artifact");
    const handle = await open(stagedFile, "wx", 0o600);
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
    const after = await regularFileInfo(file);
    if (before === null ? after !== null : after === null || before.ino !== after.ino || before.mtimeMs !== after.mtimeMs || before.size !== after.size) throw new Error("Registry output changed while building; retry after resolving concurrent writes.");
    await rename(stagedFile, file);
  } finally { await rm(staging, { recursive: true, force: true }); }
}
