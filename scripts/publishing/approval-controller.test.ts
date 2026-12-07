import { afterAll, afterEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { appendFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { mergeSubmission, prepareSubmission, type PreparedSubmission } from "./approval-controller";
import { runApprovalController } from "./approval-controller-command";
import { checkContribution, classifyAutomaticSubmission, inspectAutomaticSubmission } from "./contribution-policy";

const fixtures: string[] = [];
const historyDirectories: string[] = [];
const histories = new Map<string, Promise<{ directory: string; base: string; head: string }>>();
afterEach(async () => { await Promise.all(fixtures.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))); });
afterAll(async () => { await Promise.all(historyDirectories.map((directory) => rm(directory, { recursive: true, force: true }))); });
function git(directory: string, ...args: string[]) {
  return execFileSync("git", ["-C", directory, ...args], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
async function put(directory: string, file: string, contents: string) {
  await mkdir(path.dirname(path.join(directory, file)), { recursive: true });
  await writeFile(path.join(directory, file), contents);
}
function commit(directory: string) {
  git(directory, "add", "--all");
  git(directory, "-c", "user.name=Controller Test", "-c", "user.email=controller@localhost", "-c", "commit.gpgsign=false", "commit", "--quiet", "--allow-empty", "-m", "fixture");
  return git(directory, "rev-parse", "HEAD");
}
async function history(existing: boolean, candidate?: "infrastructure" | "optional-deletion") {
  const directory = await mkdtemp(path.join(process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Temp", "opencode") : process.env.TMPDIR ?? "/tmp", "shade-controller-"));
  historyDirectories.push(directory);
  git(directory, "init", "--quiet");
  // Keep disposable history local and avoid maintenance children during fixture commits/fetches.
  await appendFile(path.join(directory, ".git/config"), "\n[core]\n\tautocrlf = false\n[maintenance]\n\tauto = false\n");
  await put(directory, "README.md", "trusted controller base");
  if (existing) {
    await put(directory, "shades/aurora/shade.json", '{"id":"aurora","author":{"github":"alice"}}');
    await put(directory, "shades/aurora/theme.json", "{}");
    if (candidate === "optional-deletion") await put(directory, "shades/aurora/background.png", "image");
  }
  const base = commit(directory);
  if (candidate === "optional-deletion") await rm(path.join(directory, "shades/aurora/background.png"));
  else {
    await put(directory, "shades/aurora/shade.json", '{"id":"aurora","author":{"github":"alice"}}');
    await put(directory, "shades/aurora/theme.json", '{"changed":true}');
  }
  if (candidate === "infrastructure") await put(directory, "README.md", "unreviewed infrastructure");
  const head = commit(directory);
  git(directory, "update-ref", "refs/pull/17/head", head);
  git(directory, "switch", "--quiet", "--detach", base);
  return { directory, base, head };
}

async function fixture(existing = false, candidate?: "infrastructure" | "optional-deletion") {
  const key = `${existing}:${candidate ?? "shade"}`;
  if (!histories.has(key)) histories.set(key, history(existing, candidate));
  const seed = await histories.get(key)!;
  const directory = await mkdtemp(path.join(path.dirname(seed.directory), "shade-controller-case-"));
  fixtures.push(directory);
  // Copy Git objects, index and refs; every case owns its files and mutable API state.
  await cp(seed.directory, directory, { recursive: true });
  const { base, head } = seed;
  git(directory, "remote", "add", "origin", directory);
  const repository = { id: 10, full_name: "owner/shades", default_branch: "main" };
  const headRepository = { id: 20, full_name: "alice/shades" };
  const source = { runId: 100, attempt: 2, workflowId: 30, head, headRepository: { id: 20, fullName: "alice/shades" } };
  const sourceRun = {
    id: 100, run_attempt: 2, workflow_id: 30, path: ".github/workflows/validate-pr.yml", event: "pull_request",
    status: "completed", conclusion: "success", head_sha: head, repository, head_repository: headRepository,
    pull_requests: [], // This nullable/empty association is deliberately not authority.
  };
  const pr = {
    number: 17, state: "open", draft: false, user: { login: "alice" }, title: "Aurora <script> & shade",
    base: { ref: "main", sha: base, repo: repository }, head: { sha: head, repo: headRepository }, labels: [],
  };
  const environment = {
    id: 40, name: "shade-approval", protection_rules: [{ type: "required_reviewers", prevent_self_review: false,
      reviewers: [{ type: "User", reviewer: { id: 50, login: "Celestial-0", type: "User" } }] }],
  };
  const approval = { state: "approved", user: { id: 50, login: "Celestial-0", type: "User" }, environments: [{ id: 40, name: "shade-approval" }] };
  const routes: Record<string, any> = {
    "/repos/owner/shades": repository,
    "/repos/owner/shades/actions/workflows/validate-pr.yml": { id: 30, path: ".github/workflows/validate-pr.yml", state: "active" },
    "/repos/owner/shades/actions/runs/100/attempts/2": sourceRun,
    "/repos/owner/shades/actions/runs/100": sourceRun,
    "/repos/owner/shades/actions/runs/100/attempts/2/jobs?per_page=100&page=1": { total_count: 2, jobs: [
      { name: "Trusted contribution policy", run_id: 100, head_sha: head, status: "completed", conclusion: "success" },
      { name: "Read-only validation", run_id: 100, head_sha: head, status: "completed", conclusion: "success" },
    ] },
    "/repos/owner/shades/pulls?state=open&base=main&per_page=100&page=1": [pr],
    "/repos/owner/shades/pulls/17": pr,
    "/repos/owner/shades/git/ref/heads/main": { ref: "refs/heads/main", object: { type: "commit", sha: base } },
    "/repos/owner/shades/environments/shade-approval": environment,
    "/repos/owner/shades/actions/runs/200": { id: 200, run_attempt: 1, event: "workflow_run", path: ".github/workflows/approve-submission.yml", repository },
    "/repos/owner/shades/actions/runs/200/approvals": [approval],
    "/repos/owner/shades/pulls/17/merge": { merged: true, sha: "c".repeat(40) },
    [`/repos/owner/shades/statuses/${head}`]: { id: 60 },
  };
  const writes: { path: string; method: string; body: unknown }[] = [];
  const reads: string[] = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    const parsed = new URL(String(url));
    const key = parsed.pathname + parsed.search;
    if (init?.method && init.method !== "GET") writes.push({ path: key, method: init.method, body: JSON.parse(String(init.body)) });
    else reads.push(key);
    if (!(key in routes)) throw new Error(`Unexpected API request: ${key}`);
    const route = typeof routes[key] === "function" ? routes[key]() : routes[key];
    return route instanceof Response ? route : Response.json(route);
  }) as typeof fetch;
  const input = { repository: "owner/shades", token: "test", directory, source, controllerRunId: 200, controllerAttempt: 1, fetch: fetcher };
  return { input, routes, writes, reads, base, head, directory, sourceRun, pr, environment, approval };
}

async function mergeFixture() {
  const f = await fixture();
  // Merge consumes serialized evidence across the approval gate. The integration
  // tests below still produce that evidence through real preparation and Git reads.
  const prepared: PreparedSubmission = {
    base: f.base, head: f.head, shadeId: "aurora", operation: "new", author: "alice",
    files: ["shades/aurora/shade.json", "shades/aurora/theme.json"],
    repository: "owner/shades", repositoryId: 10, number: 17, controllerRunId: 200,
    source: structuredClone(f.input.source),
    approval: { environmentId: 40, environmentName: "shade-approval", reviewerId: 50, reviewerLogin: "Celestial-0" },
  };
  return { ...f, prepared };
}

test("the current controller approval permits only an approved-head status and exact-head squash merge", async () => {
  const f = await mergeFixture();
  const { prepared } = f;
  expect(await mergeSubmission({ ...f.input, prepared })).toEqual({ mergeSha: "c".repeat(40) });
  expect(f.writes).toEqual([
    { path: `/repos/owner/shades/statuses/${f.head}`, method: "POST", body: {
      state: "success", context: "Shade submission approved", target_url: "https://github.com/owner/shades/actions/runs/200",
    } },
    { path: "/repos/owner/shades/pulls/17/merge", method: "PUT", body: { sha: f.head, merge_method: "squash" } },
  ]);
  expect(f.reads).toContain("/repos/owner/shades/actions/runs/200/approvals");
  expect(f.reads).not.toContain("/repos/owner/shades/actions/runs/100/approvals");
  expect(git(f.directory, "rev-parse", "HEAD")).toBe(f.base);
});

test("the sole maintainer's own submission uses the same approval path", async () => {
  const own = await fixture();
  await put(own.directory, "shades/aurora/shade.json", '{"id":"aurora","author":{"github":"Celestial-0"}}');
  await put(own.directory, "shades/aurora/theme.json", "{}");
  const head = commit(own.directory);
  git(own.directory, "update-ref", "refs/pull/17/head", head);
  git(own.directory, "switch", "--quiet", "--detach", own.base);
  own.input.source.head = head;
  own.sourceRun.head_sha = head;
  own.pr.head.sha = head;
  own.pr.user.login = "Celestial-0";
  for (const job of own.routes["/repos/owner/shades/actions/runs/100/attempts/2/jobs?per_page=100&page=1"].jobs) job.head_sha = head;
  own.routes[`/repos/owner/shades/statuses/${head}`] = { id: 61 };
  const ownPrepared = await prepareSubmission(own.input);
  expect(ownPrepared.author).toBe("celestial-0");
  await expect(mergeSubmission({ ...own.input, prepared: ownPrepared })).resolves.toEqual({ mergeSha: "c".repeat(40) });
}, 20_000);

test.each(["missing", "wrong-user", "wrong-user-id", "wrong-environment", "wrong-environment-name", "rejected", "object"])(
  "%s approval issues neither an approval status nor a merge", async (kind) => {
    const f = await mergeFixture();
    const { prepared } = f;
    const endpoint = "/repos/owner/shades/actions/runs/200/approvals";
    if (kind === "missing") f.routes[endpoint] = [];
    if (kind === "wrong-user") f.approval.user.login = "mallory";
    if (kind === "wrong-user-id") f.approval.user.id = 51;
    if (kind === "wrong-environment") f.approval.environments[0]!.id = 41;
    if (kind === "wrong-environment-name") f.approval.environments[0]!.name = "other";
    if (kind === "rejected") f.approval.state = "rejected";
    if (kind === "object") f.routes[endpoint] = { approvals: [f.approval] };
    await expect(mergeSubmission({ ...f.input, prepared })).rejects.toThrow(/approved environment record/);
    expect(f.writes).toEqual([]);
  },
);

test.each(["unprotected", "team", "extra-reviewer", "self-review-prevented", "missing-id", "changed-environment-id", "changed-reviewer-id"])(
  "%s environment fails before any status or merge", async (kind) => {
    const f = await mergeFixture();
    const { prepared } = f;
    const rule = f.environment.protection_rules[0]!;
    if (kind === "unprotected") f.environment.protection_rules = [];
    if (kind === "team") rule.reviewers[0]!.type = "Team";
    if (kind === "extra-reviewer") rule.reviewers.push({ type: "User", reviewer: { id: 51, login: "other", type: "User" } });
    if (kind === "self-review-prevented") rule.prevent_self_review = true;
    if (kind === "missing-id") f.environment.id = 0;
    if (kind === "changed-environment-id") f.environment.id = 41;
    if (kind === "changed-reviewer-id") rule.reviewers[0]!.reviewer.id = 51;
    await expect(mergeSubmission({ ...f.input, prepared })).rejects.toThrow();
    expect(f.writes).toEqual([]);
  },
);

test.each(["input", "live"])("controller %s reruns cannot replay an approval", async (kind) => {
  const f = await mergeFixture();
  const { prepared } = f;
  if (kind === "input") f.input.controllerAttempt = 2;
  else f.routes["/repos/owner/shades/actions/runs/200"].run_attempt = 2;
  await expect(mergeSubmission({ ...f.input, prepared })).rejects.toThrow(/reruns|attempt/);
  expect(f.writes).toEqual([]);
});

test("command emits bounded review evidence and hands only a validated merged SHA to publication", async () => {
  const f = await fixture();
  const event = path.join(f.directory, "event.json");
  const output = path.join(f.directory, "output");
  const summary = path.join(f.directory, "summary");
  await writeFile(event, JSON.stringify({ workflow_run: {
    ...f.sourceRun, head_repository: { id: 20, full_name: "alice/shades" },
  } }));
  const environment = {
    GITHUB_REPOSITORY: "owner/shades", GH_TOKEN: "test", GITHUB_RUN_ID: "200", GITHUB_RUN_ATTEMPT: "1",
    GITHUB_EVENT_NAME: "workflow_run", GITHUB_REF: "refs/heads/main",
    GITHUB_WORKFLOW_REF: "owner/shades/.github/workflows/approve-submission.yml@refs/heads/main",
    GITHUB_EVENT_PATH: event, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary,
  };
  await runApprovalController({ mode: "prepare", environment, directory: f.directory, fetch: f.input.fetch });
  const text = await readFile(output, "utf8");
  expect(text).toMatch(new RegExp(`^eligible=true\\nbase=${f.base}\\nevidence=[A-Za-z0-9_-]+\\n$`));
  expect(text.length).toBeLessThan(8192);
  const review = await readFile(summary, "utf8");
  expect(review).toContain(`Head: ${f.head}`);
  expect(review).toContain(`Base: ${f.base}`);
  expect(review).not.toContain("<script>");
  expect(review.length).toBeLessThan(8192);
  const evidence = text.split("evidence=")[1]!.trim();
  const decoded = JSON.parse(Buffer.from(evidence, "base64url").toString());
  expect(decoded.approval).toEqual({ environmentId: 40, environmentName: "shade-approval", reviewerId: 50, reviewerLogin: "Celestial-0" });
  await writeFile(output, "");
  await runApprovalController({ mode: "merge", environment: { ...environment, PREPARED_SUBMISSION: evidence }, directory: f.directory, fetch: f.input.fetch });
  expect(await readFile(output, "utf8")).toBe(`merge_sha=${"c".repeat(40)}\n`);
});

test.each([
  "workflow-id", "workflow-path", "workflow-disabled", "attempt", "superseded", "failed",
  "wrong-event", "wrong-repository", "wrong-head-repository", "wrong-head", "missing-job", "failed-job", "duplicate-job", "incomplete-jobs",
])("%s source validation cannot grant an approval status or merge", async (kind) => {
  const f = await mergeFixture();
  const { prepared } = f;
  const workflow = f.routes["/repos/owner/shades/actions/workflows/validate-pr.yml"];
  const jobs = f.routes["/repos/owner/shades/actions/runs/100/attempts/2/jobs?per_page=100&page=1"];
  if (kind === "workflow-id") workflow.id = 31;
  if (kind === "workflow-path") workflow.path = ".github/workflows/other.yml";
  if (kind === "workflow-disabled") workflow.state = "disabled_manually";
  if (kind === "attempt") f.sourceRun.run_attempt = 1;
  if (kind === "superseded") f.routes["/repos/owner/shades/actions/runs/100"] = { ...f.sourceRun, run_attempt: 3 };
  if (kind === "failed") f.sourceRun.conclusion = "failure";
  if (kind === "wrong-event") f.sourceRun.event = "push";
  if (kind === "wrong-repository") f.sourceRun.repository = { id: 11, full_name: "other/shades", default_branch: "main" };
  if (kind === "wrong-head-repository") f.sourceRun.head_repository = { id: 21, full_name: "mallory/shades" };
  if (kind === "wrong-head") f.sourceRun.head_sha = "d".repeat(40);
  if (kind === "missing-job") { jobs.jobs.pop(); jobs.total_count = 1; }
  if (kind === "failed-job") jobs.jobs[1].conclusion = "failure";
  if (kind === "duplicate-job") { jobs.jobs.push(jobs.jobs[1]); jobs.total_count = 3; }
  if (kind === "incomplete-jobs") jobs.total_count = 3;
  await expect(mergeSubmission({ ...f.input, prepared })).rejects.toThrow();
  expect(f.writes).toEqual([]);
});

test.each(["ambiguous", "absent", "draft", "closed", "wrong-base-branch", "wrong-base-repository", "stale-head", "stale-base", "checkout", "fetched-head", "prepared-scope"])(
  "%s PR state cannot issue an approval status or merge", async (kind) => {
    const f = await mergeFixture();
    const { prepared } = f;
    const list = "/repos/owner/shades/pulls?state=open&base=main&per_page=100&page=1";
    if (kind === "ambiguous") f.routes[list].push({ ...f.pr, number: 18 });
    if (kind === "absent") f.routes[list] = [];
    if (kind === "draft") f.pr.draft = true;
    if (kind === "closed") f.pr.state = "closed";
    if (kind === "wrong-base-branch") f.pr.base.ref = "other";
    if (kind === "wrong-base-repository") f.pr.base.repo = { id: 11, full_name: "other/shades", default_branch: "main" };
    if (kind === "stale-head") f.pr.head.sha = "d".repeat(40);
    if (kind === "stale-base") f.pr.base.sha = "d".repeat(40);
    if (kind === "checkout") git(f.directory, "switch", "--quiet", "--detach", f.head);
    if (kind === "fetched-head") git(f.directory, "update-ref", "refs/pull/17/head", f.base);
    if (kind === "prepared-scope") prepared.files = ["shades/other/theme.json"];
    await expect(mergeSubmission({ ...f.input, prepared })).rejects.toThrow();
    expect(f.writes).toEqual([]);
  },
);

test.each(["conflict", "unexpected-status", "not-merged", "invalid-sha"])("merge %s cannot produce a publication source", async (kind) => {
  const f = await mergeFixture();
  const { prepared } = f;
  f.routes["/repos/owner/shades/pulls/17/merge"] = kind === "conflict" ? new Response("head changed", { status: 409 })
    : kind === "unexpected-status" ? Response.json({ merged: true, sha: "c".repeat(40) }, { status: 202 })
    : { merged: kind !== "not-merged", sha: kind === "invalid-sha" ? "evil\nsource=injected" : "c".repeat(40) };
  await expect(mergeSubmission({ ...f.input, prepared })).rejects.toThrow();
  expect(f.writes.map((write) => write.method)).toEqual(["POST", "PUT"]);
});

test.each(["source", "head", "base", "approval"])("a changed %s after the approval status prevents the merge", async (kind) => {
  const f = await mergeFixture();
  const { prepared } = f;
  f.routes[`/repos/owner/shades/statuses/${f.head}`] = () => {
    if (kind === "source") f.routes["/repos/owner/shades/actions/runs/100"] = { ...f.sourceRun, run_attempt: 3 };
    if (kind === "head") f.pr.head.sha = "d".repeat(40);
    if (kind === "base") f.routes["/repos/owner/shades/git/ref/heads/main"].object.sha = "d".repeat(40);
    if (kind === "approval") f.routes["/repos/owner/shades/actions/runs/200/approvals"] = [];
    return { id: 60 };
  };
  await expect(mergeSubmission({ ...f.input, prepared })).rejects.toThrow();
  expect(f.writes.map((write) => write.method)).toEqual(["POST"]);
});

test.each(["infrastructure", "optional-deletion"])(
  "successful source checks cannot substitute for real Git %s inspection", async (kind) => {
    const f = await fixture(true, kind === "optional-deletion" ? "optional-deletion" : "infrastructure");
    if (kind === "optional-deletion") {
      const candidate = { repository: f.directory, base: f.base, head: f.head, author: "alice", labels: [], approvals: [] };
      expect(checkContribution(candidate).allowed).toBe(true);
      expect(() => inspectAutomaticSubmission(candidate)).toThrow(/deletions|renames/);
      expect(classifyAutomaticSubmission(candidate)).toEqual({ kind: "manual-only" });
    }
    await expect(prepareSubmission(f.input, { skipIneligible: true })).resolves.toBeUndefined();
    await expect(prepareSubmission(f.input)).rejects.toThrow(/Scope|Attribution|canonical|deletions|renames/);
    expect(f.writes).toEqual([]);
    expect(f.reads.some((endpoint) => endpoint.includes("/environments/"))).toBe(false);
    if (kind === "optional-deletion") {
      // Plausible serialized evidence must not replace a fresh strict merge inspection.
      const evidence: PreparedSubmission = {
        base: f.base, head: f.head, shadeId: "aurora", operation: "update", author: "alice", files: ["shades/aurora/background.png"],
        repository: "owner/shades", repositoryId: 10, number: 17, controllerRunId: 200, source: f.input.source,
        approval: { environmentId: 40, environmentName: "shade-approval", reviewerId: 50, reviewerLogin: "Celestial-0" },
      };
      await expect(mergeSubmission({ ...f.input, prepared: evidence })).rejects.toThrow(/deletions|renames/);
      expect(f.writes).toEqual([]);
    }
    expect(git(f.directory, "rev-parse", "HEAD")).toBe(f.base);
  },
);

test("maintenance validation skips Shade approval even when no approval environment is configured", async () => {
  const f = await fixture();
  // An unchanged, structurally invalid Shade tree must not be inspected for maintenance.
  await put(f.directory, "shades/unchecked/nested/file.txt", "not a canonical bundle");
  f.base = commit(f.directory);
  f.pr.base.sha = f.base;
  f.routes["/repos/owner/shades/git/ref/heads/main"].object.sha = f.base;
  f.routes["/repos/owner/shades/pulls/17"].labels = [{ name: "override-scope" }];
  await put(f.directory, "README.md", "maintenance only");
  const head = commit(f.directory);
  f.input.source.head = head;
  f.sourceRun.head_sha = head;
  f.pr.head.sha = head;
  for (const job of f.routes["/repos/owner/shades/actions/runs/100/attempts/2/jobs?per_page=100&page=1"].jobs) job.head_sha = head;
  git(f.directory, "update-ref", "refs/pull/17/head", head);
  git(f.directory, "switch", "--quiet", "--detach", f.base);
  delete f.routes["/repos/owner/shades/environments/shade-approval"];
  f.routes[`/repos/owner/shades/statuses/${head}`] = { id: 61 };
  const event = path.join(f.directory, "event.json");
  const output = path.join(f.directory, "output");
  const summary = path.join(f.directory, "summary");
  await writeFile(event, JSON.stringify({ workflow_run: f.sourceRun }));
  const command = { mode: "prepare", directory: f.directory, fetch: f.input.fetch, environment: {
    GITHUB_REPOSITORY: "owner/shades", GH_TOKEN: "test", GITHUB_RUN_ID: "200", GITHUB_RUN_ATTEMPT: "1",
    GITHUB_EVENT_NAME: "workflow_run", GITHUB_REF: "refs/heads/main",
    GITHUB_WORKFLOW_REF: "owner/shades/.github/workflows/approve-submission.yml@refs/heads/main",
    GITHUB_EVENT_PATH: event, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary,
  } };
  await runApprovalController(command);
  expect(await readFile(output, "utf8")).toBe("eligible=false\n");
  expect(await readFile(summary, "utf8")).toContain("Shade approval: not applicable");
  expect(f.reads.some((endpoint) => endpoint.includes("/environments/"))).toBe(false);
  expect(f.writes).toEqual([{ path: `/repos/owner/shades/statuses/${head}`, method: "POST", body: {
    state: "success", context: "Shade submission approved",
    description: "Not required: maintenance PR changes no Shade bundles",
    target_url: "https://github.com/owner/shades/actions/runs/200",
  } }]);
  await writeFile(output, "");
  f.routes[`/repos/owner/shades/statuses/${head}`] = {};
  await expect(runApprovalController(command)).rejects.toThrow(/not confirmed/);
  expect(await readFile(output, "utf8")).toBe("");
  const writesBeforeHeadChange = f.writes.length;
  let prReads = 0;
  f.routes["/repos/owner/shades/pulls/17"] = () => ({ ...f.pr, head: { ...f.pr.head, sha: ++prReads > 1 ? "d".repeat(40) : head } });
  await expect(runApprovalController(command)).rejects.toThrow(/revision|metadata/);
  expect(f.writes).toHaveLength(writesBeforeHeadChange);
  expect(await readFile(output, "utf8")).toBe("");
});

test("classified preparation rejects an unauthorized single-Shade candidate without outputs or writes", async () => {
  const f = await fixture();
  f.pr.user.login = "mallory";
  const event = path.join(f.directory, "event.json");
  const output = path.join(f.directory, "output");
  const summary = path.join(f.directory, "summary");
  await writeFile(event, JSON.stringify({ workflow_run: f.sourceRun }));
  await writeFile(output, "");
  await writeFile(summary, "");
  await expect(runApprovalController({ mode: "prepare", directory: f.directory, fetch: f.input.fetch, environment: {
    GITHUB_REPOSITORY: "owner/shades", GH_TOKEN: "test", GITHUB_RUN_ID: "200", GITHUB_RUN_ATTEMPT: "1",
    GITHUB_EVENT_NAME: "workflow_run", GITHUB_REF: "refs/heads/main",
    GITHUB_WORKFLOW_REF: "owner/shades/.github/workflows/approve-submission.yml@refs/heads/main",
    GITHUB_EVENT_PATH: event, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary,
  } })).rejects.toThrow(/ownership/i);
  expect(await readFile(output, "utf8")).toBe("");
  expect(await readFile(summary, "utf8")).toBe("");
  expect(f.reads.some((endpoint) => endpoint.includes("/environments/"))).toBe(false);
  expect(f.writes).toEqual([]);
});

test("source jobs and live PR resolution paginate instead of trusting an incomplete first page", async () => {
  const f = await fixture();
  const jobsKey = "/repos/owner/shades/actions/runs/100/attempts/2/jobs?per_page=100&page=";
  const required = f.routes[`${jobsKey}1`].jobs;
  f.routes[`${jobsKey}1`] = { total_count: 102, jobs: Array.from({ length: 100 }, (_, index) => ({ name: `other ${index}` })) };
  f.routes[`${jobsKey}2`] = { total_count: 102, jobs: required };
  const prsKey = "/repos/owner/shades/pulls?state=open&base=main&per_page=100&page=";
  f.routes[`${prsKey}1`] = Array.from({ length: 100 }, () => ({ head: { sha: "d".repeat(40) } }));
  f.routes[`${prsKey}2`] = [f.pr];
  const prepared = await prepareSubmission(f.input);
  expect(prepared.number).toBe(17);
  await expect(mergeSubmission({ ...f.input, prepared })).resolves.toEqual({ mergeSha: "c".repeat(40) });
});

test("missing environment protection is rejected before the approval gate can run", async () => {
  const f = await fixture();
  f.routes["/repos/owner/shades/environments/shade-approval"] = new Response("not configured", { status: 404 });
  await expect(prepareSubmission(f.input)).rejects.toThrow(/unavailable/);
  expect(f.writes).toEqual([]);
});

test("an unconfirmed status prevents merge and publication", async () => {
  const f = await mergeFixture();
  const { prepared } = f;
  f.routes[`/repos/owner/shades/statuses/${f.head}`] = {};
  await expect(mergeSubmission({ ...f.input, prepared })).rejects.toThrow();
  expect(f.writes.map((write) => write.method)).toEqual(["POST"]);
});

test.each(["untrusted-workflow", "bad-encoding", "oversized", "injected-sha"])("command rejects %s without outputs or writes", async (kind) => {
  const f = await mergeFixture();
  const { prepared } = f;
  if (kind === "injected-sha") prepared.head = `${f.head}\ninjected=success`;
  const output = path.join(f.directory, "output");
  await writeFile(output, "");
  const environment = {
    GITHUB_REPOSITORY: "owner/shades", GH_TOKEN: "test", GITHUB_RUN_ID: "200", GITHUB_RUN_ATTEMPT: "1",
    GITHUB_EVENT_NAME: "workflow_run", GITHUB_REF: "refs/heads/main", GITHUB_OUTPUT: output,
    GITHUB_WORKFLOW_REF: kind === "untrusted-workflow" ? "owner/shades/.github/workflows/approve-submission.yml@refs/heads/attacker" : "owner/shades/.github/workflows/approve-submission.yml@refs/heads/main",
    PREPARED_SUBMISSION: kind === "bad-encoding" ? "evil\noutput=success" : kind === "oversized" ? "A".repeat(12000) : Buffer.from(JSON.stringify(prepared)).toString("base64url"),
  };
  await expect(runApprovalController({ mode: "merge", environment, directory: f.directory, fetch: f.input.fetch })).rejects.toThrow();
  expect(await readFile(output, "utf8")).toBe("");
  expect(f.writes).toEqual([]);
});

test("oversized review evidence cannot append partial summaries or workflow outputs", async () => {
  const f = await fixture();
  f.sourceRun.head_repository.full_name = `alice/${"a".repeat(9000)}`;
  const event = path.join(f.directory, "event.json");
  const output = path.join(f.directory, "output");
  const summary = path.join(f.directory, "summary");
  await writeFile(event, JSON.stringify({ workflow_run: f.sourceRun }));
  await writeFile(output, "");
  await writeFile(summary, "");
  await expect(runApprovalController({ mode: "prepare", directory: f.directory, fetch: f.input.fetch, environment: {
    GITHUB_REPOSITORY: "owner/shades", GH_TOKEN: "test", GITHUB_RUN_ID: "200", GITHUB_RUN_ATTEMPT: "1",
    GITHUB_EVENT_NAME: "workflow_run", GITHUB_REF: "refs/heads/main",
    GITHUB_WORKFLOW_REF: "owner/shades/.github/workflows/approve-submission.yml@refs/heads/main",
    GITHUB_EVENT_PATH: event, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary,
  } })).rejects.toThrow(/evidence exceeds its bound/);
  expect(await readFile(output, "utf8")).toBe("");
  expect(await readFile(summary, "utf8")).toBe("");
  expect(f.writes).toEqual([]);
});
