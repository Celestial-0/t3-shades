import { afterAll, afterEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { appendFile, cp, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkContribution, classifyAutomaticSubmission, inspectAutomaticSubmission, type AutomaticSubmission, type ContributionRequest } from "./contribution-policy";
import { verifyGitHubContribution } from "./contribution-policy-github";

const fixtures: string[] = [];
const historyDirectories: string[] = [];
const histories = new Map<boolean, Promise<{ repository: string; base: string }>>();
afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});
afterAll(async () => {
  await Promise.all(historyDirectories.map((directory) => rm(directory, { recursive: true, force: true })));
});

function git(repository: string, ...args: string[]): string {
  return execFileSync("git", ["-C", repository, ...args], { encoding: "utf8" }).trim();
}

async function put(repository: string, file: string, content: string) {
  await mkdir(path.dirname(path.join(repository, file)), { recursive: true });
  await writeFile(path.join(repository, file), content);
}

async function shade(repository: string, id: string, owner = "alice") {
  await put(repository, `shades/${id}/shade.json`, JSON.stringify({ id, author: { github: owner } }));
  await put(repository, `shades/${id}/theme.json`, "{}");
}

function commit(repository: string): string {
  git(repository, "add", "--all");
  git(repository, "-c", "user.name=Policy Test", "-c", "user.email=policy@localhost", "-c", "commit.gpgsign=false", "commit", "--quiet", "--allow-empty", "-m", "fixture");
  return git(repository, "rev-parse", "HEAD");
}

