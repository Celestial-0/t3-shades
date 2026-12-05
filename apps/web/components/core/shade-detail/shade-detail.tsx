import Link from "next/link"
import { buildInstallCommand } from "@t3-shades/core"
import type {
  CatalogAsset,
  CatalogShade,
} from "@/lib/core/catalog/catalog-types"
import { assetPath } from "@/lib/core/catalog/asset-path"
import { detailAgentInstructions } from "@/lib/core/shade-detail/detail-install"
import { AuthorName } from "@/components/core/site/author-name"
import { DetailPreview } from "./detail-preview"
import { DetailInstall } from "./detail-install"
import { DetailInstallActions } from "./detail-install-actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

function DownloadFile({
  asset,
  label,
}: {
  asset: CatalogAsset
  label: string
}) {
  return (
    <li className="min-w-0 space-y-4 border-b py-6 last:border-b-0">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className="text-sm leading-6 font-medium">{label}</p>
          <p className="mt-1 font-mono text-xs leading-5 wrap-anywhere text-muted-foreground">
            {asset.filename} · {asset.sizeBytes.toLocaleString("en-US")} bytes
          </p>
        </div>
        <Button
          nativeButton={false}
          role="link"
          variant="outline"
          size="sm"
          className="h-auto min-h-9 w-full max-w-full py-2 leading-5 wrap-anywhere whitespace-normal sm:w-auto"
          render={<a href={assetPath(asset.path)} download={asset.filename} />}
        >
          Download {asset.filename}
        </Button>
      </div>
      <p className="grid min-w-0 gap-2 text-xs leading-5 text-muted-foreground sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-3">
        <span>SHA-256</span>{" "}
        <code className="min-w-0 break-all select-text">{asset.sha256}</code>
      </p>
    </li>
  )
}

