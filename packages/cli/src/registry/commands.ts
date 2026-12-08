import path from "node:path";
import {
  buildAgentInstallPrompt,
  buildRegistryIndex,
  DEFAULT_GITHUB_BRANCH,
  DEFAULT_GITHUB_REPOSITORY,
  MAX_REGISTRY_BYTES,
  parseRegistryIndex,
  RegistryIndexError,
  supportsAppearance,
  validateRepository,
  validateRevision,
  SourceValidationError,
  writeRegistryArtifacts,
  type AllShadesValidationResult,
  type RegistryEntry,
  type RegistryIndex
} from "@t3-shades/core";
import { fetchBytes, type DownloadFetcher } from "../download.js";
import { findRepoRoot } from "../paths.js";
import { CommandError } from "../errors.js";

/** Keep options unchanged while a command is pending. */
export interface SourceOptions {
  local?: boolean;
  repoRoot?: string;
  repository?: string;
  branch?: string;
  registryUrl?: string;
  /** A shorter deadline may be chosen; the maximum is 15 seconds. */
  timeoutMs?: number;
  /** Optional fetch-compatible adapter for this command's remote downloads. */
  fetcher?: DownloadFetcher;
  /** Captured by the runner before command work begins. */
  resolvedSource?: ResolvedSource;
}

export interface ResolvedSource {
  mode: "local" | "remote";
  repoRoot?: string;
  registryUrl: string | null;
  repository: string;
  branchOverride?: string;
}

export interface RegistrySource extends ResolvedSource {
  declaredRepository: string;
  sourceRevision?: string;
  assetRevision: string;
}

/** Serializable source facts shared by info, prompts and registry installation. */
export function sourceContext(source: RegistrySource) {
  const facts = {
    repository: source.repository,
    declaredRepository: source.declaredRepository,
    sourceRevision: source.sourceRevision ?? null,
    branch: source.assetRevision
  };
  return source.mode === "local"
    ? { mode: "local" as const, root: source.repoRoot!, ...facts }
    : { mode: "remote" as const, registryUrl: source.registryUrl!, ...facts };
}

export function resolveSourceOptions(opts?: SourceOptions, env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): SourceOptions & { resolvedSource: ResolvedSource } {
  if (opts?.resolvedSource) return { ...opts, resolvedSource: opts.resolvedSource };
  const mode = opts?.local ? "local" : "remote";
  const repository = opts?.repository ?? (mode === "local" ? DEFAULT_GITHUB_REPOSITORY : env.T3_SHADES_REPO ?? DEFAULT_GITHUB_REPOSITORY);
  const branchOverride = opts?.branch ?? (mode === "local" ? undefined : env.T3_SHADES_BRANCH);
  const source = { repository, ...(branchOverride === undefined ? {} : { branch: branchOverride }) };
  try {
    validateRepository(repository);
    if (branchOverride !== undefined) validateRevision(branchOverride);
  } catch (cause) {
    throw new CommandError("SOURCE_CONFIG_INVALID", (cause as Error).message, {
      details: source, hint: "Check --repo, --branch, T3_SHADES_REPO and T3_SHADES_BRANCH.", cause
    });
  }
  let registryUrl: string | null = null;
  if (mode === "remote") {
    const [owner, name] = repository.split("/") as [string, string];
    const prefix = name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? "" : `${name}/`;
    registryUrl = opts?.registryUrl ?? env.T3_SHADES_REGISTRY_URL ?? `https://${owner.toLowerCase()}.github.io/${prefix}marketplace/registry.json`;
  }
  const repoRoot = mode === "local" ? (opts?.repoRoot === undefined ? findRepoRoot(cwd) ?? undefined : path.resolve(cwd, opts.repoRoot)) : undefined;
  if (mode === "local" && repoRoot === undefined) {
    throw new CommandError("INPUT_MISSING", "Could not find a local t3-shades repository (missing shades/ folder).", { details: { cwd, path: path.join(cwd, "shades") }, hint: "Run from a t3-shades checkout or omit --local." });
  }
  return {
    ...opts,
    resolvedSource: {
      mode,
      ...(repoRoot === undefined ? {} : { repoRoot }),
      registryUrl,
      repository,
      ...(branchOverride === undefined ? {} : { branchOverride })
    }
  };
}

function rethrowLocalSourceError(cause: unknown, root: string): never {
  if (cause instanceof SourceValidationError) throw new CommandError("SOURCE_INVALID", cause.message, {
    details: { root, path: path.join(root, "shades"), validation: cause.validation }, cause
  });
  if (cause instanceof RegistryIndexError) throw new CommandError("SOURCE_INVALID", cause.message, {
    details: { root, path: path.join(root, "registry", "index.json"), issues: cause.issues }, cause
  });
  throw cause;
}

