"use client"

import { useEffect, useRef, useState } from "react"
import { StarIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import NumberFlow from "@number-flow/react"
import { GitHubIcon } from "@/components/primitives/github-icon"
import { Button } from "@/components/ui/button"

export function GitHubStarButton() {
  const [stars, setStars] = useState<number | null>(null)
  const refreshOnReturn = useRef(false)

  useEffect(() => {
    let request: AbortController | undefined

    async function loadStars() {
      request?.abort()
      request = new AbortController()
      const { signal } = request

      try {
        const response = await fetch(
          "https://api.github.com/repos/Celestial-0/t3-shades",
          { headers: { Accept: "application/vnd.github+json" }, signal }
        )
        if (!response.ok) return

        const data: unknown = await response.json()
        if (
          !signal.aborted &&
          typeof data === "object" &&
          data !== null &&
          "stargazers_count" in data &&
          typeof data.stargazers_count === "number" &&
          Number.isSafeInteger(data.stargazers_count) &&
          data.stargazers_count >= 0
        ) {
          setStars(data.stargazers_count)
        }
      } catch {
        // The repository link stays usable when the public count is unavailable.
      }
    }

    function handleReturn() {
      if (!refreshOnReturn.current) return
      refreshOnReturn.current = false
      void loadStars()
    }

    void loadStars()
    window.addEventListener("focus", handleReturn)
    return () => {
      request?.abort()
      window.removeEventListener("focus", handleReturn)
    }
  }, [])

  return (
    <Button
      nativeButton={false}
      role="link"
      variant="outline"
      size="sm"
      className="min-h-11 gap-2 bg-muted px-2.5 text-foreground shadow-none transition-colors active:not-aria-[haspopup]:translate-y-0 sm:min-h-8 dark:bg-input/50"
      onClick={() => {
        refreshOnReturn.current = true
      }}
      render={
        <a
          href="https://github.com/Celestial-0/t3-shades"
          target="_blank"
          rel="noopener noreferrer"
          title="Star on GitHub"
        />
      }
    >
      <GitHubIcon />
      {stars !== null && (
        <span aria-hidden="true" className="h-3.5 w-px bg-border" />
      )}
      <span aria-hidden="true" className="inline-flex items-center gap-1.5">
        <HugeiconsIcon
          icon={StarIcon}
          strokeWidth={1.75}
          fill="currentColor"
          className="size-3.5 text-amber-700 dark:text-amber-300"
        />
        {stars !== null && (
          <NumberFlow
            value={stars}
            locales="en-US"
            format={{ notation: "compact", maximumFractionDigits: 1 }}
            transformTiming={{ duration: 180, easing: "ease-out" }}
            opacityTiming={{ duration: 120, easing: "ease-out" }}
            respectMotionPreference
            className="text-xs tabular-nums"
          />
        )}
      </span>
      <span className="sr-only">
        Star on GitHub
        {stars !== null ? ` (${stars.toLocaleString("en-US")} stars)` : ""}
        {" (opens in a new tab)"}
      </span>
    </Button>
  )
}
