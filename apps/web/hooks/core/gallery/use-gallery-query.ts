"use client"

import { useState, useSyncExternalStore } from "react"
import { createGalleryNavigation } from "@/lib/core/gallery/gallery-navigation"
import {
  parseGalleryQuery,
  type GalleryQuery,
} from "@/lib/core/gallery/gallery-query"

const noSubscribe = () => () => {}
const serverSnapshot = () => ""

export function useGalleryQuery() {
  const [navigation] = useState(() =>
    typeof window === "undefined" ? null : createGalleryNavigation(window)
  )
  const search = useSyncExternalStore(
    navigation?.subscribe ?? noSubscribe,
    navigation?.getSnapshot ?? serverSnapshot,
    serverSnapshot
  )
  const query = parseGalleryQuery(search)
  const update = (patch: Partial<GalleryQuery>) => navigation?.update(patch)
  const reset = () => navigation?.reset()

  return { query, update, reset }
}
