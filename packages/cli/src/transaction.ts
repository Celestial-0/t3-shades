import fs, { lstat, mkdir, open, readdir, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { assertSafeDirectory, MAX_BACKGROUND_BYTES, readBoundedFile, regularFileInfo } from "@t3-shades/core";
import type { Stats } from "node:fs";

interface PreparedFileTransaction {
  readonly changed: boolean;
  readonly existingNames: readonly string[];
  readonly changedExistingNames: readonly string[];
  execute(): Promise<void>;
}

async function refusePendingRecovery(directory: string): Promise<void> {
  let names: string[];
  try { names = await readdir(directory); } catch (err) { if ((err as NodeJS.ErrnoException).code === "ENOENT") return; throw err; }
  const pending = names.find((name) => name.startsWith(".t3-shades-recovery-"));
  if (pending) throw new Error(`Pending recovery files at ${path.join(directory, pending)}. Inspect recovery.json and restore/preserve originals before retrying; no files were changed.`);
}

/** Own the selected bytes before the first await; callers retain only command policy. */
export async function prepareFileTransaction(directory: string, desired: ReadonlyMap<string, Buffer | null>): Promise<PreparedFileTransaction> {
  const entries = [...desired].map(([name, bytes]): [string, Buffer | null] => {
    if (path.basename(name) !== name || name === "." || name === "..") throw new Error("Transaction names must be single filenames.");
    return [name, bytes === null ? null : Buffer.from(bytes)];
  });
  await assertSafeDirectory(directory);
  await refusePendingRecovery(directory);
  const before = new Map<string, Stats | null>();
  const existingNames: string[] = [];
  const changedExistingNames: string[] = [];
  let changed = false;
  for (const [name, bytes] of entries) {
    const file = path.join(directory, name);
    const info = await regularFileInfo(file);
    const original = info ? await readBoundedFile(file, MAX_BACKGROUND_BYTES, directory) : null;
    before.set(name, info);
    const differs = original === null ? bytes !== null : bytes === null || !original.equals(bytes);
    changed ||= differs;
    if (info) {
      existingNames.push(name);
      if (differs) changedExistingNames.push(name);
    }
  }
  let execution: Promise<void> | undefined;
  return Object.freeze({
    changed,
    existingNames: Object.freeze(existingNames),
    changedExistingNames: Object.freeze(changedExistingNames),
    // A failed attempt is consumed too: retry must prepare fresh observations.
    execute: () => execution ??= applyFileTransaction(directory, entries, before)
  });
}

function sameFile(a: Stats | null, b: Stats | null): boolean {
  return a === null ? b === null : b !== null && a.ino === b.ino && a.dev === b.dev && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

async function writeExclusive(file: string, bytes: Uint8Array): Promise<void> {
  const handle = await open(file, "wx", 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
}

/** Multi-file installs cannot be one atomic rename. Persist a recovery journal and
 * originals before publishing; exclusive links prevent silently replacing a race.
 */
async function applyFileTransaction(directory: string, entries: readonly [string, Buffer | null][], before: ReadonlyMap<string, Stats | null>): Promise<void> {
  await assertSafeDirectory(directory, true);
  await refusePendingRecovery(directory);
  for (const [name, info] of before) {
    if (!sameFile(info, await regularFileInfo(path.join(directory, name)))) throw new Error(`Destination changed before writing: ${name}`);
  }
  // One exclusive journal directory also serializes cooperating CLI processes.
  const transactionDir = path.join(directory, ".t3-shades-recovery-write");
  try { await mkdir(transactionDir); } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new Error(`Concurrent write or pending recovery at ${transactionDir}; no files were changed.`);
    throw err;
  }
  const backups = new Map<string, string>();
  const published = new Map<string, Stats>();
  let mutationsStarted = false;
  try {
    const journal = entries.map(([name, bytes], i) => ({ name, original: before.get(name) ? `${i}.original` : null, staged: bytes ? `${i}.new` : null }));
    await writeExclusive(path.join(transactionDir, "recovery.json"), Buffer.from(JSON.stringify({ directory, entries: journal }, null, 2)));
    for (const [i, [, bytes]] of entries.entries()) if (bytes) await writeExclusive(path.join(transactionDir, `${i}.new`), bytes);
    // Recheck after staging, before touching originals.
    for (const [name, info] of before) {
      if (!sameFile(info, await regularFileInfo(path.join(directory, name)))) throw new Error(`Destination changed while staging: ${name}`);
    }
    mutationsStarted = true;
    for (const [i, [name]] of entries.entries()) {
      if (before.get(name)) {
        const backup = path.join(transactionDir, `${i}.original`);
        await rename(path.join(directory, name), backup);
        backups.set(name, backup);
      }
    }
    for (const [i, [name, bytes]] of entries.entries()) if (bytes) {
      const staged = path.join(transactionDir, `${i}.new`);
      const info = await lstat(staged);
      await fs.link(staged, path.join(directory, name)); // Exclusive creation, never follows/replaces an existing target.
      published.set(name, info);
      await unlink(staged);
    }
  } catch (err) {
    let recovered = true;
    if (mutationsStarted) {
      for (const [name, info] of published) {
        try {
          const target = path.join(directory, name), current = await lstat(target);
          if (!current.isFile() || current.ino !== info.ino || current.dev !== info.dev || current.size !== info.size || current.mtimeMs !== info.mtimeMs) { recovered = false; continue; }
          await unlink(target);
        } catch { recovered = false; }
      }
      for (const [name, backup] of backups) {
        try { await fs.link(backup, path.join(directory, name)); await unlink(backup); } catch { recovered = false; }
      }
    }
    if (recovered) await fs.rm(transactionDir, { recursive: true, force: true });
    throw new Error(`${(err as Error).message}${recovered ? "; originals preserved." : `; recovery files retained at ${transactionDir}. Restore originals using recovery.json before retrying.`}`);
  }
  // Publication succeeded. A cleanup failure must not trigger rollback after originals were removed.
  try { await fs.rm(transactionDir, { recursive: true, force: true }); } catch {
    throw new Error(`Files installed; backup cleanup failed. Recovery files retained at ${transactionDir}.`);
  }
}
