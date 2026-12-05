import { expect, test } from "bun:test";
import { loadGitHubContribution } from "./contribution-policy-github";

const base = "a".repeat(40);
const head = "b".repeat(40);
const pr = { state: "open", base: { sha: base }, head: { sha: head }, user: { login: "alice" }, labels: [{ name: "override-scope" }] };

function api(routes: Record<string, unknown>, denied?: string): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const key = url.pathname + url.search;
    if (key === denied) return new Response("denied", { status: 403 });
    if (!(key in routes)) throw new Error(`Unexpected GitHub request: ${key}`);
    return Response.json(routes[key]);
  }) as typeof fetch;
}

test("override approval comes from live GitHub reviews and collaborator permissions", async () => {
  const result = await loadGitHubContribution({ repository: "owner/shades", number: 17, token: "test", fetch: api({
    "/repos/owner/shades/pulls/17": pr,
    "/repos/owner/shades/pulls/17/reviews?per_page=100&page=1": [
      { id: 2, user: { login: "keeper" }, commit_id: head, state: "APPROVED" },
      { id: 1, user: { login: "keeper" }, commit_id: base, state: "CHANGES_REQUESTED" },
    ],
    "/repos/owner/shades/collaborators/keeper/permission": { permission: "maintain" },
  }) });
  expect(result).toEqual({ base, head, author: "alice", labels: ["override-scope"], approvals: [
    { login: "keeper", commit: base, state: "CHANGES_REQUESTED", permission: "maintain" },
    { login: "keeper", commit: head, state: "APPROVED", permission: "maintain" },
  ] });
});

test("ordinary contributions do not need review or collaborator API access", async () => {
  const result = await loadGitHubContribution({ repository: "owner/shades", number: 17, token: "test", fetch: api({
    "/repos/owner/shades/pulls/17": { ...pr, labels: [] },
  }) });
  expect(result.approvals).toEqual([]);
});

test("reviews paginate so a later dismissal cannot be hidden on page two", async () => {
  const reviews = Array.from({ length: 100 }, (_, index) => ({ id: index + 1, user: { login: "keeper" }, commit_id: head, state: "APPROVED" }));
  const result = await loadGitHubContribution({ repository: "owner/shades", number: 17, token: "test", fetch: api({
    "/repos/owner/shades/pulls/17": pr,
    "/repos/owner/shades/pulls/17/reviews?per_page=100&page=1": reviews,
    "/repos/owner/shades/pulls/17/reviews?per_page=100&page=2": [{ id: 101, user: { login: "keeper" }, commit_id: head, state: "DISMISSED" }],
    "/repos/owner/shades/collaborators/keeper/permission": { permission: "write" },
  }) });
  expect(result.approvals.at(-1)?.state).toBe("DISMISSED");
  expect(result.approvals).toHaveLength(101);
});

test.each(["pr", "reviews", "permissions"])("unavailable %s API fails closed", async (kind) => {
  const routes = {
    "/repos/owner/shades/pulls/17": pr,
    "/repos/owner/shades/pulls/17/reviews?per_page=100&page=1": [{ id: 1, user: { login: "keeper" }, commit_id: head, state: "APPROVED" }],
    "/repos/owner/shades/collaborators/keeper/permission": { permission: "admin" },
  };
  const denied = kind === "pr" ? "/repos/owner/shades/pulls/17" : kind === "reviews" ? "/repos/owner/shades/pulls/17/reviews?per_page=100&page=1" : "/repos/owner/shades/collaborators/keeper/permission";
  await expect(loadGitHubContribution({ repository: "owner/shades", number: 17, token: "test", fetch: api(routes, denied) })).rejects.toThrow(/refusing approval/);
});

test("closed PRs cannot authorize a build", async () => {
  await expect(loadGitHubContribution({ repository: "owner/shades", number: 17, token: "test", fetch: api({
    "/repos/owner/shades/pulls/17": { ...pr, state: "closed" },
  }) })).rejects.toThrow(/closed PR/);
});

test("bot comments do not block a human maintainer's current-head approval", async () => {
  const result = await loadGitHubContribution({ repository: "owner/shades", number: 17, token: "test", fetch: api({
    "/repos/owner/shades/pulls/17": pr,
    "/repos/owner/shades/pulls/17/reviews?per_page=100&page=1": [
      { id: 1, user: { login: "checks[bot]" }, commit_id: head, state: "COMMENTED" },
      { id: 2, user: { login: "keeper" }, commit_id: head, state: "APPROVED" },
    ],
    "/repos/owner/shades/collaborators/keeper/permission": { permission: "write" },
  }) });
  expect(result.approvals).toEqual([{ login: "keeper", commit: head, state: "APPROVED", permission: "write" }]);
});
