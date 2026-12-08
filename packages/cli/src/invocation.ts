import { parseArgs } from "node:util";
import { GITHUB_USERNAME_REGEX, isHttpUrl, isReservedShadeId, MAX_TAGLINE_LENGTH, MAX_THEME_NAME_LENGTH, SHADE_ID_REGEX, validateRepository, validateRevision } from "@t3-shades/core";
import { resolveSkillName } from "./skills/commands.js";
import { CommandError } from "./errors.js";

const options = {
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "V" },
  local: { type: "boolean" },
  json: { type: "boolean" },
  force: { type: "boolean" },
  "dry-run": { type: "boolean" },
  "no-verify": { type: "boolean" },
  strict: { type: "boolean" },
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
} as const;

type Option = keyof typeof options;
const source: Option[] = ["local", "repo", "branch"];
const destination: Option[] = ["dir", "force", "dry-run"];
interface CommandDescription {
  operand: "" | "<id>" | "[path]" | "[name]";
  options: Option[];
  summary: string;
  group: "Discovery" | "Installation" | "Creation and contribution" | "Maintainer";
  notes?: string;
  examples: string[];
}
const commands = {
  list: {
    operand: "", options: ["tag", "appearance", "query", ...source], group: "Discovery",
    summary: "Find Shades in the registry.",
    examples: ["list --query blue --appearance dark --local"]
  },
  info: {
    operand: "<id>", options: source, group: "Discovery",
    summary: "Show one Shade and installation guidance.",
    examples: ["info frost --local"]
  },
  install: {
    operand: "<id>", options: ["from", ...source, ...destination], group: "Installation",
    summary: "Install a registry Shade or personal theme files.",
    notes: "Preview first with --dry-run, review validation warnings and every reported create/update/unchanged/remove path, then run installation separately with the same source, destination, working directory and environment. Stop on failure; installation checks current state again. Personal mode: --from <path> reads <id>.json and an optional sidecar; --local, --repo and --branch are inapplicable. Registry mode: omit --from. SHA-256 verification is mandatory; --no-verify is refused. Apply the installed Shade separately in T3 Code.",
    examples: ["install frost --local --dir ./themes --dry-run", "install frost --local --dir ./themes", "install frost --from ./personal --dir ./themes --dry-run", "install frost --from ./personal --dir ./themes"]
  },
  uninstall: {
    operand: "<id>", options: ["dir", "dry-run"], group: "Installation",
    summary: "Remove one Shade's JSON and sidecars.",
    examples: ["uninstall frost --dir ./themes --dry-run", "uninstall frost --dir ./themes"]
  },
  prompt: {
    operand: "<id>", options: source, group: "Discovery",
    summary: "Print agent instructions for installing one Shade.",
    examples: ["prompt frost --local"]
  },
  skills: {
    operand: "[name]", options: [], group: "Creation and contribution",
    summary: "Read a bundled creation or contribution skill.",
    notes: "Names: create-t3-shade (default), contribute-t3-shade. skills [name] prints its instructions and companion files; omitting the name reads create-t3-shade. Use skills install [name] to save the selected files.",
    examples: ["skills", "skills contribute-t3-shade"]
  },
  "skills install": {
    operand: "[name]", options: destination, group: "Creation and contribution",
    summary: "Save a bundled skill and its companion files.",
    notes: "Names: create-t3-shade (default), contribute-t3-shade. Preview first, review the selected skill and destination, then install separately with the same CLI version, skill name, working directory and --dir value. Stop on failure. Default parent: .agents/skills relative to the working directory. --dir selects the parent; the skill name is appended.",
    examples: ["skills install contribute-t3-shade --dir .agents/skills --dry-run", "skills install contribute-t3-shade --dir .agents/skills"]
  },
  validate: {
    operand: "[path]", options: ["strict"], group: "Creation and contribution",
    summary: "Validate a theme file, Shade bundle or collection.",
    notes: "With no path, validate the current repository's shades/ collection. Without --strict, warnings do not fail validation.",
    examples: ["validate ./shades/frost", "validate --strict --json"]
  },
  pack: {
    operand: "<id>", options: ["dir", "out", "author", "name", "tagline", "license", "artwork-license", "artwork-source", "force"], group: "Creation and contribution",
    summary: "Pack personal theme files into a contribution bundle.",
    notes: "--author or GITHUB_USER must identify the real GitHub owner. A sidecar requires both artwork declarations. Omitted name uses the theme name; omitted tagline is generated from that name. Tags are inferred; theme license defaults to MIT. Packing writes; no preview is supported.",
    examples: ["pack frost --dir ./themes --out ./contribution --author Celestial-0"]
  },
  build: {
    operand: "", options: ["repo"], group: "Maintainer",
    summary: "Validate local bundles and write the registry index.",
    notes: "Requires a local repository. Writes registry/index.json; no preview is supported.",
    examples: ["build --repo Celestial-0/t3-shades"]
  }
} satisfies Record<string, CommandDescription>;

type Command = keyof typeof commands;

