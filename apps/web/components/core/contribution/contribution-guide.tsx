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
  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-8 max-w-prose space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {guide.title}
        </h1>
        <div className="space-y-4 text-base leading-7">
          <GuideBlocks blocks={guide.introduction} title={guide.title} />
        </div>
      </header>
      <div className="grid min-w-0 gap-10 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12">
        <nav
          aria-label="On this page"
          className="self-start text-sm lg:sticky lg:top-8"
        >
          <p className="mb-3 font-medium">On this page</p>
          <ul className="space-y-1">
            {guide.sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded-sm py-2 leading-5 text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <article
          aria-label="Publishing instructions"
          className="max-w-prose min-w-0 space-y-12"
        >
          {guide.sections.map((section) => (
            <section
              key={section.id}
              aria-labelledby={section.id}
              className="space-y-5"
            >
              <h2
                id={section.id}
                tabIndex={-1}
                className="scroll-mt-8 rounded-sm text-2xl font-semibold tracking-tight text-balance outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {section.title}
              </h2>
              <div className="space-y-5 text-base leading-7 break-words">
                <GuideBlocks blocks={section.blocks} title={section.title} />
              </div>
            </section>
          ))}
        </article>
      </div>
    </div>
  )
}
