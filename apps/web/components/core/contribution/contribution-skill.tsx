"use client"

import { useState, type ReactNode } from "react"
import { CopyButton } from "@/components/ui/copy-button"
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block"

const contributionSkillInstruction = `Check whether the contribute-t3-shade skill is available. If it is, use it for my existing T3 Code theme. If it is not, install it with: bunx t3-shades@latest skills install contribute-t3-shade. Reload the available skills, then use contribute-t3-shade. Ask me for the existing theme's name, ID, or source path if I have not provided one. If installation is unavailable, tell me rather than switching to a local checkout.`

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
        <CodeBlock className="border-border bg-muted/40 dark:bg-muted/40">
          <CodeBlockContent
            role="region"
            aria-label="Agent contribution skill instruction"
            wrap
            className="p-4 text-sm leading-6 wrap-anywhere select-text"
          >
            {contributionSkillInstruction}
          </CodeBlockContent>
        </CodeBlock>
      ) : null}
    </div>
  )
}
