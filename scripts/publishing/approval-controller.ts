import { execFileSync } from "node:child_process";
import { contributionScope, inspectAutomaticSubmission, type AutomaticSubmission } from "./contribution-policy";

const environmentName = "shade-approval";
const reviewerLogin = "Celestial-0";
const workflowPath = ".github/workflows/validate-pr.yml";
const controllerPath = ".github/workflows/approve-submission.yml";
const shaPattern = /^[a-f0-9]{40}$/;
const loginPattern = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;
const repositoryPattern = /^[\w.-]+\/[\w.-]+$/;
const positiveId = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;

export interface GitHubAccess {
  repository: string;
  token: string;
  fetch?: typeof fetch;
}

export interface ApprovalIdentity {
  environmentId: number;
  environmentName: "shade-approval";
  reviewerId: number;
  reviewerLogin: "Celestial-0";
}

export interface SourceRevision {
  runId: number;
  attempt: number;
  workflowId: number;
  head: string;
  headRepository: { id: number; fullName: string };
}

export interface PreparedSubmission extends AutomaticSubmission {
  repository: string;
  repositoryId: number;
  number: number;
  controllerRunId: number;
  source: SourceRevision;
  approval: ApprovalIdentity;
}

interface ControllerInput extends GitHubAccess {
  directory: string;
  controllerRunId: number;
  controllerAttempt: number;
}

