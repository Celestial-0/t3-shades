"use client"

import { useState } from "react"
import { CopyButton } from "@/components/interior/copy-button"
import { useAgentPrompt } from "@/hooks/core/shade-detail/use-agent-prompt"

export function DetailInstallActions({
  command,
  agentText,
  downloadPaths,
}: {
  command: string
  agentText: string
  downloadPaths: string[]
}) {
  const prompt = useAgentPrompt(agentText, downloadPaths)
  const [copyFailed, setCopyFailed] = useState(false)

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
          errorLabel="Try again"
          className="flex-1"
          onCopyStart={() => setCopyFailed(false)}
          onError={() => setCopyFailed(true)}
        />
        <CopyButton
          value={prompt}
          label="Copy for agent"
          copiedLabel="Copied"
          errorLabel="Try again"
          className="flex-1"
          onCopyStart={() => setCopyFailed(false)}
          onError={() => setCopyFailed(true)}
        />
      </div>
      {copyFailed ? (
        <p role="status" className="text-xs leading-5 text-muted-foreground">
          Clipboard unavailable. Select the command above, or{" "}
          <a
            href="#agent-install"
            className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            select the agent prompt below
          </a>
          .
        </p>
      ) : null}
    </div>
  )
}
