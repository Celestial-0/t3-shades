# T3 Shades

T3 Shades is a free community theme hub, registry and CLI for T3 Code. It supports complete theme bundles: T3 `version: 1` palettes, custom CSS and sidecar background wallpapers (`var(--theme-background-image)`).

> Community-run project, not affiliated with Ping / T3 Code.

Code and tests are grouped by feature within the workspace packages. See the [web README](apps/web/README.md) for the application layout and the [Core](packages/core/README.md) and [CLI](packages/cli/README.md) READMEs for package usage.

## Browse locally

Use Bun to build the workspace and start the gallery:

```bash
bun install --frozen-lockfile
bun run build
bun run dev
```

The gallery lets you search the local catalog, preview palettes and download complete bundles. Previews use illustrative content and omit contributor CSS. The static production website is generated in `apps/web/out`. For subpath hosting and shared app interfaces, see [apps/web/MARKETPLACE.md](apps/web/MARKETPLACE.md). The site needs no database or runtime backend.

## Install a Shade

The primary release command installs the selected complete bundle:

```bash
bunx t3-shades@latest install tsaritsa
```

Package publication and hosted registry availability are not confirmed by local code or tests. The separate maintainer gate is `bun run verify:cli-release --public` from a prepared trusted checkout; local archive checks do not establish that it has passed. First append `--dry-run` to verify the bundle and destination without writing files. Review the expected hashes, attribution, custom CSS and every existing JSON/sidecar before running the install command separately. Stop on any package, registry, hash or validation failure; never disable verification or force an overwrite to bypass a failure.

If the release is unavailable, deliberately obtain a trusted source checkout and run these commands separately from its repository root, stopping if any fails:

```bash
bun install --frozen-lockfile
bun run build
bun packages/cli/dist/bin.js list --local
bun packages/cli/dist/bin.js info tsaritsa --local
bun packages/cli/dist/bin.js install tsaritsa --local --dry-run
```

To install from that checkout after successful checks and review, remove `--dry-run` and retain `--local`. Compare its bundle hashes with the detail page; a checkout may describe a different revision. The CLI writes `<id>.json` and any sidecar `<id>.<ext>` to `~/.t3/userdata/themes`, or the explicit `--dir` you supply. `T3_THEMES_DIR` and `T3_USERDATA_DIR` also retain their existing destination semantics. Back up and preserve affected files; stop on differing files or stale sidecars and agree a preservation plan before changing them. Apply the Shade separately in T3 Code after installation.

Remote discovery defaults to the published Pages registry for `Celestial-0/t3-shades`; downloads use its immutable `sourceRevision` within that configured repository. `--repo` / `T3_SHADES_REPO` select repository authority. `--branch` / `T3_SHADES_BRANCH` explicitly override asset revision and must match the selected index. `T3_SHADES_REGISTRY_URL` changes only the index URL, including for custom domains; it does not rebase assets to the index's declared repository. For reproducible automation, also retain a reviewed registry snapshot at a trusted immutable index URL. Keep settings identical for dry-run and install.

