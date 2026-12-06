import { appendFileSync, readFileSync } from "node:fs";
import { mergeSubmission, prepareSubmission, type PreparedSubmission, type SourceRevision } from "./approval-controller";

const maxEvidenceBytes = 8192;

function sourceRevision(event: any): SourceRevision {
  const run = event?.workflow_run;
  if (run?.event !== "pull_request" || run.status !== "completed" || run.conclusion !== "success") {
    throw new Error("Only a successful completed pull_request validation can prepare approval.");
  }
  return { runId: run.id, attempt: run.run_attempt, workflowId: run.workflow_id, head: run.head_sha,
    headRepository: { id: run.head_repository?.id, fullName: run.head_repository?.full_name } };
}

function encodeEvidence(prepared: PreparedSubmission) {
  const data = JSON.stringify(prepared);
  if (Buffer.byteLength(data) > maxEvidenceBytes) throw new Error("Prepared evidence exceeds its bound.");
  return Buffer.from(data).toString("base64url");
}

function decodeEvidence(evidence: string): PreparedSubmission {
  if (!/^[A-Za-z0-9_-]+$/.test(evidence) || evidence.length > 4 * Math.ceil(maxEvidenceBytes / 3)) {
    throw new Error("Missing, invalid or oversized prepared evidence.");
  }
  const data = Buffer.from(evidence, "base64url");
  if (data.length > maxEvidenceBytes || data.toString("base64url") !== evidence) throw new Error("Invalid prepared evidence encoding.");
  return JSON.parse(data.toString("utf8"));
}

function escapeHtml(value: string | number) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

function reviewSummary(prepared: PreparedSubmission) {
  // Deliberately omit free-form PR titles, body text, labels and upstream artifacts.
  const lines = [
    `PR: https://github.com/${prepared.repository}/pull/${prepared.number}`,
    `Shade: ${prepared.shadeId}`, `Operation: ${prepared.operation}`, `Author: ${prepared.author}`,
    `Head: ${prepared.head}`, `Base: ${prepared.base}`,
    `Source validation: ${prepared.source.runId}, attempt ${prepared.source.attempt}`,
    `Source workflow ID: ${prepared.source.workflowId}`,
    `Head repository: ${prepared.source.headRepository.fullName} (${prepared.source.headRepository.id})`,
    `Environment: ${prepared.approval.environmentName} (${prepared.approval.environmentId})`,
    `Required reviewer: ${prepared.approval.reviewerLogin} (${prepared.approval.reviewerId})`,
    ...prepared.files.map((file) => `Changed file: ${file}`),
    "Review appearance and artwork redistribution evidence before selecting Approve and deploy.",
  ];
  const summary = `<h2>Review Shade submission</h2>\n<pre>${lines.map(escapeHtml).join("\n")}</pre>\n`;
  if (Buffer.byteLength(summary) > maxEvidenceBytes) throw new Error("Review summary exceeds its bound.");
  return summary;
}

/** The command adapter accepts injected HTTP and real Git/filesystem boundaries for local behavior tests. */
export async function runApprovalController(input: {
  mode: string;
  environment: NodeJS.ProcessEnv;
  directory: string;
  fetch?: typeof fetch;
}): Promise<void> {
  const env = input.environment;
  const repository = env.GITHUB_REPOSITORY ?? "";
  if (env.GITHUB_EVENT_NAME !== "workflow_run" || env.GITHUB_REF !== "refs/heads/main" ||
      env.GITHUB_WORKFLOW_REF !== `${repository}/.github/workflows/approve-submission.yml@refs/heads/main`) {
    throw new Error("Controller must execute the trusted main workflow_run definition.");
  }
  if (!env.GITHUB_OUTPUT) throw new Error("GITHUB_OUTPUT is required.");
  const options = { repository, token: env.GH_TOKEN ?? "", directory: input.directory, fetch: input.fetch,
    controllerRunId: Number(env.GITHUB_RUN_ID), controllerAttempt: Number(env.GITHUB_RUN_ATTEMPT) };
  if (input.mode === "prepare") {
    if (!env.GITHUB_EVENT_PATH || !env.GITHUB_STEP_SUMMARY) throw new Error("Event and review summary paths are required.");
    const prepared = await prepareSubmission({ ...options, source: sourceRevision(JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"))) }, { skipIneligible: true });
    if (!prepared) {
      appendFileSync(env.GITHUB_STEP_SUMMARY, "## Shade approval: not applicable\n\nThis PR is maintenance or requires manual maintenance. No protected Shade approval, merge or publication was requested.\n");
      appendFileSync(env.GITHUB_OUTPUT, "eligible=false\n");
      return;
    }
    const evidence = encodeEvidence(prepared);
    const summary = reviewSummary(prepared);
    appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
    // Fixed keys, validated hexadecimal SHAs and base64url; no dynamic delimiters or contributor text.
    appendFileSync(env.GITHUB_OUTPUT, `eligible=true\nbase=${prepared.base}\nevidence=${evidence}\n`);
  } else if (input.mode === "merge") {
    const { mergeSha } = await mergeSubmission({ ...options, prepared: decodeEvidence(env.PREPARED_SUBMISSION ?? "") });
    appendFileSync(env.GITHUB_OUTPUT, `merge_sha=${mergeSha}\n`);
  } else {
    throw new Error("Expected prepare or merge command.");
  }
}

if (import.meta.main) {
  try {
    await runApprovalController({ mode: process.argv[2] ?? "", environment: process.env, directory: process.cwd() });
  } catch (error) {
    // Child Git failures can include credential-bearing process configuration; keep CI errors bounded.
    console.error(error instanceof Error && !error.message.startsWith("Command failed:") ? error.message.slice(0, 500) : "Approval controller failed closed.");
    process.exitCode = 1;
  }
}
