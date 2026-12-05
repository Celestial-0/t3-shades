import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import type { MarketplaceCatalog } from "../../lib/core/catalog/catalog-types"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ""

async function readPage(route: "install" | "about") {
  const html = await readFile(
    new URL(`../../out/${route}/index.html`, import.meta.url),
    "utf8"
  )
  const ids: string[] = []
  const links: string[] = []
  const sectionLinks: string[] = []
  const navigation: { href: string; current: string | null }[] = []
  const codeBlocks: { text: string; focusable: boolean }[] = []
  let title = ""
  let mainText = ""
  let mainCount = 0
  let h1Count = 0
  let activeCode: (typeof codeBlocks)[number]
  const rewriter = new HTMLRewriter()
    .on("[id]", {
      element(element) {
        ids.push(element.getAttribute("id")!)
      },
    })
    .on("title", {
      text(chunk) {
        title += chunk.text
      },
    })
    .on("main", {
      element() {
        mainCount++
      },
      text(chunk) {
        mainText += chunk.text
      },
    })
    .on("h1", {
      element() {
        h1Count++
      },
    })
    .on("a[href]", {
      element(element) {
        links.push(element.getAttribute("href")!)
      },
    })
    .on('main a[href^="#"]', {
      element(element) {
        sectionLinks.push(element.getAttribute("href")!)
      },
    })
    .on('nav[aria-label="Main navigation"] a', {
      element(element) {
        navigation.push({
          href: element.getAttribute("href")!,
          current: element.getAttribute("aria-current"),
        })
      },
    })
    .on("pre", {
      element(element) {
        activeCode = {
          text: "",
          focusable: element.getAttribute("tabindex") === "0",
        }
        codeBlocks.push(activeCode)
      },
      text(chunk) {
        activeCode.text += chunk.text
      },
    })
  rewriter.transform(html)
  return {
    ids,
    links,
    sectionLinks,
    navigation,
    codeBlocks,
    title,
    mainText,
    mainCount,
    h1Count,
  }
}

for (const route of ["install", "about"] as const) {
  test(`${route} exports accessible landmarks, section links and current navigation`, async () => {
    const page = await readPage(route)
    expect(page.mainCount).toBe(1)
    expect(page.h1Count).toBe(1)
    expect(new Set(page.ids).size).toBe(page.ids.length)
    expect(page.ids).toContain("main-content")
    expect(page.sectionLinks.length).toBeGreaterThan(2)
    for (const href of page.sectionLinks) {
      expect(page.ids).toContain(href.slice(1))
    }
    for (const href of ["/", "/install/", "/contribute/", "/about/"]) {
      expect(page.navigation.map((link) => link.href)).toContain(
        basePath + href
      )
    }
    expect(page.navigation.filter((link) => link.current === "page")).toEqual([
      { href: `${basePath}/${route}/`, current: "page" },
    ])
    expect(page.title).toContain("T3 Shades")
    expect(page.title).not.toMatch(/[\u2013\u2014]/)
    expect(page.mainText).not.toMatch(/\u2014/)
    for (const href of page.links) {
      if (!href.startsWith("/") || href.startsWith("//")) continue
      const pathname = new URL(href, "https://marketplace.invalid").pathname
      expect(pathname.startsWith(`${basePath}/`)).toBe(true)
      const relative = pathname.slice(basePath.length + 1)
      await expect(
        readFile(
          new URL(
            `../../out/${relative}${pathname.endsWith("/") ? "index.html" : ""}`,
            import.meta.url
          )
        )
      ).resolves.toBeDefined()
    }
  })
}

test("install help keeps commands selectable and installation separate from application", async () => {
  const page = await readPage("install")
  expect(page.codeBlocks.length).toBeGreaterThan(2)
  expect(page.codeBlocks.every((block) => block.focusable)).toBe(true)
  const commands = page.codeBlocks.map((block) => block.text).join("\n")
  expect(commands).toMatch(/bunx t3-shades@latest install [a-z0-9-]+ --dry-run/)
  expect(commands).toContain("--local")
  expect(commands).toContain("uninstall")
  expect(commands).not.toContain("--force")
  expect(page.mainText).toContain("~/.t3/userdata/themes")
  expect(page.mainText).toMatch(/appl(?:y|ied|ying)/i)
  expect(page.mainText).toMatch(/separat/i)
  expect(page.mainText).toMatch(/wallpaper/i)
})

test("about credits include the portfolio and every catalog Shade", async () => {
  const [page, catalogText] = await Promise.all([
    readPage("about"),
    readFile(
      new URL("../../public/marketplace/catalog.json", import.meta.url),
      "utf8"
    ),
  ])
  const catalog = JSON.parse(catalogText) as MarketplaceCatalog
  expect(page.mainText).toContain("Yash Kumar Singh")
  expect(page.links).toContain("https://celestial-0.github.io/")
  expect(page.mainText).toMatch(/not affiliated/i)
  expect(page.mainText).toMatch(/artwork/i)
  for (const shade of catalog.shades) {
    expect(page.links).toContain(`${basePath}/shades/${shade.id}/`)
    expect(page.links).toContain(`https://github.com/${shade.author.github}`)
    expect(page.mainText).toContain(shade.name)
    expect(page.mainText).toContain(shade.license)
    if (shade.artwork?.source) {
      expect(page.mainText).toContain(shade.artwork.source)
    }
    if (shade.artwork?.license) {
      expect(page.mainText).toContain(shade.artwork.license)
    }
  }
})
