"use client"

import { CopyButton } from "@/components/ui/copy-button"
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block"

export function SkillCommand({
  command,
  label,
}: {
  command: string
  label: string
}) {
  return (
    <div className="@container min-w-0">
      <CodeBlock className="gap-3 border-border bg-background p-3 @lg:flex-row @lg:items-start dark:bg-background">
        <CodeBlockContent
          aria-label={`${label} text`}
          wrap
          className="flex-1 rounded-sm px-0 py-2 text-xs leading-6 wrap-anywhere select-text"
        >
          {command}
        </CodeBlockContent>
        <CopyButton
          value={command}
          label={label}
          copiedLabel="Copied"
          className="min-h-11 w-full @lg:w-auto"
        />
      </CodeBlock>
    </div>
  )
}
