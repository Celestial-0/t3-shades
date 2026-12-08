import { buildInstallCommand } from "@t3-shades/core"
import { Gallery } from "@/components/core/gallery/gallery"
import { SkillSection } from "@/components/core/skill/skill-section"
import { HomepageScroll } from "@/components/core/site/homepage-scroll"
import { HomepageIntroText } from "@/components/core/site/homepage-intro-text"
import { CopyButton } from "@/components/interior/copy-button"
import { DiaTextReveal } from "@/components/ui/dia-text-reveal"
import { getCatalog } from "@/lib/core/catalog/catalog"
import { detailAgentInstructions } from "@/lib/core/shade-detail/detail-install"

const cliInstallCommand = "bun add -g t3-shades@latest"

export default async function Page() {
  const catalog = await getCatalog()
  const installInstructions = Object.fromEntries(
    catalog.shades.map((shade) => [
      shade.id,
      {
        command: buildInstallCommand(shade.id),
        agentText: detailAgentInstructions(shade.id),
      },
    ])
  )
  return (
    <>
      <HomepageScroll />
      <header className="mb-8 flex min-w-0 flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="w-full min-w-0 space-y-3 sm:flex-1">
          <h1 className="text-4xl leading-[1.05] font-normal tracking-tight text-balance sm:text-5xl lg:text-6xl">
            <DiaTextReveal
              text="Find your next Shade."
              duration={0.8}
              colors={["var(--muted-foreground)", "var(--foreground)"]}
              textColor="var(--foreground)"
              className="leading-[1.05]"
            />
          </h1>
          <p className="max-w-prose text-base leading-relaxed text-pretty text-muted-foreground">
            <HomepageIntroText delay={100}>
              Community themes for T3 Code, with palettes, custom styling and
              artwork. Explore a preview, then review the complete bundle.
            </HomepageIntroText>
          </p>
        </div>
        <CopyButton
          value={cliInstallCommand}
          label={cliInstallCommand}
          aria-label="Copy CLI install command"
          variant="dither"
          errorDescription={`Run ${cliInstallCommand} in your terminal, or retry copying.`}
          className="min-h-12 w-full font-mono sm:w-auto"
        />
      </header>
      <Gallery
        shades={catalog.shades}
        installInstructions={installInstructions}
      />
      <SkillSection />
    </>
  )
}
