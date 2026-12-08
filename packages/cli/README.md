# t3-shades

Install, inspect, validate and pack community Shades for T3 Code. Requires Bun 1.2 or later.

The primary released installation command is:

```sh
bunx t3-shades@latest install tsaritsa --dry-run
```

Review the expected bundle hashes, validation warnings and reported create/update/unchanged/remove paths. Then run installation separately with the same CLI version, source, working directory and destination settings:

```sh
bunx t3-shades@latest install tsaritsa
```

These commands require the CLI package and its matching `@t3-shades/core` dependency to be published and the configured registry to be reachable. Preparing this source checkout does not confirm public availability. From a trusted checkout, run `bun install --frozen-lockfile` and `bun run build`, then preview:

```sh
bun packages/cli/dist/bin.js install tsaritsa --local --dry-run
```

After successful checks and review, install separately with the same `--local` setting and destination:

```sh
bun packages/cli/dist/bin.js install tsaritsa --local
```

The default registry is `https://celestial-0.github.io/t3-shades/marketplace/registry.json`. It pins downloads to its published source revision in the configured `Celestial-0/t3-shades` repository. Use `--repo owner/repository` for another repository's Pages registry, or `T3_SHADES_REGISTRY_URL` for a custom index location/domain. `--branch revision` or `T3_SHADES_BRANCH` explicitly override the source revision; use settings matching the selected index. `T3_SHADES_REPO` remains supported. A custom index URL cannot change the configured repository used for theme/artwork downloads.

Use the same `--dir <themes-directory>` value on both commands to select a disposable or custom destination. Otherwise the CLI uses `T3_THEMES_DIR`, `T3_USERDATA_DIR/themes`, then `~/.t3/userdata/themes`; keep the environment unchanged between preview and installation. Existing differing theme or sidecar files are preserved unless you deliberately request `--force`. SHA-256 checks, schema/CSS checks, canonical palette checks and raster validation are mandatory. A dry-run validates without writing and does not lock source or destination state; installation checks them again. Stop on failure and preserve existing files. Installation does not apply the Shade. Apply it separately in T3 Code after review.

```sh
bunx t3-shades@latest list
bunx t3-shades@latest info tsaritsa
bunx t3-shades@latest prompt tsaritsa
bunx t3-shades@latest uninstall tsaritsa --dry-run
```

