"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export type CopyStatus = "idle" | "copied" | "error"

export type UseCopyToClipboardOptions = {
  timeout?: number
  onCopy?: (value: string) => void
  onError?: (reason: unknown) => void
  onCopyStart?: () => void
}

function writeFallback(text: string): boolean {
  const area = document.createElement("textarea")
  area.value = text
  area.setAttribute("readonly", "")
  area.setAttribute("aria-hidden", "true")
  area.className = "pointer-events-none fixed top-0 left-0 size-px opacity-0"
  const focused = document.activeElement
  const selection = document.getSelection()
  const previous = selection && selection.rangeCount > 0
    ? selection.getRangeAt(0).cloneRange()
    : null
  document.body.appendChild(area)

  try {
    area.select()
    return document.execCommand("copy")
  } finally {
    area.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
    if (selection) {
      selection.removeAllRanges()
      if (previous) selection.addRange(previous)
    }
  }
}

export function useCopyToClipboard({
  timeout = 2000,
  onCopy,
  onError,
  onCopyStart,
}: UseCopyToClipboardOptions = {}) {
  const [status, setStatus] = useState<CopyStatus>("idle")
  const [ticket, setTicket] = useState(0)
  const [pending, setPending] = useState(false)
  const mounted = useRef(true)
  const inFlight = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const reset = useCallback(() => {
    setStatus("idle")
    setTicket(0)
  }, [])

  const copy = useCallback(async (text: string) => {
    if (!text || inFlight.current) return false
    inFlight.current = true
    setPending(true)
    setStatus("idle")
    onCopyStart?.()

    let ok = false
    let reason: unknown = null
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        ok = true
      } else {
        ok = writeFallback(text)
      }
    } catch (error) {
      reason = error
      try { ok = writeFallback(text) } catch { ok = false }
    }

    inFlight.current = false
    if (!mounted.current) return ok
    setPending(false)
    setStatus(ok ? "copied" : "error")
    setTicket((current) => current + 1)
    if (ok) onCopy?.(text)
    else onError?.(reason)
    return ok
  }, [onCopy, onError, onCopyStart])

  useEffect(() => {
    if (ticket === 0 || status === "idle") return
    const id = setTimeout(() => setStatus("idle"), timeout)
    return () => clearTimeout(id)
  }, [ticket, status, timeout])

  return { copy, reset, status, pending, copied: status === "copied" }
}
