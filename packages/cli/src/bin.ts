#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { buildInstallCommand } from "@t3-shades/core";
import {
  buildRegistryCommand,
  findShade,
  listShades,
  promptShade
} from "./registry/commands.js";
import { installShade, uninstallShade } from "./installation/commands.js";
import { packShade, validateTarget } from "./bundle/commands.js";
import { installSkill, printSkill, resolveSkillName } from "./skills/commands.js";

function printHelp(): void {
  console.log(`T3 Shades CLI — community theme manager for T3 Code

Usage:
  t3-shades list [--tag <tag>] [--appearance dark|light] [--query <text>] [--local] [--json]
  t3-shades info <id> [--local] [--json]
  t3-shades install <id> [--dir <themesDir>] [--force] [--dry-run] [--local]
  t3-shades install <id> --from <sourceDir> [--dir <themesDir>] [--force] [--dry-run] [--json]
  t3-shades uninstall <id> [--dir <themesDir>] [--dry-run]
  t3-shades prompt <id> [--local]
  t3-shades skill [create-t3-shade|contribute-t3-shade] [--json]
  t3-shades skill install [create-t3-shade|contribute-t3-shade] [--dir <skillsParent>] [--force] [--dry-run] [--json]
  t3-shades validate [path] [--strict] [--json]
  t3-shades pack <id> [--dir <themesDir>] [--out <dir>] --author <github> [--name <name>] [--tagline <text>] [--license <text>] [--artwork-license <rights>] [--artwork-source <source>] [--force]
  t3-shades build [--repo <owner/repo>]

Options:
  --local               Read from the local t3-shades repository instead of GitHub
  --dir <path>          Override T3 Code themes directory (or skills parent for skill install)
  --from <path>         Install personal <id>.json and optional <id>.<image> files without a registry
  skill install         Install the named skill (default: create-t3-shade in .agents/skills)
  --repo <owner/repo>   Override GitHub repository (default: Celestial-0/t3-shades)
  --branch <revision>   Override the registry's published asset revision; must match the index
  T3_SHADES_REPO / T3_SHADES_BRANCH supply source defaults.
  T3_SHADES_REGISTRY_URL changes only the index URL, not the asset repository.
  Default discovery uses the repository's Pages registry and its immutable sourceRevision.
  --json                Output machine-readable JSON
  -h, --help            Show help
`);
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "none";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      local: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "no-verify": { type: "boolean", default: false },
      strict: { type: "boolean", default: false },
      dir: { type: "string" },
      from: { type: "string" },
      out: { type: "string" },
      repo: { type: "string" },
      branch: { type: "string" },
      tag: { type: "string" },
      appearance: { type: "string" },
      query: { type: "string" },
      author: { type: "string" },
      name: { type: "string" },
      tagline: { type: "string" },
      license: { type: "string" },
      "artwork-license": { type: "string" },
      "artwork-source": { type: "string" }
    }
  });

  const [command, arg] = positionals;

  if (values.help || !command) {
    printHelp();
    return;
  }

  if (values.from !== undefined && command !== "install") throw new Error("--from is only supported by install.");

  const sourceOpts = {
    local: values.local,
    repository: values.repo,
    branch: values.branch
  };

  switch (command) {
    case "list": {
      if (values.appearance !== undefined && values.appearance !== "dark" && values.appearance !== "light") throw new Error("--appearance must be dark or light.");
      const appearance =
        values.appearance === "dark" || values.appearance === "light" ? values.appearance : undefined;
      const shades = await listShades({
        ...sourceOpts,
        tag: values.tag,
        appearance,
        query: values.query
      });

      if (values.json) {
        console.log(JSON.stringify(shades, null, 2));
        return;
      }

      if (shades.length === 0) {
        console.log("No shades matched your filter.");
        return;
      }

      for (const s of shades) {
        const badges = [
          s.appearance,
          s.supportsLightVariant && s.appearance === "dark" ? "+light" : null,
          s.supportsDarkVariant && s.appearance === "light" ? "+dark" : null,
          s.hasBackground ? "artwork" : null,
          s.isAnimated ? "animated" : null
        ]
          .filter(Boolean)
          .join(", ");
        console.log(`${s.id.padEnd(22)} ${s.name.padEnd(22)} [${badges}] — ${s.tagline}`);
      }
      return;
    }

    case "info": {
      if (!arg) throw new Error("Usage: t3-shades info <id>");
      const { entry, repository, branch } = await findShade(arg, sourceOpts);
      if (values.json) {
        console.log(JSON.stringify(entry, null, 2));
        return;
      }
      console.log(`${entry.name} (${entry.id})`);
      console.log(`  Tagline:    ${entry.tagline}`);
      console.log(`  Author:     @${entry.author.github}`);
      console.log(`  Appearance: ${entry.appearance} (light variant: ${entry.supportsLightVariant ? "yes" : "no"})`);
      console.log(`  CSS:        ${entry.hasCss ? `${entry.cssLength} chars` : "none"}${entry.isAnimated ? " (animated)" : ""}`);
      console.log(`  Background: ${entry.backgroundFile ?? "none"} (${formatBytes(entry.backgroundSizeBytes)})`);
      console.log(`  Tags:       ${entry.tags.join(", ")}`);
      console.log(`  Primary release command: ${buildInstallCommand(entry.id, { repository, branch })}`);
      console.log(`  First check: ${buildInstallCommand(entry.id, { repository, branch, dryRun: true })}`);
      console.log("  Package publication is not confirmed by local code or tests. Stop if the package or registry is unavailable.");
      console.log(`  Source checkout fallback: from a trusted repository root, run bun install and bun run build, then ${buildInstallCommand(entry.id, { local: true, dryRun: true })}. Stop if any command fails.`);
      console.log(`  After successful checks and review: ${buildInstallCommand(entry.id, { local: true })}`);
      console.log("  Review the destination and preserve existing JSON/sidecars; supply the same --dir <themesDir> to dry-run and install. Apply separately in T3 Code.");
      console.log("  Default discovery uses the published Pages registry and its immutable sourceRevision. For reproducible automation, pin the package version and retain a reviewed registry snapshot at a trusted immutable index URL.");
      console.log("  T3_SHADES_REGISTRY_URL changes only the index URL; it does not rebase assets. --repo / T3_SHADES_REPO select repository authority. --branch / T3_SHADES_BRANCH override assets only and must match the index; a branch override alone does not freeze discovery. Keep settings identical for dry-run and install.");
      return;
    }

    case "install": {
      if (!arg) throw new Error("Usage: t3-shades install <id>");
      const result = await installShade(arg, {
        ...sourceOpts,
        dir: values.dir,
        force: values.force,
        dryRun: values["dry-run"],
        verify: !values["no-verify"],
        from: values.from
      });

      if (values.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }

      for (const warning of result.warnings ?? []) console.log(`  [WARN:${warning.code}] ${warning.message}`);
      if (result.status === "dry-run") {
        console.log(`[dry-run] Verified ${result.name} (${result.id}) -> ${result.themesDir}`);
      } else {
        console.log(`${result.status.toUpperCase()}: ${result.name} (${result.id})`);
        console.log(`  Theme JSON: ${result.themePath}`);
        if (result.backgroundPath) {
          console.log(`  Background: ${result.backgroundPath}`);
        }
        console.log(`  Apply inside T3 Code via Settings -> Appearance -> Theme ("${result.id}"), or ask T3: t3_theme_set({ themeId: "${result.id}" }).`);
      }
      return;
    }

    case "uninstall": {
      if (!arg) throw new Error("Usage: t3-shades uninstall <id>");
      const res = await uninstallShade(arg, {
        dir: values.dir,
        dryRun: values["dry-run"]
      });
      if (values.json) {
        console.log(JSON.stringify(res, null, 2));
        return;
      }
      if (res.removed.length === 0) {
        console.log(`No files found for "${arg}" in ${res.themesDir}.`);
      } else {
        console.log(`${values["dry-run"] ? "[dry-run] Would remove" : "Removed"} ${res.removed.length} file(s):`);
        for (const f of res.removed) console.log(`  - ${f}`);
      }
      return;
    }

    case "prompt": {
      if (!arg) throw new Error("Usage: t3-shades prompt <id>");
      const prompt = await promptShade(arg, sourceOpts);
      console.log(prompt);
      return;
    }

    case "skill": {
      const installing = arg === "install";
      if (positionals.length > (installing ? 3 : 2)) throw new Error("Usage: t3-shades skill [install] [create-t3-shade|contribute-t3-shade] [--dir <skillsParent>]");
      const name = resolveSkillName(installing ? positionals[2] : arg);
      if (values.local || values.repo !== undefined || values.branch !== undefined || values["no-verify"]) throw new Error("skill uses bundled instructions, not registry source options.");
      if (installing) {
        const result = await installSkill(name, { dir: values.dir, force: values.force, dryRun: values["dry-run"] });
        console.log(values.json ? JSON.stringify(result, null, 2) : `${result.status.toUpperCase()}: ${result.name} -> ${result.directory}`);
      } else {
        if (values.dir !== undefined || values.force || values["dry-run"]) throw new Error("Use skill install with --dir, --force or --dry-run.");
        const content = await printSkill(name);
        console.log(values.json ? JSON.stringify({ name, content }, null, 2) : content);
      }
      return;
    }

    case "validate": {
      const res = await validateTarget(arg, { strict: values.strict });
      if (values.json) {
        console.log(JSON.stringify(res, null, 2));
        if (!res.valid) process.exitCode = 1;
        return;
      }

      const printIssues = (label: string, issues: Array<{ severity: string; code: string; message: string }>) => {
        for (const issue of issues) {
          const tag = issue.severity === "error" ? "ERR" : "WARN";
          console.log(`  [${tag}:${issue.code}] ${label}: ${issue.message}`);
        }
      };

      if (res.mode === "all" && res.all) {
        for (const shade of res.all.results) {
          const status = shade.valid ? "OK" : "FAIL";
          console.log(`${status.padEnd(5)} ${shade.id} (${shade.issues.length} issue(s))`);
          printIssues(shade.id, shade.issues);
        }
        console.log(
          `\nValidated ${res.all.shadeCount} shade(s): ${res.errorCount} error(s), ${res.warningCount} warning(s).`
        );
      } else if (res.mode === "shade" && res.shade) {
        console.log(`${res.shade.valid ? "OK" : "FAIL"} ${res.shade.id}`);
        printIssues(res.shade.id, res.shade.issues);
      } else if (res.issues) {
        console.log(`${res.valid ? "OK" : "FAIL"} ${arg}`);
        printIssues(arg ?? "theme.json", res.issues);
      }

      if (!res.valid) {
        process.exitCode = 1;
      }
      return;
    }

    case "pack": {
      if (!arg) throw new Error("Usage: t3-shades pack <id>");
      const res = await packShade(arg, {
        dir: values.dir,
        outRoot: values.out,
        author: values.author,
        name: values.name,
        tagline: values.tagline,
        license: values.license,
        artworkLicense: values["artwork-license"],
        artworkSource: values["artwork-source"],
        force: values.force
      });

      if (values.json) {
        console.log(JSON.stringify(res, null, 2));
        if (!res.validation.valid) process.exitCode = 1;
        return;
      }

      console.log(`Packed "${res.id}" -> ${res.outDir}`);
      if (res.backgroundFile) {
        console.log(`  Background: ${res.backgroundFile}`);
      }
      console.log(`  Validation: ${res.validation.valid ? "PASS" : "NEEDS FIXES"}`);
      for (const issue of res.validation.issues) {
        console.log(`    [${issue.severity.toUpperCase()}:${issue.code}] ${issue.message}`);
      }
      if (!res.validation.valid) process.exitCode = 1;
      return;
    }

    case "build": {
      const res = await buildRegistryCommand({ repository: values.repo });
      if (values.json) {
        console.log(JSON.stringify(res.index, null, 2));
        return;
      }
      console.log(
        `Built ${res.outFile} (${res.index.shadeCount} shade(s), ${res.validation.warningCount} warning(s)).`
      );
      return;
    }

    default:
      throw new Error(`Unknown command "${command}". Run \`t3-shades --help\` for usage.`);
  }
}

main().catch((err) => {
  console.error(`Error: ${(err as Error).message}`);
  process.exitCode = 1;
});
