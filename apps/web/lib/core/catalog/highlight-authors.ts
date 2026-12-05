import { createHighlighterCore } from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"
import githubLight from "shiki/themes/github-light.mjs"
import githubDark from "shiki/themes/github-dark.mjs"
import type { AuthorHighlightToken, CatalogShade } from "./catalog-types"

/** Server/build-only: send display tokens, never the highlighter, to clients. */
export async function highlightAuthors(shades: CatalogShade[]) {
  const highlighter = await createHighlighterCore({
    themes: [githubLight, githubDark],
    langs: [
      {
        name: "shade-author",
        scopeName: "text.shade-author",
        repository: {},
        patterns: [
          { match: "^@", name: "punctuation.definition.variable" },
          { match: ".+", name: "entity.name.function" },
        ],
      },
    ],
    engine: createJavaScriptRegexEngine(),
  })
  const labels = new Map<string, AuthorHighlightToken[]>()

  function highlight(text: string): AuthorHighlightToken[] {
    const cached = labels.get(text)
    if (cached) return cached

    const tokens = highlighter
      .codeToTokensWithThemes(text, {
        lang: "shade-author",
        themes: { light: "github-light", dark: "github-dark" },
      })
      .flatMap((line, index) => [
        ...(index > 0
          ? [{ content: "\n", light: "inherit", dark: "inherit" }]
          : []),
        ...line.map((token) => ({
          content: token.content,
          light: token.variants.light.color ?? "inherit",
          dark: token.variants.dark.color ?? "inherit",
        })),
      ])
    labels.set(text, tokens)
    return tokens
  }

  try {
    return shades.map((shade) => ({
      ...shade,
      authorHighlight: {
        ...(shade.author.name !== undefined
          ? { name: highlight(shade.author.name) }
          : {}),
        github: highlight(`@${shade.author.github}`),
      },
    }))
  } finally {
    highlighter.dispose()
  }
}
