"use client"

import { CopyButton } from "@/components/ui/copy-button"
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block"

export function DetailInstallActions({
  command,
  agentText,
}: {
  command: string
  agentText: string
}) {
  return (
    <div
      role="group"
      aria-label="Install this Shade"
      className="grid w-full min-w-0 gap-2 sm:w-auto sm:max-w-1/2 sm:shrink-0"
    >
      <CodeBlock className="rounded-md border-border bg-muted/40 dark:bg-muted/40">
        <CodeBlockContent
          aria-label="Bun install command"
          wrap
          className="px-3 py-2 text-xs leading-6 break-words select-text"
        >
          {command}
        </CodeBlockContent>
      </CodeBlock>
      <div className="flex min-w-0 flex-wrap gap-2">
        <CopyButton
          value={command}
          label="Copy Bun install"
          copiedLabel="Copied"
          errorDescription="Select the command above and copy it manually."
          className="flex-auto"
        />
        <CopyButton
          value={agentText}
          label="Copy for agent"
          copiedLabel="Copied"
          errorDescription="Select and copy the agent prompt in the install instructions below."
          className="flex-auto"
        />
      </div>
    </div>
  )
}
