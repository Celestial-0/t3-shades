import { readFile } from "node:fs/promises"
import path from "node:path"
import type { Metadata } from "next"
import { ContributionGuide } from "@/components/core/contribution/contribution-guide"
import { SiteShell } from "@/components/core/site/site-shell"
import { parseContributionGuide } from "@/lib/core/contribution/contribution-guide"

export const metadata: Metadata = {
  title: "Publish a Shade",
  description:
    "Prepare a complete Shade bundle, validate it with Bun and submit it through GitHub or a maintainer for review.",
}

export default async function ContributePage() {
  const markdown = await readFile(
    path.join(process.cwd(), "lib/core/contribution/contribution-guide.md"),
    "utf8"
  )
  const guide = parseContributionGuide(markdown)
  return (
    <SiteShell currentPage="contribute">
      <ContributionGuide guide={guide} />
    </SiteShell>
  )
}
