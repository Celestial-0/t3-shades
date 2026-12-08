# Publish a Shade

Prepare a complete Shade bundle and validate it locally. Submit it through a GitHub pull request, or send it to a maintainer for review. New Shades and original-owner updates can merge and publish after checks and Celestial-0's protected Actions approval. This guide is also available on the website. The gallery is statically hosted, with no marketplace accounts, payments or website uploads.

## Get a source checkout

Ask the maintainers for the repository URL. This local implementation has no confirmed public remote or clone URL. Once the repository is available, fork it on GitHub, copy your fork's clone URL and clone it into a local folder. Create a contribution branch from the current upstream base branch before editing.

Run the commands below from the source checkout root using Bun 1.4.5, the version pinned by this workspace. If you cloned into a folder named `t3-shades`, start with:

```bash
cd t3-shades
bun install --frozen-lockfile
bun run build
bun packages/cli/dist/bin.js --help
```

These commands build and run the CLI from your checkout. Publishing the CLI package and configuring the default remote registry require separate release steps. Do not assume `bunx t3-shades` is published or points at this project. Work locally until the maintainers confirm where to submit a PR.

## Prepare a contribution with your agent

Click Agent Contribution to copy a short skill bootstrap instruction. It checks whether `contribute-t3-shade` is available, installs it when needed, reloads the available skills and invokes it for your theme's name, ID or source path. The instructions below are also available if you prefer to install and invoke the skill yourself.

After building the source checkout, preview the contribution skill installation:

```bash
bun packages/cli/dist/bin.js skills install contribute-t3-shade --dir .agents/skills --dry-run
```

Review the selected skill and destination, then install separately with the same parent directory:

```bash
bun packages/cli/dist/bin.js skills install contribute-t3-shade --dir .agents/skills
```

Reload your agent's skills, then provide the name, ID or source path of an existing theme:

```text
$contribute-t3-shade "Northern Lights"
```

Use `/contribute-t3-shade` if your agent uses slash commands. The skill finds the actual theme files, asks for missing author/license/artwork information, preserves existing source files and update metadata, prepares one Shade bundle and runs the checks below. It writes a local PR draft at `.scratch/contribute-<id>/pr.md` with evidence and any blockers. GitHub submission requires an explicit choice after the draft is ready; maintainer approval still governs merging and publication. A name alone does not establish artwork rights or generate a replacement theme.

The default install location is `.agents/skills/contribute-t3-shade`. Supply `--dir .claude/skills` or another skills parent for your agent, or inspect the instructions with `bun packages/cli/dist/bin.js skills contribute-t3-shade`. Use the source-checkout command until a release containing the skill is published; package availability is not established by local verification.

## Export and pack an existing theme

T3 Code themes normally live in `~/.t3/userdata/themes` (`.t3/userdata/themes` under your user profile on Windows). Back up your work, then copy the theme into a separate `theme-export` folder in the checkout as `my-shade.json`. If it has a sidecar, name it `my-shade.jpg`, `my-shade.jpeg`, `my-shade.png` or `my-shade.webp`, and keep exactly one. Replace `my-shade` and `your-github-login` throughout these examples with your portable ID and real GitHub login.

### Pack a palette without artwork

```bash
bun packages/cli/dist/bin.js pack my-shade --dir ./theme-export --out . --author your-github-login --license MIT
```

The command reads the exported theme and writes `shades/my-shade/`. `--dir` selects the source themes folder; omit it only to read the default T3 Code themes folder. Set `--out` to the checkout root (or a folder named `shades`), not the final ID folder. Supply `--author` explicitly so the workflow does not rely on an inferred owner. Choose a theme-code `--license` you have the right to grant. `--name` and `--tagline` are optional overrides.

### Pack a theme with artwork

Use the following declarations only if you created the artwork and can release it under CC0-1.0. Otherwise, replace both values with the actual source and distribution permission before running the command. Passing validation does not establish permission.

```bash
bun packages/cli/dist/bin.js pack my-shade --dir ./theme-export --out . --author your-github-login --license MIT --artwork-license "CC0-1.0" --artwork-source "Original artwork by your-github-login"
```

Packing a sidecar requires both `--artwork-license` and `--artwork-source`; the packer does not infer artwork rights. It has no `--artwork-credit` or `--tags` CLI option. Edit `artwork.credit`, tags, description and any declared compatibility in `shade.json` afterward, then inspect every generated file. The packer refuses an existing output folder unless you pass `--force`. Back it up and review the differences before replacing it.