const optionHelp: Record<Option, string> = {
  help: "-h, --help: show scoped help; missing operands/metadata are waived, supplied values are checked.",
  version: "-V, --version: show this CLI package version (root only).",
  json: "--json: output machine-readable JSON.",
  local: "--local: read the current local repository; conflicts with explicit --repo and --branch.",
  repo: "--repo <owner/repository>: repository authority (T3_SHADES_REPO, then Celestial-0/t3-shades).",
  branch: "--branch <revision>: asset revision override (then T3_SHADES_BRANCH, published sourceRevision, main). Does not freeze the index.",
  dir: "--dir <path>: theme directory override.",
  from: "--from <path>: personal source directory; conflicts with registry-source flags.",
  out: "--out <path>: output repository or shades/ container (default: current repository, then working directory).",
  force: "--force: permit replacing differing managed files after preserving local work.",
  "dry-run": "--dry-run: validate and describe the operation without changing managed files; conflicts still fail.",
  "no-verify": "--no-verify is unsupported; SHA-256 verification is mandatory.",
  strict: "--strict: fail on warnings as well as errors.",
  tag: "--tag <tag>: exact, case-sensitive tag filter.",
  appearance: "--appearance <dark|light>: require support for this appearance.",
  query: "--query <text>: case-insensitive substring search; blank text means no filter.",
  author: "--author <github>: real GitHub owner (or GITHUB_USER).",
  name: "--name <text>: override the theme display name.",
  tagline: "--tagline <text>: contribution description.",
  license: "--license <text>: theme license (default: MIT).",
  "artwork-license": "--artwork-license <rights>: explicit rights declaration for a sidecar.",
  "artwork-source": "--artwork-source <source>: real artwork source; links must be HTTP(S)."
};

function syntax(command: Command): string {
  const definition = commands[command];
  return `t3-shades ${command}${definition.operand ? ` ${definition.operand}` : ""}`;
}

function optionDescription(name: Option, command: Command): string {
  if (name === "dir" && command === "skills install") return "--dir <path>: skills parent directory (default: .agents/skills).";
  return optionHelp[name];
}

export function renderHelp(command?: Command): string {
  if (command === undefined) {
    const lines = ["T3 Shades CLI — community theme manager for T3 Code", "", "Usage: t3-shades <command> [options]", ""];
    for (const group of ["Discovery", "Installation", "Creation and contribution", "Maintainer"]) {
      lines.push(`${group}:`);
      for (const [name, description] of Object.entries(commands)) if (description.group === group) lines.push(`  ${syntax(name as Command)} — ${description.summary}`);
      lines.push("");
    }
    lines.push(optionHelp.help, optionHelp.version, optionHelp.json, "Use t3-shades help <command> or t3-shades help skills install for scoped options, defaults and examples.");
    return lines.join("\n");
  }
  const definition: CommandDescription = commands[command];
  const flags = [...definition.options, "json", "help"] as Option[];
  const usage = flags.map((name) => `[--${name}${options[name].type === "string" ? " <value>" : ""}]`).join(" ");
  const lines = [`Usage: ${syntax(command)} ${usage}`, "", definition.summary, "", "Options:"];
  for (const name of flags) lines.push(`  ${optionDescription(name, command)}`);
  if (definition.options.includes("dir") && command !== "skills install") lines.push("", "Theme directory precedence: --dir, nonblank T3_THEMES_DIR, nonblank T3_USERDATA_DIR/themes, ~/.t3/userdata/themes. Nonblank paths keep their literal characters.");
  if (definition.options.includes("local")) lines.push("", "Remote defaults: T3_SHADES_REPO and T3_SHADES_BRANCH; T3_SHADES_REGISTRY_URL overrides only the index URL, never asset authority. Default discovery uses the repository's published Pages registry.");
  if (definition.notes) lines.push("", definition.notes);
  const nested = Object.entries(commands).filter(([name]) => name.startsWith(`${command} `)) as [Command, CommandDescription][];
  if (nested.length) {
    lines.push("", "Operations:");
    for (const [name, child] of nested) lines.push(`  ${syntax(name)} — ${child.summary}`);
    for (const [name, child] of nested) {
      const label = name.slice(command.length + 1);
      const childFlags = [...child.options, "json", "help"] as Option[];
      lines.push("", `${label[0].toUpperCase()}${label.slice(1)} options:`);
      for (const option of childFlags) lines.push(`  ${optionDescription(option, name)}`);
    }
    lines.push("", `Run t3-shades help ${nested[0][0]} for scoped help and examples.`);
  }
  lines.push("", "Examples:", ...definition.examples.map((example) => `  t3-shades ${example}`));
  return lines.join("\n");
}

/** Probe output intent even when parseArgs rejects a missing/ambiguous value. */
export function requestsJson(argv: string[]): boolean {
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") return false;
    if (!token.startsWith("--")) continue;
    const [name] = token.slice(2).split("=");
    if (name === "json") return true;
    // Inline values stay in their token. A separate option-looking value is
    // ambiguous to parseArgs, so visit it as potential error-output intent.
    if (Object.hasOwn(options, name) && options[name as Option].type === "string" && !token.includes("=") && argv[i + 1] !== undefined && !argv[i + 1].startsWith("-")) i++;
  }
  return false;
}

