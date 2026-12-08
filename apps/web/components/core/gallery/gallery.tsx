"use client"

import { TextMorph } from "torph/react"
import { HugeiconsIcon } from "@hugeicons/react"
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon"
import { cn } from "cn"
import { useReducedMotionPreference } from "@/hooks/use-reduced-motion"
import { useGalleryQuery } from "@/hooks/core/gallery/use-gallery-query"
import type { CatalogShade } from "@/lib/core/catalog/catalog-types"
import {
  DEFAULT_GALLERY_QUERY,
  filterShades,
  getTagFacets,
  serializeGalleryQuery,
  type GalleryQuery,
} from "@/lib/core/gallery/gallery-query"
import { ShadeCard, type ShadeInstallInstructions } from "./shade-card"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"

function Facet({
  id,
  label,
  value,
  options,
  onChange,
  prominent = false,
}: {
  id: string
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  prominent?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id} className="text-xs leading-normal text-foreground/75">
        {label}
      </Label>
      <Select
        value={value}
        onValueChange={(next) => {
          if (next !== null) onChange(next)
        }}
        items={options}
      >
        <SelectTrigger
          id={id}
          className={cn(
            "min-h-11 w-full border-input bg-background py-1.5 shadow-xs transition-colors hover:border-foreground/20 hover:bg-background data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none max-sm:gap-1 max-sm:px-2 sm:min-h-9 dark:border-transparent dark:bg-muted/40 dark:shadow-none dark:hover:border-transparent dark:hover:bg-muted/60",
            prominent && "lg:min-h-12"
          )}
        >
          <SelectValue className="min-w-0 wrap-anywhere whitespace-normal" />
        </SelectTrigger>
        <SelectContent data-lenis-prevent>
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              className="min-h-11 sm:min-h-0"
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function Gallery({
  shades,
  installInstructions,
}: {
  shades: CatalogShade[]
  installInstructions: Record<string, ShadeInstallInstructions>
}) {
  const { query, update, reset } = useGalleryQuery()
  const results = filterShades(shades, query)
  const tags = getTagFacets(shades)
  const reducedMotion = useReducedMotionPreference()
  const yesNo = [
    { value: "all", label: "Any" },
    { value: "yes", label: "With" },
    { value: "no", label: "Without" },
  ]
  const tagOptions = [
    { value: "", label: "All tags" },
    ...tags.map((tag) => ({ value: tag, label: tag })),
  ]
  if (query.tag && !tags.includes(query.tag))
    tagOptions.push({ value: query.tag, label: query.tag })
  const active =
    serializeGalleryQuery(query) !==
    serializeGalleryQuery(DEFAULT_GALLERY_QUERY)
  const resultCount = `${results.length} of ${shades.length}`
  const resultDescription = `${shades.length === 1 ? "Shade" : "Shades"}${active ? " match" : " available"}`
  const resultText = `${resultCount} ${resultDescription}`
  return (
    <section
      aria-labelledby="gallery-heading"
      className="flex min-w-0 flex-col gap-6 pb-16"
    >
      <h2 id="gallery-heading" className="sr-only">
        Browse Shades
      </h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,--spacing(28)),1fr))] items-end gap-4 rounded-xl border-0 bg-linear-to-t from-muted/70 via-muted/30 to-background p-4 sm:grid-cols-3 sm:p-5 lg:grid-cols-5 dark:from-muted/50 dark:via-muted/20 dark:to-transparent">
        <div className="col-span-full flex min-w-0 flex-col gap-2 lg:col-span-4">
          <Label htmlFor="shade-search" className="text-base font-semibold">
            Find a Shade
          </Label>
          <InputGroup className="min-h-12 border-input bg-background shadow-xs transition-colors hover:border-foreground/20 hover:bg-background dark:border-transparent dark:bg-muted/40 dark:shadow-none dark:hover:border-transparent dark:hover:bg-muted/60">
            <InputGroupAddon className="pl-3.5">
              <HugeiconsIcon
                icon={Search01Icon}
                strokeWidth={2}
                aria-hidden="true"
                className="size-5"
              />
            </InputGroupAddon>
            <InputGroupInput
              id="shade-search"
              type="search"
              placeholder="Search name, author, palette or tag…"
              maxLength={300}
              value={query.q}
              onChange={(event) => update({ q: event.target.value })}
              className="min-h-11 pl-2.5 md:text-base"
            />
          </InputGroup>
        </div>
        <Facet
          id="sort"
          label="Sort by"
          prominent
          value={query.sort}
          onChange={(sort) => update({ sort: sort as GalleryQuery["sort"] })}
          options={[
            { value: "name", label: "Name A–Z" },
            { value: "newest", label: "Newest first" },
            { value: "oldest", label: "Oldest first" },
          ]}
        />
        <Facet
          id="appearance"
          label="Palette support"
          value={query.appearance}
          onChange={(appearance) =>
            update({ appearance: appearance as GalleryQuery["appearance"] })
          }
          options={[
            { value: "all", label: "Any appearance" },
            { value: "dark", label: "Supports dark" },
            { value: "light", label: "Supports light" },
          ]}
        />
        <Facet
          id="tag"
          label="Tag"
          value={query.tag}
          onChange={(tag) => update({ tag })}
          options={tagOptions}
        />
        <Facet
          id="background"
          label="Background artwork"
          value={query.background}
          onChange={(background) =>
            update({ background: background as GalleryQuery["background"] })
          }
          options={yesNo}
        />
        <Facet
          id="animation"
          label="CSS animation"
          value={query.animation}
          onChange={(animation) =>
            update({ animation: animation as GalleryQuery["animation"] })
          }
          options={yesNo}
        />
        <Facet
          id="css"
          label="Custom CSS"
          value={query.css}
          onChange={(css) => update({ css: css as GalleryQuery["css"] })}
          options={yesNo}
        />
      </div>
      <div
        id="results"
        className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:min-h-8"
      >
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="min-w-0 text-sm text-muted-foreground tabular-nums"
        >
          <span className="sr-only">{resultText}</span>
          <span aria-hidden="true">
            {reducedMotion ? (
              resultText
            ) : (
              <>
                <TextMorph duration={240}>{resultCount}</TextMorph>{" "}
                {resultDescription}
              </>
            )}
          </span>
        </p>
        <Button
          variant="ghost"
          size="sm"
          className="min-h-11 disabled:opacity-60 sm:min-h-8"
          disabled={!active}
          onClick={reset}
        >
          Clear all filters
        </Button>
      </div>
      {results.length ? (
        <ul className="grid list-none grid-cols-1 gap-x-6 gap-y-8 lg:grid-cols-2">
          {results.map((shade, index) => (
            <ShadeCard
              key={shade.id}
              shade={shade}
              installInstructions={installInstructions[shade.id]}
              reducedMotion={reducedMotion}
              eagerArtwork={index < 2}
            />
          ))}
        </ul>
      ) : (
        <Empty className="min-h-72 border">
          <EmptyHeader>
            <EmptyTitle>No Shades match your search</EmptyTitle>
            <EmptyDescription>
              Try a different name or tag, or clear the filters to see every
              available Shade.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button className="min-h-11 sm:min-h-9" onClick={reset}>
              Show all Shades
            </Button>
          </EmptyContent>
        </Empty>
      )}
    </section>
  )
}
