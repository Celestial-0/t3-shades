import { expect, test } from "bun:test";
import { verifyPublication, type PublicationRequest } from "./publication-policy-github";

const sha = "a".repeat(40);
const permissionPath = "/repos/owner/shades/collaborators/celestial-0/permission";
const headPath = "/repos/owner/shades/git/ref/heads/main";

function api(routes: Record<string, unknown>, denied?: string): typeof fetch {
  return (async (input: string | URL | Request) => {
    const key = new URL(String(input)).pathname;
    if (key === denied) return new Response("denied", { status: 403 });
    if (!(key in routes)) throw new Error(`Unexpected GitHub request: ${key}`);
    return Response.json(routes[key]);
  }) as typeof fetch;
}

function request(overrides: Partial<PublicationRequest> = {}): PublicationRequest {
  return {
    repository: "owner/shades", actor: "Celestial-0", triggeringActor: "Celestial-0",
    eventName: "workflow_dispatch", ref: "refs/heads/main", sha, token: "test",
    sourceSha: sha, workflowRef: "owner/shades/.github/workflows/publish-registry.yml@refs/heads/main",
    runId: 50, runAttempt: 1,
    fetch: api({
      [permissionPath]: { permission: "write", role_name: "maintain" },
      [headPath]: { object: { type: "commit", sha } },
    }),
    ...overrides,
  };
}

test.each(["admin", "maintain"])("a current %s can manually publish the current main revision", async (role) => {
  await expect(verifyPublication(request({ fetch: api({
    [permissionPath]: { permission: role === "maintain" ? "write" : "admin", role_name: role },
    [headPath]: { object: { type: "commit", sha } },
  }) }))).resolves.toEqual({ sha });
});

test.each(["write", "custom-publisher"])("the %s role cannot publish", async (role) => {
  await expect(verifyPublication(request({ fetch: api({
    [permissionPath]: { permission: "write", role_name: role },
  }) }))).rejects.toThrow(/maintain or admin/);
});

test("missing role metadata does not mistake write access for the maintain role", async () => {
  await expect(verifyPublication(request({ fetch: api({
    [permissionPath]: { permission: "write" },
  }) }))).rejects.toThrow(/maintain or admin/);
});

test.each(["actor", "triggeringActor"] as const)("a rerun requires the %s to remain authorized", async (field) => {
  await expect(verifyPublication(request({ [field]: "reader", fetch: api({
    [permissionPath]: { permission: "write", role_name: "maintain" },
    "/repos/owner/shades/collaborators/reader/permission": { permission: "read", role_name: "read" },
  }) }))).rejects.toThrow(/Celestial-0/);
});

test("unavailable permission metadata fails closed", async () => {
  await expect(verifyPublication(request({ fetch: api({
    [permissionPath]: { permission: "admin", role_name: "admin" },
    [headPath]: { object: { type: "commit", sha } },
  }, permissionPath) }))).rejects.toThrow(/refusing publication/);
});

test.each([
  { eventName: "pull_request_target" },
  { ref: "refs/heads/feature" },
  { sha: "main" }, { sourceSha: "latest" }, { token: "" },
  { repository: "owner/shades/extra" }, { actor: "../keeper" }, { triggeringActor: "" },
])("invalid publication context is rejected before calling GitHub: %j", async (override) => {
  await expect(verifyPublication(request({ ...override, fetch: api({}) }))).rejects.toThrow(/required|manual|main/);
});

test("a source revision superseded on main cannot publish", async () => {
  await expect(verifyPublication(request({ fetch: api({
    [permissionPath]: { permission: "admin", role_name: "admin" },
    [headPath]: { object: { type: "commit", sha: "b".repeat(40) } },
  }) }))).rejects.toThrow(/main advanced/);
});

const validationPath = "/repos/owner/shades/actions/runs/80";

function validatedRun() {
  return {
    id: 80, run_attempt: 1, event: "push", path: ".github/workflows/validate-pr.yml",
    status: "completed", conclusion: "success", head_branch: "main", head_sha: sha,
    repository: { full_name: "owner/shades" }, head_repository: { full_name: "owner/shades" },
  };
}

function validatedPush(overrides: Partial<PublicationRequest> = {}): PublicationRequest {
  return request({ eventName: "workflow_run", validationRunId: 80, validationRunAttempt: 1,
    fetch: api({ [validationPath]: validatedRun(), [headPath]: { object: { type: "commit", sha } } }),
    ...overrides });
}