export async function loadRegistry(opts?: SourceOptions): Promise<{ index: RegistryIndex; localRoot: string | null; registryUrl: string | null; source: RegistrySource }> {
  const resolved = resolveSourceOptions(opts);
  const source = resolved.resolvedSource;

  if (source.mode === "local") {
    const repoRoot = source.repoRoot;
    if (!repoRoot) {
      const cwd = opts?.repoRoot ?? process.cwd();
      throw new CommandError("INPUT_MISSING", "Could not find a local t3-shades repository (missing shades/ folder).", { details: { cwd, path: path.join(cwd, "shades") }, hint: "Run from a t3-shades checkout or omit --local." });
    }

    try {
      const { index } = await buildRegistryIndex(repoRoot, { repository: source.repository });
      return {
        index, localRoot: repoRoot, registryUrl: null,
        source: { ...source, repoRoot, declaredRepository: index.repository, sourceRevision: index.sourceRevision, assetRevision: source.branchOverride ?? index.sourceRevision ?? DEFAULT_GITHUB_BRANCH }
      };
    } catch (cause) { rethrowLocalSourceError(cause, repoRoot); }
  }

  const registryUrl = source.registryUrl!;

  let raw: unknown;
  try { raw = JSON.parse((await fetchBytes(registryUrl, MAX_REGISTRY_BYTES, opts?.timeoutMs, opts?.fetcher)).toString("utf8")); }
  catch (cause) {
    if (cause instanceof SyntaxError) throw new CommandError("INVALID_JSON", `Invalid JSON in ${registryUrl}: ${cause.message}`, { details: { url: registryUrl }, cause });
    throw cause;
  }
  let index: RegistryIndex;
  try { index = parseRegistryIndex(raw); }
  catch (cause) {
    if (cause instanceof RegistryIndexError) throw new CommandError("SOURCE_INVALID", cause.message, { details: { url: registryUrl, issues: cause.issues }, cause });
    throw cause;
  }
  return {
    index, localRoot: null, registryUrl,
    source: { ...source, declaredRepository: index.repository, sourceRevision: index.sourceRevision, assetRevision: source.branchOverride ?? index.sourceRevision ?? DEFAULT_GITHUB_BRANCH }
  };
}

export async function listShades(
  opts?: SourceOptions & {
    tag?: string;
    appearance?: "dark" | "light";
    hasBackground?: boolean;
    query?: string;
  }
): Promise<RegistryEntry[]> {
  const { index } = await loadRegistry(opts);
  const q = opts?.query?.trim().toLowerCase();

  return index.shades.filter((shade) => {
    if (opts?.tag && !shade.tags.includes(opts.tag)) return false;
    if (opts?.appearance && !supportsAppearance(shade, opts.appearance)) return false;
    if (opts?.hasBackground !== undefined && shade.hasBackground !== opts.hasBackground) return false;
    if (q) {
      const haystack = `${shade.id} ${shade.name} ${shade.tagline} ${shade.description ?? ""} ${shade.author.github} ${shade.author.name ?? ""} ${shade.tags.join(" ")}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export async function findShade(id: string, opts?: SourceOptions): Promise<{
  entry: RegistryEntry;
  localRoot: string | null;
  repository: string;
  branch: string;
  registryUrl: string | null;
  source: RegistrySource;
}> {
  const resolved = resolveSourceOptions(opts);
  const { index, localRoot, registryUrl, source } = await loadRegistry(resolved);
  const entry = index.shades.find((s) => s.id === id);

  if (!entry) {
    throw new CommandError("SHADE_NOT_FOUND", `Shade "${id}" was not found in the registry.`, {
      details: { id, ...(localRoot ? { root: localRoot } : { registryUrl }), repository: source.repository },
      hint: "Use list with the same source settings to find an available Shade."
    });
  }

  return { entry, localRoot, repository: source.repository, branch: source.assetRevision, registryUrl, source };
}

export async function buildRegistryCommand(opts?: {
  repoRoot?: string;
  repository?: string;
}): Promise<{ outFile: string; index: RegistryIndex; validation: AllShadesValidationResult }> {
  const repoRoot = opts?.repoRoot ?? findRepoRoot();
  if (!repoRoot) {
    const cwd = process.cwd();
    throw new CommandError("INPUT_MISSING", "Could not find a local t3-shades repository (missing shades/ directory).", { details: { cwd, path: path.join(cwd, "shades") } });
  }

  const repository = opts?.repository ?? process.env.T3_SHADES_REPO ?? DEFAULT_GITHUB_REPOSITORY;
  try { validateRepository(repository); }
  catch (cause) { throw new CommandError("SOURCE_CONFIG_INVALID", (cause as Error).message, { details: { repository }, cause }); }
  try { return await writeRegistryArtifacts(repoRoot, { repository }); }
  catch (cause) { rethrowLocalSourceError(cause, repoRoot); }
}

export async function promptShade(id: string, opts?: SourceOptions): Promise<string> {
  return (await promptShadeResult(id, opts)).prompt;
}

export async function promptShadeResult(id: string, opts?: SourceOptions) {
  const { entry, repository, branch, localRoot, registryUrl, source } = await findShade(id, opts);
  const prompt = buildAgentInstallPrompt(entry, {
    repository, branch, local: source.mode === "local",
    ...(localRoot === null ? {} : { localRoot }),
    declaredRepository: source.declaredRepository,
    sourceRevision: source.sourceRevision,
    ...(registryUrl === null ? {} : { registryUrl })
  });
  return {
    id, prompt,
    source: sourceContext(source)
  };
}
