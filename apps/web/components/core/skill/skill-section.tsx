import Link from "next/link"
import { agentSkills } from "@/lib/core/agents/agent-skills"
import { Separator } from "@/components/ui/separator"

export function SkillSection() {
  return (
    <section
      id="create-a-shade"
      aria-labelledby="skill-heading"
      tabIndex={-1}
      className="scroll-mt-8"
    >
      <Separator className="mb-8" />
      <div className="mb-8 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <h2
          id="skill-heading"
          className="text-2xl font-medium tracking-tight sm:text-3xl"
        >
          Agent skills for your next Shade.
        </h2>
        <p className="text-base leading-7 text-muted-foreground">
          Start with an image or a theme you already use.
        </p>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {agentSkills.map((skill) => (
          <Link
            key={skill.name}
            href={`/agents/#${skill.id}`}
            prefetch={false}
            className="group flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-6 transition-[transform,border-color] duration-150 outline-none hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-px sm:p-8"
          >
            <p className="font-mono text-xs text-muted-foreground">
              {skill.name}
            </p>
            <h3 className="flex items-center justify-between gap-4 text-xl font-medium tracking-tight">
              {skill.title}
              <span
                aria-hidden="true"
                className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
              >
                ↗
              </span>
            </h3>
            <p className="max-w-lg text-base leading-7 text-foreground/80">
              {skill.description}
            </p>
            <span className="mt-auto pt-2 text-sm font-medium underline decoration-foreground/30 underline-offset-4 group-hover:decoration-foreground">
              Read skill commands
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}