export function ShadeDetail({ shade }: { shade: CatalogShade }) {
  const agent = detailAgentInstructions(shade)

  return (
    <article className="min-w-0 space-y-12 wrap-anywhere sm:space-y-14">
      <header className="flex flex-col gap-5">
        <Link
          href="/"
          className="w-fit rounded-sm text-sm leading-6 text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          Browse all Shades
        </Link>
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:justify-between sm:gap-8">
          <div className="min-w-0 space-y-3 sm:flex-1">
            <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
              {shade.name}
            </h1>
            <p className="max-w-prose text-sm leading-7 text-pretty text-muted-foreground">
              {shade.tagline}
            </p>
            <p className="text-sm leading-6 text-muted-foreground">
              By{" "}
              {shade.author.name ? (
                <>
                  <AuthorName
                    author={shade.author}
                    highlight={shade.authorHighlight}
                  />
                  {" · "}
                </>
              ) : null}
              <a
                href={`https://github.com/${shade.author.github}`}
                aria-label={`@${shade.author.github}`}
                className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AuthorName
                  author={shade.author}
                  highlight={shade.authorHighlight}
                  format="github"
                />
              </a>
            </p>
          </div>
          <DetailInstallActions
            key={shade.id}
            command={buildInstallCommand(shade.id)}
            agentText={agent.text}
            downloadPaths={agent.downloadPaths}
          />
        </div>
        <div aria-label="Tags" className="flex flex-wrap gap-2">
          {shade.tags.map((tag) => (
            <Badge key={tag} variant="secondary">
              {tag}
            </Badge>
          ))}
        </div>
      </header>

      <div className="grid min-w-0 items-start gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-12">
        <div className="min-w-0 space-y-8">
          <DetailPreview key={shade.id} shade={shade} />
          {shade.description ? (
            <p className="max-w-prose text-sm leading-7 text-pretty">
              {shade.description}
            </p>
          ) : null}
          <section aria-labelledby="capabilities" className="space-y-4">
            <h2
              id="capabilities"
              className="text-lg font-semibold tracking-tight"
            >
              Bundle capabilities
            </h2>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm leading-6">
              <dt className="text-muted-foreground">Palettes</dt>
              <dd>
                {[
                  shade.supportsDarkVariant ? "Dark" : null,
                  shade.supportsLightVariant ? "Light" : null,
                ]
                  .filter(Boolean)
                  .join(" and ")}
              </dd>
              <dt className="text-muted-foreground">Custom CSS</dt>
              <dd>
                {shade.hasCss
                  ? `Included · ${shade.cssLength.toLocaleString("en-US")} characters`
                  : "Not included"}
              </dd>
              <dt className="text-muted-foreground">CSS animation</dt>
              <dd>
                {shade.isAnimated
                  ? "Detected in theme CSS; not played here"
                  : "Not detected"}
              </dd>
              <dt className="text-muted-foreground">Background</dt>
              <dd>
                {shade.hasBackground
                  ? "Sidecar artwork included"
                  : "No sidecar artwork"}
              </dd>
              <dt className="text-muted-foreground">Color roles</dt>
              <dd>{shade.colorRoleCount} declared roles</dd>
            </dl>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-8 border-t pt-8 lg:gap-10 lg:border-t-0 lg:pt-1">
          <section aria-labelledby="theme-rights" className="space-y-3">
            <h2
              id="theme-rights"
              className="text-lg font-semibold tracking-tight"
            >
              Theme code rights
            </h2>
            <p className="text-sm leading-6 font-medium">{shade.license}</p>
            <p className="max-w-prose text-sm leading-6 text-pretty text-muted-foreground">
              This license covers the theme code. Artwork has its own terms
              below.
            </p>
          </section>
          <section aria-labelledby="artwork-rights" className="space-y-3">
            <h2
              id="artwork-rights"
              className="text-lg font-semibold tracking-tight"
            >
              Artwork rights
            </h2>
            {shade.artwork ? (
              <>
                <p className="text-sm leading-6 font-medium">
                  {shade.artwork.license}
                </p>
                <dl className="grid gap-4 py-1 text-sm leading-6">
                  <div className="grid gap-1">
                    <dt className="text-muted-foreground">Source</dt>
                    <dd className="break-words">
                      {shade.artwork.source ?? "Not supplied"}
                    </dd>
                  </div>
                  <div className="grid gap-1">
                    <dt className="text-muted-foreground">Credit</dt>
                    <dd>{shade.artwork.credit ?? "Not supplied"}</dd>
                  </div>
                </dl>
                <p className="max-w-prose text-sm leading-6 text-pretty text-muted-foreground">
                  Redistribution rights are not established by this local
                  catalog. Fan-art descriptions do not grant permission;
                  maintainer rights review is required before public
                  distribution.
                </p>
              </>
            ) : (
              <p className="text-sm leading-6 text-muted-foreground">
                No sidecar artwork is supplied in this bundle.
              </p>
            )}
          </section>
          <section aria-labelledby="compatibility" className="space-y-3">
            <h2
              id="compatibility"
              className="text-lg font-semibold tracking-tight"
            >
              Declared compatibility
            </h2>
            <p className="text-sm leading-6">
              Declared T3 Code version:{" "}
              {shade.compatibility?.t3CodeVersion ?? "Not specified"}
            </p>
            <p className="max-w-prose text-sm leading-6 text-pretty text-muted-foreground">
              Compatibility has not been verified in T3 Code. A contributor
              declaration, including “latest”, is not a compatibility guarantee.
              Review the files and check the result in your app.
            </p>
          </section>
        </div>
      </div>

      <section
        id="downloads"
        aria-labelledby="downloads-heading"
        className="scroll-mt-6 space-y-6 border-t pt-8 sm:pt-10"
      >
        <div className="space-y-4">
          <h2
            id="downloads-heading"
            className="text-2xl leading-tight font-semibold tracking-tight text-balance"
          >
            Download the bundle
          </h2>
          <p className="max-w-prose text-sm leading-7 text-pretty text-muted-foreground">
            The ZIP includes the theme JSON, any sidecar artwork, original
            manifest, attribution and manual installation notes. Keep the JSON
            and artwork together using their download names. Review rights and
            custom CSS before installation.
          </p>
        </div>
        <ul className="min-w-0">
          <DownloadFile
            asset={shade.assets.bundle}
            label="Complete bundle · ZIP"
          />
          <DownloadFile
            asset={shade.assets.theme}
            label="Theme JSON · install-ready name"
          />
          {shade.assets.background ? (
            <DownloadFile
              asset={shade.assets.background}
              label="Sidecar artwork · install-ready name"
            />
          ) : null}
          <DownloadFile
            asset={shade.assets.manifest}
            label="Original contribution manifest"
          />
          <DownloadFile
            asset={shade.assets.attribution}
            label="Attribution and rights notes"
          />
          <DownloadFile
            asset={shade.assets.instructions}
            label="Manual installation notes"
          />
        </ul>
        <details className="min-w-0 rounded-md border p-4 text-sm sm:p-5">
          <summary className="cursor-pointer rounded-sm leading-6 font-medium text-pretty outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Source files and expected hashes
          </summary>
          <dl className="mt-5 grid gap-5 border-t pt-5 text-xs leading-6">
            <div className="grid min-w-0 gap-2">
              <dt className="font-mono break-all">{shade.files.theme}</dt>
              <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground">
                <span>
                  {shade.assets.theme.sizeBytes.toLocaleString("en-US")} bytes ·
                </span>{" "}
                <span>SHA-256</span>{" "}
                <code className="min-w-0 break-all select-text sm:flex-1">
                  {shade.sha256.theme}
                </code>
              </dd>
            </div>
            <div className="grid min-w-0 gap-2">
              <dt className="font-mono break-all">{shade.files.shade}</dt>
              <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground">
                <span>
                  {shade.assets.manifest.sizeBytes.toLocaleString("en-US")}{" "}
                  bytes ·
                </span>{" "}
                <span>SHA-256</span>{" "}
                <code className="min-w-0 break-all select-text sm:flex-1">
                  {shade.assets.manifest.sha256}
                </code>
              </dd>
            </div>
            {shade.files.background ? (
              <div className="grid min-w-0 gap-2">
                <dt className="font-mono break-all">
                  {shade.files.background}
                </dt>
                <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground">
                  <span>
                    {shade.assets.background!.sizeBytes.toLocaleString("en-US")}{" "}
                    bytes ·
                  </span>{" "}
                  <span>SHA-256</span>{" "}
                  <code className="min-w-0 break-all select-text sm:flex-1">
                    {shade.sha256.background}
                  </code>
                </dd>
              </div>
            ) : null}
          </dl>
        </details>
      </section>
      <DetailInstall shade={shade} />
    </article>
  )
}
