import { buildInstallCommand } from "@t3-shades/core"
import { CopyText } from "./copy-text"
import { DetailAgentPrompt } from "./detail-agent-prompt"
import { detailAgentInstructions } from "@/lib/core/shade-detail/detail-install"
import type { CatalogShade } from "@/lib/core/catalog/catalog-types"

export function DetailInstall({ shade }: { shade: CatalogShade }) {
  const { id } = shade
  const agent = detailAgentInstructions(shade)
  const commands = [
    "# Run from a trusted t3-shades source checkout with Bun installed.",
    "bun install",
    "bun run build",
    "bun packages/cli/dist/bin.js validate --local",
    buildInstallCommand(id, { local: true, dryRun: true }),
    "",
    "# Review the dry-run and destination first; then install deliberately.",
    buildInstallCommand(id, { local: true }),
  ].join("\n")
  return (
    <>
      <section
        aria-labelledby="source-install"
        className="min-w-0 space-y-6 border-t pt-8 sm:pt-10"
      >
        <div className="space-y-4">
          <h2
            id="source-install"
            className="text-2xl leading-tight font-semibold tracking-tight text-balance"
          >
            Install with Bun
          </h2>
          <p className="max-w-prose text-sm leading-7 text-pretty text-muted-foreground">
            Primary release command below. Package publication is not confirmed
            by local code or tests. If the package or registry is unavailable,
            stop and use a trusted source checkout deliberately.
          </p>
          <p className="max-w-prose text-sm leading-7 text-pretty text-muted-foreground">
            Append --dry-run first and review the destination and expected
            hashes before installation. Use --dir to override the themes
            directory. Preserve existing JSON and sidecars; stop on any failure
            or conflict. Installation does not apply the Shade: select it
            deliberately in T3 Code after reviewing the result.
          </p>
        </div>
        <CopyText
          key={id}
          label="Bun CLI instructions"
          text={buildInstallCommand(id)}
        />
        <div className="space-y-4">
          <h3 className="text-lg font-semibold tracking-tight">
            Source checkout fallback
          </h3>
          <p className="max-w-prose text-sm leading-7 text-pretty text-muted-foreground">
            Obtain source from a maintainer you trust. Run these commands
            separately from its repository root and stop if any fails. Compare
            the checkout’s bundle hashes with this page before installing.
          </p>
          <CopyText
            key={`${id}-local`}
            label="Source checkout instructions"
            text={commands}
          />
        </div>
        <p className="max-w-prose text-sm leading-7 text-pretty text-muted-foreground">
          The CLI uses the published registry and its immutable source revision
          in Celestial-0/t3-shades. Use --repo or T3_SHADES_REPO for another
          repository. --branch and T3_SHADES_BRANCH override assets only and must
          match the selected index. T3_SHADES_REGISTRY_URL selects an index URL
          without changing repository authority. Reproducible automation also
          needs a trusted immutable index or registry snapshot. Keep settings
          the same for dry-run and install.
        </p>
      </section>
      <section
        aria-labelledby="agent-install"
        className="min-w-0 space-y-6 border-t pt-8 sm:pt-10"
      >
        <div className="space-y-4">
          <h2
            id="agent-install"
            className="text-2xl leading-tight font-semibold tracking-tight text-balance"
          >
            Install with your T3 Code agent
          </h2>
          <p className="max-w-prose text-sm leading-7 text-pretty text-muted-foreground">
            Review this prompt before sharing it with your agent. It uses the
            same CLI with a dry-run, verification and preservation checks.
            Package or validation failures stop installation. Applying the Shade
            requires separate confirmation; marketplace URLs provide bundle
            context only.
          </p>
        </div>
        <DetailAgentPrompt
          key={id}
          text={agent.text}
          downloadPaths={agent.downloadPaths}
        />
      </section>
    </>
  )
}
