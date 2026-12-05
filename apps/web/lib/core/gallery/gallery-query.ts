import type { RegistryEntry } from "@t3-shades/core"

export interface GalleryQuery {
  q: string
  appearance: "all" | "dark" | "light"
  tag: string
  background: "all" | "yes" | "no"
  animation: "all" | "yes" | "no"
  css: "all" | "yes" | "no"
  sort: "name" | "newest" | "oldest"
}

export const DEFAULT_GALLERY_QUERY: GalleryQuery = {
  q: "",
  appearance: "all",
  tag: "",
  background: "all",
  animation: "all",
  css: "all",
  sort: "name",
}

export function parseGalleryQuery(search: string): GalleryQuery {
  const params = new URLSearchParams(search)
  const choice = <T extends string>(
    key: string,
    allowed: readonly T[],
    fallback: T
  ): T => {
    const value = params.get(key)
    return allowed.includes(value as T) ? (value as T) : fallback
  }
  return {
    q: (params.get("q") ?? "").slice(0, 300),
    appearance: choice("appearance", ["all", "dark", "light"], "all"),
    tag: (params.get("tag") ?? "").slice(0, 24),
    background: choice("background", ["all", "yes", "no"], "all"),
    animation: choice("animation", ["all", "yes", "no"], "all"),
    css: choice("css", ["all", "yes", "no"], "all"),
    sort: choice("sort", ["name", "newest", "oldest"], "name"),
  }
}

export function serializeGalleryQuery(query: GalleryQuery): string {
  const params = new URLSearchParams()
  for (const key of Object.keys(
    DEFAULT_GALLERY_QUERY
  ) as (keyof GalleryQuery)[]) {
    if (query[key] !== DEFAULT_GALLERY_QUERY[key]) params.set(key, query[key])
  }
  return params.toString()
}

export function filterShades<T extends RegistryEntry>(
  shades: readonly T[],
  query: GalleryQuery
): T[] {
  const terms = query.q
    .trim()
    .toLocaleLowerCase("en")
    .split(/\s+/)
    .filter(Boolean)
  const matchesFlag = (filter: GalleryQuery["css"], value: boolean) =>
    filter === "all" || value === (filter === "yes")
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return shades
    .filter((shade) => {
      const text = [
        shade.id,
        shade.name,
        shade.tagline,
        shade.description,
        shade.author.github,
        shade.author.name,
        ...shade.tags,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("en")
      return (
        terms.every((term) => text.includes(term)) &&
        (query.appearance === "all" ||
          (query.appearance === "light"
            ? shade.supportsLightVariant
            : shade.supportsDarkVariant)) &&
        (!query.tag || shade.tags.includes(query.tag)) &&
        matchesFlag(query.background, shade.hasBackground) &&
        matchesFlag(query.animation, shade.isAnimated) &&
        matchesFlag(query.css, shade.hasCss)
      )
    })
    .sort((a, b) => {
      const dateOrder =
        query.sort === "newest"
          ? compare(b.createdAt, a.createdAt)
          : query.sort === "oldest"
            ? compare(a.createdAt, b.createdAt)
            : 0
      return (
        dateOrder ||
        compare(
          a.name.toLocaleLowerCase("en"),
          b.name.toLocaleLowerCase("en")
        ) ||
        compare(a.id, b.id)
      )
    })
}

export function getTagFacets(shades: readonly RegistryEntry[]): string[] {
  return [...new Set(shades.flatMap((shade) => shade.tags))].sort()
}
