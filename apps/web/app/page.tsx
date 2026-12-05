import { buildInstallCommand } from "@t3-shades/core"
import { Gallery } from "@/components/core/gallery/gallery"
import { SiteShell } from "@/components/core/site/site-shell"
import { getCatalog } from "@/lib/core/catalog/catalog"
import { detailAgentInstructions } from "@/lib/core/shade-detail/detail-install"

export default async function Page() {
  const catalog = await getCatalog()
  const installInstructions = Object.fromEntries(
    catalog.shades.map((shade) => [
      shade.id,
      {
        command: buildInstallCommand(shade.id),
        agentText: detailAgentInstructions(shade).text,
      },
    ])
  )
  return (
    <SiteShell showBrowse={false} currentPage="browse">
      <div className="mb-8 min-w-0 space-y-4 px-4 sm:px-5">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Find your next Shade.
        </h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Community palettes, custom styling and artwork for your T3 Code
          workspace. Explore a preview, then review the complete bundle.
        </p>
      </div>
      <Gallery
        shades={catalog.shades}
        installInstructions={installInstructions}
      />
    </SiteShell>
  )
}
