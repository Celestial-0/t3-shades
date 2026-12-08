"use client"

import { useState, type ReactNode } from "react"
import { CopyButton } from "@/components/interior/copy-button"

const contributionSkillInstruction = `Check whether the contribute-t3-shade skill is available. If it is, use it for my existing T3 Code theme. If it is not, install it with: bunx t3-shades@latest skill install contribute-t3-shade. Reload the available skills, then use contribute-t3-shade. Ask me for the existing theme's name, ID, or source path if I have not provided one. If installation is unavailable, tell me rather than switching to a local checkout.`

export function ContributionSkill({ children }: { children: ReactNode }) {
  const [copyFailed, setCopyFailed] = useState(false)

  return (
    <div className="min-w-0 space-y-5">
      <div className="min-w-0 space-y-4">{children}</div>
      <CopyButton
        value={contributionSkillInstruction}
        label="Agent Contribution"
        copiedLabel="Copied"
        errorDescription="Select the prompt below and copy it manually, or try again."
        onCopy={() => setCopyFailed(false)}
        onError={() => setCopyFailed(true)}
        className="min-h-11 w-full px-4 sm:w-auto"
      />
      {copyFailed ? (
        <pre
          tabIndex={0}
          role="region"
          aria-label="Agent contribution skill instruction"
          className="max-w-full rounded-lg border bg-muted/40 p-4 font-mono text-sm leading-6 wrap-anywhere whitespace-pre-wrap outline-none select-text focus-visible:ring-2 focus-visible:ring-ring"
        >
          <code>{contributionSkillInstruction}</code>
        </pre>
      ) : null}
    </div>
  )
}
