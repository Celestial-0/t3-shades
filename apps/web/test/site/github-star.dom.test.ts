import { expect, test } from "bun:test"

// Keep NumberFlow's custom element and browser globals separate from gallery tests.
test("GitHub star counts stay unavailable after invalid data and network failure", async () => {
  const result = Bun.spawn({
    cmd: [process.execPath, "test", "./test/site/github-star.dom-cases.tsx"],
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
