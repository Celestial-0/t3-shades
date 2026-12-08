import { readFileSync } from "node:fs";

// src/ and dist/ share the same package-relative layout, including after relocation.
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { name?: unknown; version?: unknown };
if (manifest.name !== "t3-shades" || typeof manifest.version !== "string" ||
    !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version)) {
  throw new Error("Invalid CLI package metadata: expected name t3-shades and a semantic version.");
}
export const cliMetadata = { name: manifest.name, version: manifest.version };
