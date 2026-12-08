import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ShadePreview } from "@/components/core/shade-preview/shade-preview"
import { SkillCommand } from "@/components/core/skill/skill-command"
import { agentSkills } from "@/lib/core/agents/agent-skills"
import type { CatalogShade } from "@/lib/core/catalog/catalog-types"
import { AgentPageEntrance } from "./agent-page-entrance"

const actionClass =
  "h-auto min-h-11 w-full px-4 py-2 whitespace-normal motion-safe:hover:-translate-y-px sm:w-auto"

export function AgentsPageContent({ shade }: { shade?: CatalogShade }) {
  return (
    <>
      <section
        aria-labelledby="agents-heading"
        data-enter
        className="grid min-h-[calc(100svh-8rem)] content-start items-start gap-10 pt-4 pb-16 sm:pt-8 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16 lg:pt-12"
      >
        <AgentPageEntrance>
          <div className="space-y-8">
            <p className="text-sm font-medium text-muted-foreground">
              Two skills for your coding agent.
            </p>
            <h1
              id="agents-heading"
              className="max-w-xl text-5xl leading-[1.04] font-medium tracking-[-0.045em] text-balance sm:text-6xl xl:text-7xl"
            >
              Agent skills for T3 Shades.
            </h1>
            <p className="max-w-md text-lg leading-8 text-pretty text-foreground/80">
              Create a theme from an image, or prepare one you already use for
              the community. Choose the skill for your next step.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button
                nativeButton={false}
                role="link"
                className={actionClass}
                render={<a href="#create-a-shade" />}
              >
                Create a Shade <span aria-hidden="true">↘</span>
              </Button>
              <Button
                nativeButton={false}
                role="link"
                variant="outline"
                className={actionClass}
                render={<a href="#contribute-a-shade" />}
              >
                Contribute a Shade <span aria-hidden="true">↘</span>
              </Button>
            </div>
            <p className="max-w-sm text-sm leading-6 text-muted-foreground">
              Install into your project. Reload your agent’s skills. Invoke the
              one you need.
            </p>
          </div>
        </AgentPageEntrance>

        <div className="min-w-0 space-y-6">
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-5 py-4 text-sm sm:px-6">
              <span className="font-medium">Skills in your project</span>
              <span className="font-mono text-xs text-muted-foreground">
                .agents/skills/
              </span>
            </div>
            <div className="space-y-5 p-5 sm:p-6">
              {agentSkills.map((skill) => (
                <div
                  key={skill.name}
                  className="flex min-w-0 items-start gap-4"
                >
                  <span
                    aria-hidden="true"
                    className="pt-0.5 font-mono text-sm text-muted-foreground"
                  >
                    ↳
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="font-mono text-sm font-medium wrap-anywhere">
                      {skill.name}/
                    </p>
                    <p className="text-sm text-muted-foreground">
                      SKILL.md ·{" "}
                      {skill.name === "create-t3-shade"
                        ? "theme-reference.md"
                        : "pr-template.md"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          {shade ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm text-muted-foreground">
                <span>Existing community Shade example</span>
                <Link
                  href={`/shades/${shade.id}/`}
                  prefetch={false}
                  className="inline-flex min-h-11 items-center rounded-sm text-foreground underline decoration-foreground/30 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {shade.name} · artwork credits{" "}
                  <span aria-hidden="true" className="ml-1">
                    ↗
                  </span>
                </Link>
              </div>
              <ShadePreview shade={shade} artworkLoading="eager" />
            </div>
          ) : null}
        </div>
      </section>

      <section
        aria-labelledby="skills-heading"
        className="space-y-8 pt-8 pb-8 sm:pt-12"
      >
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <h2
            id="skills-heading"
            className="text-3xl font-medium tracking-tight sm:text-4xl"
          >
            Choose an agent skill.
          </h2>
          <p className="max-w-md text-base leading-7 text-foreground/80">
            Each skill works on its own. Run its install command from your
            project, then reload your agent’s skills.
          </p>
        </div>
        <div className="grid items-stretch gap-6 lg:grid-cols-2">
          {agentSkills.map((skill) => (
            <article
              key={skill.name}
              id={skill.id}
              aria-labelledby={`${skill.id}-heading`}
              tabIndex={-1}
              className="flex min-w-0 scroll-mt-8 flex-col gap-8 rounded-xl border bg-card p-5 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-8"
            >
              <div className="space-y-4">
                <p className="font-mono text-xs text-muted-foreground">
                  {skill.name}
                </p>
                <h3
                  id={`${skill.id}-heading`}
                  className="text-2xl font-medium tracking-tight sm:text-3xl"
                >
                  {skill.title}
                </h3>
                <p className="max-w-lg text-base leading-7 text-foreground/80">
                  {skill.description}
                </p>
              </div>
              <dl className="grid gap-4 text-sm leading-6 sm:grid-cols-[3.5rem_1fr] sm:gap-x-4 sm:gap-y-3">
                <dt className="font-medium text-muted-foreground">Bring</dt>
                <dd>{skill.input}</dd>
                <dt className="font-medium text-muted-foreground">Get</dt>
                <dd>{skill.output}</dd>
              </dl>
              <div className="space-y-3">
                <h4 className="text-sm font-medium">Install the skill</h4>
                <SkillCommand
                  command={`bunx t3-shades@latest skill install ${skill.name}`}
                  label="Copy install command"
                />
              </div>
              <div className="space-y-3">
                <h4 className="text-sm font-medium">Ask your agent</h4>
                <SkillCommand
                  command={skill.prompt}
                  label="Copy example prompt"
                />
                <p className="text-sm leading-6 text-muted-foreground">
                  If your agent uses slash commands, use{" "}
                  <code className="font-mono text-xs wrap-anywhere">
                    /{skill.name}
                  </code>
                  .
                </p>
              </div>
              <p className="text-sm leading-6 text-foreground/80">
                {skill.name === "create-t3-shade"
                  ? "The agent designs the palette; the CLI validates the files. Ask to install the theme, then select it in Settings → Appearance → Theme."
                  : "Use a trusted source checkout and confirm theme attribution and artwork rights. GitHub submission and publication need separate approval."}
              </p>
              <details className="group border-t pt-3">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-2 text-sm font-medium outline-none hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  Install from a source checkout
                  <span
                    aria-hidden="true"
                    className="text-lg group-open:rotate-45 motion-safe:transition-transform"
                  >
                    +
                  </span>
                </summary>
                <div className="space-y-4 pt-4">
                  <p className="text-sm leading-6 text-foreground/80">
                    From a trusted repository root, run{" "}
                    <code className="font-mono text-xs wrap-anywhere">
                      bun install --frozen-lockfile
                    </code>{" "}
                    and <code className="font-mono text-xs">bun run build</code>
                    , then:
                  </p>
                  <SkillCommand
                    command={`bun packages/cli/dist/bin.js skill install ${skill.name}`}
                    label="Copy checkout command"
                  />
                </div>
              </details>
              <Button
                nativeButton={false}
                role="link"
                variant="outline"
                className={`${actionClass} mt-auto sm:w-full`}
                render={<Link href={skill.guide} prefetch={false} />}
              >
                {skill.guideLabel} <span aria-hidden="true">↗</span>
              </Button>
            </article>
          ))}
        </div>
        <p className="max-w-3xl text-sm leading-7 text-muted-foreground">
          The public commands require a published CLI release containing the
          named skill. If yours does not include it, use the source-checkout
          instructions above.
        </p>
      </section>
    </>
  )
}
