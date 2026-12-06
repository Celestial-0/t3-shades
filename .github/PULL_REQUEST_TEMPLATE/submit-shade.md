## Submit a Shade

- Category: Shade submission (CI derives the actual category from changed paths)
- Change: `new Shade` / `update` / `deletion` / `maintainer exception`
- Shade ID: `your-shade-id` (list both IDs for a rename)
- Display name: `Your Shade Name`
- Appearance: `dark` / `light` (state whether the opposite variant is supported)
- Includes background artwork? `yes` / `no`
- Artwork source, creator/credit, license and redistribution permission: provide evidence or mark not applicable

After checks pass, Celestial-0 can approve a new Shade or original-owner update in Actions. The controller merges the approved revision and publishes the registry and site. Changed heads and stale bases need new checks and approval. Deletions, renames, ownership transfers, extra files and override-label PRs require manual maintenance. See [maintainer setup](../../CONTRIBUTING.md#maintainer-publication).

### Contribution policy

Limit a community PR to one `shades/<id>/` folder. Adding documentation, scripts or other infrastructure files does not bypass checks. For a new Shade, use your GitHub username in `author.github`. Updates and deletions are checked against the owner in the trusted base manifest; editing the proposed owner does not authorize the change. Owner transfers require maintainer review. A rename touches both the removed and new ID.

Merge the latest base branch before requesting review. CI inspects Git blobs using trusted base policy before installing dependencies or building contributor code. It rejects symlinks, submodules, incomplete ownership manifests and contributions based on a stale base.

Maintainers use separate exception labels:

- `override-scope`: permits reviewed mixed-file or multiple-ID changes. Maintenance-only PRs use the maintenance template and need no Shade exception. Ownership checks still apply.
- `override-ownership`: permits a reviewed non-owner update/deletion or author transfer. Scope checks still apply.

Each exception requires an APPROVED review on the exact current head commit by someone other than the PR author with repository `write`, `maintain` or `admin` permission. A label alone is insufficient. Both labels are required when a PR crosses both boundaries. Neither exception permits symlinks, submodules or malformed ownership manifests.

After inspecting the diff and obtaining any owner consent/rights evidence, the maintainer approves that head and applies the appropriate labels. If labels are already present, rerun Validate Shades & Packages (or remove and reapply a label) after approval. New commits require new approval. Review changes alone do not trigger this workflow, so rerun or relabel after an approval is withdrawn or dismissed. Before merging, verify that Trusted contribution policy and Read-only validation passed for the current head. Maintainers must install the workflows and configure repository protection to require these checks and an up-to-date branch.

Review artwork rights separately from theme-code licensing and automated validation. Neither an MIT theme license nor a personal-use/fan-art label grants permission to redistribute a wallpaper. Maintainers must review its source, creator credit and actual redistribution permission before public inclusion.

### Checklist

- [ ] Only one `shades/<id>/` folder changed, or I explained the requested maintainer scope exception
- [ ] For a new Shade, `author.github` matches my username; for an update/deletion, I am the original owner or explained the requested ownership exception
- [ ] Background artwork has source/credit, a separate license and evidence permitting redistribution (or no artwork is included)
- [ ] The bundle contains regular files only (`shade.json`, `theme.json`, and optional `background.(jpg|jpeg|png|webp)`)
- [ ] Tested locally in T3 Code (including Settings switches, search inputs, and model picker if using custom CSS)
- [ ] `bun run build`, `bun run validate` and `bun test` pass locally; any unperformed check is identified below

### Verification and maintainer exception rationale

Record the commands you ran and their results, any checks you did not perform, owner consent for transfers/deletions, and the reason for each requested exception. CI does not establish artwork clearance or guarantee T3 Code compatibility.
