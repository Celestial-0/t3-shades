import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ""

test("exported routes have one site shell and the correct current navigation link", async () => {
  for (const [file, current] of [
    ["index.html", "/"],
    ["install/index.html", "/install/"],
    ["agents/index.html", "/agents/"],
    ["contribute/index.html", "/contribute/"],
    ["about/index.html", "/about/"],
    ["shades/tsaritsa/index.html", undefined],
    ["404.html", undefined],
  ] as const) {
    const html = await readFile(
      new URL(`../../out/${file}`, import.meta.url),
      "utf8"
    )
    let mainCount = 0
    let navCount = 0
    const currentLinks: string[] = []
    const navLinks: string[] = []
    const navLabels: string[] = []
    const rewriter = new HTMLRewriter()
      .on("main#main-content", {
        element() {
          mainCount++
        },
      })
      .on('nav[aria-label="Main navigation"]', {
        element() {
          navCount++
        },
      })
      .on('nav[aria-label="Main navigation"] a[href]', {
        element(element) {
          navLinks.push(element.getAttribute("href")!)
          navLabels.push("")
        },
        text(chunk) {
          navLabels[navLabels.length - 1] += chunk.text
        },
      })
      .on('header a[aria-current="page"]', {
        element(element) {
          currentLinks.push(element.getAttribute("href")!)
        },
      })
    rewriter.transform(html)

    expect(mainCount).toBe(1)
    expect(navCount).toBe(1)
    expect(navLinks).toEqual([
      `${basePath}/install/`,
      `${basePath}/agents/`,
      `${basePath}/contribute/`,
      `${basePath}/about/`,
    ])
    expect(navLabels.map((label) => label.trim())).toEqual([
      "Install",
      "Agents",
      "Contribute",
      "About",
    ])
    expect(currentLinks).toEqual(current ? [`${basePath}${current}`] : [])
  }
})
