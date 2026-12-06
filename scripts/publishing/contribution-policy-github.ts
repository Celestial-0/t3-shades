import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { checkContribution, type ContributionRequest, type MaintainerApproval } from "./contribution-policy";

interface PullRequestMetadata {
  state: string;
  base: { sha: string };
  head: { sha: string };
  user: { login: string };
  labels: { name: string }[];
}

interface ReviewMetadata {
  id: number;
  user: { login: string };
  commit_id: string;
  state: string;
}

interface GitHubRequest {
  repository: string;
  number: number;
  token: string;
  fetch?: typeof fetch;
}

export type GitHubContribution = Omit<ContributionRequest, "repository">;

/** Only this trusted adapter supplies labels, review states and collaborator permissions to CI. */
export async function loadGitHubContribution(input: GitHubRequest): Promise<GitHubContribution> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(input.repository) || !Number.isSafeInteger(input.number) || input.number < 1) {
    throw new Error("A valid repository and PR number are required.");
  }
  if (!input.token) throw new Error("A read-only GitHub token is required.");
  const request = input.fetch ?? fetch;
  async function get<T>(endpoint: string): Promise<T> {
    const response = await request(`https://api.github.com/repos/${input.repository}${endpoint}`, {
      headers: { Authorization: `Bearer ${input.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`GitHub policy metadata unavailable (${response.status}); refusing approval.`);
    return response.json() as Promise<T>;
  }
  const pr = await get<PullRequestMetadata>(`/pulls/${input.number}`);
  if (pr.state !== "open" || !/^[a-f0-9]{40}$/.test(pr.base?.sha) || !/^[a-f0-9]{40}$/.test(pr.head?.sha) ||
      typeof pr.user?.login !== "string" || !Array.isArray(pr.labels) || pr.labels.some((label) => typeof label?.name !== "string")) {
    throw new Error("Invalid or closed PR metadata; refusing approval.");
  }
  const labels: string[] = pr.labels.map((label: { name: string }) => label.name).sort();
  const approvals: MaintainerApproval[] = [];
  if (labels.some((label) => ["override-scope", "override-ownership"].includes(label))) {
    const reviews: ReviewMetadata[] = [];
    for (let page = 1; ; page++) {
      if (page > 50) throw new Error("Review pagination limit exceeded; refusing approval.");
      const batch = await get<ReviewMetadata[]>(`/pulls/${input.number}/reviews?per_page=100&page=${page}`);
      if (!Array.isArray(batch)) throw new Error("Invalid review metadata; refusing approval.");
      reviews.push(...batch);
      if (batch.length < 100) break;
    }
    const permissions = new Map<string, string>();
    for (const review of reviews.sort((a, b) => a.id - b.id)) {
      // Comments never grant or revoke approval, including reviews posted by automation accounts.
      if (review.state === "COMMENTED" || review.state === "PENDING") continue;
      if (!Number.isSafeInteger(review.id) || typeof review.state !== "string" || !/^[a-f0-9]{40}$/.test(review.commit_id) ||
          typeof review.user?.login !== "string" || !/^[a-z\d-]+$/i.test(review.user.login)) {
        throw new Error("Invalid review metadata; refusing approval.");
      }
      const login = review.user.login.toLowerCase();
      if (!permissions.has(login)) {
        const result = await get<{ permission: string }>(`/collaborators/${encodeURIComponent(login)}/permission`);
        if (typeof result.permission !== "string") throw new Error("Invalid collaborator permission; refusing approval.");
        permissions.set(login, result.permission);
      }
      approvals.push({ login, commit: review.commit_id, state: review.state, permission: permissions.get(login)! });
    }
  }
  return { base: pr.base.sha, head: pr.head.sha, author: pr.user.login, labels, approvals };
}

export async function verifyGitHubContribution(input: GitHubRequest & { directory: string }) {
  const { number, token, directory } = input;
  const before = await loadGitHubContribution(input);
  const trustedHead = execFileSync("git", ["-C", directory, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (trustedHead !== before.base) throw new Error("Trusted checkout is behind the current PR base; merge latest base and rerun policy.");
  // Fetch objects, never checkout contributor content or run its code. Credentials live only in this child environment.
  execFileSync("git", ["-C", directory, "fetch", "--no-tags", "--no-recurse-submodules", "origin", `refs/pull/${number}/head`], {
    stdio: "pipe",
    env: { ...process.env, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader", GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}` },
  });
  const fetchedHead = execFileSync("git", ["-C", directory, "rev-parse", "FETCH_HEAD"], { encoding: "utf8" }).trim();
  if (fetchedHead !== before.head) throw new Error("PR head changed during fetch; rerun policy.");
  const result = checkContribution({ repository: directory, ...before });
  if (!result.allowed) throw new Error(result.errors.join("\n"));
  const after = await loadGitHubContribution(input);
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("PR metadata changed during policy inspection; rerun policy.");
  return { head: before.head, ...result };
}

if (import.meta.main) {
  try {
    const result = await verifyGitHubContribution({
      repository: process.env.GITHUB_REPOSITORY ?? "", number: Number(process.env.PR_NUMBER),
      token: process.env.GH_TOKEN ?? "", directory: process.cwd(),
    });
    if (!process.env.GITHUB_OUTPUT) throw new Error("GITHUB_OUTPUT is required in CI.");
    appendFileSync(process.env.GITHUB_OUTPUT, `head=${result.head}\ncategory=${result.category}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## PR category: ${result.category}\n\n${result.category === "maintenance"
        ? "No Shade bundles changed. Run code checks; Shade validation and submission approval do not apply."
        : "Shade bundles changed. Run bundle validation and ownership checks; mixed or exceptional submissions require manual maintenance."}\n`);
    }
    console.log(`Trusted contribution policy passed for ${result.head}: ${result.category}.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Contribution policy failed closed.");
    process.exitCode = 1;
  }
}