function api(input: GitHubAccess) {
  if (!repositoryPattern.test(input.repository) || !input.token) throw new Error("Repository and GitHub token are required.");
  return async (endpoint: string, body?: unknown, method = "PUT"): Promise<any> => {
    const response = await (input.fetch ?? fetch)(`https://api.github.com/repos/${input.repository}${endpoint}`, {
      method: body === undefined ? "GET" : method,
      headers: {
        Authorization: `Bearer ${input.token}`, Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28", ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok || (body !== undefined && method === "PUT" && response.status !== 200)) {
      throw new Error(`GitHub metadata or merge unavailable (${response.status}); refusing operation.`);
    }
    return response.json();
  };
}

function validIdentity(identity: ApprovalIdentity) {
  if (!identity || !positiveId(identity.environmentId) || !positiveId(identity.reviewerId) ||
      identity.environmentName !== environmentName || identity.reviewerLogin !== reviewerLogin) {
    throw new Error("Invalid prepared approval identity.");
  }
}

function sameIdentity(left: ApprovalIdentity, right: ApprovalIdentity) {
  return left.environmentId === right.environmentId && left.environmentName === right.environmentName &&
    left.reviewerId === right.reviewerId && left.reviewerLogin === right.reviewerLogin;
}

/** Preflight before entering the gate; GitHub does not expose administrator bypass in this response. */
export async function readApprovalIdentity(input: GitHubAccess): Promise<ApprovalIdentity> {
  const environment = await api(input)(`/environments/${environmentName}`);
  if (!positiveId(environment?.id) || environment.name !== environmentName || !Array.isArray(environment.protection_rules)) {
    throw new Error("Required approval environment is missing or invalid.");
  }
  const rules = environment.protection_rules.filter((rule: any) => rule?.type === "required_reviewers");
  const rule = rules[0];
  const reviewer = rule?.reviewers?.[0];
  if (rules.length !== 1 || rule.prevent_self_review !== false || !Array.isArray(rule.reviewers) || rule.reviewers.length !== 1 ||
      reviewer?.type !== "User" || reviewer.reviewer?.type !== "User" || reviewer.reviewer.login !== reviewerLogin || !positiveId(reviewer.reviewer.id)) {
    throw new Error("Approval environment must allow self-review and require only User Celestial-0.");
  }
  return { environmentId: environment.id, environmentName, reviewerId: reviewer.reviewer.id, reviewerLogin };
}

function firstAttempt(input: { controllerRunId: number; controllerAttempt: number }) {
  if (!positiveId(input.controllerRunId) || input.controllerAttempt !== 1) throw new Error("Controller reruns cannot reuse approval; a fresh validation run is required.");
}

async function checkController(input: GitHubAccess & { controllerRunId: number; controllerAttempt: number }) {
  firstAttempt(input);
  const run = await api(input)(`/actions/runs/${input.controllerRunId}`);
  if (run?.id !== input.controllerRunId || run.run_attempt !== 1 || run.event !== "workflow_run" || run.path !== controllerPath ||
      run.repository?.full_name !== input.repository || !positiveId(run.repository?.id)) {
    throw new Error("Current controller run identity or attempt is invalid.");
  }
}

/** Reusable by the publisher: verify the live environment and THIS controller run's approval. */
export async function verifyControllerApproval(input: GitHubAccess & {
  controllerRunId: number;
  controllerAttempt: number;
  approval: ApprovalIdentity;
}): Promise<ApprovalIdentity> {
  firstAttempt(input);
  validIdentity(input.approval);
  await checkController(input);
  const current = await readApprovalIdentity(input);
  if (!sameIdentity(current, input.approval)) throw new Error("Approval environment or reviewer identity changed.");
  const records = await api(input)(`/actions/runs/${input.controllerRunId}/approvals`);
  if (!Array.isArray(records) || !records.some((record: any) => record?.state === "approved" &&
      record.user?.type === "User" && record.user.id === current.reviewerId && record.user.login === current.reviewerLogin &&
      Array.isArray(record.environments) && record.environments.some((environment: any) =>
        environment?.id === current.environmentId && environment.name === current.environmentName))) {
    throw new Error("Current controller run has no matching approved environment record.");
  }
  return current;
}

function validateSource(source: SourceRevision) {
  if (!source || !positiveId(source.runId) || !positiveId(source.attempt) || !positiveId(source.workflowId) || !shaPattern.test(source.head) ||
      !positiveId(source.headRepository?.id) || !repositoryPattern.test(source.headRepository?.fullName ?? "")) {
    throw new Error("Invalid triggering source revision.");
  }
}

async function checkSource(input: GitHubAccess, source: SourceRevision, repositoryId: number) {
  validateSource(source);
  const get = api(input);
  const workflow = await get("/actions/workflows/validate-pr.yml");
  if (workflow?.id !== source.workflowId || workflow.path !== workflowPath || workflow.state !== "active") {
    throw new Error("Validation workflow identity is not active or does not match.");
  }
  function checkRun(run: any) {
    if (run?.id !== source.runId || run.run_attempt !== source.attempt || run.workflow_id !== source.workflowId || run.path !== workflowPath ||
        run.event !== "pull_request" || run.status !== "completed" || run.conclusion !== "success" || run.head_sha !== source.head ||
        run.repository?.id !== repositoryId || run.repository.full_name !== input.repository ||
        run.head_repository?.id !== source.headRepository.id || run.head_repository.full_name !== source.headRepository.fullName) {
      throw new Error("Source validation run is unsuccessful, superseded or has a different identity/revision.");
    }
  }
  checkRun(await get(`/actions/runs/${source.runId}/attempts/${source.attempt}`));
  const jobs: any[] = [];
  let total: number | undefined;
  for (let page = 1; ; page++) {
    if (page > 50) throw new Error("Source job pagination limit exceeded.");
    const batch = await get(`/actions/runs/${source.runId}/attempts/${source.attempt}/jobs?per_page=100&page=${page}`);
    if (!Array.isArray(batch?.jobs) || !Number.isSafeInteger(batch.total_count) || batch.total_count < 0 ||
        (total !== undefined && batch.total_count !== total)) throw new Error("Invalid source jobs metadata.");
    total = batch.total_count;
    jobs.push(...batch.jobs);
    if (batch.jobs.length < 100) break;
  }
  if (jobs.length !== total) throw new Error("Incomplete source job metadata.");
  for (const name of ["Trusted contribution policy", "Read-only validation"]) {
    const matching = jobs.filter((job) => job?.name === name);
    if (matching.length !== 1 || matching[0].status !== "completed" || matching[0].conclusion !== "success" ||
        matching[0].run_id !== source.runId || matching[0].head_sha !== source.head) throw new Error(`Required source job did not pass: ${name}.`);
  }
  checkRun(await get(`/actions/runs/${source.runId}`));
}

async function liveCandidate(input: GitHubAccess, source: SourceRevision) {
  const get = api(input);
  const repository = await get("");
  if (!positiveId(repository?.id) || repository.full_name !== input.repository || repository.default_branch !== "main") {
    throw new Error("Repository identity or default branch is invalid.");
  }
  await checkSource(input, source, repository.id);
  const candidates: any[] = [];
  for (let page = 1; ; page++) {
    if (page > 50) throw new Error("PR pagination limit exceeded.");
    const batch = await get(`/pulls?state=open&base=main&per_page=100&page=${page}`);
    if (!Array.isArray(batch)) throw new Error("Invalid live PR metadata.");
    candidates.push(...batch.filter((pr: any) => pr?.head?.sha === source.head &&
      pr.head.repo?.id === source.headRepository.id && pr.head.repo.full_name === source.headRepository.fullName &&
      pr.state === "open" && pr.draft === false && pr.base?.ref === "main"));
    if (batch.length < 100) break;
  }
  if (candidates.length !== 1 || !positiveId(candidates[0].number)) throw new Error("Expected a unique live open nondraft main PR.");
  const pr = await get(`/pulls/${candidates[0].number}`);
  if (pr?.number !== candidates[0].number || pr.state !== "open" || pr.draft !== false || pr.base?.ref !== "main" ||
      pr.base.repo?.id !== repository.id || pr.base.repo.full_name !== input.repository || !shaPattern.test(pr.base.sha) ||
      pr.head?.sha !== source.head || pr.head.repo?.id !== source.headRepository.id || pr.head.repo.full_name !== source.headRepository.fullName ||
      typeof pr.user?.login !== "string" || !loginPattern.test(pr.user.login) || !Array.isArray(pr.labels) ||
      pr.labels.some((label: any) => typeof label?.name !== "string")) throw new Error("Live PR identity or revision is invalid.");
  const main = await get("/git/ref/heads/main");
  if (main?.ref !== "refs/heads/main" || main.object?.type !== "commit" || main.object.sha !== pr.base.sha) {
    throw new Error("Live PR base does not equal current main.");
  }
  return { repositoryId: repository.id as number, number: pr.number as number, base: pr.base.sha as string,
    head: pr.head.sha as string, author: pr.user.login.toLowerCase() as string,
    labels: pr.labels.map((label: any) => label.name as string).sort() as string[] };
}

function git(directory: string, ...args: string[]) {
  return execFileSync("git", ["-C", directory, ...args], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 }).trim();
}

function fetchCandidate(input: ControllerInput, candidate: Awaited<ReturnType<typeof liveCandidate>>) {
  if (git(input.directory, "rev-parse", "HEAD") !== candidate.base) throw new Error("Trusted checkout must equal live base/current main.");
  // Credentials exist only in this child. Fetch immutable objects, never checkout/import contributor code.
  execFileSync("git", ["-C", input.directory, "fetch", "--no-tags", "--no-recurse-submodules", "origin", `refs/pull/${candidate.number}/head`], {
    stdio: "pipe", env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${input.token}`).toString("base64")}` },
  });
  if (git(input.directory, "rev-parse", "FETCH_HEAD") !== candidate.head) throw new Error("Fetched PR head changed.");
}

