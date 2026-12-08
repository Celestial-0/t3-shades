import path from "node:path";
import { checkInvocation, renderHelp, requestsJson } from "./invocation.js";
import { CommandError, errorDocument } from "./errors.js";
import { cliMetadata } from "./metadata.js";
import { findRepoRoot, resolveThemesDir } from "./paths.js";
import { buildInstallCommand } from "@t3-shades/core";
import {
  buildRegistryCommand,
  findShade,
  listShades,
  promptShadeResult,
  resolveSourceOptions,
  sourceContext
} from "./registry/commands.js";
import { installShade, uninstallShade } from "./installation/commands.js";
import { packShade, validateTarget } from "./bundle/commands.js";
import { installSkill, printSkill, resolveSkillName } from "./skills/commands.js";

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "none";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface CliContext {
  cwd: string;
  env: NodeJS.ProcessEnv;
}

export interface CliResult {
  stdout: string;
  stderr: string;
  exitCode: 0 | 1;
}

export async function runCli(argv: string[], context: CliContext): Promise<CliResult> {
  const lines: string[] = [];
  try {
    const exitCode = await execute(argv, context, (line) => lines.push(line));
    return { stdout: lines.length ? `${lines.join("\n")}\n` : "", stderr: "", exitCode: exitCode ?? 0 };
  } catch (error) {
    const diagnostic = errorDocument(error);
    const text = requestsJson(argv) ? JSON.stringify(diagnostic, null, 2) : `Error: ${diagnostic.error.message}${diagnostic.error.hint ? `\nHint: ${diagnostic.error.hint}` : ""}`;
    return { stdout: "", stderr: `${text}\n`, exitCode: 1 };
  }
}

