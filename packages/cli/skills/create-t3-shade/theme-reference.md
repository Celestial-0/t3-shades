# Personal T3 Code theme format

Personal files use `<id>.json` with an optional matching `<id>.jpg`, `<id>.jpeg`, `<id>.png` or `<id>.webp` sidecar. Keep exactly one sidecar. The CLI normalizes `.jpeg` to `.jpg` on installation. Registry source bundles instead use `theme.json`, `shade.json` and `background.<ext>`; use `pack` only when preparing an explicitly requested contribution.

## Theme JSON

This is an illustrative dark theme with cool blue surfaces and one pale blue accent. Replace these colors with the direction chosen from the user's image. The example is not a claim of tested T3 Code rendering.

```json
{
  "version": 1,
  "name": "Moon Garden",
  "appearance": "dark",
  "colors": {
    "canvas": "#0c1118",
    "chrome": "#101722",
    "surface": "#151e2a",
    "surfaceRaised": "#1c2836",
    "surfaceOverlay": "#202e3e",
    "text": "#edf4fc",
    "textMuted": "#b2c2d6",
    "border": "#35465b",
    "input": "#101722",
    "focus": "#9bcfe8",
    "accent": "#9bcfe8",
    "accentForeground": "#10212c",
    "sidebar": "#101722",
    "sidebarForeground": "#edf4fc",
    "sidebarMutedForeground": "#b2c2d6",
    "codeBackground": "#0c1118",
    "codeForeground": "#edf4fc",
    "terminalBackground": "#0c1118",
    "terminalForeground": "#edf4fc",
    "terminalCursor": "#9bcfe8",
    "error": "#ff9ba8",
    "errorForeground": "#2b0b12",
    "warning": "#f5d08a",
    "warningForeground": "#271b05"
  },
  "css": "[data-workspace-area=\"conversation\"] { background-image: linear-gradient(#0c1118cc, #0c1118cc), var(--theme-background-image); background-size: cover; background-position: center; background-repeat: no-repeat; }"
}
```

`version` must be `1`; `appearance` is `dark` or `light`; `name` is 1–48 characters. Supply a nonempty `colors` object. Sparse palettes are valid, but set the principal surfaces, text, accent, sidebar and terminal roles deliberately for a cohesive result. Optional top-level `canvas` and `accent` also accept literal colors.

Optional `variants.light` on a dark theme, or `variants.dark` on a light theme, contains nonempty role overrides for the opposite appearance. Unspecified roles inherit base values; inspect every inherited role when adding a variant.

Use literal hex colors for straightforward authoring. Named colors, RGB/HSL and OKLCH are also supported. Contextual values such as `var()`, `currentColor`, inherited values, system colors and expressions are invalid in color roles.

## Supported roles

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

## Design polish

Apply Apple-inspired restraint and frontend polish within T3 Code's existing theme system:

- **Content first:** keep code, conversation and terminal text crisp. Use the wallpaper as atmosphere, with its busy regions away from the reading area; adjust position and overlay before changing the image.
- **One palette:** take a restrained surface tint and one main accent from the image. Pair every foreground with its surface, including muted text and selected rows. Keep error and warning colors recognizable.
- **Clear depth:** distinguish canvas, surfaces, raised panels and overlays through gentle tonal steps and subtle borders. Keep shadows soft and sparse; let the content carry emphasis.
- **Restrained materials:** default to opaque text-bearing panels. If glass is requested, use one lightly frosted layer with enough tint to stay readable, avoiding stacked translucent surfaces. Keep an opaque fallback; make it solid for reduced transparency or increased contrast preferences.
- **Familiar details:** preserve native fonts, monospace code, spacing, control sizes and interactions. Keep focus visible and hover/selected states distinct. Use palette roles before adding narrowly scoped CSS.

Keep styling static unless motion is requested. Then use brief, interruptible feedback on verified hooks, preserve immediate input response, and honor `prefers-reduced-motion` with a static or gentle opacity alternative. Keep typing, code, terminal content and the wallpaper still.

## Readability and wallpaper CSS

Target at least 4.5:1 for ordinary text, including muted text, on its actual background; aim for 3:1 for focus indicators against adjacent colors. CLI contrast reports cover only supplied supported pairs and do not measure all states or composited wallpaper. Check translucent treatments against bright/dark image regions and the missing-image fallback. Use a dark tinted overlay for dark themes and a light overlay for light themes.

Reference `var(--theme-background-image)` directly as an image value, without wrapping it in `url()`. The sidecar path is supplied by T3 Code. Omit wallpaper-dependent CSS when the user requests palette only.

Scope wallpaper styling to the supplied conversation selector and verify additional selectors in the target T3 Code version. Custom CSS has a 100,000-character limit. Imports, external/file URLs, `image-set()`, legacy expressions and behaviors are rejected. Any added motion needs a scoped `prefers-reduced-motion: reduce` rule. Check actual T3 Code rendering before claiming compatibility; validation does not verify selector matches or visual polish.

Common refinements:

- Darker panels: lower `canvas`, `surface`, `chrome`, sidebar and terminal background luminance together; recheck text and borders.
- Stronger image accent: adjust `accent`, `focus`, cursor and selected roles; keep `accentForeground` legible.
- Quieter wallpaper: increase overlay opacity; preserve the source image.
- More visible wallpaper: lower overlay opacity carefully, keeping readable surfaces and foreground contrast.
- More polished: align surface/state roles, simplify decoration and improve focus/selection clarity; keep layout and motion unchanged unless requested.

## IDs and limits

Use 1–48 lowercase ASCII letters/digits with single separating hyphens. Avoid `system`, `light`, `dark`, `grove`, `ocean`, `ember`, `iris`, any `t3-` prefix, and Windows device names (`con`, `prn`, `aux`, `nul`, `com0`–`com9`, `lpt0`–`lpt9`, `conin`, `conout`).

Theme JSON is limited to 512 KiB. Images must contain valid decoded JPEG/PNG/WebP bytes matching their extension, at most 16 MiB, at most 16,384 pixels per dimension and 40 million total pixels. Prefer a static image below 4 MiB.

## CLI source and destination

`install <id> --from <source-directory> --dir <themes-directory> --dry-run` previews personal files directly, with no registry or publishing metadata. It validates the original bytes and describes destination changes without writing. This local workflow has no independently reviewed registry hash; registry installs retain their mandatory hash checks.

`--from` cannot be mixed with explicit `--local`, `--repo` or `--branch`. Registry environment variables do not redirect this personal-file workflow. `--dir` selects the installation destination; otherwise precedence is `T3_THEMES_DIR`, `T3_USERDATA_DIR/themes`, then `~/.t3/userdata/themes`. Preview first, review its reported changes and warnings, then run installation separately with the same source directory and `--dir` value. For a detached check, use `--dir` with a new temporary directory.

Successful dry-runs write nothing. Differing JSON or stale/orphaned sidecars require an explicit overwrite choice. Installation preserves unrelated theme IDs and does not activate a theme. An incomplete transaction leaves a recovery journal; preserve its originals and resolve recovery before retrying.

Design guidance draws on `design-taste-frontend` and [Emil Kowalski's Apple Design skill](https://github.com/emilkowalski/skills/blob/f2a50de0df80919bea4a498af1c7d2b38bce5ebf/skills/apple-design/SKILL.md). The applicable guidance is included above; neither skill is an installation dependency.
