"use client"

import { useAgentPrompt } from "@/hooks/core/shade-detail/use-agent-prompt"
import { CopyText } from "./copy-text"

export function DetailAgentPrompt({
  text,
  downloadPaths,
}: {
  text: string
  downloadPaths: string[]
}) {
  const prompt = useAgentPrompt(text, downloadPaths)
  return <CopyText label="agent prompt" text={prompt} />
}