function hasDeletions(input: ControllerInput, candidate: Awaited<ReturnType<typeof liveCandidate>>) {
  return Boolean(git(input.directory, "diff", "--name-only", "--no-renames", "--diff-filter=D", candidate.base, candidate.head, "--"));
}

function inspectCandidate(input: ControllerInput, candidate: Awaited<ReturnType<typeof liveCandidate>>): AutomaticSubmission {
  const submission = inspectAutomaticSubmission({ repository: input.directory, ...candidate, approvals: [] });
  // Deleting or renaming even an optional canonical file requires the manual path.
  if (hasDeletions(input, candidate)) {
    throw new Error("File deletions and renames are outside automatic submission approval.");
  }
  return submission;
}

export function prepareSubmission(input: ControllerInput & { source: SourceRevision }): Promise<PreparedSubmission>;
export function prepareSubmission(input: ControllerInput & { source: SourceRevision }, options: { skipIneligible: true }): Promise<PreparedSubmission | undefined>;
export async function prepareSubmission(input: ControllerInput & { source: SourceRevision }, options?: { skipIneligible: true }): Promise<PreparedSubmission | undefined> {
  firstAttempt(input);
  validateSource(input.source);
  await checkController(input);
  const candidate = await liveCandidate(input, input.source);
  fetchCandidate(input, candidate);
  if (options?.skipIneligible) {
    const scope = contributionScope({ repository: input.directory, ...candidate });
    if (scope.category === "maintenance") {
      const after = await liveCandidate(input, input.source);
      if (JSON.stringify(candidate) !== JSON.stringify(after)) throw new Error("PR metadata changed during maintenance classification.");
      // Keep the existing globally required context without granting Shade approval or merging.
      const status = await api(input)(`/statuses/${candidate.head}`, {
        state: "success", context: "Shade submission approved",
        description: "Not required: maintenance PR changes no Shade bundles",
        target_url: `https://github.com/${input.repository}/actions/runs/${input.controllerRunId}`,
      }, "POST");
      if (!positiveId(status?.id)) throw new Error("Maintenance applicability status was not confirmed.");
      return undefined;
    }
    if (scope.category !== "shade" || scope.shadeIds.length !== 1 || hasDeletions(input, candidate) ||
        candidate.labels.some((label) => label === "override-scope" || label === "override-ownership")) return undefined;
  }
  const submission = inspectCandidate(input, candidate);
  const approval = await readApprovalIdentity(input);
  const after = await liveCandidate(input, input.source);
  if (JSON.stringify(candidate) !== JSON.stringify(after)) throw new Error("PR metadata changed during preparation.");
  const currentApproval = await readApprovalIdentity(input);
  if (!sameIdentity(currentApproval, approval)) throw new Error("Approval environment changed during preparation.");
  return { ...submission, repository: input.repository, repositoryId: candidate.repositoryId, number: candidate.number,
    controllerRunId: input.controllerRunId, source: input.source, approval };
}

