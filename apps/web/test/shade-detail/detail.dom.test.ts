import { expect, test } from "bun:test"

// Isolate browser globals from gallery tests, which own their HappyDOM window.
test("detail rights, safe agent requests and copy recovery", async () => {
  const result = Bun.spawn({
    cmd: [process.execPath, "test", "./test/shade-detail/detail.dom-cases.tsx"],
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
