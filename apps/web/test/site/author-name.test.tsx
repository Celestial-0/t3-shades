import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { renderToStaticMarkup } from "react-dom/server"
import { AuthorName } from "../../components/core/site/author-name"
import { highlightAuthors } from "../../lib/core/catalog/highlight-authors"
import type { MarketplaceCatalog } from "../../lib/core/catalog/catalog-types"

test("highlighted credits preserve names, escape markup and include both appearances", async () => {
  const catalog = JSON.parse(
    await readFile(
      new URL("../../public/marketplace/catalog.json", import.meta.url),
      "utf8"
    )
  ) as MarketplaceCatalog
  const author = {
    github: "example-author",
    name: 'Example <script>alert("credit")</script>\n& Co',
  }
  const source = { ...catalog.shades[0], author }
  const [shade] = await highlightAuthors([source])
  const html = renderToStaticMarkup(
    <a href={`https://github.com/${author.github}`}>
      <AuthorName author={author} highlight={shade.authorHighlight} />
      {" · "}
      <AuthorName
        author={author}
        highlight={shade.authorHighlight}
        format="github"
      />
    </a>
  )
  let text = ""
  let scriptCount = 0
  const colors: string[] = []
  new HTMLRewriter()
    .on("a", {
      element(element) {
        expect(element.getAttribute("href")).toBe(
          "https://github.com/example-author"
        )
      },
      text(chunk) {
        text += chunk.text
      },
    })
    .on("script", {
      element() {
        scriptCount++
      },
    })
    .on("[style]", {
      element(element) {
        colors.push(element.getAttribute("style")!)
      },
    })
    .transform(html)

  expect(
    shade.authorHighlight.name?.map((token) => token.content).join("")
  ).toBe(author.name)
  // HTMLRewriter's text chunks retain encoded entities from the source HTML.
  expect(text).toBe(`${Bun.escapeHTML(author.name)} · @${author.github}`)
  expect(scriptCount).toBe(0)
  expect(colors.length).toBeGreaterThan(1)
  expect(colors.every((style) => style.includes("--shiki-light:"))).toBe(true)
  expect(colors.every((style) => style.includes("--shiki-dark:"))).toBe(true)
  expect(shade.author).toEqual(author)
  expect(source).not.toHaveProperty("authorHighlight")
})

test("credits retain plain text when build-generated display tokens are absent", () => {
  expect(
    renderToStaticMarkup(<AuthorName author={{ github: "example-author" }} />)
  ).toBe("<span>@example-author</span>")
  expect(
    renderToStaticMarkup(
      <AuthorName author={{ github: "example-author", name: "Example" }} />
    )
  ).toBe("<span>Example</span>")
})
