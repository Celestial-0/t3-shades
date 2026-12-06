import { execFileSync } from "node:child_process";
import { MAX_BACKGROUND_BYTES, MAX_MANIFEST_BYTES, MAX_THEME_BYTES } from "../../packages/core/src/constants";

export interface MaintainerApproval {
  login: string;
  commit: string;
  state: string;
  permission: string;
}

export interface ContributionRequest {
  repository: string;
  base: string;
  head: string;
  author: string;
  labels: string[];
  approvals: MaintainerApproval[];
}

export interface ContributionDecision {
  allowed: boolean;
  category?: "maintenance" | "shade" | "mixed";
  shadeIds: string[];
  errors: string[];
}

function git(repository: string, ...args: string[]): Buffer {
  return execFileSync("git", ["-C", repository, ...args], { maxBuffer: 16 * 1024 * 1024 });
}

/** Classify both sides of renames/deletions from immutable objects, never labels. */
export function contributionScope(input: Pick<ContributionRequest, "repository" | "base" | "head">) {
  if (!/^[a-f0-9]{40}$/.test(input.base) || !/^[a-f0-9]{40}$/.test(input.head)) throw new Error("Base and head must be immutable commit SHAs.");
  const mergeBase = git(input.repository, "merge-base", input.base, input.head).toString().trim();
  if (mergeBase !== input.base) throw new Error("PR is behind the current base; merge the latest base and obtain new approval.");
  const files = git(input.repository, "diff", "--name-only", "--no-renames", "-z", input.base, input.head, "--")
    .toString().split("\0").filter(Boolean);
  const isShade = (file: string) => file === "shades" || file.startsWith("shades/");
  const hasShades = files.some(isShade);
  const category = !hasShades ? "maintenance" : files.every(isShade) ? "shade" : "mixed";
  const shadeIds = [...new Set(files.filter((file) => file.startsWith("shades/")).map((file) => file.split("/")[1]!))].sort();
  return { category, files, shadeIds } as const;
}

interface TreeEntry { object: string; size: number }

function shadeTree(repository: string, revision: string): Map<string, TreeEntry> {
  const entries = new Map<string, TreeEntry>();
  for (const record of git(repository, "ls-tree", "-r", "-z", "-l", revision, "--", "shades").toString().split("\0").filter(Boolean)) {
    const tab = record.indexOf("\t");
    const [mode, , object, size] = record.slice(0, tab).trim().split(/\s+/);
    const file = record.slice(tab + 1);
    if (!["100644", "100755"].includes(mode!)) throw new Error(`Only regular files are allowed in Shades (no symlinks or submodules): ${file}`);
    if (!/^shades\/[a-z0-9]+(?:-[a-z0-9]+)*\/[^/]+$/.test(file)) throw new Error(`Invalid Shade path: ${file}`);
    entries.set(file, { object: object!, size: Number(size) });
  }
  return entries;
}

function owner(repository: string, tree: Map<string, TreeEntry>, id: string): string | undefined {
  const file = `shades/${id}/shade.json`;
  if (![...tree.keys()].some((name) => name.startsWith(`shades/${id}/`))) return undefined;
  const entry = tree.get(file);
  if (!entry) throw new Error(`Missing ownership manifest: ${file}`);
  if (entry.size > 64 * 1024) throw new Error(`Ownership manifest exceeds 64 KiB: ${file}`);
  const manifest = JSON.parse(git(repository, "cat-file", "blob", entry.object).toString());
  if (manifest?.id !== id) throw new Error(`Manifest ID must match ${id}: ${file}`);
  const login = manifest?.author?.github;
  if (typeof login !== "string" || !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login)) {
    throw new Error(`Invalid ownership metadata in ${file}.`);
  }
  return login.toLowerCase();
}

