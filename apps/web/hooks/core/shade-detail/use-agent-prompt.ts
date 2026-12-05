"use client"

import { useSyncExternalStore } from "react"

// An origin cannot change without a full navigation. Server output stays host-agnostic.
const subscribe = () => () => {}
const serverOrigin = () => ""
const currentOrigin = () =>
  ["http:", "https:"].includes(window.location.protocol)
    ? window.location.origin
    : ""

export function useAgentPrompt(text: string, downloadPaths: string[]) {
  const origin = useSyncExternalStore(subscribe, currentOrigin, serverOrigin)
  return origin
    ? downloadPaths.reduce(
        (result, downloadPath) =>
          result.replaceAll(downloadPath, new URL(downloadPath, origin).href),
        text
      )
    : text
}
