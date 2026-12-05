"use client"

import { useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/interior/copy-button"

/** Always-visible, selectable text remains usable when clipboard access is denied. */
export function CopyText({ label, text }: { label: string; text: string }) {
  const textRef = useRef<HTMLPreElement>(null)
  const statusId = useId()
  const [message, setMessage] = useState("")

  function selectText() {
    const element = textRef.current
    if (!element) return
    element.focus({ preventScroll: true })
    const selection = window.getSelection()
    if (!selection) {
      setMessage(
        "Focus the text below and select it manually, then copy with your keyboard or selection menu."
      )
      return
    }
    const range = document.createRange()
    range.selectNodeContents(element)
    selection.removeAllRanges()
    selection.addRange(range)
    setMessage("Text selected. Copy with your keyboard or selection menu.")
  }

  return (
    <div className="grid min-w-0 gap-4">
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <CopyButton
            className="w-full sm:w-auto"
            value={text}
            label={`Copy ${label}`}
            copiedLabel="Copied"
            errorLabel="Try again"
            onCopyStart={() => setMessage("Copying…")}
            onCopy={() => setMessage(`Copied ${label}.`)}
            onError={() =>
              setMessage(
                "Clipboard blocked or unavailable. Select the text below and copy with your keyboard or selection menu. You can retry Copy."
              )
            }
            announce={false}
            aria-describedby={statusId}
          />
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-9 w-full py-2 whitespace-normal sm:w-auto"
            onClick={selectText}
          >
            Select {label} text
          </Button>
        </div>
        <p
          id={statusId}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="min-h-6 text-sm leading-6 text-pretty text-muted-foreground"
        >
          {message || "You can also select and copy the text directly."}
        </p>
      </div>
      <pre
        ref={textRef}
        tabIndex={0}
        aria-label={`${label} text`}
        className="max-h-96 overflow-auto rounded-md border bg-muted/40 p-4 font-mono text-xs leading-6 break-words whitespace-pre-wrap outline-none select-text focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
      >
        <code>{text}</code>
      </pre>
    </div>
  )
}