Derived palettes use canonical OKLCH. Update the client and regenerate the Registry together; mixed legacy/canonical swatches fail the CLI's strict integrity check. See [Core's palette derivation contract](packages/core/README.md#palette-derivation) for fallbacks, generated defaults and migration requirements.

Each detail page has a complete ZIP, individual files, the release command, a source-checkout fallback and a concise agent request you can copy. The request uses the same CLI: first a dry-run, then installation only after preservation checks and any necessary confirmation. It stops on package/registry/hash/validation errors, never substitutes unverified downloads or executes contributor commands, and requires separate confirmation before applying the Shade. `bunx t3-shades@latest prompt tsaritsa` generates the same guarded installation workflow with additional source and expected-hash context; a built checkout can use `bun packages/cli/dist/bin.js prompt tsaritsa --local`. If the clipboard is blocked, you can select and copy the text manually.

Theme-code licenses and artwork rights are separate. The supplied fan-art metadata does not establish permission for public redistribution. The [maintainer release checks](#maintainer-release-checks) cover artwork review, testing in T3 Code, hosting and CLI publication. Local verification establishes neither public package availability nor actual T3 Code compatibility or artwork permission.

## Included Shades

Each Shade includes custom CSS and a wallpaper. Goku Perfected, Ken Kaneki Blood and Sasuke Amoled have dark palettes only; the others also have a light palette.

- Tsaritsa (`tsaritsa`), Frozen Celestia: navy panels with frosted glass and drifting Cryo stars.
- Doctor Doom (`doctor-doom`), Latverian Iron & Eldritch Emerald: black panels with an emerald glow.
- Red Dragon Emperor (`red-dragon-emperor`), Boosted Crimson Scale Mail: plum-black panels with crimson-rose accents.
- Blackhole (`blackhole`): near-black panels with warm orange accents.
- Ferrari 296 Evo (`ferrari-296-evo`): dark graphite with orange-red accents.
- Gojo Hollow Purple (`gojo-hollow-purple`): black and violet with animated custom styling.
- Goku Perfected (`goku-perfected`): cool blue accents on a dark background.
- Ken Kaneki Blood (`ken-kaneki-blood`): blood-red accents on black.
- Sasuke Amoled (`sasuke-amoled`): black panels with violet accents.
- Skirk (`skirk`): deep indigo and cool blue with animated custom styling.
- Spider-Man 2099 (`spider-man-2099`): dark navy and red with animated custom styling.
- Spider-Man 2099 Amoled (`spider-man-2099-amoled`): black panels with red accents.

## Monorepo structure (Bun + Turborepo)

```text
t3-shades/
├── shades/<id>/             # Theme bundles: shade.json + theme.json + optional background.(jpg|png|webp)
├── registry/index.json      # Compiled deterministic catalog with swatches and SHA-256 hashes
├── packages/
│   ├── core/                # @t3-shades/core: schema validator, CSS/image safety checks, contrast checks, indexer
│   └── cli/                 # t3-shades CLI: list, info, install, uninstall, prompt, validate, pack, build
├── apps/
│   └── web/                 # Next.js + shadcn/ui gallery app
└── .github/workflows/       # Validation, protected approval and merged registry/Pages publishing
```

## Development

```bash
bun install
bun run build
bun run check
```

`check` builds the marketplace, runs tests, lint and typechecking, validates source bundles and verifies exported download bytes. `bun run prepare:marketplace` regenerates the registry and download artifacts from validated source bundles. Tracked text uses LF line endings to keep hashes consistent across platforms.

Preparation derives downloads, ZIPs, Registry facts and palette/artwork previews from the same accepted original bytes. Core owns source safety and image acceptance; preparation generates the artwork derivative. After staging, immediately before replacing output, it safely checks exact source fingerprints and complete bundle/collection membership against that attempt. Detected drift, including manifest whitespace changes, refuses replacement and preserves previous marketplace and Registry output. Retry starts a fresh capture and preserves the new stable originals. This checkpoint provides no filesystem lock, atomic snapshot, exhaustive detection of transient edits restored between observations, or guarantee against changes after the checkpoint. Reviewed immutable source revisions and Publishing approval remain separate requirements.

Keep implementation and tests with the feature that owns their behavior, and import modules directly. The package indexes are the public interfaces of Core and CLI. Web unit tests sit beside library modules; integration tests live under `apps/web/test`. Package tests live under each package's `test` directory. Scripts are grouped into `marketplace`, `packaging` and `publishing` responsibilities.

Core and CLI builds emit JavaScript, declarations, source maps and required JSON into their own `dist` directories. Build Core before a direct CLI build; the root Turbo build handles this order. Each build clears only its package's `dist`, and Turbo runs an uncached `clean:dist` prerequisite before compilation or cache restoration to prevent stale output. Builds preserve `dist-test`; the separate `clean` command removes both output directories.

After building, run `bun pm pack --dry-run --ignore-scripts` inside a package to inspect its contents without creating an archive or running lifecycle scripts. Release preparation and archive checks run through `bun run pack:cli` and `bun run verify:cli-release`; they also run in release CI. See [TESTING.md](TESTING.md) before adding or reviewing tests.

See [apps/README.md](apps/README.md) for the gallery architecture and [CONTRIBUTING.md](CONTRIBUTING.md) for contribution instructions. Open a GitHub PR or send your complete bundle to a maintainer, who submits it with your original attribution. The marketplace has no accounts, payments or website uploads.

## Maintainer release checks

Before publishing, confirm artwork sources, redistribution permission and required attribution separately from theme-code licenses. Test the installed Shade, both declared appearances, custom CSS, sidecars and reduced motion in the T3 Code version you intend to report. Palette illustrations and local tests do not establish exact rendering or compatibility.

Run `bun install --frozen-lockfile` and `bun run check` from a clean release checkout. Review the regenerated registry, original source bytes, ZIP contents and exported download hashes. Check gallery navigation, filters, clipboard recovery and keyboard behavior in both site appearances and narrow layouts. For subpath hosting, rebuild and verify with the same `NEXT_PUBLIC_BASE_PATH`; see the [marketplace build guide](apps/web/MARKETPLACE.md#build-and-cache-boundary).

### Publish the static marketplace

New Shades and owner updates run checks, wait for Celestial-0's Actions approval, then merge and publish from that revision. Maintainer-authored PRs use the same process. The controller rechecks the revision and approval before merging. Publication rebuilds the merged source on a read-only runner and deploys its verified artifact without pushing a generated registry commit.

Configure the `shade-approval` environment, required checks/status, strict branch freshness and GitHub Pages before activation. Keep `github-pages` free of a second reviewer requirement. See [maintainer setup and recovery](CONTRIBUTING.md#maintainer-publication) for the settings and hosted checks.

The deployed `/marketplace/registry.json` and site share one publication artifact. CLI discovery uses that hosted registry and its immutable source revision while preserving configured source authority and hash checks. Celestial-0 can deliberately dispatch Publish Static Marketplace on current `main` for the initial release or a failed-publication retry. Publication rejects stale source or changed authority; start a fresh run on current `main` when that happens.

Other static hosts can serve `apps/web/out` with the configured prefix, index routes and `404.html`. Hosting settings, live deployment and artwork permission require separate verification. Removing a Shade and publishing again withdraws it from the current website; it cannot revoke earlier downloads, Git history or third-party caches.

### Release the CLI

Pushing to `main` runs **Validate Shades & Packages**, then publishes a new matching stable version of `@t3-shades/core` and `t3-shades` to npm. The workflow validates the full revision before preparing the two archives. A separate GitHub-hosted job verifies and publishes those exact archives with npm trusted publishing (OIDC), without installing dependencies or rebuilding on the publisher. Core is published and confirmed visible before CLI. A final read-only job checks npm and dry-runs the public Shades. GitHub and npm update in sequence; publication is not atomic across the two packages.

Configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers) once in **each** npm package's Settings → Trusted publishing:

- Provider: **GitHub Actions**.
- Organization or user: **`Celestial-0`**; repository: **`t3-shades`**.
- Workflow filename: **`validate-pr.yml`** (filename only).
- Environment name: leave empty; this job does not use a GitHub environment.
- Allowed actions: enable **`npm publish`** for direct publication.

Publication uses npm trusted publishing through GitHub Actions OIDC; no npm token secret is used. The workflow uses Node 24 and checks that npm is at least 11.5.1 for OIDC. Bun still installs dependencies, builds, packs and tests the workspace. npm only publishes the archives. The workflow file must exist in `.github/workflows/` on GitHub; configuring npm package access is a separate one-time step.

For each new npm release, bump both package versions together (and keep workspace versions and Bun lock metadata aligned), then push once. Both must be stable versions, such as `0.0.3`. Ordinary pushes with an already-published version skip npm publication; changing source files does not overwrite npm versions. Prereleases require a deliberate non-`latest` release process. Existing Shade approval and Pages deployment remain separate from npm publication.

The workflow preserves an in-flight push release when a newer push arrives. Each accepted npm publication has a five-minute window to become publicly visible; only visibility reads are retried. If publication fails after Core succeeds, use **Re-run failed jobs** on the same Actions run within its 14-day artifact retention period. The publisher checks existing Core integrity and publishes only the missing CLI from the saved archives. Conflicting bytes, registry errors and attempts to move `latest` backwards stop publication. If both versions already exist, no archives or tags are changed. If public verification alone fails, rerun that failed job; it does not republish either package.

To prepare and check a release locally:

```sh
bun install --frozen-lockfile
bun run check
bun run pack:cli
bun run verify:cli-release
bun run publish:cli
```

`pack:cli` rebuilds Core before CLI and writes verified archives plus `release.json` to the ignored `dist/releases/` directory. It checks package identities, exports, licenses, runtime dependencies and executable metadata. Bun resolves the CLI's `workspace:*` dependency to the matching Core version in the archive. Each package's direct `prepack` hook also rebuilds its output; build Core first when packing CLI directly. The code packages do not include Shade bundles or artwork.

`verify:cli-release` checks the manifest, archive contents and integrity without network requests. `publish:cli` defaults to a read-only npm preflight: it reports the packages that would publish and performs no writes. The workflow explicitly uses `publish:cli --publish` after validation. Preserve the reviewed archives and confirm npm access and the intended bundle source before publication. An authorized maintainer can still publish the prepared `0.0.3` archives manually, Core first, then CLI:

```sh
bun publish ./dist/releases/t3-shades-core-0.0.3.tgz --access public --tag latest
bun publish ./dist/releases/t3-shades-0.0.3.tgz --access public --tag latest
bun run verify:cli-release --public
```

Publish those exact archives without repacking. Public verification is read-only: it checks both exact npm versions, archive integrity, runtime dependency/executable metadata and both `latest` tags, then dry-runs every configured remote Shade in a disposable destination. All hash, palette and source-validation checks remain mandatory. Advertise availability only after this gate passes for the source users will install from.

Source overrides remain available through `--repo`, `--branch`, `T3_SHADES_REPO`, `T3_SHADES_BRANCH` and `T3_SHADES_REGISTRY_URL`. A custom index URL does not rebase asset downloads; use the trusted repository and asset revision matching that index. A branch override alone does not freeze discovery. Verifying an override source does not verify the default source advertised by commands without overrides.