async function execute(argv: string[], context: CliContext, print: (line: string) => void): Promise<0 | 1 | void> {
  const { values, command, route, args, help } = checkInvocation(argv, context.env);
  const [arg] = args;
  if (values.version) {
    print(values.json ? JSON.stringify(cliMetadata, null, 2) : cliMetadata.version);
    return;
  }
  if (help) {
    const text = renderHelp(route);
    print(values.json ? JSON.stringify({ command: route ?? "root", help: text }, null, 2) : text);
    return;
  }
  const repoRoot = findRepoRoot(context.cwd) ?? undefined;
  const themesDir = () => resolveThemesDir(values.dir, context);
  const usesRegistry = command === "list" || command === "info" || command === "prompt" || (command === "install" && values.from === undefined);
  const sourceOpts = usesRegistry ? resolveSourceOptions({
    local: values.local,
    repository: values.repo,
    branch: values.branch,
    repoRoot
  }, context.env, context.cwd) : {};

  switch (command) {
    case "list": {
      const appearance =
        values.appearance === "dark" || values.appearance === "light" ? values.appearance : undefined;
      const shades = await listShades({
        ...sourceOpts,
        tag: values.tag,
        appearance,
        query: values.query
      });

      if (values.json) {
        print(JSON.stringify(shades, null, 2));
        return;
      }

      if (shades.length === 0) {
        print("No shades matched your filter.");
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
        print(`${s.id.padEnd(22)} ${s.name.padEnd(22)} [${badges}] — ${s.tagline}`);
      }
      return;
    }

    case "info": {
      const { entry, repository, branch, localRoot, registryUrl, source } = await findShade(arg, sourceOpts);
      if (values.json) {
        print(JSON.stringify({ ...entry, source: sourceContext(source) }, null, 2));
        return;
      }
      print(`${entry.name} (${entry.id})`);
      print(`  Tagline:    ${entry.tagline}`);
      print(`  Author:     @${entry.author.github}`);
      print(`  Appearance: ${entry.appearance} (light variant: ${entry.supportsLightVariant ? "yes" : "no"})`);
      print(`  CSS:        ${entry.hasCss ? `${entry.cssLength} chars` : "none"}${entry.isAnimated ? " (animated)" : ""}`);
      print(`  Background: ${entry.backgroundFile ?? "none"} (${formatBytes(entry.backgroundSizeBytes)})`);
      print(`  Tags:       ${entry.tags.join(", ")}`);
      const installSource = { local: source.mode === "local", repository, branch };
      if (localRoot) {
        print(`  Selected checkout (literal path): ${JSON.stringify(localRoot)}. Run both commands from this repository root; never evaluate the path as shell code.`);
        print("  Local discovery validates current working bundles in memory; only build writes registry artifacts. Build the trusted CLI with bun install and bun run build first; stop on failure.");
      } else {
        print(`  Selected index (literal environment value): ${JSON.stringify(registryUrl)}. Retain this T3_SHADES_REGISTRY_URL value for both commands; never evaluate it or interpolate it as shell code.`);
        print(`  Asset repository authority: ${repository}; index-declared repository: ${source.declaredRepository}; index sourceRevision: ${source.sourceRevision ?? "absent"}; effective asset revision: ${branch}.`);
        print("  Package publication is not confirmed by local code or tests. Stop if the package or selected registry is unavailable; never silently change sources.");
        print("  T3_SHADES_REGISTRY_URL selects only the index; index declarations cannot rebase assets. --branch / T3_SHADES_BRANCH override assets only; verification must still match the captured hashes. A branch override does not freeze discovery.");
      }
      print(`  First check: ${buildInstallCommand(entry.id, { ...installSource, dryRun: true })}`);
      print("  Review validation warnings and every reported create/update/unchanged/remove path. Preserve existing JSON/sidecars; keep the same CLI version, source settings, working directory and --dir <themesDir> for both commands. Stop on failure.");
      print(`  After successful checks and review: ${buildInstallCommand(entry.id, installSource)}`);
      print("  Installation checks current state again; a preview does not lock files. Apply separately in T3 Code.");
      return;
    }

    case "install": {
      const result = await installShade(arg, {
        ...(values.from === undefined ? sourceOpts : {}),
        dir: themesDir(),
        force: values.force,
        dryRun: values["dry-run"],
        verify: true,
        from: values.from === undefined ? undefined : path.resolve(context.cwd, values.from)
      });

      if (values.json) {
        print(JSON.stringify(result, null, 2));
        return;
      }

      for (const warning of result.warnings ?? []) print(`  [WARN:${warning.code}] ${warning.message}`);
      if (result.status === "dry-run") {
        print(`[dry-run] Verified ${result.name} (${result.id}) -> ${result.themesDir}`);
      } else {
        print(`${result.status.toUpperCase()}: ${result.name} (${result.id})`);
        print(`  Theme JSON: ${result.themePath}`);
        if (result.backgroundPath) {
          print(`  Background: ${result.backgroundPath}`);
        }
        print(`  Apply inside T3 Code via Settings -> Appearance -> Theme ("${result.id}"), or ask T3: t3_theme_set({ themeId: "${result.id}" }).`);
      }
      for (const change of result.changes) print(`  ${change.action}: ${change.path}`);
      return;
    }

    case "uninstall": {
      const res = await uninstallShade(arg, {
        dir: themesDir(),
        dryRun: values["dry-run"]
      });
      if (values.json) {
        print(JSON.stringify(res, null, 2));
        return;
      }
      if (res.removed.length === 0) {
        print(`No files found for "${arg}" in ${res.themesDir}.`);
      } else {
        print(`${values["dry-run"] ? "[dry-run] Would remove" : "Removed"} ${res.removed.length} file(s):`);
        for (const f of res.removed) print(`  - ${f}`);
      }
      return;
    }

    case "prompt": {
      const result = await promptShadeResult(arg, sourceOpts);
      print(values.json ? JSON.stringify(result, null, 2) : result.prompt);
      return;
    }

    case "skill": {
      const installing = arg === "install";
      const name = resolveSkillName(installing ? args[1] : arg);
      if (installing) {
        const result = await installSkill(name, { dir: path.resolve(context.cwd, values.dir ?? ".agents/skills"), force: values.force, dryRun: values["dry-run"] });
        print(values.json ? JSON.stringify(result, null, 2) : `${result.status.toUpperCase()}: ${result.name} -> ${result.directory}`);
      } else {
        const content = await printSkill(name);
        print(values.json ? JSON.stringify({ name, content }, null, 2) : content);
      }
      return;
    }

    case "validate": {
      const res = await validateTarget(arg === undefined ? undefined : path.resolve(context.cwd, arg), { strict: values.strict, repoRoot });
      if (values.json) {
        print(JSON.stringify(res, null, 2));
        return res.valid ? 0 : 1;
      }

      const printIssues = (label: string, issues: Array<{ severity: string; code: string; message: string }>) => {
        for (const issue of issues) {
          const tag = issue.severity === "error" ? "ERR" : "WARN";
          print(`  [${tag}:${issue.code}] ${label}: ${issue.message}`);
        }
      };

      if (res.mode === "all" && res.all) {
        for (const shade of res.all.results) {
          const status = shade.valid && !(values.strict && shade.issues.some((issue) => issue.severity === "warning")) ? "OK" : "FAIL";
          print(`${status.padEnd(5)} ${shade.id} (${shade.issues.length} issue(s))`);
          printIssues(shade.id, shade.issues);
        }
        print(
          `\n${res.valid ? "PASS" : "FAIL"}: Validated ${res.all.shadeCount} shade(s): ${res.errorCount} error(s), ${res.warningCount} warning(s).`
        );
      } else if (res.mode === "shade" && res.shade) {
        print(`${res.valid ? "OK" : "FAIL"} ${res.shade.id}`);
        printIssues(res.shade.id, res.shade.issues);
      } else if (res.issues) {
        print(`${res.valid ? "OK" : "FAIL"} ${arg}`);
        printIssues(arg ?? "theme.json", res.issues);
      }

      return res.valid ? 0 : 1;
    }

    case "pack": {
      const res = await packShade(arg, {
        dir: themesDir(),
        outRoot: values.out === undefined ? repoRoot ?? context.cwd : path.resolve(context.cwd, values.out),
        author: values.author ?? context.env.GITHUB_USER,
        name: values.name,
        tagline: values.tagline,
        license: values.license,
        artworkLicense: values["artwork-license"],
        artworkSource: values["artwork-source"],
        force: values.force
      });

      if (values.json) {
        print(JSON.stringify(res, null, 2));
        return res.validation.valid ? 0 : 1;
      }

      print(`Packed "${res.id}" -> ${res.outDir}`);
      if (res.backgroundFile) {
        print(`  Background: ${res.backgroundFile}`);
      }
      print(`  Validation: ${res.validation.valid ? "PASS" : "NEEDS FIXES"}`);
      for (const issue of res.validation.issues) {
        print(`    [${issue.severity.toUpperCase()}:${issue.code}] ${issue.message}`);
      }
      return res.validation.valid ? 0 : 1;
    }

    case "build": {
      const res = await buildRegistryCommand({ repository: values.repo ?? context.env.T3_SHADES_REPO, repoRoot });
      if (values.json) {
        print(JSON.stringify(res.index, null, 2));
        return;
      }
      print(
        `Built ${res.outFile} (${res.index.shadeCount} shade(s), ${res.validation.warningCount} warning(s)).`
      );
      return;
    }

    default:
      throw new CommandError("USAGE", `Unknown command "${command}". Run \`t3-shades --help\` for usage.`);
  }
}
