import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import type { MarketplaceCatalog } from "../../lib/core/catalog/catalog-types"

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ""

async function readPage() {
  const html = await readFile(
    new URL("../../out/about/index.html", import.meta.url),
    "utf8"
  )
  const links: string[] = []
  let mainText = ""
  const rewriter = new HTMLRewriter()
    .on("main", {
      text(chunk) {
        mainText += chunk.text
      },
    })
    .on("a[href]", {
      element(element) {
        links.push(element.getAttribute("href")!)
      },
    })
  rewriter.transform(html)
  return { links, mainText }
}

test("about credits include every catalog Shade and its declared licenses", async () => {
  const [page, catalogText] = await Promise.all([
    readPage(),
    readFile(
      new URL("../../public/marketplace/catalog.json", import.meta.url),
      "utf8"
    ),
  ])
  const catalog = JSON.parse(catalogText) as MarketplaceCatalog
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
