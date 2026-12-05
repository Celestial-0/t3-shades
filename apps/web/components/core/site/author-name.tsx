import type { CSSProperties } from "react"
import type {
  AuthorHighlight,
  CatalogShade,
} from "@/lib/core/catalog/catalog-types"

export function AuthorName({
  author,
  highlight,
  format = "display",
}: {
  author: CatalogShade["author"]
  highlight?: AuthorHighlight
  format?: "display" | "github"
}) {
  const showName = format === "display" && author.name !== undefined
  const text = showName ? author.name : `@${author.github}`
  const tokens = showName ? highlight?.name : highlight?.github

  return (
    <span data-author-highlight={tokens ? "shiki" : undefined}>
      {tokens
        ? tokens.map((token, index) => (
            <span
              key={index}
              className="text-[color:var(--shiki-light)] dark:text-[color:var(--shiki-dark)]"
              style={
                {
                  "--shiki-light": token.light,
                  "--shiki-dark": token.dark,
                } as CSSProperties
              }
            >
              {token.content}
            </span>
          ))
        : text}
    </span>
  )
}
