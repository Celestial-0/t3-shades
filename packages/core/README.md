# @t3-shades/core

Schema validation, CSS and raster-image checks, canonical palette extraction and registry utilities for T3 Shades. Requires Bun 1.2 or later. The workspace uses Bun 1.4.5 for release preparation.

The package exports its JavaScript and TypeScript declarations from `@t3-shades/core`. Palette extraction requires the included `dist/registry/palette-defaults.json`; image validation uses the declared `sharp` runtime dependency and its platform-specific binaries. Do not distribute only the JavaScript entrypoint.

This package and `t3-shades` retain matching versions from their package manifests. Maintainers prepare both archives with `bun run pack:cli` from the repository root and publish Core before the dependent CLI. The CLI archive resolves its workspace dependency to this release version. See the [repository release instructions](https://github.com/Celestial-0/t3-shades/blob/main/README.md#release-the-cli) for archive preparation/verification and the separate public-release checks.

Local package preparation does not establish npm availability or public registry/artwork availability. The MIT license applies to this package's code; separately supplied Shade artwork retains its own rights declarations.

## Palette derivation

`extractSwatches(theme)` returns six string roles: `canvas`, `surface`, `sidebar`, `accent`, `text` and `messageAction`. Registry construction owns derivation; marketplace preparation reuses the Registry swatches rather than recalculating them in the browser. Original theme JSON, CSS, manifests, artwork declarations and downloadable bytes remain unchanged.

For each base or declared variant, a role falls back from its explicit variant value to base `theme.colors`, then the applicable top-level `theme.canvas` or `theme.accent`, then the selected appearance's default. An explicit or inherited `messageAction` wins; otherwise it follows the effective accent. Each variant uses its own appearance defaults, and only declared variants are emitted.

Shared defaults live in `src/registry/palette-defaults.json`, using the app's base-vega values. Canvas maps to background, surface to card, sidebar to sidebar, accent to primary and text to foreground. Shade accent differs from shadcn's hover/selection accent token. To change defaults, edit that JSON and rebuild the app, or run `bun scripts/marketplace/palette-tokens.mjs` from the repository root. The app's PostCSS bridge runs the same generator before Tailwind and updates `apps/web/app/palette-defaults.generated.css` only when its bytes differ; do not edit the generated file directly.

Derived swatches use canonical `oklch(L C H)` or `oklch(L C H / A)`, with finite channels, six-decimal rounding, wrapped hue and omitted opaque alpha. Wide-gamut chroma is retained. Source color literals retain their supported formats, and contrast warnings keep their existing RGB-based calculation. Gallery previews bind only validated canonical values and do not execute contributed CSS; inspect the installed Shade in T3 Code to assess its actual appearance.

Client and Registry serialization must migrate together even though schema version 1 and the six-string interface remain unchanged. The CLI re-derives swatches from downloaded theme bytes and requires an exact match. An updated client rejects legacy raw/hex Registry values; a legacy client using the previous extraction policy rejects canonical values. Preserve those failures and all theme-hash and metadata checks.

Regenerate Registry and gallery data together with `bun run prepare:marketplace`, run `bun run check`, and review derived changes and original-byte preservation before releasing the matching client and Registry. A package version or unchanged schema alone does not establish compatibility with older or third-party clients.
