"use client"

import { memo, useState } from "react"
import Link from "next/link"
import { motion } from "motion/react"
import type { CatalogShade } from "@/lib/core/catalog/catalog-types"
import { ShadePreview } from "@/components/core/shade-preview/shade-preview"
import { AuthorName } from "@/components/core/site/author-name"
import { CopyButton } from "@/components/interior/copy-button"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

export type ShadeInstallInstructions = {
  command: string
  agentText: string
}

export const ShadeCard = memo(function ShadeCard({
  shade,
  installInstructions,
  reducedMotion = false,
  eagerArtwork = false,
}: {
  shade: CatalogShade
  installInstructions: ShadeInstallInstructions
  reducedMotion?: boolean
  eagerArtwork?: boolean
}) {
  const [appearance, setAppearance] = useState(shade.appearance)
  return (
    <motion.li
      layout={!reducedMotion}
      initial={false}
      transition={{
        type: "spring",
        bounce: 0,
        duration: reducedMotion ? 0 : 0.3,
      }}
      className="h-full min-w-0"
    >
      <article
        aria-labelledby={`shade-${shade.id}`}
        className="@container flex h-full min-w-0 flex-col overflow-hidden rounded-xl border-0 bg-card wrap-anywhere text-card-foreground"
      >
        <Link
          href={`/shades/${shade.id}/`}
          prefetch={false}
          aria-label={`View ${shade.name}`}
          className="group/preview block min-w-0 cursor-pointer rounded-t-xl p-3 pb-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <ShadePreview
            shade={shade}
            appearance={appearance}
            artworkLoading={eagerArtwork ? "eager" : "lazy"}
            className="motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-safe:group-hover/preview:-translate-y-0.5 motion-safe:group-active/preview:translate-y-0"
            captionClassName="relative mt-3 px-1 pb-1 text-pretty"
          />
        </Link>
        <div className="flex flex-1 flex-col gap-4 p-4 pt-3 sm:p-5 sm:pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3
              id={`shade-${shade.id}`}
              className="min-w-0 text-xl font-semibold tracking-tight"
            >
              <Link
                href={`/shades/${shade.id}/`}
                prefetch={false}
                className="inline-flex min-h-11 items-center rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
              >
                {shade.name}
              </Link>
            </h3>
            <p className="flex max-w-full min-w-0 items-baseline gap-1 text-xs text-muted-foreground">
              by
              <Button
                nativeButton={false}
                role="link"
                variant="link"
                size="xs"
                aria-label={`${shade.author.name ?? `@${shade.author.github}`} on GitHub`}
                className="h-auto min-h-11 min-w-0 shrink px-1 py-0.5 text-left whitespace-normal underline decoration-primary/40 hover:decoration-primary sm:min-h-6"
                render={
                  <a href={`https://github.com/${shade.author.github}`} />
                }
              >
                <AuthorName
                  author={shade.author}
                  highlight={shade.authorHighlight}
                />
              </Button>
            </p>
          </div>
          <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
            {shade.tagline}
          </p>
          <div className="grid gap-3 @md:grid-cols-[minmax(0,1fr)_auto] @md:items-end">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {shade.hasBackground ? (
                <Badge variant="outline">Artwork</Badge>
              ) : null}
              {shade.hasCss ? (
                <Badge variant="outline">Custom CSS</Badge>
              ) : null}
              {shade.isAnimated ? (
                <Badge variant="outline">CSS animation</Badge>
              ) : null}
              <Badge
                variant="secondary"
                className="max-w-full whitespace-normal"
              >
                {shade.license} theme code
              </Badge>
            </div>
            <div
              role="group"
              aria-label={`${shade.name} preview appearance`}
              className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1"
            >
              {shade.supportsDarkVariant ? (
                <Button
                  variant={appearance === "dark" ? "outline" : "ghost"}
                  className="min-h-11 sm:min-h-9"
                  aria-pressed={appearance === "dark"}
                  onClick={() => setAppearance("dark")}
                >
                  Dark
                </Button>
              ) : null}
              {shade.supportsLightVariant ? (
                <Button
                  variant={appearance === "light" ? "outline" : "ghost"}
                  className="min-h-11 sm:min-h-9"
                  aria-pressed={appearance === "light"}
                  onClick={() => setAppearance("light")}
                >
                  Light
                </Button>
              ) : null}
            </div>
          </div>
          <div className="mt-auto grid gap-2 pt-4 @xs:grid-cols-2">
            <CopyButton
              value={installInstructions.command}
              label="Copy Bun install"
              copiedLabel="Copied"
              errorDescription="Open this Shade for selectable install instructions, or try again."
              className="min-h-11 w-full sm:min-h-9"
            />
            <CopyButton
              value={installInstructions.agentText}
              label="Copy for agent"
              copiedLabel="Copied"
              errorDescription="Open this Shade for selectable install instructions, or try again."
              className="min-h-11 w-full sm:min-h-9"
            />
          </div>
        </div>
      </article>
    </motion.li>
  )
})
