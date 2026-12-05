/**
 * Render lib/core/contribution/contribution-guide.md, mirrored verbatim to root CONTRIBUTING.md.
 * Keep the source inside this package so Turbo's default inputs include it.
 * After editing it, sync the root mirror from the checkout root with Bun:
 * bun -e "await Bun.write('CONTRIBUTING.md', Bun.file('apps/web/lib/core/contribution/contribution-guide.md'))"
 */
export type ContributionBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] }
  | { type: "code"; language: string; text: string }

export interface ContributionSection {
  id: string
  title: string
  blocks: ContributionBlock[]
}

export interface ContributionDocument {
  title: string
  introduction: ContributionBlock[]
  sections: ContributionSection[]
}

/** Only the headings, paragraphs, flat lists and fenced examples used by this guide. */
export function parseContributionGuide(markdown: string): ContributionDocument {
  const document: ContributionDocument = {
    title: "",
    introduction: [],
    sections: [],
  }
  const lines = markdown.replaceAll("\r\n", "\n").trim().split("\n")
  let blocks = document.introduction
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    if (!line.trim()) continue
    if (line.startsWith("# ")) {
      document.title = line.slice(2)
    } else if (line.startsWith("## ")) {
      const title = line.slice(3)
      const section = {
        title,
        id: title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, ""),
        blocks: [],
      }
      document.sections.push(section)
      blocks = section.blocks
    } else if (line.startsWith("### ")) {
      blocks.push({ type: "heading", text: line.slice(4) })
    } else if (line.startsWith("```")) {
      const language = line.slice(3)
      const code: string[] = []
      while (++index < lines.length && lines[index] !== "```")
        code.push(lines[index]!)
      if (index === lines.length)
        throw new Error("Unclosed contribution guide example.")
      blocks.push({ type: "code", language, text: code.join("\n") })
    } else if (line.startsWith("- ")) {
      const items = [line.slice(2)]
      while (lines[index + 1]?.startsWith("- "))
        items.push(lines[++index]!.slice(2))
      blocks.push({ type: "list", items })
    } else {
      const paragraph = [line]
      while (
        lines[index + 1]?.trim() &&
        !/^(#|```|- )/.test(lines[index + 1]!)
      ) {
        paragraph.push(lines[++index]!)
      }
      blocks.push({ type: "paragraph", text: paragraph.join(" ") })
    }
  }
  if (!document.title || document.sections.length === 0)
    throw new Error("Incomplete contribution guide.")
  return document
}
