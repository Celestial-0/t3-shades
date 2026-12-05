# t3-shades

Install, inspect, validate and pack community Shades for T3 Code. Requires Bun 1.2 or later.

The primary released installation command is:

```sh
bunx t3-shades@latest install tsaritsa --dry-run
bunx t3-shades@latest install tsaritsa
```

These commands require the CLI package and its matching `@t3-shades/core` dependency to be published and the configured registry to be reachable. Preparing this source checkout does not confirm public availability. From a checkout, run `bun install --frozen-lockfile` and `bun run build`, then use `bun packages/cli/dist/bin.js install tsaritsa --local --dry-run` followed by the same command without `--dry-run`.

The default registry is `https://celestial-0.github.io/t3-shades/marketplace/registry.json`. It pins downloads to its published source revision in the configured `Celestial-0/t3-shades` repository. Use `--repo owner/repository` for another repository's Pages registry, or `T3_SHADES_REGISTRY_URL` for a custom index location/domain. `--branch revision` or `T3_SHADES_BRANCH` explicitly override the source revision; use settings matching the selected index. `T3_SHADES_REPO` remains supported. A custom index URL cannot change the configured repository used for theme/artwork downloads.

Use `--dir <themes-directory>` to select a disposable or custom destination. Otherwise the CLI uses `T3_THEMES_DIR`, `T3_USERDATA_DIR/themes`, then `~/.t3/userdata/themes`. Existing differing theme or sidecar files are preserved unless you deliberately request `--force`. SHA-256 checks, schema/CSS checks, canonical palette checks and raster validation are mandatory. A dry-run validates without writing; installation does not apply the Shade. Apply it separately in T3 Code after review.

```sh
bunx t3-shades@latest list
bunx t3-shades@latest info tsaritsa
bunx t3-shades@latest prompt tsaritsa
bunx t3-shades@latest uninstall tsaritsa --dry-run
```

Run `--help` for the complete command set. Maintainers prepare both release archives with `bun run pack:cli` from the repository root, then verify them with `bun run verify:cli-release`. See the [repository release instructions](../../README.md#release-the-cli) for publication order and the separate public-release checks. No package preparation command publishes a package or establishes artwork redistribution permission.
