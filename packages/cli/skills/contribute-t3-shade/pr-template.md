# Shade PR draft

Use Matt's `pr` structure below, incorporating the contribution checkout's current Shade submission template. Replace every placeholder with observed facts; omit inapplicable alternatives. Preserve unchecked items for unperformed work and record blockers. Use portable repository-relative paths in the PR body.

```markdown
## Summary

Contribute <display name>, a <dark/light> Shade with <actual palette/artwork behavior>.

shades/<id>/
├── theme.json
├── shade.json
└── background.<ext>  (only when included)

- Category: Shade submission (CI derives the actual category from changed paths)
- Change: <new Shade / original-owner update / maintainer exception>
- Shade ID: <id>
- Display name: <name>
- Author: <real GitHub login>; trusted-base owner for updates: <login / not applicable>
- Appearance and variants: <actual supported appearances>
- Custom CSS and motion: <actual behavior / none>
- Theme-code license: <actual license>
- Artwork: <none / actual source, creator, license, required credit and redistribution evidence>

## Evidence

- **Before:** <observed personal theme state, or trusted-base behavior for an update>
  **After:** <complete bundle and actual validation results>
- T3 Code checks: <tested version, appearances, settings/search/model picker, reduced motion; distinguish user-reported evidence and checks not performed>
- Commands and results: <each command actually run, with pass/failure/warnings>
- Remaining warnings and blockers: <facts / none>
- Base and diff review: <base revision, freshness limitation, exact changed paths>
- Maintainer exceptions: <none / why needed, owner consent and required current-head review>

### Contribution checklist

- [ ] Only one `shades/<id>/` folder changed, or the required scope exception is explained
- [ ] New-Shade author matches PR author, or update ownership/required exception is established
- [ ] Artwork has separate source, credit, license and redistribution evidence, or none is included
- [ ] Bundle contains only the allowed regular files
- [ ] Tested locally in T3 Code, including relevant variants and custom CSS controls
- [ ] Required local checks pass; warnings and unperformed checks are documented

## Merge Danger

**Door:** <two-way for a reversible source change; explain public artwork/download persistence>

<Any source rollback can change future listings; already public files and third-party copies cannot be recalled.>

**Blast Radius:** <one word describing the real scope>

<Relevant installation, artwork or variant risks.>

Eligible new Shades and original-owner updates require successful current-head checks, an up-to-date base and Celestial-0's protected Actions approval. This draft does not establish hosted configuration, artwork clearance or acceptance.
```
