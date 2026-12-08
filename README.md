<h1 align="center">
  <img src=".github/assets/t3-shades-wordmark.png" alt="T3 Shades" width="338" height="146">
</h1>

Free community themes for T3 Code. Browse the gallery, install a Shade or create one from an image with your agent.

A Shade bundles a T3 `version: 1` color palette, custom CSS and an optional wallpaper through `var(--theme-background-image)`.

This is a community-run project, not affiliated with Ping / T3 Code.

## Install a Shade

Run the CLI with Bun to preview a complete bundle before installing it:

```bash
bunx t3-shades@latest install tsaritsa --dry-run
```

Review the hashes, attribution, custom CSS and existing theme or wallpaper files, then run the install separately. Stop if any check fails; do not bypass verification or force an overwrite.

```bash
bunx t3-shades@latest install tsaritsa
```

After installation, select the Shade in T3 Code. The CLI does not apply it for you.

The package and hosted registry must be available. Local builds and tests do not confirm publication. If the release is unavailable, use a trusted source checkout as described below.

<details>
<summary>Source checkout, install locations and registry options</summary>

From a trusted checkout's repository root, run each command separately and stop if one fails:

```bash
bun install --frozen-lockfile
bun run build
bun packages/cli/dist/bin.js list --local
bun packages/cli/dist/bin.js info tsaritsa --local
bun packages/cli/dist/bin.js install tsaritsa --local --dry-run
```

After the checks pass, review the result, then run the separate installation with the same `--local` setting and destination. Compare the bundle hashes with the detail page because a checkout may use a different revision.

```bash
bun packages/cli/dist/bin.js install tsaritsa --local
```

The CLI writes `<id>.json` and any sidecar `<id>.<ext>` to `~/.t3/userdata/themes`, or the `--dir` you supply. `T3_THEMES_DIR` and `T3_USERDATA_DIR` also control the destination. Back up affected files. If files differ or stale sidecars exist, stop and agree how to preserve them before making changes.

Remote discovery uses the published Pages registry for `Celestial-0/t3-shades`. Downloads come from its immutable `sourceRevision` in the configured repository:

- `--repo` / `T3_SHADES_REPO` select the repository.
- `--branch` / `T3_SHADES_BRANCH` override the asset revision and must match the selected index.
- `T3_SHADES_REGISTRY_URL` changes only the index URL, including for custom domains. It does not switch asset downloads to the index's declared repository.

Keep the CLI version, selected source, working directory and destination environment settings the same for dry-run and install. If you use `--dir`, pass the same value to both commands. Review the reported create/update/unchanged/remove paths and validation warnings before installation; a preview does not lock files or authorize a later overwrite. For reproducible automation, also keep a reviewed registry snapshot at a trusted immutable index URL and pin the package version.