function specialEntry(repository: string, file: string, mode = "120000", target = "../../README.md") {
  const object = mode === "160000" ? git(repository, "rev-parse", "HEAD") : execFileSync("git", ["-C", repository, "hash-object", "-w", "--stdin"], { input: target, encoding: "utf8" }).trim();
  git(repository, "update-index", "--add", "--cacheinfo", `${mode},${object},${file}`);
  git(repository, "-c", "user.name=Policy Test", "-c", "user.email=policy@localhost", "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "special entry");
  return git(repository, "rev-parse", "HEAD");
}

async function history(existing: boolean) {
  const repository = await mkdtemp(path.join(tmpdir(), "contribution-policy-"));
  historyDirectories.push(repository);
  git(repository, "init", "--quiet");
  // Keep disposable history local and avoid maintenance children during fixture commits/fetches.
  await appendFile(path.join(repository, ".git/config"), "\n[core]\n\tautocrlf = false\n[maintenance]\n\tauto = false\n");
  await put(repository, "README.md", "trusted base\n");
  if (existing) await shade(repository, "aurora");
  const base = commit(repository);
  return { repository, base };
}

async function fixture(existing = false) {
  if (!histories.has(existing)) histories.set(existing, history(existing));
  const seed = await histories.get(existing)!;
  const repository = await mkdtemp(path.join(tmpdir(), "contribution-policy-case-"));
  fixtures.push(repository);
  // Each case changes a private copy, including its Git objects, index and refs.
  await cp(seed.repository, repository, { recursive: true });
  return { repository, base: seed.base };
}

function request(repository: string, base: string, options: Partial<ContributionRequest> = {}): ContributionRequest {
  return { repository, base, head: commit(repository), author: "alice", labels: [], approvals: [], ...options };
}

test("changed files route maintenance without a Shade exception and keep mixed changes guarded", async () => {
  const { repository, base } = await fixture();
  await put(repository, "README.md", "maintenance\n");
  const maintenance = request(repository, base);
  expect(checkContribution(maintenance)).toMatchObject({ allowed: true, category: "maintenance", shadeIds: [] });
  expect(classifyAutomaticSubmission({ ...maintenance, labels: ["override-scope"] })).toEqual({ kind: "maintenance" });
  expect(() => inspectAutomaticSubmission(maintenance)).toThrow(/Shade/);
  const shadeBase = maintenance.head;
  await shade(repository, "aurora");
  expect(checkContribution(request(repository, shadeBase))).toMatchObject({ allowed: true, category: "shade", shadeIds: ["aurora"] });
  expect(checkContribution(request(repository, base))).toMatchObject({ allowed: false, category: "mixed", shadeIds: ["aurora"] });
});

test.each(["deletion", "rename-out"])("%s cannot hide Shade changes from routing", async (kind) => {
  const { repository, base } = await fixture(true);
  if (kind === "deletion") await rm(path.join(repository, "shades/aurora"), { recursive: true });
  else git(repository, "mv", "shades/aurora", "archived-shade");
  const input = request(repository, base);
  expect(checkContribution(input)).toMatchObject({
    category: kind === "deletion" ? "shade" : "mixed", shadeIds: ["aurora"], allowed: kind === "deletion",
  });
  expect(classifyAutomaticSubmission(input)).toEqual({ kind: "manual-only" });
});

test("automatic submission review identifies the new Shade and exact inspected revision", async () => {
  const { repository, base } = await fixture();
  await shade(repository, "aurora");
  const input = request(repository, base);
  const submission: AutomaticSubmission = {
    base, head: input.head, shadeId: "aurora", operation: "new", author: "alice",
    files: ["shades/aurora/shade.json", "shades/aurora/theme.json"],
  };
  expect(inspectAutomaticSubmission(input)).toEqual(submission);
  expect(classifyAutomaticSubmission(input)).toEqual({ kind: "automatic", submission });
});

test("automatic submission review accepts an existing owner's update", async () => {
  const { repository, base } = await fixture(true);
  await put(repository, "shades/aurora/theme.json", '{"changed":true}');
  const input = request(repository, base, { author: "ALICE" });
  const submission: AutomaticSubmission = { base, head: input.head, shadeId: "aurora", operation: "update", author: "alice", files: ["shades/aurora/theme.json"] };
  expect(inspectAutomaticSubmission(input)).toEqual(submission);
  expect(classifyAutomaticSubmission(input)).toEqual({ kind: "automatic", submission });
});

test.each(["missing-theme", "extra-file", "multiple-images", "override"])("automatic submissions reject %s instead of entering the approval gate", async (kind) => {
  const { repository, base } = await fixture(true);
  await put(repository, "shades/aurora/theme.json", '{"changed":true}');
  if (kind === "missing-theme") await rm(path.join(repository, "shades/aurora/theme.json"));
  if (kind === "extra-file") await put(repository, "shades/aurora/run.sh", "echo untrusted");
  if (kind === "multiple-images") {
    await put(repository, "shades/aurora/background.png", "image");
    await put(repository, "shades/aurora/background.jpg", "image");
  }
  const input = request(repository, base, { labels: kind === "override" ? ["override-scope"] : [] });
  expect(() => inspectAutomaticSubmission(input)).toThrow();
});

test.each(["update", "owner-reassign", "creation"])("ownership is enforced for %s", async (operation) => {
  const { repository, base } = await fixture(operation !== "creation");
  if (operation === "update") await put(repository, "shades/aurora/theme.json", '{"changed":true}');
  else await shade(repository, "aurora", operation === "creation" ? "alice" : "mallory");
  const result = checkContribution(request(repository, base, { author: operation === "owner-reassign" ? "alice" : "mallory" }));
  expect(result.allowed).toBe(false);
  expect(result.errors.join("\n")).toMatch(/ownership|attribution/i);
});

test.each(["mixed", "multiple"])("%s changes need the explicit maintainer scope path", async (kind) => {
  const { repository, base } = await fixture();
  await shade(repository, "aurora");
  if (kind === "multiple") await shade(repository, "ember");
  else await put(repository, "README.md", "changed\n");
  const input = request(repository, base);
  expect(checkContribution(input).errors.join("\n")).toMatch(/scope/i);
  // Scope routing precedes deeper validation of an otherwise malformed bundle.
  await put(repository, "shades/aurora/shade.json", "{");
  expect(classifyAutomaticSubmission({ ...input, head: commit(repository) })).toEqual({ kind: "manual-only" });
});

test("strict admission diagnoses exceptions, permission and canonical shape before deletion refusal", async () => {
  const f = await fixture(true);
  await put(f.repository, "shades/aurora/background.png", "image");
  const base = commit(f.repository);
  await rm(path.join(f.repository, "shades/aurora/background.png"));
  await put(f.repository, "shades/aurora/run.sh", "untrusted");
  const input = request(f.repository, base);
  expect(() => inspectAutomaticSubmission({ ...input, author: "mallory", labels: ["override-ownership"] })).toThrow(/exception/i);
  expect(() => inspectAutomaticSubmission({ ...input, author: "mallory" })).toThrow(/ownership/i);
  expect(() => inspectAutomaticSubmission(input)).toThrow(/canonical/i);
  expect(classifyAutomaticSubmission({ ...input, author: "mallory" })).toEqual({ kind: "manual-only" });
});

test("classified admission skips exceptions but fails other unauthorized or malformed single-Shade work", async () => {
  const { repository, base } = await fixture(true);
  await put(repository, "shades/aurora/theme.json", '{"changed":true}');
  const input = request(repository, base, { author: "mallory" });
  expect(() => classifyAutomaticSubmission(input)).toThrow(/ownership/i);
  expect(classifyAutomaticSubmission({ ...input, labels: ["override-ownership"] })).toEqual({ kind: "manual-only" });
  await put(repository, "shades/aurora/shade.json", "{");
  const malformed = { ...input, head: commit(repository), author: "alice" };
  expect(() => classifyAutomaticSubmission(malformed)).toThrow();
  expect(classifyAutomaticSubmission({ ...malformed, labels: ["override-scope"] })).toEqual({ kind: "manual-only" });
});

function approved(input: ContributionRequest, permission = "write") {
  return { ...input, approvals: [{ login: "maintainer", commit: input.head, state: "APPROVED", permission }] };
}

test("a write maintainer can approve an explicit scope exception", async () => {
  const { repository, base } = await fixture();
  await shade(repository, "aurora");
  await shade(repository, "ember");
  await put(repository, "README.md", "changed\n");
  expect(checkContribution(approved(request(repository, base, { labels: ["override-scope"] }), "write")).allowed).toBe(true);
});

test("approved ownership exceptions permit a reviewed transfer or deletion", async () => {
  const { repository, base } = await fixture(true);
  await shade(repository, "aurora", "mallory");
  expect(checkContribution(approved(request(repository, base, { author: "mallory", labels: ["override-ownership"] }))).allowed).toBe(true);
  await rm(path.join(repository, "shades/aurora"), { recursive: true });
  expect(checkContribution(approved(request(repository, base, { author: "mallory", labels: ["override-ownership"] }))).allowed).toBe(true);
});

test.each(["no-review", "read", "self", "changes-requested"])("a label cannot authorize an exception with %s approval", async (kind) => {
  const { repository, base } = await fixture(true);
  await put(repository, "shades/aurora/theme.json", '{"changed":true}');
  const input = approved(request(repository, base, { author: "mallory", labels: ["override-ownership"] }));
  if (kind === "no-review") input.approvals = [];
  if (kind === "read") input.approvals[0]!.permission = kind;
  if (kind === "self") input.approvals[0]!.login = "mallory";
  if (kind === "changes-requested") input.approvals.push({ ...input.approvals[0]!, state: "CHANGES_REQUESTED" });
  expect(checkContribution(input).allowed).toBe(false);
});

test.each(["override-scope", "override-ownership"])("%s never overrides the other boundary", async (label) => {
  const { repository, base } = await fixture(true);
  await shade(repository, "aurora", "mallory");
  await shade(repository, "ember", "mallory");
  await put(repository, "README.md", "changed\n");
  const input = approved(request(repository, base, { author: "mallory", labels: [label] }));
  expect(checkContribution(input).errors.join("\n")).toMatch(label === "override-scope" ? /ownership/i : /scope/i);
  expect(checkContribution({ ...input, labels: ["override-scope", "override-ownership"] }).allowed).toBe(true);
});

test.each(["shades/aurora/shade.json", "shades"])("a symlink at %s cannot be waived by either override", async (file) => {
  const { repository, base } = await fixture();
  await shade(repository, "aurora");
  commit(repository);
  if (file === "shades") git(repository, "rm", "-r", "--cached", "shades");
  const head = specialEntry(repository, file);
  const input = approved({ repository, base, head, author: "alice", labels: ["override-scope", "override-ownership"], approvals: [] });
  expect(checkContribution(input).errors.join("\n")).toMatch(/regular|symlink/i);
});

test("a Shade submodule cannot be waived by maintainer approval", async () => {
  const { repository, base } = await fixture();
  const head = specialEntry(repository, "shades/aurora", "160000");
  expect(checkContribution(approved({ repository, base, head, author: "alice", labels: ["override-scope", "override-ownership"], approvals: [] })).allowed).toBe(false);
});

test.each(["missing-manifest", "invalid-json", "missing-owner", "wrong-id"])("%s fails closed even with both overrides", async (kind) => {
  const { repository, base } = await fixture(true);
  if (kind === "missing-manifest") await rm(path.join(repository, "shades/aurora/shade.json"));
  if (kind === "invalid-json") await put(repository, "shades/aurora/shade.json", "{");
  if (kind === "missing-owner") await put(repository, "shades/aurora/shade.json", '{"id":"aurora"}');
  if (kind === "wrong-id") await put(repository, "shades/aurora/shade.json", '{"id":"ember","author":{"github":"alice"}}');
  expect(checkContribution(approved(request(repository, base, { labels: ["override-scope", "override-ownership"] }))).allowed).toBe(false);
});

test("stale branches must incorporate the current base before approval", async () => {
  const { repository, base } = await fixture();
  await put(repository, "README.md", "base advanced\n");
  const currentBase = commit(repository);
  git(repository, "switch", "--quiet", "--detach", base);
  await shade(repository, "aurora");
  expect(checkContribution(approved(request(repository, currentBase, { labels: ["override-scope", "override-ownership"] }))).errors.join("\n")).toMatch(/base/i);
});

test("labels and an earlier approval cannot authorize a later pushed commit", async () => {
  const { repository, base } = await fixture(true);
  await put(repository, "shades/aurora/theme.json", '{"changed":true}');
  const input = approved(request(repository, base, { author: "mallory", labels: ["override-ownership"] }));
  expect(checkContribution(input).allowed).toBe(true);
  await shade(repository, "aurora", "mallory");
  expect(checkContribution({ ...input, head: commit(repository) }).allowed).toBe(false);
});

test("a cross-ID rename requires scope approval and checks the deleted original's owner", async () => {
  const { repository, base } = await fixture(true);
  git(repository, "mv", "shades/aurora", "shades/ember");
  await shade(repository, "ember", "mallory");
  const input = approved(request(repository, base, { author: "mallory", labels: ["override-scope"] }));
  const result = checkContribution(input);
  expect(result.shadeIds).toEqual(["aurora", "ember"]);
  expect(result.errors.join("\n")).toMatch(/ownership.*aurora/i);
  expect(checkContribution({ ...input, labels: ["override-scope", "override-ownership"] }).allowed).toBe(true);
});

test.each(["unchanged", "head", "base", "review"])("live GitHub %s metadata is rechecked after blob inspection", async (kind) => {
  const { repository, base } = await fixture();
  await shade(repository, "aurora");
  const head = commit(repository);
  git(repository, "update-ref", "refs/pull/17/head", head);
  git(repository, "switch", "--quiet", "--detach", base);
  git(repository, "remote", "add", "origin", repository);
  let reads = 0;
  const fetcher = (async (url: string | URL | Request) => {
    if (String(url).includes("/reviews?")) return Response.json([{ id: 1, user: { login: "keeper" }, commit_id: head, state: kind === "review" && reads > 1 ? "DISMISSED" : "APPROVED" }]);
    if (String(url).includes("/permission")) return Response.json({ permission: "write" });
    reads++;
    return Response.json({
      state: "open", user: { login: "alice" },
      base: { sha: kind === "base" && reads > 1 ? head : base },
      head: { sha: kind === "head" && reads > 1 ? base : head },
      labels: [{ name: "override-scope" }],
    });
  }) as typeof fetch;
  const result = verifyGitHubContribution({ repository: "owner/shades", number: 17, token: "test", directory: repository, fetch: fetcher });
  if (kind === "unchanged") await expect(result).resolves.toMatchObject({ allowed: true, head });
  else await expect(result).rejects.toThrow(/metadata changed/);
  // The trusted checkout never switches to the contributor head.
  expect(git(repository, "rev-parse", "HEAD")).toBe(base);
});
