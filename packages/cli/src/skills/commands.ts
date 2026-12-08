import path from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_THEME_BYTES, readBoundedPackageResource } from "@t3-shades/core";
import { prepareFileTransaction } from "../transaction.js";
import { CommandError } from "../errors.js";

const bundledSkills = {
  "create-t3-shade": ["SKILL.md", "theme-reference.md"],
  "contribute-t3-shade": ["SKILL.md", "pr-template.md"],
} as const;

export type SkillName = keyof typeof bundledSkills;

export function resolveSkillName(name = "create-t3-shade"): SkillName {
  if (name !== "create-t3-shade" && name !== "contribute-t3-shade") {
    throw new CommandError("USAGE", `Unknown skill "${name}". Choose create-t3-shade or contribute-t3-shade.`, { hint: "Choose create-t3-shade or contribute-t3-shade." });
  }
  return name;
}

async function readSkillFiles(skillName: SkillName): Promise<Map<string, Buffer>> {
  const sourceDir = fileURLToPath(new URL(`../../skills/${skillName}/`, import.meta.url));
  const entries = await Promise.all(bundledSkills[skillName].map(async (name): Promise<[string, Buffer]> =>
    [name, await readBoundedPackageResource(path.join(sourceDir, name), MAX_THEME_BYTES, sourceDir)]));
  return new Map(entries);
}

export async function printSkill(name = "create-t3-shade"): Promise<string> {
  return [...(await readSkillFiles(resolveSkillName(name)))].map(([filename, bytes]) => `<!-- ${filename} -->\n${bytes.toString("utf8")}`).join("\n\n");
}

export async function installSkill(name: string, opts?: { dir?: string; force?: boolean; dryRun?: boolean }): Promise<{
  name: string;
  directory: string;
  status: "installed" | "updated" | "up-to-date" | "dry-run";
}> {
  const skillName = resolveSkillName(name);
  const directory = path.resolve(opts?.dir ?? ".agents/skills", skillName);
  const operation = await prepareFileTransaction(directory, await readSkillFiles(skillName));
  if (operation.changedExistingNames.length && !opts?.force) {
    throw new CommandError("LOCAL_CONFLICT", `Skill files in ${directory} have local differences. Preserve your edits before using --force.`, { details: { path: directory, skill: skillName }, hint: "Preserve your edits or explicitly review the operation with --force." });
  }
  const result = { name: skillName, directory };
  if (opts?.dryRun) return { ...result, status: "dry-run" };
  if (!operation.changed) return { ...result, status: "up-to-date" };
  await operation.execute();
  return { ...result, status: operation.existingNames.length ? "updated" : "installed" };
}

// Preserve the public creation helpers as well as the unnamed CLI default.
export const printCreationSkill = () => printSkill("create-t3-shade");
export const installCreationSkill = (opts?: Parameters<typeof installSkill>[1]) => installSkill("create-t3-shade", opts);
