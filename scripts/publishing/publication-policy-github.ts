import { appendFile } from "node:fs/promises";
import { readApprovalIdentity, verifyControllerApproval } from "./approval-controller";

export interface PublicationRequest {
  repository: string;
  actor: string;
  triggeringActor: string;
  eventName: string;
  ref: string;
  sha: string;
  sourceSha: string;
  workflowRef: string;
  runId: number;
  runAttempt: number;
  approvalRunId?: number;
  token: string;
  fetch?: typeof fetch;
}

/** Check live authority and main's exact revision before each publication boundary. */
export async function verifyPublication(input: PublicationRequest): Promise<{ sha: string }> {
  if (!["workflow_dispatch", "workflow_run"].includes(input.eventName) || input.ref !== "refs/heads/main") {
    throw new Error("Publication requires a trusted controller or manual dispatch from main.");
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(input.repository) || !/^[a-f0-9]{40}$/.test(input.sha) ||
      !/^[a-f0-9]{40}$/.test(input.sourceSha) || !input.token ||
      !Number.isSafeInteger(input.runId) || input.runId <= 0 || !Number.isSafeInteger(input.runAttempt) || input.runAttempt <= 0 ||
      [input.actor, input.triggeringActor].some((login) => !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login))) {
    throw new Error("A repository, immutable source revision, token and both actor identities are required.");
  }
  const request = input.fetch ?? fetch;
  async function get<T>(endpoint: string): Promise<T> {
    const response = await request(`https://api.github.com/repos/${input.repository}${endpoint}`, {
      headers: { Authorization: `Bearer ${input.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`GitHub publication metadata unavailable (${response.status}); refusing publication.`);
    return response.json() as Promise<T>;
  }
  if (input.eventName === "workflow_run") {
    if (input.workflowRef !== `${input.repository}/.github/workflows/approve-submission.yml@refs/heads/main` ||
        input.approvalRunId !== input.runId || input.runAttempt !== 1) {
      throw new Error("Automatic publication requires this first-attempt trusted controller and its approval.");
    }
    const approval = await readApprovalIdentity(input);
    await verifyControllerApproval({ ...input, controllerRunId: input.runId, controllerAttempt: input.runAttempt, approval });
  } else {
    if (input.workflowRef !== `${input.repository}/.github/workflows/publish-registry.yml@refs/heads/main` || input.approvalRunId !== undefined) {
      throw new Error("Manual publication requires the trusted main workflow without reused approval.");
    }
    for (const login of new Set([input.actor.toLowerCase(), input.triggeringActor.toLowerCase()])) {
      if (login !== "celestial-0") throw new Error("Manual publication requires Celestial-0 as both dispatch and rerun actor.");
      const result = await get<{ role_name?: string }>(`/collaborators/${encodeURIComponent(login)}/permission`);
      // GitHub's legacy "permission" field maps maintain to write; only role_name distinguishes them.
      if (!result || !["maintain", "admin"].includes(result.role_name ?? "")) {
        throw new Error(`Publication requires maintain or admin repository access for ${login}.`);
      }
    }
  }
  const head = await get<{ object?: { type?: string; sha?: string } }>("/git/ref/heads/main");
  if (head?.object?.type !== "commit" || head.object.sha !== input.sourceSha) {
    throw new Error("main advanced or its revision could not be verified; refusing publication. Start a new run on current main.");
  }
  return { sha: input.sourceSha };
}

if (import.meta.main) {
  try {
    const result = await verifyPublication({
      repository: process.env.GITHUB_REPOSITORY ?? "", actor: process.env.GITHUB_ACTOR ?? "",
      triggeringActor: process.env.GITHUB_TRIGGERING_ACTOR ?? "", eventName: process.env.GITHUB_EVENT_NAME ?? "",
      ref: process.env.GITHUB_REF ?? "", sha: process.env.GITHUB_SHA ?? "",
      sourceSha: process.env.SOURCE_SHA ?? "", workflowRef: process.env.GITHUB_WORKFLOW_REF ?? "",
      runId: Number(process.env.GITHUB_RUN_ID), runAttempt: Number(process.env.GITHUB_RUN_ATTEMPT),
      ...(process.env.APPROVAL_RUN_ID ? { approvalRunId: Number(process.env.APPROVAL_RUN_ID) } : {}),
      token: process.env.GH_TOKEN ?? "",
    });
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `source=${result.sha}\n`);
    console.log(`Publication authorized for main at ${result.sha}.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Publication policy failed closed.");
    process.exitCode = 1;
  }
}