## Author a bundle manually

Create `shades/my-shade/` with `theme.json`, `shade.json` and, optionally, one canonical `background.jpg`, `background.jpeg`, `background.png` or `background.webp`. Use regular files only. Subdirectories, symlinks, submodules, extra preview images and executables are not allowed. Keep generated registry and website artifacts out of a Shade PR.

### Theme palette

Save this minimal example palette as `shades/my-shade/theme.json`. It illustrates the authoring format and makes no claim about tested T3 Code compatibility.

```json
{
  "version": 1,
  "name": "My Shade",
  "appearance": "dark",
  "colors": {
    "canvas": "#101418",
    "surface": "#1b232b",
    "text": "#f4f7fa",
    "textMuted": "#bac7d5",
    "accent": "#a4c8ff",
    "accentForeground": "#101418"
  }
}
```

Set `version` to `1` and `appearance` to `dark` or `light`. The `colors` map must contain at least one supported role; T3 Code supplies fallbacks for unspecified roles. Optional top-level `canvas` and `accent` must also be literal colors. Add `variants.light` to a dark theme (or `variants.dark` to a light theme) to supply nonempty role overrides for the opposite appearance. Other roles retain the base colors.

Use literal colors such as hex, named colors, `rgb()`, `hsl()` or `oklch()`. Do not use `var()`, `currentColor`, system colors, inherited values, expressions or object keys outside the supported roles. Low contrast produces warnings. Review the actual UI; passing validation does not guarantee accessibility.

### Registry metadata

Save this example as `shades/my-shade/shade.json`, replacing the owner and date with your real login and creation date. The name must match `theme.json` exactly. This palette-only example has no artwork metadata.

```json
{
  "schemaVersion": 1,
  "id": "my-shade",
  "name": "My Shade",
  "tagline": "A dark palette with a pale blue accent.",
  "description": "A minimal palette example for local authoring.",
  "author": { "github": "your-github-login" },
  "tags": ["dark", "minimal"],
  "license": "MIT",
  "createdAt": "2026-12-03"
}
```

Required metadata includes `schemaVersion: 1`, ID, name, tagline, `author.github`, tags, a theme-code license and a real `YYYY-MM-DD` creation date. Names must be 1 to 48 characters, taglines 1 to 120, optional descriptions 1 to 400 and license declarations 1 to 200. Use 1 to 8 distinct lowercase slug tags, each 1 to 24 characters (`^[a-z0-9][a-z0-9-]{0,23}$`). Optional `author.name` must be 1 to 120 characters, and `author.url` must be a valid HTTP(S) URL without credentials. Optional `compatibility` may contain only `t3CodeVersion` (1 to 120 characters). Report the version you tested; the field does not guarantee compatibility.

### Portable IDs and filenames

For a reviewed contribution, use 1 to 48 lowercase ASCII letters, digits and single separating hyphens, for example `my-shade` (`^[a-z0-9]+(?:-[a-z0-9]+)*$`). The core ID validator accepts `^[a-z0-9][a-z0-9-]{0,47}$`. Trusted PR paths require the stricter slug form, so avoid repeated or trailing hyphens. The manifest ID and folder name must match.

Never use `system`, `light`, `dark`, `grove`, `ocean`, `ember`, `iris`, any `t3-` prefix, or Windows device names `con`, `prn`, `aux`, `nul`, `com0` through `com9`, `lpt0` through `lpt9`, `conin`, `conout`. Uppercase, spaces, dots, slashes and platform-specific paths are also prohibited.

Source bundles use `shades/my-shade/theme.json` and `background.<ext>`. Installed files and install-ready downloads use `my-shade.json` beside `my-shade.<ext>` in the T3 Code themes folder. The packer normalizes a `.jpeg` sidecar to `background.jpg`; install-ready JPEG downloads use `my-shade.jpg`. Rename a source file such as `background.png` before copying it into the themes folder. Keep the theme JSON and sidecar together. `shade.json` holds registry metadata and is not the installed theme.

Marketplace downloads use `_manifest.json` for metadata and `_preview.webp` for the illustrative preview. Neither name can conflict with a valid Shade ID. To validate a downloaded bundle, create a separate staging directory named after the ID. Copy `<id>.json` as `theme.json`, `_manifest.json` as `shade.json`, and the sidecar as its manifest's canonical `background.<ext>`. Follow the included `INSTALL.txt` for validation, backups and separate confirmation of installation and application.

