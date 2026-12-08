"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { motion } from "motion/react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { ditherButtonVariants } from "@/components/ui/dither-button"
import { useReducedMotionPreference } from "@/hooks/use-reduced-motion"

// Installed from @interior/copy-button, using the app's shadcn button and palette.
const MotionButton = motion.create(Button)

const EASE = [0.23, 1, 0.32, 1] as const
const CELL = {
  type: "spring",
  stiffness: 520,
  damping: 34,
  mass: 0.45,
} as const
const CROSSFADE = {
  type: "spring",
  stiffness: 260,
  damping: 34,
  mass: 0.8,
} as const
const DRAW = { duration: 0.26, ease: EASE } as const
const INSTANT = { duration: 0 } as const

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
  document.body.appendChild(area)

  const selection = document.getSelection()
  const previous =
    selection && selection.rangeCount > 0
      ? selection.getRangeAt(0).cloneRange()
      : null

  area.select()
  let ok = false
  try {
    ok = document.execCommand("copy")
  } catch {
    ok = false
  }

  document.body.removeChild(area)
  if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  if (selection) {
    selection.removeAllRanges()
    if (previous) selection.addRange(previous)
  }
  return ok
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
    return () => {
      mounted.current = false
    }
  }, [])

  const reset = useCallback(() => {
    setStatus("idle")
    setTicket(0)
  }, [])

  const copy = useCallback(
    async (text: string) => {
      if (!text || inFlight.current) return false
      inFlight.current = true
      setPending(true)
      setStatus("idle")
      onCopyStart?.()

      let ok = false
      let reason: unknown = null

      try {
        if (
          typeof navigator !== "undefined" &&
          navigator.clipboard?.writeText
        ) {
          await navigator.clipboard.writeText(text)
          ok = true
        } else {
          ok = writeFallback(text)
        }
      } catch (error) {
        reason = error
        try {
          ok = writeFallback(text)
        } catch {
          ok = false
        }
      }

      inFlight.current = false
      if (!mounted.current) return ok

      setPending(false)
      setStatus(ok ? "copied" : "error")
      setTicket((t) => t + 1)

      if (ok) onCopy?.(text)
      else onError?.(reason)

      return ok
    },
    [onCopy, onError, onCopyStart]
  )

  useEffect(() => {
    if (ticket === 0 || status === "idle") return
    const id = setTimeout(() => setStatus("idle"), timeout)
    return () => clearTimeout(id)
  }, [ticket, status, timeout])

  return { copy, reset, status, pending, copied: status === "copied" }
}

export type CopyButtonProps = {
  value: string
  label?: string
  copiedLabel?: string
  errorLabel?: string
  errorDescription?: string
  timeout?: number
  onCopy?: (value: string) => void
  onError?: (reason: unknown) => void
  onCopyStart?: () => void
  disabled?: boolean
  className?: string
  variant?: "outline" | "dither"
  "aria-label"?: string
  "aria-describedby"?: string
  announce?: boolean
}

