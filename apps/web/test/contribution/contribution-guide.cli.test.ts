import { expect, test } from "bun:test"
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const root = fileURLToPath(new URL("../../../../", import.meta.url))
const guide = await readFile(path.join(root, "CONTRIBUTING.md"), "utf8")
const cli = path.join(root, "packages/cli/dist/bin.js")

function examples(language: string) {
  return [
    ...guide.matchAll(
      new RegExp("```" + language + "\\n([\\s\\S]*?)\\n```", "g")
    ),
  ].map((match) => match[1]!)
}

function run(cwd: string, args: string[]) {
  const result = Bun.spawnSync([process.execPath, cli, ...args], { cwd })
  return {
    status: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  }
}

function documentedPack(withArtwork: boolean) {
  const command = examples("bash")
    .flatMap((block) => block.split("\n"))
    .find(
      (line) =>
        line.includes("bin.js pack ") &&
        line.includes("--artwork-license") === withArtwork
    )
  if (!command)
    throw new Error("The guide needs a runnable pack example for this bundle.")
  return command
    .slice(command.indexOf(" pack ") + 1)
    .match(/"[^"]*"|\S+/g)!
    .map((token) => token.replace(/^"|"$/g, ""))
}

test("the guide's manual JSON creates a complete, strictly valid Shade", async () => {
  const scratch = await mkdtemp(
    path.join(os.tmpdir(), "contribution-guide-manual-")
  )
  try {
    const json = examples("json").map((example) => JSON.parse(example))
    const theme = json.find((example) => example.version === 1)
    const manifest = json.find((example) => example.schemaVersion === 1)
    expect(theme).toBeDefined()
    expect(manifest).toBeDefined()
    const bundle = path.join(scratch, "shades", manifest.id)
    await mkdir(bundle, { recursive: true })
    await writeFile(path.join(bundle, "theme.json"), JSON.stringify(theme))
    await writeFile(path.join(bundle, "shade.json"), JSON.stringify(manifest))
    const validation = run(scratch, ["validate", bundle, "--strict", "--json"])
    expect(validation.stderr).toBe("")
    expect(validation.status).toBe(0)
    expect(JSON.parse(validation.stdout)).toMatchObject({
      valid: true,
      errorCount: 0,
      warningCount: 0,
    })
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
})

test("the guide's pack commands accept an export and preserve explicit artwork rights", async () => {
  const scratch = await mkdtemp(
    path.join(os.tmpdir(), "contribution-guide-pack-")
  )
  try {
    const theme = examples("json")
      .map((example) => JSON.parse(example))
      .find((example) => example.version === 1)
    expect(theme).toBeDefined()
    const source = path.join(scratch, "theme-export")
    await mkdir(source)
    await writeFile(path.join(source, "my-shade.json"), JSON.stringify(theme))
    const palette = run(scratch, [...documentedPack(false), "--json"])
    expect(palette.stderr).toBe("")
    expect(palette.status).toBe(0)
    expect(JSON.parse(palette.stdout)).toMatchObject({
      backgroundFile: null,
      validation: { valid: true },
    })

    await rm(path.join(scratch, "shades"), { recursive: true })
    // Generated PNG fixture; never borrow a seed's unconfirmed artwork rights.
    const png = await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#101418" },
    })
      .png()
      .toBuffer()
    await writeFile(path.join(source, "my-shade.png"), png)
    const artwork = run(scratch, [...documentedPack(true), "--json"])
    expect(artwork.stderr).toBe("")
    expect(artwork.status).toBe(0)
    const result = JSON.parse(artwork.stdout)
    expect(result).toMatchObject({
      backgroundFile: "background.png",
      validation: { valid: true },
    })
    expect(
      await readFile(path.join(scratch, "shades/my-shade/background.png"))
    ).toEqual(png)
    const manifest = JSON.parse(
      await readFile(path.join(scratch, "shades/my-shade/shade.json"), "utf8")
    )
    expect(manifest.artwork).toMatchObject({
      file: "background.png",
      license: "CC0-1.0",
      source: "Original artwork by your-github-login",
    })
    const validation = run(scratch, ["validate", "shades/my-shade", "--json"])
    expect(validation.status).toBe(0)
    expect(JSON.parse(validation.stdout)).toMatchObject({
      valid: true,
      errorCount: 0,
    })
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
})