### Supported color roles

Only these roles are accepted in `colors` and variant maps:

```text
canvas chrome toolbar toolbarForeground toolbarBorder toolbarControl
toolbarControlForeground toolbarControlHover surface surfaceRaised surfaceOverlay
text textMuted border input focus accent accentForeground secondary secondaryForeground
muted mutedForeground placeholder secondaryLabel iconMuted
error errorForeground errorSurface warning warningForeground warningSurface
update updateForeground updateSurface accentSurface accentSurfaceForeground
messageSurface messageForeground messageAction messageActionForeground messageActionHover
codeBackground codeForeground searchMatchBackground searchMatchForeground
searchMatchActiveBackground searchMatchActiveForeground
sidebar sidebarForeground sidebarMutedForeground sidebarControlSurface
sidebarRowHover sidebarRowActive sidebarRowSelected sidebarBorder
terminalBackground terminalForeground terminalCursor terminalSelection
terminalScrollbar terminalScrollbarHover
```

## Check CSS and image safety

Optional `css` is a JSON string of at most 100,000 characters. The serialized size limit is 512 KiB for `theme.json` and 32 KiB for `shade.json`. CSS cannot use `@import`, `image-set()` (including the WebKit form), legacy `expression()` or `behavior:`, or external/file URLs. Only `url(data:image/...)` and `url(#id)` pass the URL rule. These checks reduce risk but do not provide a sandbox or a full CSS security audit. Review custom CSS before applying it locally.

For a sidecar, reference `var(--theme-background-image)` directly in the CSS property, without wrapping it in `url()`. For example, a `css` string can contain:

```css
[data-workspace-area="conversation"] {
  background-image: var(--theme-background-image);
}
```

If you add animation, include a `@media (prefers-reduced-motion: reduce)` rule that disables it, and test reduced motion in T3 Code. Missing reduced-motion handling produces a warning; validation does not prove an animation is safe. Gallery previews never execute contributor CSS and are labelled as palette/artwork approximations with illustrative content. Check custom styling and every variant in T3 Code, and report what you tested in the PR.

You may include one JPEG, PNG or WebP sidecar. Its extension must match valid image bytes and structure; SVG and renamed non-image files are not supported. Images must be at most 16 MiB, no more than 16,384 pixels on either dimension and no more than 40,000,000 total pixels. Images above 4 MiB produce a compression warning, so aim below that size. Metadata must name the actual canonical file.

## Record artwork permission separately

`license` covers theme code. It does not license a wallpaper. For every sidecar, add an `artwork` object to `shade.json` with `file` (the canonical background filename), `license` (actual distribution permission, 1 to 200 characters), `source` (the real origin, 1 to 400 characters) and, when required by the rights holder, `credit` (1 to 400 characters). Source links must be valid HTTP(S) URLs; a plain-text source description is also accepted. When adapting someone else's work, keep author, source, permission and credit accurate, and provide permission evidence for maintainer review.

Use only artwork you created and can license, or artwork with permission for redistribution in this public registry and its downloads/previews. A source link, credit, fan-art label or MIT theme license alone does not grant distribution permission. If permission is uncertain, omit the sidecar, its artwork block and wallpaper-dependent CSS, or obtain clearance before submission. Redistribution clearance for the bundled wallpapers is unconfirmed. Their presence in this checkout grants no permission to reuse or publish them.

## Validate and review locally

After packing or editing a bundle, validate the complete folder and run the workspace checks from the checkout root:

```bash
bun packages/cli/dist/bin.js validate shades/my-shade
bun packages/cli/dist/bin.js validate shades/my-shade --strict --json
bun run build
bun run test
bun run lint
bun run typecheck
bun run validate
bun run verify:export
```

The normal validator fails on errors; `--strict` also fails on warnings. Fix warnings where possible, and explain any remaining contrast, artwork size or motion warnings. `bun run validate` checks all local Shades. The build regenerates the catalog and same-origin artifacts before compiling the static website. Do not hand-edit or commit `registry/index.json`, generated catalog files or website output in a community Shade PR. Passing these checks does not establish artwork clearance or actual T3 Code compatibility.

## Submit a reviewed GitHub PR

