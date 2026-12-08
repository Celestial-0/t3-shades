"use client"

import type { CatalogShade } from "@/lib/core/catalog/catalog-types"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** Preview selection is independent of the site's appearance and cannot be empty. */
export function PreviewAppearance({
  shade,
  appearance,
  onChange,
  className,
}: {
  shade: CatalogShade
  appearance: "dark" | "light"
  onChange: (appearance: "dark" | "light") => void
  className?: string
}) {
  return (
    <ToggleGroup
      aria-label={`${shade.name} preview appearance`}
      value={[appearance]}
      multiple={false}
      spacing={1}
      onValueChange={([next]) => {
        if (next === "dark" || next === "light") onChange(next)
      }}
      className={cn("grid auto-cols-fr grid-flow-col rounded-lg bg-muted p-1", className)}
    >
      {(["dark", "light"] as const).map((variant) =>
        (variant === "dark" ? shade.supportsDarkVariant : shade.supportsLightVariant) ? (
          <ToggleGroupItem
            key={variant}
            value={variant}
            className={buttonVariants({
              variant: appearance === variant ? "outline" : "ghost",
              className: "min-h-11 aria-pressed:bg-background sm:min-h-9 dark:aria-pressed:bg-input/30",
            })}
          >
            {variant === "dark" ? "Dark" : "Light"}
          </ToggleGroupItem>
        ) : null
      )}
    </ToggleGroup>
  )
}
