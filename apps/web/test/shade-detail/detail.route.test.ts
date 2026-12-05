import { expect, test } from "bun:test"

// Keep server-rendering module initialization separate from gallery browser globals.
test("detail static generation, metadata and unknown-route recovery", async () => {
  const result = Bun.spawn({
    cmd: [
      process.execPath,
      "test",
      "./test/shade-detail/detail.route-cases.tsx",
    ],
    cwd: import.meta.dir + "/../..",
    stdout: "pipe",
    stderr: "pipe",
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(result.stdout).text(),
    new Response(result.stderr).text(),
    result.exited,
  ])
  if (exitCode) throw new Error(stdout + stderr)
  expect(exitCode).toBe(0)
}, 30_000)