CI derives the PR category from immutable changed paths and reports it in the Actions summary. A maintenance PR changes no `shades/` files: code, tests, documentation, dependencies and workflow changes run normal build/test/lint/typecheck checks without a Shade scope exception or protected Shade approval. Explicit bundle validation runs for Shade-only and mixed PRs, and for pushes to main. Code builds still regenerate the existing catalog for the website. Deletions and both sides of a rename count as changed paths; labels and template selections cannot hide a Shade change.

Use the maintenance PR template for maintenance work and the Shade template for submissions. A Shade-only PR changes bundle files; a mixed PR changes both bundles and other files. Mixed changes retain the scope and ownership rules below and cannot enter automatic submission approval.

Once the maintainers confirm the upstream repository, commit only one `shades/<id>/` directory on your branch, push to your fork and open a PR against the upstream base branch. Include the Shade ID, palette/variants and CSS behavior you tested in T3 Code, artwork source/permission/credit, validation output and any remaining warnings.

For a normal community PR:

- Change exactly one Shade. Do not include infrastructure, docs, lockfiles, workflows or generated registry files. Mixed PRs are still checked; extra files do not bypass Shade policy.
- For a new Shade, `author.github` must match the PR author. Updates and deletions require the original owner recorded in the current trusted base. Editing the owner in your PR does not authorize the change. Keep original attribution unless an authorized ownership transfer is reviewed.
- Merge the latest base into your branch before review. CI rejects a stale base. New commits change the PR head and require a new validation run and approval.

### One Actions approval for new Shades and owner updates

After read-only checks pass, the controller checks the live PR, revision, owner and complete bundle. Celestial-0 reviews the diff, actual T3 Code behavior and artwork evidence, then selects Review deployments > Approve and deploy for `shade-approval` in Actions. Maintainer-authored PRs use the same process.

The controller verifies the approval and unchanged submission, merges the approved head, then publishes the registry and site from the merge revision. Deletions, renames, ownership transfers, multiple-Shade edits, unrelated files and override-label PRs require manual maintenance. A changed head, stale base or superseded validation needs fresh checks and approval. Controller reruns cannot reuse an approval. Maintainer setup and recovery are described below.

### Maintainer exceptions and required checks

Maintenance-only PRs need neither exception label nor a second maintainer's Shade approval. `override-scope` permits mixed infrastructure/Shade changes or multiple Shade IDs. Ownership checks still apply. `override-ownership` permits a nonowner update/deletion or an author transfer, while keeping the one-Shade/no-infrastructure scope rule. A PR crossing both boundaries requires both labels.

Each override requires an `APPROVED` review of the exact current PR head by someone other than the PR author with `write`, `maintain` or `admin` permission. A label alone, self-approval, a comment, an older-head approval or approval from a read-only collaborator is insufficient. Approve first, then apply the label. If the label is already present, rerun the workflow or remove and reapply it after approval. New commits require fresh current-head approval and another run. Review changes alone do not trigger this workflow. After approval is withdrawn or dismissed, rerun or relabel so the checks reflect the current review state.

Neither label permits symlinks, submodules, malformed manifests or failed bundle validation. Trusted policy inspects immutable Git objects using the current base policy and never executes contributor code. After policy passes, validation runs on a separate read-only runner without write credentials. Maintainers must configure branch protection/rulesets to require `Trusted contribution policy`, `Read-only validation`, `Shade submission approved` and an up-to-date branch. For a verified maintenance-only PR with successful code checks, the trusted controller marks the legacy `Shade submission approved` context as successful with the description `Not required: maintenance PR changes no Shade bundles`, then exits without an environment approval, merge or publication. This preserves the existing required-check configuration without treating maintenance as a Shade submission. Mixed and other manual-only Shade changes still require the owner-controlled exception path; they do not receive that not-required status. Normal repository review/protection rules continue to apply.

Policy and the controller execute trusted main code. Adopt this routing change once through the repository owner's maintenance path before expecting an existing PR to use it; changing a PR's own policy files does not bootstrap trust. Local checks do not configure repository protection or establish hosted behavior.

## Release gates

An approved automatic submission merges and publishes its verified registry/site without a separate release click. Source files and raw GitHub downloads may already be public after a merge; the workflow controls registry refresh and website deployment. A successful local build does not complete hosted activation, public registry/repository configuration, CLI package publication, required GitHub protection settings or artwork redistribution review.

