import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

/** Capture readers before isolated fixtures install filesystem mocks. */
export function createFilesystemSnapshot(read = readFile) {
  const list = readdir;
  return async function snapshot(directory: string): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    const entries = await list(directory, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        for (const [relative, bytes] of Object.entries(await snapshot(file)))
          result[`${entry.name}/${relative}`] = bytes;
      } else result[entry.name] = (await read(file)).toString("base64");
    }
    return result;
  };
}
