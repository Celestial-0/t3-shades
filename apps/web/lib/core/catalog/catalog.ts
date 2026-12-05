import { readFile } from "node:fs/promises"
import path from "node:path"
import { cache } from "react"
import type { MarketplaceCatalog } from "./catalog-types"
import { highlightAuthors } from "./highlight-authors"

/** Server/build-only getter. The web build always prepares this file first. */
export const getCatalog = cache(async (): Promise<MarketplaceCatalog> => {
  const file = path.join(process.cwd(), "public/marketplace/catalog.json")
  let catalog: MarketplaceCatalog
  try {
    catalog = JSON.parse(await readFile(file, "utf8")) as MarketplaceCatalog
  } catch (error) {
    throw new Error(
      "Prepared marketplace catalog unavailable. Run bun run prepare:marketplace in apps/web before development/build.",
      { cause: error }
    )
  }
  return { ...catalog, shades: await highlightAuthors(catalog.shades) }
})

export async function getShade(id: string) {
  return (await getCatalog()).shades.find((shade) => shade.id === id)
}

export type {
  CatalogAsset,
  CatalogShade,
  MarketplaceCatalog,
} from "./catalog-types"
