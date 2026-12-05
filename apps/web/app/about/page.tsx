import type { Metadata } from "next"
import { AboutPageContent } from "@/components/core/about/about-page-content"
import { SiteShell } from "@/components/core/site/site-shell"
import { getCatalog } from "@/lib/core/catalog/catalog"

export const metadata: Metadata = {
  title: "About & credits",
  description:
    "About the community behind T3 Shades, its maintainer, and the theme authors and artwork attribution recorded in the catalog.",
}

export default async function AboutPage() {
  const catalog = await getCatalog()

  return (
    <SiteShell currentPage="about">
      <AboutPageContent shades={catalog.shades} />
    </SiteShell>
  )
}
