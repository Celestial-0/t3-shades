import { expect, test } from "bun:test";
import path from "node:path";

async function controller(): Promise<any> {
  return Bun.YAML.parse(await Bun.file(path.join(import.meta.dir, "../../.github/workflows/approve-submission.yml")).text());
}

test("only successful PR validation enters a trusted controller with one environment gate", async () => {
  const config = await controller();
  expect(config.on).toEqual({ workflow_run: { workflows: ["Validate Shades & Packages"], types: ["completed"] } });
  expect(config.permissions).toEqual({ contents: "read", actions: "read", "pull-requests": "read" });
  expect(config.concurrency.group).toContain("github.event.workflow_run.id");
  expect(config.concurrency["cancel-in-progress"]).toBe(false);
  const prepare = config.jobs.prepare;
  expect(prepare.if).toContain("github.event.workflow_run.conclusion == 'success'");
  expect(prepare.if).toContain("github.event.workflow_run.event == 'pull_request'");
  expect(prepare.if).toContain("github.run_attempt == 1");
  expect(prepare.steps.find((step: any) => step.uses?.startsWith("actions/checkout"))?.with).toEqual({
    ref: "${{ github.workflow_sha }}", "fetch-depth": 0, "persist-credentials": false,
  });
  expect(prepare.outputs.evidence).toBe("${{ steps.prepare.outputs.evidence }}");
  expect(prepare.outputs.base).toBe("${{ steps.prepare.outputs.base }}");
  const merge = config.jobs.merge;
  expect(merge.needs).toEqual(["prepare"]);
  expect(merge.environment).toBe("shade-approval");
  expect(merge.permissions).toEqual({ contents: "write", actions: "read", "pull-requests": "read", statuses: "write" });
  expect(merge.steps.find((step: any) => step.uses?.startsWith("actions/checkout"))?.with).toEqual({
    ref: "${{ needs.prepare.outputs.base }}", "fetch-depth": 0, "persist-credentials": false,
  });
  expect(merge.steps.find((step: any) => step.id === "merge").env.PREPARED_SUBMISSION).toBe("${{ needs.prepare.outputs.evidence }}");
  expect(merge.outputs.merge_sha).toBe("${{ steps.merge.outputs.merge_sha }}");
  expect(Object.values(config.jobs).filter((job: any) => job.environment).length).toBe(1);
  for (const job of [prepare, merge]) {
    expect(job["runs-on"]).toBe("ubuntu-latest");
    expect(job.steps.some((step: any) => /cache|artifact/.test(step.uses ?? ""))).toBe(false);
    expect(job.steps.map((step: any) => step.run ?? "").join("\n")).not.toMatch(/bun install|bunx|bun x|curl|eval|source /);
    expect(job.steps.find((step: any) => step.run?.includes("approval-controller-command.ts"))).toBeDefined();
  }
});

test("publication explicitly receives the returned merge revision and current controller run", async () => {
  const config = await controller();
  expect(config.jobs.publish).toEqual({
    needs: ["merge"], uses: "./.github/workflows/publish-registry.yml",
    with: { source_sha: "${{ needs.merge.outputs.merge_sha }}", approval_run_id: "${{ github.run_id }}" },
    permissions: { contents: "read", actions: "read", pages: "write", "id-token": "write" },
  });
});
