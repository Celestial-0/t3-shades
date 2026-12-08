"use client"

import { CopyButton } from "@/components/interior/copy-button"

export function SkillCommand({
  command,
  label,
}: {
  command: string
  label: string
}) {
  return (
    <div className="@container min-w-0">
      <div className="flex min-w-0 flex-col gap-3 rounded-lg border bg-background p-3 @min-[30rem]:flex-row @min-[30rem]:items-start">
        <pre
          tabIndex={0}
          aria-label={`${label} text`}
          className="min-w-0 flex-1 rounded-sm py-2 font-mono text-xs leading-6 wrap-anywhere whitespace-pre-wrap outline-none select-text focus-visible:ring-2 focus-visible:ring-ring"
        >
          <code>{command}</code>
        </pre>
        <CopyButton
          value={command}
          label={label}
          copiedLabel="Copied"
          className="min-h-11 w-full @min-[30rem]:w-auto"
        />
      </div>
    </div>
  )
}
