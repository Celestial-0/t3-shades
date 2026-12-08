import { expect, test } from "bun:test"

// Isolate browser globals from the gallery's Happy DOM window.
test("homepage skill commands copy and recover when clipboard access fails", async () => {
  const result = Bun.spawn({
    cmd: [process.execPath, "test", "./test/skill/skill.dom-cases.tsx"],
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
