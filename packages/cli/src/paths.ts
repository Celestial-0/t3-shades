import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export function resolveThemesDir(overrideDir?: string): string {
  if (overrideDir && overrideDir.trim().length > 0) {
    return path.resolve(overrideDir);
  }
  if (process.env.T3_THEMES_DIR && process.env.T3_THEMES_DIR.trim().length > 0) {
    return path.resolve(process.env.T3_THEMES_DIR);
  }
  if (process.env.T3_USERDATA_DIR && process.env.T3_USERDATA_DIR.trim().length > 0) {
    return path.join(path.resolve(process.env.T3_USERDATA_DIR), "themes");
  }
  return path.join(os.homedir(), ".t3", "userdata", "themes");
}

export function findRepoRoot(startDir = process.cwd()): string | null {
  let current = path.resolve(startDir);

  while (true) {
    const hasShades = existsSync(path.join(current, "shades"));
    const hasPkg = existsSync(path.join(current, "package.json"));
    if (hasShades && hasPkg) {
      return current;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}