/** Inspect immutable Git objects only; never import, check out or follow contributor files. */
function evaluate(input: ContributionRequest): ContributionDecision {
  const errors: string[] = [];
  const { category, files: changed, shadeIds } = contributionScope(input);
  if (category === "maintenance") return { allowed: true, category, shadeIds, errors };
  const latest = new Map<string, MaintainerApproval>();
  for (const approval of input.approvals) {
    if (approval.state !== "COMMENTED" && approval.state !== "PENDING") latest.set(approval.login.toLowerCase(), approval);
  }
  const approved = [...latest.values()].some((review) =>
    review.login.toLowerCase() !== input.author.toLowerCase() && review.commit === input.head &&
    review.state === "APPROVED" && ["write", "maintain", "admin"].includes(review.permission),
  );
  const scopeOverride = approved && input.labels.includes("override-scope");
  const ownershipOverride = approved && input.labels.includes("override-ownership");
  const originalTree = shadeTree(input.repository, input.base);
  const proposedTree = shadeTree(input.repository, input.head);
  if (!scopeOverride && (shadeIds.length !== 1 || changed.some((file) => !file.startsWith("shades/")))) {
    errors.push("Scope: community PRs must change exactly one Shade and no infrastructure; use the maintainer scope path.");
  }
  for (const id of shadeIds) {
    const original = owner(input.repository, originalTree, id);
    const proposed = owner(input.repository, proposedTree, id);
    if (!ownershipOverride && (original ?? proposed) !== input.author.toLowerCase()) {
      errors.push(`Ownership: shades/${id} requires its original owner's contribution.`);
    }
    if (!ownershipOverride && original && proposed && original !== proposed) {
      errors.push(`Attribution: shades/${id} cannot reassign its original owner without approval.`);
    }
  }
  return { allowed: errors.length === 0, category, shadeIds, errors };
}

export function checkContribution(input: ContributionRequest): ContributionDecision {
  try {
    return evaluate(input);
  } catch (error) {
    return { allowed: false, shadeIds: [], errors: [error instanceof Error ? error.message : String(error)] };
  }
}

export interface AutomaticSubmission {
  base: string;
  head: string;
  shadeId: string;
  operation: "new" | "update";
  author: string;
  files: string[];
}

/** A reviewable data-only submission, independently of general maintainer exceptions. */
export function inspectAutomaticSubmission(input: ContributionRequest): AutomaticSubmission {
  if (input.labels.some((label) => label === "override-scope" || label === "override-ownership")) {
    throw new Error("Maintainer exception labels are outside automatic submission approval.");
  }
  const decision = checkContribution({ ...input, approvals: [] });
  if (!decision.allowed) throw new Error(decision.errors.join("\n"));
  if (decision.category !== "shade") throw new Error("Automatic submissions require changes to exactly one Shade and no infrastructure.");
  const shadeId = decision.shadeIds[0]!;
  const original = shadeTree(input.repository, input.base);
  const proposed = shadeTree(input.repository, input.head);
  const prefix = `shades/${shadeId}/`;
  const bundle = [...proposed].filter(([file]) => file.startsWith(prefix));
  if (!proposed.has(`${prefix}shade.json`) || !proposed.has(`${prefix}theme.json`)) {
    throw new Error("Automatic submissions require a complete Shade; deletion is a manual operation.");
  }
  let images = 0;
  for (const [file, entry] of bundle) {
    const name = file.slice(prefix.length);
    if (!/^(?:theme\.json|shade\.json|background\.(?:jpe?g|png|webp))$/.test(name)) {
      throw new Error("Automatic submissions accept only canonical Shade bundle files.");
    }
    const limit = name === "theme.json" ? MAX_THEME_BYTES : name === "shade.json" ? MAX_MANIFEST_BYTES : MAX_BACKGROUND_BYTES;
    if (entry.size <= 0 || entry.size > limit) throw new Error("A Shade bundle file exceeds its size limit or is empty.");
    if (name.startsWith("background.")) images++;
  }
  if (images > 1) throw new Error("A Shade bundle can contain only one background image.");
  return {
    base: input.base, head: input.head, shadeId,
    operation: owner(input.repository, original, shadeId) ? "update" : "new",
    author: input.author.toLowerCase(),
    files: git(input.repository, "diff", "--name-only", "--no-renames", "-z", input.base, input.head, "--")
      .toString().split("\0").filter(Boolean).sort(),
  };
}
