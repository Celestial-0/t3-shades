"use client"

import { useReducedMotion } from "motion/react"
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
import { Input } from "@/components/ui/input"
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
}: {
  id: string
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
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
          className="w-full border-input bg-background shadow-xs transition-colors hover:border-foreground/20 hover:bg-background dark:border-transparent dark:bg-muted/40 dark:shadow-none dark:hover:border-transparent dark:hover:bg-muted/60"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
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
  const reducedMotion = useReducedMotion() ?? true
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
  return (
    <section aria-label="Browse Shades" className="space-y-7">
      <div className="space-y-5 rounded-lg bg-linear-to-t from-muted/70 via-muted/30 to-background p-4 sm:p-5 dark:from-muted/50 dark:via-muted/20 dark:to-transparent">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <div className="space-y-2">
            <Label htmlFor="shade-search">Find a Shade</Label>
            <Input
              id="shade-search"
              type="search"
              placeholder="Search name, author, palette or tag…"
              maxLength={300}
              value={query.q}
              onChange={(event) => update({ q: event.target.value })}
              className="border-input bg-background shadow-xs transition-colors hover:border-foreground/20 hover:bg-background dark:border-transparent dark:bg-muted/40 dark:shadow-none dark:hover:border-transparent dark:hover:bg-muted/60"
            />
          </div>
          <Facet
            id="sort"
            label="Sort by"
            value={query.sort}
            onChange={(sort) => update({ sort: sort as GalleryQuery["sort"] })}
            options={[
              { value: "name", label: "Name A–Z" },
              { value: "newest", label: "Newest first" },
              { value: "oldest", label: "Oldest first" },
            ]}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Facet
            id="appearance"
            label="Palette support"
            value={query.appearance}
            onChange={(appearance) =>
              update({ appearance: appearance as GalleryQuery["appearance"] })
            }
            options={[
              { value: "all", label: "Light + dark" },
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
      </div>
      <div
        id="results"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <p role="status" aria-live="polite" className="text-sm tabular-nums">
          {results.length} of {shades.length}{" "}
          {shades.length === 1 ? "Shade" : "Shades"}
          {active ? " match" : " available"}
        </p>
        <Button variant="ghost" size="sm" disabled={!active} onClick={reset}>
          Clear all filters
        </Button>
      </div>
      {results.length ? (
        <ul className="grid list-none grid-cols-1 gap-x-7 gap-y-12 lg:grid-cols-2">
          {results.map((shade) => (
            <ShadeCard
              key={shade.id}
              shade={shade}
              installInstructions={installInstructions[shade.id]}
              reducedMotion={reducedMotion}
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
            <Button onClick={reset}>Show all Shades</Button>
          </EmptyContent>
        </Empty>
      )}
    </section>
  )
}
