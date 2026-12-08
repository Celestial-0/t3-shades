import { constants } from "node:fs";
import fs, { lstat, mkdir, mkdtemp, open, realpath } from "node:fs/promises";
import path from "node:path";

function missing(err: unknown): boolean { return (err as NodeJS.ErrnoException).code === "ENOENT"; }

/** File facts without command-specific stream or exit policy. */
export class FileError extends Error {
  constructor(readonly reason: "missing" | "unsafe" | "too-large" | "changed", readonly path: string, message: string) {
    super(message);
    this.name = "FileError";
  }
}

/** Keep artifact publication facts and any primary failure when staging cleanup fails. */
export class ArtifactCleanupError extends Error {
  constructor(readonly path: string, readonly stagingPath: string, readonly published: boolean,
    readonly cleanupError: unknown, readonly primary?: { error: unknown }) {
    const message = primary ? (primary.error instanceof Error ? primary.error.message : String(primary.error)) : "Registry output published.";
    super(`${message} Staging cleanup failed at ${stagingPath}: ${String(cleanupError)}`, { cause: primary?.error ?? cleanupError });
    this.name = "ArtifactCleanupError";
  }
}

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
    if (info.isSymbolicLink() || !info.isDirectory()) throw new FileError("unsafe", current, `Unsafe directory (symlink or special file): ${current}`);
  }
}

async function fileInfo(file: string, allowHardlinks: boolean) {
  await assertSafeDirectory(path.dirname(file));
  try {
    const info = await lstat(file);
    if (info.isSymbolicLink() || !info.isFile() || (!allowHardlinks && info.nlink > 1)) throw new FileError("unsafe", file, `Unsafe file (link or non-regular file): ${file}`);
    return info;
  } catch (err) { if (missing(err)) return null; throw err; }
}

/** Shade inputs and user files retain strict single-link identity checks. */
export async function regularFileInfo(file: string) {
  return fileInfo(file, false);
}

async function readBoundedFileWithPolicy(file: string, maxBytes: number, containedRoot: string | undefined, allowHardlinks: boolean): Promise<Buffer> {
  const before = await fileInfo(file, allowHardlinks);
  if (!before) throw new FileError("missing", file, `Missing file: ${file}`);
  if (before.size > maxBytes) throw new FileError("too-large", file, `File exceeds ${maxBytes} byte limit: ${file}`);
  if (containedRoot) {
    await assertSafeDirectory(containedRoot);
    const relative = path.relative(await realpath(containedRoot), await realpath(file));
    if (relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) throw new FileError("unsafe", file, `File escapes source root: ${file}`);
  }
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || (!allowHardlinks && opened.nlink > 1) || opened.ino !== before.ino || opened.dev !== before.dev || opened.size > maxBytes) throw new FileError("changed", file, `File changed or exceeds size limit: ${file}`);
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const chunk = Buffer.alloc(Math.min(64 * 1024, maxBytes + 1 - total));
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
      if (!bytesRead) break;
      total += bytesRead;
      if (total > maxBytes) throw new FileError("too-large", file, `File exceeds ${maxBytes} byte limit: ${file}`);
      chunks.push(chunk.subarray(0, bytesRead));
    }
    const after = await fileInfo(file, allowHardlinks);
    if (!after || after.ino !== opened.ino || after.dev !== opened.dev || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs) throw new FileError("changed", file, `File changed while reading: ${file}`);
    return Buffer.concat(chunks, total);
  } finally { await handle.close(); }
}

export async function readBoundedFile(file: string, maxBytes: number, containedRoot?: string): Promise<Buffer> {
  return readBoundedFileWithPolicy(file, maxBytes, containedRoot, false);
}

/** Read package-owned resources from normal install layouts, where package managers may hardlink files. */
export async function readBoundedPackageResource(file: string, maxBytes: number, packageRoot: string): Promise<Buffer> {
  return readBoundedFileWithPolicy(file, maxBytes, packageRoot, true);
}

/** Regenerated artifacts may replace a regular file, but never follow a link. */
export async function writeArtifactAtomically(file: string, bytes: Uint8Array): Promise<void> {
  await assertSafeDirectory(path.dirname(file), true);
  const before = await regularFileInfo(file);
  const staging = await mkdtemp(path.join(path.dirname(file), ".t3-shades-artifact-"));
  let published = false;
  let primary: { error: unknown } | undefined;
  try {
    const stagedFile = path.join(staging, "artifact");
    const handle = await open(stagedFile, "wx", 0o600);
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
    const after = await regularFileInfo(file);
    if (before === null ? after !== null : after === null || before.ino !== after.ino || before.mtimeMs !== after.mtimeMs || before.size !== after.size) throw new FileError("changed", file, "Registry output changed while building; retry after resolving concurrent writes.");
    await fs.rename(stagedFile, file);
    published = true;
  } catch (error) {
    primary = { error };
    throw error;
  } finally {
    try { await fs.rm(staging, { recursive: true, force: true }); }
    catch (cleanupError) { throw new ArtifactCleanupError(file, staging, published, cleanupError, primary); }
  }
}
