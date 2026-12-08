"use client"

import { useState } from "react"
import { motion, useReducedMotion } from "motion/react"
import type { CatalogShade } from "@/lib/core/catalog/catalog-types"
import { ShadePreview } from "@/components/core/shade-preview/shade-preview"
import { PreviewAppearance } from "@/components/core/shade-preview/preview-appearance"

export function DetailPreview({ shade }: { shade: CatalogShade }) {
  const [appearance, setAppearance] = useState(shade.appearance)
  const reducedMotion = useReducedMotion()
  return (
    <motion.div
      layout={!reducedMotion}
      initial={false}
      transition={{
        duration: reducedMotion ? 0 : 0.2,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="min-w-0 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">
          Palette preview
        </h2>
        <PreviewAppearance
          shade={shade}
          appearance={appearance}
          onChange={setAppearance}
        />
      </div>
      <ShadePreview shade={shade} appearance={appearance} />
    </motion.div>
  )
}
