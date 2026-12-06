import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { renderToStaticMarkup } from "react-dom/server"
import { AuthorName } from "../../components/core/site/author-name"
import { highlightAuthors } from "../../lib/core/catalog/highlight-authors"
import type { MarketplaceCatalog } from "../../lib/core/catalog/catalog-types"

test("highlighted credits preserve contributor text across lines and display formats", async () => {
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
  new HTMLRewriter()
    .on("a", {
      text(chunk) {
        text += chunk.text
      },
    })
    .transform(html)

  expect(
    shade.authorHighlight.name?.map((token) => token.content).join("")
  ).toBe(author.name)
  // HTMLRewriter's text chunks retain encoded entities from the source HTML.
  expect(text).toBe(`${Bun.escapeHTML(author.name)} · @${author.github}`)
})
