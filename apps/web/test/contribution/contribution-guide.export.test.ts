import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"

test("the contributor route has one main landmark and reachable, named guide sections", async () => {
  const html = await readFile(
    new URL("../../out/contribute/index.html", import.meta.url),
    "utf8"
  )
  const ids = new Set<string>()
  const sectionLinks: string[] = []
  let mainCount = 0
  let h1Count = 0
  let sectionCount = 0
  let codeCount = 0
  let submissionControls = 0
  const rewriter = new HTMLRewriter()
    .on("[id]", {
      element: (element) => {
        ids.add(element.getAttribute("id")!)
      },
    })
    .on("main", {
      element: () => {
        mainCount++
      },
    })
    .on("h1", {
      element: () => {
        h1Count++
      },
    })
    .on('nav[aria-label="On this page"] a', {
      element: (element) => {
        sectionLinks.push(element.getAttribute("href")!)
      },
    })
    .on("h2[id]", {
      element: (element) => {
        sectionCount++
        expect(element.getAttribute("tabindex")).toBe("-1")
      },
    })
    .on("pre", {
      element: (element) => {
        codeCount++
        expect(element.getAttribute("tabindex")).toBe("0")
        expect(element.getAttribute("aria-label")?.length).toBeGreaterThan(0)
      },
    })
    .on('form, input[type="file"], button[type="submit"]', {
      element: () => {
        submissionControls++
      },
    })
  await rewriter.transform(new Response(html)).text()
  expect(mainCount).toBe(1)
  expect(h1Count).toBe(1)
  expect(sectionLinks.length).toBe(sectionCount)
  expect(sectionLinks.length).toBeGreaterThan(5)
  for (const link of sectionLinks) {
    expect(link.startsWith("#")).toBe(true)
    expect(ids.has(link.slice(1))).toBe(true)
  }
  expect(ids.has("main-content")).toBe(true)
  expect(codeCount).toBeGreaterThan(5)
  expect(submissionControls).toBe(0)
})
