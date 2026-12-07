import { buildInstallCommand } from "@t3-shades/core"

/** Server-built instructions deliberately omit contributor names/descriptions/CSS. */
export function detailAgentInstructions(id: string): string {
  const command = buildInstallCommand(id)

  return [
    `Install the ${id} Shade in T3 Code using:`,
    command,
    "Find themesDir with t3_theme_read and use --dir for both runs. Run --dry-run first; install only if it succeeds. Stop on errors or file conflicts; never use --force, bypass verification or substitute downloads. Ask before applying the Shade.",
  ].join("\n\n")
}