## Send a bundle to a maintainer

If you cannot open a PR, use the contact channel listed by the upstream repository to send a maintainer the complete source bundle: shade.json, theme.json and an optional canonical background file. Include your GitHub login for author.github, the artwork's actual source and redistribution permission, validation output and any compatibility checks. This local implementation does not supply a contact address or upload service.

The maintainer inspects and validates the files, then opens a PR that preserves your author.github and artwork attribution. Because the PR author differs from the bundle owner, the maintainer must follow the override-ownership process above, including a different authorized reviewer's approval of the exact PR head. Multi-Shade or mixed-infrastructure PRs also require override-scope. Sending files requests a review; it grants no permission to publish and does not guarantee acceptance. Keep private content out of public issues and repositories.

## Maintainer publication

New Shades and owner updates publish after Celestial-0's Actions approval and merge. CI builds, tests, lints, typechecks and verifies the bundles, static routes, download hashes and ZIP contents. The registry and site deploy together from that artifact. No generated index is pushed to main; CLI discovery uses the published registry's immutable source revision.

### GitHub setup

Install the reviewed workflows on the default branch, main, and configure the repository before accepting submissions:

- Enable Actions and squash merging. Keep PR validation read-only and allow the approval workflow its declared job permissions. The supplied workflows use GITHUB_TOKEN and need no personal access token.
- Create the shade-approval environment with Celestial-0 as its only required reviewer. Allow self-review, disable administrator bypass and restrict deployments to main. Missing or changed environment protection blocks the controller.
- Require PRs, an up-to-date branch, the Trusted contribution policy and Read-only validation checks, and the Shade submission approved status on main. The last status means protected approval for an eligible Shade submission, or not required for verified maintenance-only changes. Bind required evidence to the GitHub Actions integration where supported. The status must apply to the PR head; the controller's own check runs against the default branch. A native PR-review requirement would prevent the sole maintainer from approving their own PRs.
- Keep mixed changes, ownership transfers and other manual-only Shade work on a separate owner-controlled maintenance path. Maintenance-only PRs use code checks and the controller's not-required status. Any exception bypass belongs to the repository owner, never the automation token.
- Select GitHub Actions as the Pages source. Restrict the github-pages environment to main and leave it without an additional reviewer requirement for one approval total. The workflow reads existing Pages metadata; it does not enable hosting.
- Check plan and organization support for environment reviewers, required statuses and fork workflows. GitHub may separately require permission to run a first-time contributor's checks.

Changing the approver requires matching policy and environment changes, followed by hosted verification. Local checks do not configure or verify these settings.

### First publication and recovery

After a successful Validate Shades & Packages run for a push to main, Publish Static Marketplace automatically builds and deploys that exact revision. Both publication gates verify the validation run's repository, workflow, event, branch, source and attempt through GitHub, and require the source to remain current main. Failed runs and PR validation cannot authorize this path. Maintenance PRs still need normal review and merging before their main revision can deploy.

Celestial-0 can open Actions, select Publish Static Marketplace, choose Run workflow and select main for initial publication or recovery. The optional source SHA must equal current main. Both the original and rerun actors must be Celestial-0 with live maintain/admin access. This recovery path does not reuse a controller approval or publish npm packages.

A failed build or freshness check leaves the previous deployment in place. If main advances, start a fresh run at current main. The REST merge request guards the PR head atomically, so strict branch freshness protection is still required for the base. The final freshness check and Pages activation are separate operations; serialize releases and verify the deployed revision.

### Verify hosted automation

Before enabling community submissions, exercise a fork author's new Shade, an original owner's update and a maintainer-authored PR. Confirm the required check names and commit associations, and that missing approval prevents merging. Test invalid bundles, extra files, ownership changes, multiple Shades, missing protection, another reviewer, bypass attempts and controller reruns; none should merge automatically. Change the head or base after approval, supersede validation and cancel a required job to check stale-evidence rejection.

Confirm that publication builds the returned merge SHA and that the deployed registry's revision and hashes match CLI downloads. Test the Pages prefix and absence of a second approval requirement. Verify npm availability separately before advertising the release command.

To remove a Shade from the current catalog and website, review its source removal and publish again. A static site cannot revoke previously downloaded files, historical GitHub/raw URLs or third-party caches. Use the local source checkout CLI until the hosted release requirements are met.
