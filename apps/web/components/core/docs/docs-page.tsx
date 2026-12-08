import type { ReactNode } from "react"
import type { TableOfContents } from "@/components/ui/toc"
import { DocsTOC } from "./docs-toc"

export function DocsHeader({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <header className="min-w-0 space-y-6 border-b pb-8 sm:pb-10">
      <h1 className="text-4xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">
        {title}
      </h1>
      <div className="max-w-prose min-w-0 space-y-5 text-base leading-7 text-pretty">
        {children}
      </div>
    </header>
  )
}

export function DocsSection({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 space-y-5 border-t pt-8 first:border-0 first:pt-0 sm:pt-10"
    >
      <h2
        id={id}
        tabIndex={-1}
        className="scroll-mt-8 rounded-sm text-2xl leading-tight font-semibold tracking-tight text-balance outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-3xl"
      >
        {title}
      </h2>
      <div className="min-w-0 space-y-5 text-base leading-7 text-pretty wrap-anywhere">
        {children}
      </div>
    </section>
  )
}

export function DocsPage({
  header,
  toc,
  articleLabel,
  children,
}: {
  header: ReactNode
  toc: TableOfContents
  articleLabel: string
  children: ReactNode
}) {
  return (
    <div className="mx-auto grid max-w-6xl min-w-0 gap-8 sm:gap-10 lg:grid-cols-[minmax(0,1fr)_--spacing(56)] lg:gap-x-12">
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">{header}</div>
      <DocsTOC toc={toc} />
      <article
        aria-label={articleLabel}
        className="max-w-3xl min-w-0 space-y-10 sm:space-y-12 lg:col-start-1 lg:row-start-2"
      >
        {children}
      </article>
    </div>
  )
}
