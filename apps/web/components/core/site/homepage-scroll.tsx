"use client"

import { useEffect } from "react"
import Lenis from "lenis"
import { useReducedMotionPreference } from "@/hooks/use-reduced-motion"
import "lenis/dist/lenis.css"

export function HomepageScroll() {
  const reducedMotion = useReducedMotionPreference()

  useEffect(() => {
    if (reducedMotion) return

    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.15,
      syncTouch: false,
      respectReducedMotion: true,
      stopInertiaOnNavigate: true,
    })
    const reset = () => lenis.reset()

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        [
          "ArrowUp",
          "ArrowDown",
          "PageUp",
          "PageDown",
          "Home",
          "End",
          " ",
          "Tab",
        ].includes(event.key)
      )
        reset()
    }

    window.addEventListener("click", reset, true)
    window.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("popstate", reset)
    window.addEventListener("hashchange", reset)
    return () => {
      window.removeEventListener("click", reset, true)
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("popstate", reset)
      window.removeEventListener("hashchange", reset)
      lenis.destroy()
    }
  }, [reducedMotion])

  return null
}