Run `--help` for the complete command set. Maintainers prepare both release archives with `bun run pack:cli` from the repository root, then verify them with `bun run verify:cli-release`. See the [repository release instructions](https://github.com/Celestial-0/t3-shades/blob/main/README.md#release-the-cli) for publication order and the separate public-release checks. No package preparation command publishes a package or establishes artwork redistribution permission.

## JSON outcomes

Successful `--json` commands write one JSON document to stdout and leave stderr empty. Validation that completes with errors or warnings also writes its complete report to stdout and exits 1 when the effective validation result fails. A failure that prevents the requested operation emits one diagnostic document to stderr, leaves stdout empty and exits 1:

```json
{
  "schemaVersion": 1,
  "error": {
    "code": "LOCAL_CONFLICT",
    "message": "File /path/to/frost.json has local differences.",
    "hint": "Preserve the existing file or explicitly review the operation with --force.",
    "details": { "path": "/path/to/frost.json", "effect": "none" }
  }
}
```

The error schema is versioned independently of the package. Codes identify the failure category; optional hints and details retain known paths, source identity, validation issues and managed-file effects. Effects are `none`, `rolled-back`, `published`, `recovery-required` or `unknown`. Unknown failures retain `unknown` rather than claiming the operation made no changes. Human diagnostics go to stderr. Exit status remains 0 for success and 1 for unsuccessful usage, validation or workflow outcomes.

## Create a personal theme from an image

This package ships the `create-t3-shade` agent skill and its [theme reference](skills/create-t3-shade/theme-reference.md). From a source checkout, build first and use:

```sh
bun packages/cli/dist/bin.js skills install --dir .agents/skills --dry-run
```

Review the selected skill and destination, then install separately with the same parent:

```sh
bun packages/cli/dist/bin.js skills install --dir .agents/skills
```

The default is `<current-directory>/.agents/skills/create-t3-shade`. `skills install [skill-name] --dir <skills-parent>` chooses another agent's project or user skills directory, such as `.claude/skills` or `.cursor/skills`; it appends the selected skill name. It preserves local edits unless `--force` is explicit, supports `--dry-run` and `--json`, and does not use the themes-directory environment variables. `skills [skill-name]` prints all instruction files for that skill without writing anything. Omitting the name still selects `create-t3-shade`. Run `skills --help` to see both operations and `help skills install` for installation options.

Reload your agent's skills, then invoke `$create-t3-shade /path/to/wallpaper.png` (or `/create-t3-shade` in agents with slash commands). The agent interprets the image, authors a dark palette and wallpaper CSS by default, and validates the result. It also accepts attachments, direct image URLs and follow-up refinements. Creation saves personal files and dry-runs installation; it installs only when requested. Selecting the theme in T3 Code remains a separate step.

The self-contained guidance adds Apple-inspired restraint and frontend polish: a cohesive image-derived palette, subtle depth, readable materials and clear focus/selection states. No additional design skills are needed.

Personal files do not need registry metadata or a GitHub author:

```text
my-output/
  my-shade.json
  my-shade.png
```

```sh
bun packages/cli/dist/bin.js validate ./my-output/my-shade.json --strict --json
bun packages/cli/dist/bin.js install my-shade --from ./my-output --dir ./test-themes --dry-run --json
```

After successful checks, review warnings and destination changes. Then install separately with the same `--from` and `--dir` values:

```sh
bun packages/cli/dist/bin.js install my-shade --from ./my-output --dir ./test-themes --json
```

The example uses a disposable `./test-themes` destination; replace that path in both commands with the actual themes directory to install into T3 Code. `--from` is a directory of `<id>.json` and at most one matching JPEG, PNG or WebP sidecar. It reads bounded regular files, validates the same original JSON/CSS/image bytes it installs, normalizes `.jpeg` to `.jpg`, and reuses destination conflict protection and recovery. Palette warnings appear in the result. Dry-runs create no destination. Registry discovery is skipped, including registry environment overrides; explicit `--local`, `--repo` and `--branch` are incompatible. Local files have no independent registry hash; existing registry installs retain mandatory SHA-256 and metadata checks. `--no-verify` remains unsupported.

The commands above describe this checkout. After a release containing them is published, use `bunx t3-shades@latest` as the prefix outside a checkout. Preparing archives does not publish that release. Image interpretation depends on the user's agent, and successful validation does not establish exact T3 Code rendering. Use the existing `pack` workflow only when explicitly preparing a contribution, with real author and artwork declarations.

## Prepare a reviewed contribution

Install the separate [contribution skill](skills/contribute-t3-shade/SKILL.md), including its [PR template](skills/contribute-t3-shade/pr-template.md), from a built checkout:

```sh
bun packages/cli/dist/bin.js skills install contribute-t3-shade --dir .agents/skills --dry-run
```

Review the preview, then install separately with the same skill and destination:

```sh
bun packages/cli/dist/bin.js skills install contribute-t3-shade --dir .agents/skills
bun packages/cli/dist/bin.js skills contribute-t3-shade --json
```

The destination is `.agents/skills/contribute-t3-shade`. Reload your agent's skills and invoke `$contribute-t3-shade "Northern Lights"` (or `/contribute-t3-shade`). Supply an existing theme name, ID or path. The skill finds its JSON/sidecar, asks for missing identity and rights facts, preserves source files and update metadata, prepares one bundle, and records actual validation and T3 Code testing limitations. It needs a trusted source checkout for the contribution checks.

The default result is the bundle and an untracked local PR draft at `.scratch/contribute-<id>/pr.md`. Opening a GitHub PR requires an explicit response choosing GitHub after local preparation. Maintainer approval and publication remain governed by [CONTRIBUTING.md](https://github.com/Celestial-0/t3-shades/blob/main/CONTRIBUTING.md). Once a release containing this skill is published, the equivalent install command is `bunx t3-shades@latest skills install contribute-t3-shade`; source/archive checks do not confirm npm availability.
