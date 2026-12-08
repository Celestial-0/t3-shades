"use client"

import { useEffect, useRef } from "react"
import { TextMorph } from "torph"
import { blur } from "torph/plugins/blur"
import { words } from "torph/plugins/words"
import { useReducedMotionPreference } from "@/hooks/use-reduced-motion"

export function HomepageIntroText({
  children,
  delay = 0,
}: {
  children: string
  delay?: number
}) {
  const fallbackRef = useRef<HTMLSpanElement>(null)
  const overlayRef = useRef<HTMLSpanElement>(null)
  const reducedMotion = useReducedMotionPreference()

  useEffect(() => {
    const fallback = fallbackRef.current
    const overlay = overlayRef.current
    if (!fallback || !overlay || reducedMotion || !overlay.animate) return

    let cancelled = false
    let frame = 0
    let timer = 0
    let morph: TextMorph | undefined
    const restore = () => {
      fallback.classList.remove("opacity-0")
      overlay.classList.replace("visible", "invisible")
    }
    const stop = () => {
      cancelled = true
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      morph?.destroy()
      restore()
    }
    void document.fonts.ready.then(() => {
      if (cancelled || fallback.getBoundingClientRect().bottom < 0) return

      morph = new TextMorph({
        element: overlay,
        duration: 440,
        ease: "cubic-bezier(0.16, 1, 0.3, 1)",
        plugins: [words(), blur({ amount: "0.08em", rise: "0.15em" })],
        onAnimationStart: () => {
          overlay.classList.replace("invisible", "visible")
          fallback.classList.add("opacity-0")
        },
        onAnimationComplete: restore,
      })
      // Prime Torph with an invisible value; its first update is unanimated.
      morph.update("\u200B")
      frame = requestAnimationFrame(() => {
        timer = window.setTimeout(() => {
          if (!cancelled) morph?.update(children)
        }, delay)
      })
    })

    return () => {
      stop()
    }
  }, [children, delay, reducedMotion])

  return (
    <span className="relative block overflow-x-clip">
      <span ref={fallbackRef}>{children}</span>
      <span
        ref={overlayRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute! inset-0 block! h-full! w-full! whitespace-normal! select-none"
      />
    </span>
  )
}