export async function mergeSubmission(input: ControllerInput & { prepared: PreparedSubmission }): Promise<{ mergeSha: string }> {
  firstAttempt(input);
  const prepared = input.prepared;
  if (!prepared || prepared.repository !== input.repository || prepared.controllerRunId !== input.controllerRunId ||
      !positiveId(prepared.repositoryId) || !positiveId(prepared.number) || !shaPattern.test(prepared.base) ||
      !shaPattern.test(prepared.head) || prepared.source?.head !== prepared.head) throw new Error("Invalid prepared submission identity.");
  validateSource(prepared.source);
  const approvalInput = { ...input, approval: prepared.approval };
  await verifyControllerApproval(approvalInput);
  function sameCandidate(candidate: Awaited<ReturnType<typeof liveCandidate>>) {
    if (candidate.repositoryId !== prepared.repositoryId || candidate.number !== prepared.number || candidate.base !== prepared.base ||
        candidate.head !== prepared.head || candidate.author !== prepared.author ||
        candidate.labels.some((label) => label === "override-scope" || label === "override-ownership")) throw new Error("Prepared PR/base/head/scope is stale.");
  }
  const candidate = await liveCandidate(input, prepared.source);
  sameCandidate(candidate);
  fetchCandidate(input, candidate);
  const scope = inspectCandidate(input, candidate);
  if (scope.shadeId !== prepared.shadeId || scope.operation !== prepared.operation || !Array.isArray(prepared.files) ||
      JSON.stringify(scope.files) !== JSON.stringify(prepared.files)) throw new Error("Prepared submission scope changed.");
  await verifyControllerApproval(approvalInput);
  sameCandidate(await liveCandidate(input, prepared.source));
  const request = api(input);
  const status = await request(`/statuses/${prepared.head}`, {
    state: "success", context: "Shade submission approved",
    target_url: `https://github.com/${input.repository}/actions/runs/${input.controllerRunId}`,
  }, "POST");
  if (!positiveId(status?.id)) throw new Error("Approval status was not confirmed; refusing merge.");
  await verifyControllerApproval(approvalInput);
  sameCandidate(await liveCandidate(input, prepared.source));
  // This immediate live-base check is not atomic with GitHub's expected-head merge guard.
  const result = await request(`/pulls/${prepared.number}/merge`, { sha: prepared.head, merge_method: "squash" });
  if (result?.merged !== true || typeof result.sha !== "string" || !shaPattern.test(result.sha)) throw new Error("GitHub did not confirm a merged commit revision.");
  return { mergeSha: result.sha };
}
