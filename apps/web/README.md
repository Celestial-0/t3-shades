# T3 Shades gallery

The gallery is a static Next.js marketplace in the Bun/Turborepo workspace. From the repository root, run `bun run dev` for development or `bun run check` to build and verify the marketplace. Direct web builds also prepare the validated catalog and download artifacts before compilation.

[MARKETPLACE.md](MARKETPLACE.md) describes the catalog, preview, shell, asset-path and build contracts. Before changing app code, read the relevant installed Next.js guides in `node_modules/next/dist/docs/`.

Detail pages copy `bunx t3-shades@latest install <id>` as the primary release command and retain an explicitly local source-checkout fallback. Package publication is not confirmed by local code or tests. Gallery and detail agent copy share a concise, server-prepared request using Core's validated command builder and guarded CLI dry-run/install flow, with separate confirmation before applying a Shade. The CLI `prompt` command adds richer source and expected-hash context. See the [source and preservation contract](MARKETPLACE.md#detailguide-integration-contract) for overrides and verification limits.

The shared navigation also links to `/install/` for installation, updates, removal and troubleshooting, and `/about/` for project background, the maintainer and catalog-derived credits. Both pages use the same site appearance and export as static routes.

## Feature organization

Application components live in `components/core`, grouped by feature:

```text
components/
  core/
    contribution/   # Publishing guide
    gallery/        # Gallery controls and Shade cards
    shade-detail/   # Detail page, installation, agent prompt and copy controls
    shade-preview/  # Palette illustration shared by gallery and details
    site/           # Site shell, appearance control and theme provider
  ui/               # Generated shadcn controls
```

Place each component with the feature that owns it. Use relative imports within a feature and direct `@/components/core/<feature>/<file>` imports across features and from routes. Shared Shade previews have their own feature so gallery and detail components do not depend on each other's internals. Preserve each file's server/client boundary and import its module directly.

Libraries and hooks follow the same feature names under their own `core` folders:

```text
lib/
  core/
    catalog/        # Shared catalog contracts, server reader and asset paths
    contribution/   # Guide parser and its Markdown source
    gallery/        # Query/filter logic and browser-history adapter
    shade-detail/   # Installation and agent instructions
  utils.ts          # Shared shadcn cn utility
hooks/
  core/
    gallery/        # useGalleryQuery: URL query subscription and actions
```

Keep unit tests beside their feature's library modules. Hooks own React state and browser subscriptions; library modules own non-React behavior and data contracts. The catalog reader runs only on the server or during builds. Client code imports catalog types and asset paths directly from their individual modules. Use direct `@/lib/core/<feature>/<file>` and `@/hooks/core/<feature>/<file>` imports from app code, and relative paths in scripts outside this package. The shared `lib/utils.ts` path remains the shadcn utility alias.

Integration tests follow the same feature ownership under `test/contribution`, `test/gallery` and `test/shade-detail`. Detail browser and server tests run in separate Bun processes to avoid sharing the gallery's browser globals. Keep their subprocess case files and fixture with the Shade detail tests.

## Adding components

Add a component with:

```bash
bunx --bun shadcn@latest add button
```

Run this from `apps/web` and keep the existing base-vega preset. Put controls in `components/ui` and use semantic Tailwind layout around them. Contributor CSS remains downloadable source data and never executes on the website.

## Using components

Import a component directly:

```tsx
import { Button } from "@/components/ui/button";
```
