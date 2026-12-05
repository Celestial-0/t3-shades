import { buildInstallCommand } from "@t3-shades/core"
import type { CatalogShade } from "../catalog/catalog-types"

/** Server-built instructions deliberately omit contributor names/descriptions/CSS. */
export function detailAgentInstructions(shade: CatalogShade) {
  const command = buildInstallCommand(shade.id)

  return {
    text: [
      `Install the ${shade.id} Shade in T3 Code using:`,
      command,
      "Find themesDir with t3_theme_read and use --dir for both runs. Run --dry-run first; install only if it succeeds. Stop on errors or file conflicts; never use --force, bypass verification or substitute downloads. Ask before applying the Shade.",
    ].join("\n\n"),
    downloadPaths: [],
  }
}
