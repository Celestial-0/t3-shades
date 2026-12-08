"use client"

import { CopyButton } from "@/components/interior/copy-button"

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
      <pre
        tabIndex={0}
        aria-label="Bun install command"
        className="min-w-0 rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs leading-6 break-words whitespace-pre-wrap outline-none select-text focus-visible:ring-2 focus-visible:ring-ring"
      >
        <code>{command}</code>
      </pre>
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