test("a successful main push validation authorizes automatic publication of that exact revision", async () => {
  await expect(verifyPublication(validatedPush())).resolves.toEqual({ sha });
});

test.each([
  { conclusion: "failure" }, { status: "in_progress" }, { event: "pull_request" },
  { head_branch: "feature" }, { head_sha: "b".repeat(40) },
  { path: ".github/workflows/other.yml" }, { id: 81 }, { run_attempt: 2 },
  { repository: { full_name: "other/shades" } }, { head_repository: { full_name: "fork/shades" } },
])("automatic push publication refuses invalid validation evidence: %j", async (override) => {
  await expect(verifyPublication(validatedPush({ fetch: api({
    [validationPath]: { ...validatedRun(), ...override },
  }) }))).rejects.toThrow(/validation/);
});

test.each([
  { validationRunId: 0 }, { validationRunAttempt: 0 }, { validationRunAttempt: undefined },
  { approvalRunId: 50 }, { workflowRef: "owner/shades/.github/workflows/other.yml@refs/heads/main" },
])("automatic push publication refuses an invalid caller: %j", async (override) => {
  await expect(verifyPublication(validatedPush({ ...override, fetch: api({}) }))).rejects.toThrow(/validation/);
});

test("unavailable validation metadata cannot authorize automatic publication", async () => {
  await expect(verifyPublication(validatedPush({ fetch: api({}, validationPath) }))).rejects.toThrow(/refusing publication/);
});

test("successful validation for a superseded main revision cannot publish", async () => {
  await expect(verifyPublication(validatedPush({ fetch: api({
    [validationPath]: validatedRun(), [headPath]: { object: { type: "commit", sha: "b".repeat(40) } },
  }) }))).rejects.toThrow(/main advanced/);
});

function automaticRoutes() {
  return {
    [headPath]: { object: { type: "commit", sha: "b".repeat(40) } },
    "/repos/owner/shades/actions/runs/50": {
      id: 50, run_attempt: 1, event: "workflow_run", path: ".github/workflows/approve-submission.yml",
      repository: { id: 1, full_name: "owner/shades" },
    },
    "/repos/owner/shades/environments/shade-approval": {
      id: 10, name: "shade-approval", protection_rules: [{ type: "required_reviewers", prevent_self_review: false,
        reviewers: [{ type: "User", reviewer: { type: "User", id: 2, login: "Celestial-0" } }] }],
    },
    "/repos/owner/shades/actions/runs/50/approvals": [{ state: "approved", user: { type: "User", id: 2, login: "Celestial-0" },
      environments: [{ id: 10, name: "shade-approval" }] }],
  };
}

function automatic(overrides: Partial<PublicationRequest> = {}): PublicationRequest {
  return request({ eventName: "workflow_run", sourceSha: "b".repeat(40), approvalRunId: 50,
    workflowRef: "owner/shades/.github/workflows/approve-submission.yml@refs/heads/main",
    actor: "a-contributor", triggeringActor: "a-contributor", fetch: api(automaticRoutes()), ...overrides });
}

test("approved automatic publication selects the explicit merged source rather than the caller's earlier SHA", async () => {
  await expect(verifyPublication(automatic())).resolves.toEqual({ sha: "b".repeat(40) });
});

test.each([
  { approvalRunId: 49 }, { runAttempt: 2 },
  { workflowRef: "owner/shades/.github/workflows/other.yml@refs/heads/main" },
  { workflowRef: "owner/shades/.github/workflows/approve-submission.yml@refs/heads/feature" },
])("automatic publication rejects a different or replayed controller: %j", async (override) => {
  await expect(verifyPublication(automatic({ ...override, fetch: api({}) }))).rejects.toThrow(/controller/);
});

test.each(["missing", "stale", "controller-rerun"])(
  "automatic publication refuses %s evidence", async (kind) => {
    const routes: Record<string, any> = automaticRoutes();
    const approvals = routes["/repos/owner/shades/actions/runs/50/approvals"];
    if (kind === "missing") approvals.length = 0;
    if (kind === "stale") routes[headPath].object.sha = "c".repeat(40);
    if (kind === "controller-rerun") routes["/repos/owner/shades/actions/runs/50"].run_attempt = 2;
    await expect(verifyPublication(automatic({ fetch: api(routes) }))).rejects.toThrow();
  },
);
