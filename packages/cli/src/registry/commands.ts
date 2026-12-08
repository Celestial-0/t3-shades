import path from "node:path";
import {
  buildAgentInstallPrompt,
  buildRegistryIndex,
  DEFAULT_GITHUB_BRANCH,
  DEFAULT_GITHUB_REPOSITORY,
  MAX_REGISTRY_BYTES,
  parseRegistryIndex,
  readBoundedFile,
  regularFileInfo,
  supportsAppearance,
  validateRepository,
  validateRevision,
  writeRegistryArtifacts,
  type AllShadesValidationResult,
  type RegistryEntry,
  type RegistryIndex
} from "@t3-shades/core";
import { fetchBytes, type DownloadFetcher } from "../download.js";
import { findRepoRoot } from "../paths.js";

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
}

function normalizeRepo(opts?: SourceOptions): { repository: string; branch: string } {
  const source = {
    repository: opts?.repository ?? process.env.T3_SHADES_REPO ?? DEFAULT_GITHUB_REPOSITORY,
    branch: opts?.branch ?? process.env.T3_SHADES_BRANCH ?? DEFAULT_GITHUB_BRANCH
  };
  validateRepository(source.repository);
  validateRevision(source.branch);
  return source;
}

export async function loadRegistry(opts?: SourceOptions): Promise<{ index: RegistryIndex; localRoot: string | null }> {
  const { repository } = normalizeRepo(opts);

  if (opts?.local) {
    const repoRoot = opts.repoRoot ?? findRepoRoot();
    if (!repoRoot) {
      throw new Error("Could not find a local t3-shades repository (missing shades/ folder).");
    }

    const prebuiltPath = path.join(repoRoot, "registry", "index.json");
    if (await regularFileInfo(prebuiltPath)) {
      const index = parseRegistryIndex(JSON.parse((await readBoundedFile(prebuiltPath, MAX_REGISTRY_BYTES, repoRoot)).toString("utf8")));
      return { index, localRoot: repoRoot };
    }

    const { index } = await buildRegistryIndex(repoRoot, { repository });
    return { index, localRoot: repoRoot };
  }

  const [owner, name] = repository.split("/") as [string, string];
  const prefix = name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? "" : `${name}/`;
  const registryUrl =
    opts?.registryUrl ??
    process.env.T3_SHADES_REGISTRY_URL ??
    `https://${owner.toLowerCase()}.github.io/${prefix}marketplace/registry.json`;

  const index = parseRegistryIndex(JSON.parse((await fetchBytes(registryUrl, MAX_REGISTRY_BYTES, opts?.timeoutMs, opts?.fetcher)).toString("utf8")));
  return { index, localRoot: null };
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
}> {
  const { index, localRoot } = await loadRegistry(opts);
  const { repository, branch } = normalizeRepo(opts);
  const entry = index.shades.find((s) => s.id === id);

  if (!entry) {
    throw new Error(`Shade "${id}" was not found in the registry.`);
  }

  const revision = opts?.branch ?? process.env.T3_SHADES_BRANCH ?? (!localRoot ? index.sourceRevision : undefined) ?? branch;
  return { entry, localRoot, repository, branch: revision };
}

export async function buildRegistryCommand(opts?: {
  repoRoot?: string;
  repository?: string;
}): Promise<{ outFile: string; index: RegistryIndex; validation: AllShadesValidationResult }> {
  const repoRoot = opts?.repoRoot ?? findRepoRoot();
  if (!repoRoot) {
    throw new Error("Could not find a local t3-shades repository (missing shades/ directory).");
  }

  return writeRegistryArtifacts(repoRoot, {
    repository: opts?.repository ?? process.env.T3_SHADES_REPO ?? DEFAULT_GITHUB_REPOSITORY
  });
}

export async function promptShade(id: string, opts?: SourceOptions): Promise<string> {
  const { entry, repository, branch } = await findShade(id, opts);
  return buildAgentInstallPrompt(entry, {
    repository, branch, local: opts?.local,
    registryUrl: opts?.registryUrl ?? process.env.T3_SHADES_REGISTRY_URL
  });
}
