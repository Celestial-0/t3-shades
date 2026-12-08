import { ContributionSkill } from "@/components/core/contribution/contribution-skill"
import {
  DocsHeader,
  DocsPage,
  DocsSection,
} from "@/components/core/docs/docs-page"
import type {
  ContributionBlock,
  ContributionDocument,
} from "@/lib/core/contribution/contribution-guide"

function InlineText({ text }: { text: string }) {
  return text.split(/(`[^`]+`)/g).map((part, index) =>
    part.startsWith("`") && part.endsWith("`") ? (
      <code
        key={index}
        className="rounded-sm bg-muted px-1 py-0.5 font-mono text-sm break-words"
      >
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    )
  )
}

function GuideBlocks({
  blocks,
  title,
}: {
  blocks: ContributionBlock[]
  title: string
}) {
  let label = title
  return blocks.map((block, index) => {
    switch (block.type) {
      case "heading":
        label = block.text
        return (
          <h3
            key={index}
            className="pt-4 text-lg font-semibold text-foreground"
          >
            {block.text}
          </h3>
        )
      case "paragraph":
        return (
          <p key={index}>
            <InlineText text={block.text} />
          </p>
        )
      case "list":
        return (
          <ul
            key={index}
            className="list-disc space-y-3 pl-6 marker:text-muted-foreground"
          >
            {block.items.map((item) => (
              <li key={item}>
                <InlineText text={item} />
              </li>
            ))}
          </ul>
        )
      case "code":
        return (
          <pre
            key={index}
            tabIndex={0}
            role="region"
            aria-label={`${label}: ${block.language} example`}
            className="max-w-full overflow-x-auto rounded-lg border bg-muted/40 p-4 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <code>{block.text}</code>
          </pre>
        )
    }
  })
}

export function ContributionGuide({ guide }: { guide: ContributionDocument }) {
  const toc = guide.sections.map((section) => ({
    title: section.title,
    url: `#${section.id}`,
    depth: 2,
  }))

  return (
    <DocsPage
      header={
        <DocsHeader title={guide.title}>
          <ContributionSkill>
            <GuideBlocks blocks={guide.introduction} title={guide.title} />
          </ContributionSkill>
        </DocsHeader>
      }
      toc={toc}
      articleLabel="Publishing instructions"
    >
      {guide.sections.map((section) => (
        <DocsSection key={section.id} id={section.id} title={section.title}>
          <GuideBlocks blocks={section.blocks} title={section.title} />
        </DocsSection>
      ))}
    </DocsPage>
  )
}
