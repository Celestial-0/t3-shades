"use client"

import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/ui/copy-button"
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block"

/** Always-visible, selectable text remains usable when clipboard access is denied. */
export function CopyText({ label, text }: { label: string; text: string }) {
  const textRef = useRef<HTMLPreElement>(null)
  const [selectionMessage, setSelectionMessage] = useState("")

  function selectText() {
    const element = textRef.current
    if (!element) return
    element.focus({ preventScroll: true })
    const selection = window.getSelection()
    if (!selection) {
      setSelectionMessage("Select the text manually")
      return
    }
    const range = document.createRange()
    range.selectNodeContents(element)
    selection.removeAllRanges()
    selection.addRange(range)
    setSelectionMessage("Selected. Copy manually")
  }

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <CopyButton
          className="w-full sm:w-auto"
          value={text}
          label={`Copy ${label}`}
          copiedLabel="Copied"
          onCopyStart={() => setSelectionMessage("")}
        />
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-9 w-full py-2 whitespace-normal sm:w-auto"
          aria-label={`Select ${label} text`}
          onClick={selectText}
        >
          <span aria-hidden="true">
            {selectionMessage || `Select ${label} text`}
          </span>
          <span role="status" aria-live="polite" className="sr-only">
            {selectionMessage}
          </span>
        </Button>
      </div>
      <CodeBlock className="rounded-md border-border bg-muted/40 dark:bg-muted/40">
        <CodeBlockContent
          ref={textRef}
          aria-label={`${label} text`}
          wrap
          className="max-h-96 p-4 text-xs leading-6 break-words select-text sm:p-5"
        >
          {text}
        </CodeBlockContent>
      </CodeBlock>
    </div>
  )
}