Derived palettes use canonical OKLCH. Update the client and regenerate the Registry together; mixed legacy/canonical swatches fail the CLI's strict integrity check. See [Core's palette derivation contract](packages/core/README.md#palette-derivation) for fallbacks, generated defaults and migration requirements.

Each detail page has a complete ZIP, individual files, the release command, a source-checkout fallback and an agent request you can copy. The request runs the same CLI: dry-run first, then installation after preservation checks and any required confirmation. It stops on package, registry, hash or validation errors. It never substitutes unverified downloads or runs contributor commands, and it asks separately before applying the Shade.

`bunx t3-shades@latest prompt tsaritsa` generates the same workflow with source and expected-hash details. From a built checkout, use `bun packages/cli/dist/bin.js prompt tsaritsa --local`. If clipboard access is blocked, select and copy the text manually.

</details>

Theme-code licenses and artwork rights are separate. Supplied fan-art metadata does not grant permission to redistribute an image. Local checks do not confirm artwork permission or rendering in T3 Code; see the [maintainer release checks](#maintainer-release-checks).

## Create a theme from an image

The CLI includes the create-t3-shade agent skill. Give it a local image, attachment or direct image URL, and your agent designs a palette and wallpaper styling. The CLI validates the saved files. It uses your existing agent and needs no separate model API key.

From a built source checkout, install the skill:

```sh
bun packages/cli/dist/bin.js skills install --dir .agents/skills --dry-run
```

Review the selected skill and destination, then run installation separately with the same parent directory:

```sh
bun packages/cli/dist/bin.js skills install --dir .agents/skills
```

Reload your agent's skills, then give it an image:

```text
$create-t3-shade /path/to/wallpaper.png
```

Use `/create-t3-shade` if your agent uses slash commands. By default, it creates a dark theme with your wallpaper. You can ask for darker panels, more purple accents or a palette without artwork. You do not need a GitHub account or registry submission for a personal theme.

<details>
<summary>Skill locations, generated files and direct installation</summary>

The default skill location is `.agents/skills/create-t3-shade` in the current directory. Use `--dir .claude/skills` or `--dir .cursor/skills` for another agent's skills parent. An absolute `--dir` supports a user-wide skills directory. Restart or reload the agent if needed.

The skill saves `<id>.json` beside a matching image in `./t3-shades/<id>/`, validates the palette/CSS and dry-runs installation. It installs when you ask. Select the theme separately in T3 Code and check how it renders there. Your agent needs image inspection to interpret the source.

To read the full instructions without installing the skill, run `bun packages/cli/dist/bin.js skills`. To install generated personal files directly:

```sh
bun packages/cli/dist/bin.js install my-shade --from ./t3-shades/my-shade --dir ./test-themes --dry-run
```

Review the changes and warnings, then install separately with the same source and destination:

```sh
bun packages/cli/dist/bin.js install my-shade --from ./t3-shades/my-shade --dir ./test-themes
```

The example uses a disposable `./test-themes` destination. To install into T3 Code's themes directory, replace that path in both commands with the actual directory. `--from` reads install-ready personal files without a registry. It checks theme/CSS/image bytes within the allowed limits and uses the same conflict protection and recovery transaction as registry installs. It cannot be combined with explicit registry source options. The source image and differing theme/sidecar files are preserved; review any overwrite separately.

These commands work in this checkout. Once a release containing the feature is published, use the equivalent prefix `bunx t3-shades@latest`. Local archive checks do not confirm npm availability. See the [CLI guide](packages/cli/README.md) and packaged [skill](packages/cli/skills/create-t3-shade/SKILL.md). To share a registry bundle, follow the separate [contribution workflow](CONTRIBUTING.md) with real attribution and artwork permission.

</details>

## Contribute an existing theme with your agent

Use the [contribute-t3-shade skill](packages/cli/skills/contribute-t3-shade/SKILL.md) to prepare an existing theme for registry review. From a built source checkout:

```sh
bun packages/cli/dist/bin.js skills install contribute-t3-shade --dir .agents/skills --dry-run
```

Review the preview, then install separately with the same selected skill and destination:

```sh
bun packages/cli/dist/bin.js skills install contribute-t3-shade --dir .agents/skills
```

Reload your agent's skills, then give it the theme's name, ID or source path:

```text
$contribute-t3-shade "Northern Lights"
```

The skill finds the files, asks for missing author, license and artwork details, and prepares one bundle. It runs the contribution checks and writes `.scratch/contribute-<id>/pr.md` with the results and any checks still needed. You choose whether to open a GitHub PR after reviewing the draft. Merging and publication follow the [maintainer approval process](CONTRIBUTING.md#one-actions-approval-for-new-shades-and-owner-updates). If artwork permission is unknown, obtain it or contribute the palette without artwork.

<details>
<summary>Contribution skill options</summary>

Use `/contribute-t3-shade` in agents with slash commands. To read the full instructions, run `bun packages/cli/dist/bin.js skills contribute-t3-shade`. The `skills install` options `--dir <skills-parent>`, `--dry-run`, `--json` and explicit `--force` work as they do for the creation skill.

The contribution page's Agent Contribution button copies an instruction that checks for the skill, installs it if needed and invokes it. The skill and contribution guide contain the full workflow. Once a release containing the skill is published, its install command can use `bunx t3-shades@latest`; local preparation does not confirm release availability.

</details>

## Browse locally

Use Bun to build the workspace and start the gallery:

```bash
bun install --frozen-lockfile
bun run build
bun run dev
```

Search the local catalog, preview palettes and download complete bundles. Previews use illustrative content and omit contributor CSS. Production output goes to `apps/web/out`; the site needs no database or runtime backend. See [apps/web/MARKETPLACE.md](apps/web/MARKETPLACE.md) for subpath hosting and shared app interfaces.

## Included Shades

<details>
<summary>View the included themes</summary>

Each included Shade has custom CSS and a wallpaper. Goku Perfected, Ken Kaneki Blood and Sasuke Amoled have dark palettes only; the others also have a light palette.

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

</details>

## Development

```bash
bun install
bun run build
bun run check
```

`check` builds the marketplace, verifies the built CLI command contract, runs tests, lint and typechecking, validates source bundles and verifies exported download bytes. See [TESTING.md](TESTING.md) before adding or reviewing tests.

Code and tests are grouped by feature. The [web README](apps/web/README.md) explains the app layout; the [Core](packages/core/README.md) and [CLI](packages/cli/README.md) READMEs cover package usage.

<details>
<summary>Workspace layout and build details</summary>

### Monorepo structure (Bun + Turborepo)

```text
t3-shades/
├── shades/<id>/             # Theme bundles: shade.json + theme.json + optional background.(jpg|png|webp)
├── registry/index.json      # Compiled deterministic catalog with swatches and SHA-256 hashes
├── packages/
│   ├── core/                # @t3-shades/core: schema validator, CSS/image safety checks, contrast checks, indexer
│   └── cli/                 # t3-shades CLI + creation/contribution agent skills
├── apps/
│   └── web/                 # Next.js + shadcn/ui gallery app
└── .github/workflows/       # Validation, protected approval and merged registry/Pages publishing
```

`bun run prepare:marketplace` regenerates the registry and downloads from validated source bundles. Tracked text uses LF line endings to keep hashes consistent across platforms.

Preparation derives downloads, ZIPs, Registry facts and palette/artwork previews from the same accepted original bytes. Core checks source safety and accepts images; preparation generates the artwork derivative. After staging, immediately before replacing output, it checks exact source fingerprints and complete bundle/collection membership against that attempt. If sources changed, including manifest whitespace, it refuses replacement and preserves the previous marketplace and Registry output. A retry captures the sources again and preserves the new stable originals.

This check does not lock the filesystem or create an atomic snapshot. It cannot detect every transient edit restored between observations or guarantee against later changes. Reviewed immutable source revisions and Publishing approval are still required.

Keep implementation and tests with the feature that owns the behavior, and import modules directly. Package indexes are the public Core and CLI interfaces. Web unit tests sit beside library modules; integration tests live under `apps/web/test`. Package tests live under each package's `test` directory. Scripts are grouped into `marketplace`, `packaging` and `publishing`.

Core and CLI builds emit JavaScript, declarations, source maps and required JSON into their own `dist` directories. Build Core before a direct CLI build; the root Turbo build handles this order. Each build clears only its package's `dist`, and Turbo runs an uncached `clean:dist` prerequisite before compilation or cache restoration to prevent stale output. Builds preserve `dist-test`; the separate `clean` command removes both output directories.

After building, run `bun pm pack --dry-run --ignore-scripts` inside a package to inspect its contents without creating an archive or running lifecycle scripts. `bun run pack:cli` and `bun run verify:cli-release` prepare and check release archives; release CI runs them too.

See [apps/README.md](apps/README.md) for gallery architecture and [CONTRIBUTING.md](CONTRIBUTING.md) for contribution instructions. Open a GitHub PR or send your complete bundle to a maintainer, who submits it with your original attribution. The marketplace has no accounts, payments or website uploads.

</details>

## Maintainer release checks

Before publishing, confirm artwork sources, redistribution permission and attribution separately from theme-code licenses. Test the installed Shade in the T3 Code version you intend to report, including both declared appearances, custom CSS, sidecars and reduced motion. Palette illustrations and local tests do not establish exact rendering or compatibility.

<details>
<summary>Release validation checklist</summary>

Run `bun install --frozen-lockfile` and `bun run check` from a clean release checkout. Review the regenerated registry, original source bytes, ZIP contents and exported download hashes. Check gallery navigation, filters, clipboard recovery and keyboard behavior in both site appearances and narrow layouts. For subpath hosting, rebuild and verify with the same `NEXT_PUBLIC_BASE_PATH`; see the [marketplace build guide](apps/web/MARKETPLACE.md#build-and-cache-boundary).

Package publication requires a separate check: run `bun run verify:cli-release --public` from a prepared trusted checkout. Passing local archive checks does not mean the public check has passed.

</details>

### Publish the static marketplace

<details>
<summary>Website approval, deployment and recovery</summary>

New Shades and owner updates run checks, wait for Celestial-0's Actions approval, then merge and publish from that revision. Maintainer-authored PRs follow the same process. The controller rechecks the revision and approval before merging. Publication rebuilds the merged source on a read-only runner and deploys the verified artifact without pushing a generated registry commit.

Configure the `shade-approval` environment, required checks/status, strict branch freshness and GitHub Pages before activation. Keep `github-pages` free of a second reviewer requirement. See [maintainer setup and recovery](CONTRIBUTING.md#maintainer-publication) for the settings and hosted checks.

Successful Validate Shades & Packages runs for pushes to `main` also trigger website deployment automatically. Publication checks the successful run and its exact source revision before building and again before deploying. PR validation and failed runs do not trigger this path.

The deployed `/marketplace/registry.json` and site share one publication artifact. CLI discovery uses that hosted registry and its immutable source revision, keeping the configured repository and hash checks. For the initial release or a failed-publication retry, Celestial-0 can dispatch Publish Static Marketplace on current `main`. If publication rejects stale source or changed authority, start a fresh run on current `main`.

Other static hosts can serve `apps/web/out` with the configured prefix, index routes and `404.html`. Hosting settings, live deployment and artwork permission require separate verification. Removing a Shade and publishing again withdraws it from the current website; it cannot revoke earlier downloads, Git history or third-party caches.

</details>

### Release the CLI

<details>
<summary>npm setup, package publication and recovery</summary>

Pushing to `main` runs Validate Shades & Packages, then publishes a new matching stable version of `@t3-shades/core` and `t3-shades` to npm. The workflow validates the full revision before preparing two archives. A separate GitHub-hosted job verifies and publishes those exact archives with npm trusted publishing (OIDC). It does not install dependencies or rebuild on the publisher. Core is published and confirmed visible before CLI. A final read-only job checks npm and dry-runs the public Shades. GitHub and npm update in sequence; publication is not atomic across the two packages.

Configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers) once in each npm package's Settings > Trusted publishing:

- Provider: GitHub Actions.
- Organization or user: `Celestial-0`; repository: `t3-shades`.
- Workflow filename: `validate-pr.yml` (filename only).
- Environment name: leave empty; this job does not use a GitHub environment.
- Allowed actions: enable `npm publish` for direct publication.

GitHub Actions OIDC handles publication without an npm token secret. The workflow uses Node 24 and checks for npm 11.5.1 or later. Bun installs dependencies, builds, packs and tests the workspace; npm publishes the archives. The workflow file must exist in `.github/workflows/` on GitHub. Configure npm package access separately as a one-time step.

For a new npm release, bump both package versions together, keep workspace versions and Bun lock metadata aligned, then push once. The package manifests determine the intended matching stable version. Pushes with an already-published version skip npm publication; source changes do not overwrite npm versions. Prereleases need a separate non-`latest` release process. Shade approval and Pages deployment remain separate from npm publication.

A newer push does not cancel an in-flight push release. Each accepted npm publication has five minutes to become publicly visible; only visibility reads are retried. If publication fails after Core succeeds, choose Re-run failed jobs on the same Actions run within its 14-day artifact retention period. The publisher checks Core's integrity and publishes only the missing CLI from the saved archives.

Conflicting bytes, registry errors or attempts to move `latest` backwards stop publication. If both versions already exist, archives and tags stay unchanged. If only public verification fails, rerun that job; it does not republish either package.

To prepare and check a release locally:

```sh
bun install --frozen-lockfile
bun run check
bun run pack:cli
bun run verify:cli-release
bun run verify:cli-release --smoke
bun run publish:cli
```

`pack:cli` rebuilds Core before CLI and writes verified archives plus `release.json` to the ignored `dist/releases/` directory. It checks package identities, exports, licenses, runtime dependencies and executable metadata. Bun resolves the CLI's `workspace:*` dependency to the matching Core version in the archive. Each package's direct `prepack` hook also rebuilds its output; build Core first when packing CLI directly. The code packages contain no Shade bundles or artwork.

`verify:cli-commands` runs the existing executable contract against `packages/cli/dist/bin.js` after a build. It is part of `check` and read-only CI; missing or broken built output fails without falling back to source. Core must already be built for source CLI tests, and tests do not compile or install dependencies themselves.

`verify:cli-release` checks the original archives against the manifest's byte lengths, SHA-256 and SHA-512 integrity and inspects package structure without network requests. Its default mode does not execute the packed bin. Add `--smoke` to relocate those exact archives outside the checkout and run the packaged CLI with matching extracted Core. The smoke creates real hardlinks for all four bundled skill resources, checks parent/scoped help and singular-command rejection, and reads, previews, installs and reinstalls both skills. It compares every installed companion with the candidate bytes, preserves local edits on conflict and checks forced updates preserve neighboring files. It also retains fixture registry generation, palette defaults, real Sharp image decoding, a Shade install preview with an absent destination and a JSON failure. `--dir <directory>` selects the prepared candidate for both verification and smoke.

Smoke reports its tested runtime/platform, hardlink layout and the versions/paths of declared third-party dependencies reused from the installed development graph. The archive-backed hardlink fixture runs the candidate's declared bin; it does not perform a Bun global/bunx installation, fresh dependency resolution, generated package-manager shim execution or public npm verification. Canonical-main read-only release validation runs it before uploading the original archives. PR validation also prepares and smokes exact candidate archives on Ubuntu and Windows in separate read-only jobs, alongside the built command checks.

By default, `publish:cli` performs a read-only npm preflight: it reports which packages would publish without writing anything. The workflow uses `publish:cli --publish` after validation. Preserve the reviewed archives and confirm npm access and the intended bundle source before publication. An authorized maintainer can also publish those original archives manually, Core first, then CLI. Replace the quoted placeholders below with the archive filenames recorded in `dist/releases/release.json`:

```sh
bun publish "./dist/releases/<core-archive-from-release.json>" --access public --tag latest
bun publish "./dist/releases/<cli-archive-from-release.json>" --access public --tag latest
bun run verify:cli-release --public
```

Publish those exact archives without repacking; equivalent extracted files cannot reconstruct an earlier archive's byte identity. Public verification is read-only. It checks both exact npm versions, archive integrity, runtime dependency/executable metadata and both `latest` tags, then uses the checkout's CLI source functions to dry-run every configured remote Shade in a disposable destination. This remote source check retains all hash, palette and raster checks; it does not launch the published package through `bunx`, test a fresh dependency resolution or prove relocated execution. Advertise availability only after the public check passes for the source users will install from.

Source overrides remain available through `--repo`, `--branch`, `T3_SHADES_REPO`, `T3_SHADES_BRANCH` and `T3_SHADES_REGISTRY_URL`. A custom index URL does not rebase asset downloads; use the trusted repository and asset revision matching that index. A branch override alone does not freeze discovery. Verifying an override source does not verify the default source advertised by commands without overrides.

</details>
