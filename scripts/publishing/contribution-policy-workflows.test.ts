import { expect, test } from "bun:test";
import path from "node:path";

async function workflow(name: string): Promise<any> {
  return Bun.YAML.parse(await Bun.file(path.join(import.meta.dir, "..", "..", ".github", "workflows", name)).text());
}

test("trusted PR policy gates separate read-only contributor builds", async () => {
  const config = await workflow("validate-pr.yml");
  expect(config.on.pull_request).toBeDefined();
  expect(config.on.pull_request_target).toBeUndefined();
  expect(config.permissions).toEqual({ contents: "read", "pull-requests": "read" });
  const policy = config.jobs.policy;
  expect(policy.steps.some((step: any) => step.run?.includes("bun install"))).toBe(false);
  expect(policy.steps.find((step: any) => step.uses?.startsWith("actions/checkout"))?.with["persist-credentials"]).toBe(false);
  expect(policy.steps.find((step: any) => step.uses?.startsWith("actions/checkout"))?.with.ref).toBe("${{ github.event.pull_request.base.sha }}");
  expect(config.jobs.validate.needs).toContain("policy");
  expect(config.jobs.validate.if).toContain("always()");
  expect(config.jobs.validate.steps[0].if).toContain("needs.policy.result != 'success'");
  expect(config.jobs.validate.steps[0].run).toContain("exit 1");
  expect(config.jobs.validate.permissions).toEqual({ contents: "read" });
  expect(config.jobs.validate.steps.find((step: any) => step.uses?.startsWith("actions/checkout"))?.with.ref).toContain("needs.policy.outputs.head");
  expect(policy.outputs.category).toBe("${{ steps.policy.outputs.category }}");
  expect(config.jobs.validate.steps[0].if).toContain("needs.policy.outputs.category == ''");
  const shadeValidation = config.jobs.validate.steps.find((step: any) => step.run === "bun packages/cli/dist/bin.js validate --local");
  expect(shadeValidation.if).toBe("github.event_name == 'push' || needs.policy.outputs.category == 'shade' || needs.policy.outputs.category == 'mixed'");
});

test("shared publication builds the explicit merged source before saving one verified site artifact", async () => {
  const config = await workflow("publish-registry.yml");
  expect(config.permissions).toEqual({ contents: "read", actions: "read" });
  const authorize = config.jobs.authorize;
  expect(authorize.if).toContain("refs/heads/main");
  expect(authorize.steps.some((step: any) => step.run?.includes("bun install"))).toBe(false);
  expect(authorize.steps.find((step: any) => step.run?.includes("publication-policy-github"))).toBeDefined();
  const build = config.jobs["build-registry"];
  expect(build.needs).toContain("authorize");
  expect(build.permissions).toEqual({ contents: "read", pages: "read" });
  expect(build.steps.find((step: any) => step.uses?.startsWith("actions/checkout"))?.with).toEqual({
    ref: "${{ needs.authorize.outputs.source }}", "persist-credentials": false,
  });
  const checkIndex = build.steps.findIndex((step: any) => step.run === "bun run check");
  expect(checkIndex).toBeGreaterThan(-1);
  expect(build.steps[checkIndex].env.T3_SHADES_SOURCE_REVISION).toBe("${{ needs.authorize.outputs.source }}");
  expect(build.steps.findIndex((step: any) => step.uses?.startsWith("actions/upload-pages-artifact"))).toBeGreaterThan(checkIndex);
});

test("Pages follows successful main push validation and carries its immutable source and run identity to both gates", async () => {
  const config = await workflow("publish-registry.yml");
  expect(config.on.workflow_run).toEqual({
    workflows: ["Validate Shades & Packages"], types: ["completed"], branches: ["main"],
  });
  const authorize = config.jobs.authorize;
  expect(authorize.if).toContain("github.event.workflow_run.event == 'push'");
  expect(authorize.if).toContain("github.event.workflow_run.conclusion == 'success'");
  expect(authorize.if).toContain("inputs.approval_run_id");
  const gate = authorize.steps.find((step: any) => step.run?.includes("publication-policy-github"));
  expect(gate.env.SOURCE_SHA).toContain("github.event.workflow_run.head_sha");
  for (const job of [authorize, config.jobs["deploy-site"]]) {
    const step = job.steps.find((step: any) => step.run?.includes("publication-policy-github"));
    expect(step.env.VALIDATION_RUN_ID).toContain("github.event.workflow_run.id");
    expect(step.env.VALIDATION_RUN_ATTEMPT).toContain("github.event.workflow_run.run_attempt");
    expect(step.env.VALIDATION_RUN_ID).toContain("!inputs.approval_run_id");
  }
});

test("publication never pushes generated commits and deploys on a fresh guarded runner", async () => {
  const config = await workflow("publish-registry.yml");
  const deploy = config.jobs["deploy-site"];
  expect(deploy.needs).toContain("authorize");
  expect(deploy.needs).toContain("build-registry");
  expect(deploy.permissions).toEqual({ contents: "read", actions: "read", pages: "write", "id-token": "write" });
  const gate = deploy.steps.findIndex((step: any) => step.run?.includes("publication-policy-github"));
  expect(gate).toBeGreaterThan(-1);
  expect(deploy.steps[gate].env.SOURCE_SHA).toContain("needs.authorize.outputs.source");
  expect(deploy.steps.findIndex((step: any) => step.uses?.startsWith("actions/deploy-pages"))).toBeGreaterThan(gate);
  for (const job of [config.jobs.authorize, deploy]) {
    expect(job.if).toContain("refs/heads/main");
    const commands = job.steps.map((step: any) => step.run ?? "").join("\n");
    expect(commands).not.toMatch(/bun install|bun run (build|check|test)|bun x|bunx/);
  }
  const allCommands = Object.values(config.jobs).flatMap((job: any) => job.steps.map((step: any) => step.run ?? "")).join("\n");
  expect(allCommands).not.toMatch(/git push|git commit|git add/);
});
