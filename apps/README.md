# Web gallery (`apps/web`)

The marketplace is a static Next.js app in the Bun/Turborepo workspace. It uses the shadcn base-vega preset, Tailwind v4 and Motion. Visitors search and filter the local catalog in the browser. The static export includes the detail and contributor pages.

From the repository root, run `bun install --frozen-lockfile`, then `bun run build`. `bun run dev` prepares the same source data before starting development. Production output goes to `apps/web/out`. A static host can serve it after the [maintainer release checks](../README.md#maintainer-release-checks).

## Data flow

`scripts/marketplace/prepare-marketplace.ts` validates the current `shades/` bundles, regenerates `registry/index.json` and writes allowlisted local download artifacts to the ignored `apps/web/public/marketplace/` directory. It runs before Next compilation, including direct web-package builds. Turbo tracks the source bundles, preparation code and base-path configuration so a changed Shade invalidates the website build cache.

The prepared catalog extends core registry entries with asset descriptors containing local paths, install-ready filenames, sizes and SHA-256 hashes. The website uses fixed palette illustrations and raster derivatives with size bounds. A theme's custom CSS stays in the downloadable JSON and never executes on the website.

Server/build components use `getCatalog()` and `getShade(id)` from `apps/web/lib/core/catalog/catalog.ts`. Raw download and image URLs use `assetPath()` to apply an optional build-time prefix consistently. Application components, libraries and hooks are grouped by feature under their respective `core` folders; see [web/README.md](web/README.md). The site shell owns the page's main landmark, and nested routes supply its content. [MARKETPLACE.md](web/MARKETPLACE.md) covers shared interfaces, source-byte provenance, base-path setup and verification limits.

## Reviewed contributions

Prepare a local bundle and submit a GitHub PR, or send it to a maintainer, following [CONTRIBUTING.md](../CONTRIBUTING.md). Maintainers preserve original attribution and submit through the same repository review process. The site has no direct-upload form, database or runtime contribution API. The CLI and build pipeline share Core validation. Passing it does not establish artwork permission or confirm the exact appearance in T3 Code.

PRs and main pushes run validation. New Shades and owner updates publish after Celestial-0's Actions approval and merge. Publish Static Marketplace deploys the verified registry and site together from the returned merge SHA without a generated-index commit. Celestial-0 can dispatch initial publication or recovery on current main. Pages metadata supplies the URL prefix. See [maintainer setup](../CONTRIBUTING.md#maintainer-publication) for environment protection, required checks and hosted verification.
