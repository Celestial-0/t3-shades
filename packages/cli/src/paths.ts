import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export function resolveThemesDir(overrideDir?: string, context = { cwd: process.cwd(), env: process.env }): string {
  if (overrideDir && overrideDir.trim().length > 0) {
    return path.resolve(context.cwd, overrideDir);
  }
  if (context.env.T3_THEMES_DIR && context.env.T3_THEMES_DIR.trim().length > 0) {
    return path.resolve(context.cwd, context.env.T3_THEMES_DIR);
  }
  if (context.env.T3_USERDATA_DIR && context.env.T3_USERDATA_DIR.trim().length > 0) {
    return path.join(path.resolve(context.cwd, context.env.T3_USERDATA_DIR), "themes");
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
