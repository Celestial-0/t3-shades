import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ""

// HTMLRewriter preserves entities in text chunks; compare the text readers see.
function decodeExportedText(text: string) {
  const entities: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#x27;": "'",
    "&#39;": "'",
  }
  return text.replace(
    /&(?:amp|lt|gt|quot|#x27|#39);/g,
    (entity) => entities[entity]!
  )
}

test("the exported homepage offers CLI installation and links both agent workflows", async () => {
  const html = await readFile(
    new URL("../../out/index.html", import.meta.url),
    "utf8"
  )
  let installAction = ""
  let installButtons = 0
  let agentShortcut = false
  let destination = false
  let commandBlocks = 0
  let checkoutDetails = 0
  const links: string[] = []
  const rewriter = new HTMLRewriter()
    .on(`main > header a[href="${basePath}/agents/"]`, {
      element() {
        agentShortcut = true
      },
    })
    .on('main > header button[aria-label="Copy CLI install command"]', {
      element() {
        installButtons++
      },
      text(chunk) {
        installAction += chunk.text
      },
    })
    .on("section#create-a-shade", {
      element() {
        destination = true
      },
    })
    .on("section#create-a-shade a[href]", {
      element(element) {
        links.push(element.getAttribute("href")!)
      },
    })
    .on("section#create-a-shade pre", {
      element() {
        commandBlocks++
      },
    })
    .on("section#create-a-shade details", {
      element() {
        checkoutDetails++
      },
    })
  rewriter.transform(html)
  expect(installButtons).toBe(1)
  expect(installAction).toContain("bun add -g t3-shades@latest")
  expect(agentShortcut).toBe(false)
  expect(html).not.toContain("Explore agent skills")
  expect(destination).toBe(true)
  expect(html).not.toContain("Create from an image")
  expect(html).not.toContain("create-t3-shade / agent skill")
  expect(links).toContain(`${basePath}/agents/#create-a-shade`)
  expect(links).toContain(`${basePath}/agents/#contribute-a-shade`)
  expect(commandBlocks).toBe(0)
  expect(checkoutDetails).toBe(0)
})

test.each([
  {
    id: "create-a-shade",
    skill: "create-t3-shade",
    prompt: "$create-t3-shade /path/to/wallpaper.png",
  },
  {
    id: "contribute-a-shade",
    skill: "contribute-t3-shade",
    prompt: '$contribute-t3-shade "My Shade"',
  },
])(
  "the exported agents page provides usable $skill commands",
  async ({ id, skill, prompt }) => {
    const html = await readFile(
      new URL("../../out/agents/index.html", import.meta.url),
      "utf8"
    )
    const selector = `#${id}`
    const install = `bunx t3-shades@latest skill install ${skill}`
    const checkout = `bun packages/cli/dist/bin.js skill install ${skill}`
    const commands: string[] = []
    const checkoutCommands: string[] = []
    const copyLabels: string[] = []
    const destinations: string[] = []
    let checkoutDetails = 0
    let expandedDetails = 0
    const rewriter = new HTMLRewriter()
      .on(selector, {
        element(element) {
          destinations.push(element.tagName)
        },
      })
      .on(`${selector} pre code`, {
        element() {
          commands.push("")
        },
        text(chunk) {
          commands[commands.length - 1] += chunk.text
        },
      })
      .on(`${selector} button[aria-label]`, {
        element(element) {
          copyLabels.push(element.getAttribute("aria-label")!)
        },
      })
      .on(`${selector} details`, {
        element(element) {
          checkoutDetails++
          if (element.hasAttribute("open")) expandedDetails++
        },
      })
      .on(`${selector} details pre code`, {
        element() {
          checkoutCommands.push("")
        },
        text(chunk) {
          checkoutCommands[checkoutCommands.length - 1] += chunk.text
        },
      })
    rewriter.transform(html)
    const visibleCommands = commands.map(decodeExportedText)

    expect(destinations).toHaveLength(1)
    expect(["article", "section"]).toContain(destinations[0]!)
    expect(visibleCommands).toHaveLength(3)
    expect(visibleCommands).toContain(install)
    expect(visibleCommands).toContain(prompt)
    expect(visibleCommands).toContain(checkout)
    expect(copyLabels).toHaveLength(3)
    for (const label of copyLabels) expect(label).toMatch(/copy/i)
    expect(checkoutDetails).toBe(1)
    expect(expandedDetails).toBe(0)
    expect(checkoutCommands.map(decodeExportedText)).toEqual([checkout])
  }
)

test("the exported agents page links setup and contribution guidance without promising publication", async () => {
  const html = await readFile(
    new URL("../../out/agents/index.html", import.meta.url),
    "utf8"
  )
  const links: string[] = []
  let mainText = ""
  const rewriter = new HTMLRewriter()
    .on("main a[href]", {
      element(element) {
        links.push(element.getAttribute("href")!)
      },
    })
    .on("main", {
      text(chunk) {
        mainText += chunk.text
      },
    })
  rewriter.transform(html)
  mainText = decodeExportedText(mainText)

  expect(links).toContain(`${basePath}/install/`)
  expect(links).toContain(`${basePath}/contribute/`)
  expect(mainText).toMatch(/review|approval/i)
  expect(mainText).not.toMatch(
    /guaranteed (?:publication|publishing)|instant publication|publishes directly to (?:the )?(?:public )?registry/i
  )
})

test("the exported contribution page includes the skill entry point and named commands", async () => {
  const html = await readFile(
    new URL("../../out/contribute/index.html", import.meta.url),
    "utf8"
  )
  let trigger = false
  const commands: string[] = []
  const rewriter = new HTMLRewriter()
    .on('header button[aria-label="Agent Contribution"]', {
      element() {
        trigger = true
      },
    })
    .on('article[aria-label="Publishing instructions"] pre code', {
      text(chunk) {
        commands.push(chunk.text)
      },
    })
  rewriter.transform(html)
  expect(trigger).toBe(true)
  expect(commands.join(" ")).toContain(
    "bun packages/cli/dist/bin.js skill install contribute-t3-shade"
  )
  expect(commands.join(" ")).toContain("$contribute-t3-shade")
})
