import assert from "node:assert/strict";
import { existsSync, type PathLike } from "node:fs";
import fs, { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { mock } from "node:test";
import { prepareFileTransaction } from "../src/transaction.js";

test("a prepared transaction keeps its input bytes and cannot write again after execution", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-shades-transaction-"));
  const directory = path.join(root, "themes");
  try {
    const bytes = Buffer.from("accepted theme");
    const desired = new Map<string, Buffer | null>([["theme.json", bytes]]);
    const preparation = prepareFileTransaction(directory, desired);
    bytes.fill(0);
    desired.set("theme.json", Buffer.from("replacement intent"));
    desired.set("neighbor.txt", Buffer.from("unexpected file"));
    const operation = await preparation;
    assert.equal(existsSync(directory), false);

    await Promise.all([operation.execute(), operation.execute()]);
    assert.equal(await readFile(path.join(directory, "theme.json"), "utf8"), "accepted theme");
    assert.deepEqual(await readdir(directory), ["theme.json"]);

    await writeFile(path.join(directory, "theme.json"), "later local edit");
    await operation.execute();
    assert.equal(await readFile(path.join(directory, "theme.json"), "utf8"), "later local edit");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a failed execution preserves originals and cannot retry stale observations", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-shades-transaction-"));
  const directory = path.join(root, "themes");
  const originalLink = fs.link;
  try {
    await mkdir(directory);
    const target = path.join(directory, "theme.json");
    await writeFile(target, "original theme");
    const operation = await prepareFileTransaction(directory, new Map([["theme.json", Buffer.from("new theme")]]));
    mock.method(fs, "link", async (source: PathLike, destination: PathLike) => {
      if (String(source).endsWith(".new")) throw new Error("Injected publication failure");
      return originalLink(source, destination);
    });
    await assert.rejects(() => operation.execute(), /publication failure/i);
    mock.restoreAll();
    await assert.rejects(() => operation.execute(), /publication failure/i);
    assert.equal(await readFile(target, "utf8"), "original theme");
    assert.deepEqual(await readdir(directory), ["theme.json"]);
  } finally { mock.restoreAll(); await rm(root, { recursive: true, force: true }); }
});
