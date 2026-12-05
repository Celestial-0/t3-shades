import type { RegistryEntry } from "@t3-shades/core"

export interface CatalogAsset {
  /** Root-relative allowlisted path; pass through assetPath() for a base-path export. */
  path: string
  filename: string
  sizeBytes: number
  sha256: string
}

export interface AuthorHighlightToken {
  content: string
  light: string
  dark: string
}

export interface AuthorHighlight {
  name?: AuthorHighlightToken[]
  /** Includes the visible @ prefix. */
  github: AuthorHighlightToken[]
}

export interface CatalogShade extends RegistryEntry {
  /** Build-generated display data; not part of the registry or bundle metadata. */
  authorHighlight?: AuthorHighlight
  assets: {
    theme: CatalogAsset
    background: CatalogAsset | null
    bundle: CatalogAsset
    manifest: CatalogAsset
    attribution: CatalogAsset
    instructions: CatalogAsset
    /** Decoded, resized, static first frame; original sidecar stays byte-identical. */
    preview: CatalogAsset | null
  }
}

export interface MarketplaceCatalog {
  schemaVersion: 1
  shades: CatalogShade[]
}