export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  errorLabel = "Copy failed. Retry",
  errorDescription = "You can also select and copy the text manually.",
  timeout = 2000,
  onCopy,
  onError,
  onCopyStart,
  disabled = false,
  className = "",
  variant = "outline",
  "aria-label": ariaLabel,
  "aria-describedby": describedBy,
  announce = true,
}: CopyButtonProps) {
  const { copy, status, pending } = useCopyToClipboard({
    timeout,
    onCopy,
    onError,
    onCopyStart,
  })
  const reduced = useReducedMotionPreference()
  const visibleStatus = pending ? "pending" : status

  const fade = reduced ? INSTANT : CROSSFADE
  const draw = reduced ? INSTANT : DRAW

  const labels: Array<[CopyStatus | "pending", string]> = [
    ["idle", label],
    ["pending", "Copying…"],
    ["copied", copiedLabel],
    ["error", errorLabel],
  ]

  return (
    <MotionButton
      type="button"
      variant={variant === "dither" ? "default" : "outline"}
      disabled={disabled || pending}
      aria-label={ariaLabel ?? label}
      aria-describedby={describedBy}
      aria-busy={pending}
      data-copy-status={visibleStatus}
      onClick={() => {
        void copy(value)
      }}
      whileTap={disabled || pending || reduced ? undefined : { y: 1 }}
      animate={reduced ? { y: 0 } : undefined}
      transition={reduced ? INSTANT : CELL}
      className={cn(
        "h-auto min-h-9 max-w-full touch-manipulation gap-2 whitespace-normal transition-colors active:not-aria-[haspopup]:translate-y-0",
        variant === "dither" && ditherButtonVariants(),
        className
      )}
    >
      {reduced ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn(
            "size-3.5 shrink-0",
            status === "copied" && "text-emerald-600 dark:text-emerald-400",
            status === "error" && "text-destructive"
          )}
        >
          {status === "copied" ? (
            <path d="M2.9 7.4 5.6 10.1 11.1 4" />
          ) : status === "error" ? (
            <path d="M3.6 3.6 10.4 10.4M10.4 3.6 3.6 10.4" />
          ) : (
            <>
              <path d="M9.6 5.1V3.7A1.7 1.7 0 0 0 7.9 2H3.7A1.7 1.7 0 0 0 2 3.7v4.2a1.7 1.7 0 0 0 1.7 1.7h1.4" />
              <rect x="5.1" y="5.1" width="6.9" height="6.9" rx="1.7" />
            </>
          )}
        </svg>
      ) : (
        <span className="grid size-3.5 shrink-0" aria-hidden="true">
          <motion.svg
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="col-start-1 row-start-1 size-3.5"
            initial={false}
            animate={{
              opacity: status === "idle" ? 1 : 0,
              scale: status === "idle" ? 1 : 0.92,
            }}
            transition={fade}
          >
            <path d="M9.6 5.1V3.7A1.7 1.7 0 0 0 7.9 2H3.7A1.7 1.7 0 0 0 2 3.7v4.2a1.7 1.7 0 0 0 1.7 1.7h1.4" />
            <rect x="5.1" y="5.1" width="6.9" height="6.9" rx="1.7" />
          </motion.svg>

          <motion.svg
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="col-start-1 row-start-1 size-3.5 text-emerald-600 dark:text-emerald-400"
            initial={false}
            animate={{
              opacity: status === "copied" ? 1 : 0,
              scale: status === "copied" ? 1 : 0.92,
            }}
            transition={fade}
          >
            <motion.path
              d="M2.9 7.4 5.6 10.1 11.1 4"
              initial={false}
              animate={{ pathLength: status === "copied" ? 1 : 0 }}
              transition={draw}
            />
          </motion.svg>

          <motion.svg
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="col-start-1 row-start-1 size-3.5 text-destructive"
            initial={false}
            animate={{
              opacity: status === "error" ? 1 : 0,
              scale: status === "error" ? 1 : 0.92,
            }}
            transition={fade}
          >
            <path d="M3.6 3.6 10.4 10.4" />
            <path d="M10.4 3.6 3.6 10.4" />
          </motion.svg>
        </span>
      )}

      <span aria-hidden="true" className="relative grid min-w-0">
        {labels.map(([key, text]) =>
          reduced ? (
            <span
              key={key}
              className={cn(
                "col-start-1 row-start-1 wrap-anywhere whitespace-normal",
                key !== visibleStatus && "invisible"
              )}
            >
              {text}
            </span>
          ) : (
            <motion.span
              key={key}
              initial={false}
              animate={
                key === visibleStatus
                  ? { opacity: 1, y: 0, filter: "blur(0px)" }
                  : { opacity: 0, y: 3, filter: "blur(3px)" }
              }
              transition={fade}
              className="col-start-1 row-start-1 wrap-anywhere whitespace-normal"
            >
              {text}
            </motion.span>
          )
        )}
      </span>

      {announce ? (
        <span
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {pending
            ? "Copying…"
            : status === "copied"
              ? copiedLabel
              : status === "error"
                ? `${errorLabel}. ${errorDescription}`
                : ""}
        </span>
      ) : null}
    </MotionButton>
  )
}
