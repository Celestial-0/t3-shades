import type { Metadata } from "next"
import { AgentsPageContent } from "@/components/core/agents/agents-page-content"
import { getCatalog } from "@/lib/core/catalog/catalog"

export const metadata: Metadata = {
  title: "Agent skills",
  description:
    "Install create-t3-shade to make a personal T3 Code theme from an image, or contribute-t3-shade to prepare an existing theme for maintainer review.",
  other: { "page-type": "software", "site-kind": "software" },
}

export default async function AgentsPage() {
  const catalog = await getCatalog()
  return (
    <AgentsPageContent
      shade={catalog.shades.find((shade) => shade.id === "tsaritsa")}
    />
  )
}
