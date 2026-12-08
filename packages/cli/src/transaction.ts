import fs, { lstat, mkdir, open, readdir, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { assertSafeDirectory, MAX_BACKGROUND_BYTES, readBoundedFile, regularFileInfo } from "@t3-shades/core";
import type { Stats } from "node:fs";
import { CommandError } from "./errors.js";

export type FileAction = "create" | "update" | "unchanged" | "remove";

interface PreparedFileTransaction {
  readonly changed: boolean;
  readonly existingNames: readonly string[];
  readonly changedExistingNames: readonly string[];
  readonly changes: readonly { readonly name: string; readonly action: FileAction }[];
  execute(): Promise<void>;
}

async function refusePendingRecovery(directory: string): Promise<void> {
  let names: string[];
  try { names = await readdir(directory); } catch (err) { if ((err as NodeJS.ErrnoException).code === "ENOENT") return; throw err; }
  const pending = names.find((name) => name.startsWith(".t3-shades-recovery-"));
  if (pending) {
    const recoveryPath = path.join(directory, pending);
    throw new CommandError("RECOVERY_REQUIRED", `Pending recovery files at ${recoveryPath}. Inspect recovery.json and restore/preserve originals before retrying; no files were changed.`, {
      details: { path: directory, recoveryPath }, hint: "Inspect recovery.json and restore or preserve originals before retrying."
    });
  }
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
  const changes: { readonly name: string; readonly action: FileAction }[] = [];
  let changed = false;
  for (const [name, bytes] of entries) {
    const file = path.join(directory, name);
    const info = await regularFileInfo(file);
    const original = info ? await readBoundedFile(file, MAX_BACKGROUND_BYTES, directory) : null;
    before.set(name, info);
    const differs = original === null ? bytes !== null : bytes === null || !original.equals(bytes);
    if (original !== null || bytes !== null) {
      changes.push(Object.freeze({ name, action: original === null ? "create" : bytes === null ? "remove" : differs ? "update" : "unchanged" }));
    }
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
    changes: Object.freeze(changes),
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
    if (!sameFile(info, await regularFileInfo(path.join(directory, name)))) throw new CommandError("LOCAL_CONFLICT", `Destination changed before writing: ${name}`, { details: { path: path.join(directory, name) } });
  }
  // One exclusive journal directory also serializes cooperating CLI processes.
  const transactionDir = path.join(directory, ".t3-shades-recovery-write");
  try { await mkdir(transactionDir); } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new CommandError("RECOVERY_REQUIRED", `Concurrent write or pending recovery at ${transactionDir}; no files were changed.`, { details: { path: directory, recoveryPath: transactionDir } });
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
      if (!sameFile(info, await regularFileInfo(path.join(directory, name)))) throw new CommandError("LOCAL_CONFLICT", `Destination changed while staging: ${name}`, { details: { path: path.join(directory, name) } });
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
    let cleanupError: unknown;
    if (recovered) {
      try { await fs.rm(transactionDir, { recursive: true, force: true }); }
      catch (cause) { cleanupError = cause; recovered = false; }
    }
    const message = `${(err as Error).message}${recovered ? "; originals preserved." : `; recovery files retained at ${transactionDir}. Restore originals using recovery.json before retrying.${cleanupError ? ` Cleanup also failed: ${(cleanupError as Error).message}` : ""}`}`;
    const code = recovered ? (err instanceof CommandError ? err.code : "TRANSACTION_FAILED") : "RECOVERY_REQUIRED";
    throw new CommandError(code, message, {
      effect: recovered ? (mutationsStarted ? "rolled-back" : "none") : "recovery-required",
      details: { ...(err instanceof CommandError ? err.details : {}), path: directory, ...(recovered ? {} : { recoveryPath: transactionDir }), ...(cleanupError ? { cleanupError: String(cleanupError) } : {}) },
      hint: recovered ? undefined : "Inspect recovery.json and restore/preserve originals before retrying.", cause: err
    });
  }
  // Publication succeeded. A cleanup failure must not trigger rollback after originals were removed.
  try { await fs.rm(transactionDir, { recursive: true, force: true }); } catch (cause) {
    throw new CommandError("CLEANUP_FAILED", `Files installed; backup cleanup failed. Recovery files retained at ${transactionDir}.`, {
      effect: "published", details: { path: directory, recoveryPath: transactionDir, cleanupError: String(cause) }, cause
    });
  }
}
