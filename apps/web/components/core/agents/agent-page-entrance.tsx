"use client"

import { useEffect, type ReactNode } from "react"
import { useAnimate } from "motion/react"
import { useReducedMotionPreference } from "@/hooks/use-reduced-motion"

export function AgentPageEntrance({ children }: { children: ReactNode }) {
  const [scope, animate] = useAnimate<HTMLDivElement>()
  const reduced = useReducedMotionPreference()

  useEffect(() => {
    if (reduced) return
    const element = scope.current
    const animation = animate(
      element,
      { y: [8, 0] },
      { type: "spring", bounce: 0, duration: 0.6 }
    )
    return () => {
      animation.stop()
      element.style.removeProperty("transform")
    }
  }, [animate, reduced, scope])

  return <div ref={scope}>{children}</div>
}
