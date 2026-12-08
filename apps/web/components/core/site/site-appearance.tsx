"use client"

import { Moon02Icon, Sun01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"

export function SiteAppearance() {
  const { setTheme, resolvedTheme } = useTheme()
  return (
    <Button
      variant="outline"
      size="icon-sm"
      className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      aria-label="Toggle site appearance (independent of Shade previews)"
      title="Toggle light and dark theme"
    >
      <HugeiconsIcon
        icon={Moon02Icon}
        strokeWidth={2}
        className="size-4 dark:hidden"
        aria-hidden="true"
      />
      <HugeiconsIcon
        icon={Sun01Icon}
        strokeWidth={2}
        className="hidden size-4 dark:block"
        aria-hidden="true"
      />
    </Button>
  )
}