export function checkInvocation(argv: string[], env: NodeJS.ProcessEnv = process.env) {
  try { return acceptInvocation(argv, env); } catch (cause) {
    if (cause instanceof CommandError) throw cause;
    const usage = cause instanceof Error ? cause.message : String(cause);
    throw new CommandError("USAGE", usage, {
      hint: "Run t3-shades help <command> for usage.", cause
    });
  }
}

function acceptInvocation(argv: string[], env: NodeJS.ProcessEnv) {
  const { values, positionals, tokens } = parseArgs({ args: argv, allowPositionals: true, options, tokens: true });
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== "option") continue;
    if (options[token.name].type === "string" && seen.has(token.name)) throw new Error(`--${token.name} may only be supplied once.`);
    seen.add(token.name);
  }
  if (seen.has("no-verify")) throw new CommandError("USAGE", "SHA-256 verification is mandatory; --no-verify is not supported.", { hint: "SHA-256 verification is mandatory; remove --no-verify." });
  const help = values.help || positionals[0] === "help";
  const [command, ...args] = positionals[0] === "help" ? positionals.slice(1) : positionals;
  if (values.version) {
    if (help || command !== undefined || [...seen].some((name) => name !== "version" && name !== "json")) throw new Error("--version is root-only and cannot be combined with help, commands or operational options.");
    return { route: undefined, args, values, help: false };
  }
  if (command === undefined) {
    if ([...seen].some((name) => name !== "help" && name !== "json") || (!help && values.json)) throw new Error("An operational option requires a command. Run t3-shades --help.");
    return { route: undefined, args, values, help: true };
  }
  const nestedRoute = `${command} ${args[0]}`;
  const route = Object.hasOwn(commands, nestedRoute) ? nestedRoute : command;
  if (!Object.hasOwn(commands, route)) throw new Error(`Unknown command "${route}". Run t3-shades --help.`);
  const checkedRoute = route as Command;
  const definition = commands[checkedRoute];
  const operands = checkedRoute === command ? args : args.slice(1);
  for (const name of seen) {
    if (name !== "help" && name !== "json" && !(definition.options as readonly string[]).includes(name)) throw new Error(`--${name} is not supported by ${route}.`);
  }
  if (operands.length > (definition.operand ? 1 : 0) || (!help && definition.operand === "<id>" && !operands.length)) throw new Error(`Usage: ${syntax(checkedRoute)}`);
  if (values.from !== undefined && (seen.has("local") || seen.has("repo") || seen.has("branch"))) throw new Error("--from cannot be combined with --local, --repo or --branch.");
  if (seen.has("local") && (seen.has("repo") || seen.has("branch"))) throw new Error("--local cannot be combined with --repo or --branch.");
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === "string" && name !== "query" && name !== "tag" && !value.trim()) throw new Error(`--${name} requires a nonblank value.`);
  }
  if (checkedRoute === "validate" && operands[0] !== undefined && !operands[0].trim()) throw new Error("Validation path must not be blank.");
  if (values.repo !== undefined) validateRepository(values.repo);
  if (values.branch !== undefined) validateRevision(values.branch);
  if (values.appearance !== undefined && values.appearance !== "dark" && values.appearance !== "light") throw new Error("--appearance must be dark or light.");
  if (checkedRoute === "pack") {
    const author = values.author ?? (help ? undefined : env.GITHUB_USER);
    if (author !== undefined && !GITHUB_USERNAME_REGEX.test(author)) throw new Error("--author / GITHUB_USER must be a valid GitHub username.");
    if (!help && author === undefined) throw new Error("Packing requires --author with the real GitHub owner (or GITHUB_USER).");
    const limits = { name: MAX_THEME_NAME_LENGTH, tagline: MAX_TAGLINE_LENGTH, license: 200, "artwork-license": 200, "artwork-source": 400 } as const;
    for (const [name, limit] of Object.entries(limits)) {
      const value = values[name as keyof typeof limits];
      if (value !== undefined && (value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))) throw new Error(`--${name} must be 1..${limit} characters without control characters.`);
    }
    if (values["artwork-source"] !== undefined && /^[a-z][a-z\d+.-]*:/i.test(values["artwork-source"].trim()) && !isHttpUrl(values["artwork-source"])) throw new Error("--artwork-source links must be HTTP(S) URLs without credentials.");
  }
  if (checkedRoute.startsWith("skills")) resolveSkillName(operands[0]);
  else if (operands[0] !== undefined && checkedRoute !== "validate" && (!SHADE_ID_REGEX.test(operands[0]) || isReservedShadeId(operands[0]))) throw new Error(`Invalid or reserved shade id "${operands[0]}".`);
  return { route: checkedRoute, args: operands, values, help };
}
