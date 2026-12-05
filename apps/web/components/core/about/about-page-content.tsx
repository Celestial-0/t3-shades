import type { ReactNode } from "react"
import Link from "next/link"
import { isHttpUrl } from "@t3-shades/core"
import { Button } from "@/components/ui/button"
import { AuthorName } from "@/components/core/site/author-name"
import type { CatalogShade } from "@/lib/core/catalog/catalog-types"

const repositoryUrl = "https://github.com/Celestial-0/t3-shades"
const maintainerProfileUrl = "https://github.com/Celestial-0"
const maintainerWebsiteUrl = "https://celestial-0.github.io/"
const maintainerLinkedInUrl = "https://linkedin.com/in/celestial0"
const maintainerLeetCodeUrl = "https://leetcode.com/u/Celestial-0/"

const textLinkClassName =
  "rounded-sm underline underline-offset-4 outline-none hover:decoration-foreground/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"

const sections = [
  { id: "the-project", title: "The project" },
  { id: "maintainer", title: "Maintainer" },
  { id: "contribute-and-report", title: "Contribute & report" },
  { id: "rights-and-attribution", title: "Rights & attribution" },
  { id: "shade-credits", title: "Shade credits" },
]

function AboutSection({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-5">
      <h2
        id={id}
        tabIndex={-1}
        className="scroll-mt-8 rounded-sm text-2xl font-semibold tracking-tight text-balance outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-3xl"
      >
        {title}
      </h2>
      {children}
    </section>
  )
}

function ShadeCredit({ shade }: { shade: CatalogShade }) {
  const authorProfileUrl = `https://github.com/${shade.author.github}`
  const authorWebsiteUrl =
    isHttpUrl(shade.author.url) && shade.author.url !== authorProfileUrl
      ? shade.author.url
      : null

  return (
    <li className="grid min-w-0 gap-5 py-7 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] sm:gap-8 sm:py-8">
      <div className="min-w-0 space-y-3">
        <h3 className="text-xl leading-7 font-semibold text-balance">
          <Link href={`/shades/${shade.id}/`} className={textLinkClassName}>
            {shade.name}
          </Link>
        </h3>
        <p className="text-sm leading-6">
          <span className="text-muted-foreground">Theme by </span>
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
            href={authorProfileUrl}
            aria-label={`@${shade.author.github}`}
            className={textLinkClassName}
          >
            <AuthorName
              author={shade.author}
              highlight={shade.authorHighlight}
              format="github"
            />
          </a>
          {authorWebsiteUrl ? (
            <>
              {" · "}
              <a href={authorWebsiteUrl} className={textLinkClassName}>
                Author website
              </a>
            </>
          ) : null}
        </p>
        <p className="text-sm leading-6">
          <span className="text-muted-foreground">Theme-code license: </span>
          {shade.license}
        </p>
        <Link
          href={`/shades/${shade.id}/#theme-rights`}
          className={`${textLinkClassName} inline-block py-1 text-sm leading-6`}
        >
          Full attribution & files
          <span className="sr-only"> for {shade.name}</span>
        </Link>
      </div>
      {shade.artwork ? (
        <dl className="min-w-0 space-y-3 text-sm leading-6">
          <div className="space-y-1">
            <dt className="text-muted-foreground">Artwork terms</dt>
            <dd>{shade.artwork.license}</dd>
          </div>
          <div className="space-y-1">
            <dt className="text-muted-foreground">Artwork source</dt>
            <dd>
              {isHttpUrl(shade.artwork.source) ? (
                <a href={shade.artwork.source} className={textLinkClassName}>
                  {shade.artwork.source}
                </a>
              ) : (
                (shade.artwork.source ?? "Not supplied in the manifest.")
              )}
            </dd>
          </div>
          <div className="space-y-1">
            <dt className="text-muted-foreground">Artwork credit</dt>
            <dd>{shade.artwork.credit ?? "Not supplied in the manifest."}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm leading-6 text-muted-foreground">
          No sidecar artwork is declared in this bundle.
        </p>
      )}
    </li>
  )
}

export function AboutPageContent({ shades }: { shades: CatalogShade[] }) {
  return (
    <div className="mx-auto max-w-6xl min-w-0 wrap-anywhere">
      <header className="flex flex-col gap-5 border-b pb-9 sm:pb-12 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
        <div className="min-w-0 space-y-5">
          <h1 className="text-4xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">
            About & credits
          </h1>
          <p className="max-w-2xl text-lg leading-8 text-pretty">
            A community home for complete T3 Code themes, with the palettes,
            custom styling and background artwork kept together.
          </p>
          <p className="max-w-prose text-sm leading-6 text-muted-foreground">
            T3 Shades is free and community-run. It is not affiliated with Ping
            or T3 Code.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 pt-1 lg:shrink-0 lg:pt-0">
          <Button nativeButton={false} role="link" render={<Link href="/" />}>
            Browse Shades
          </Button>
          <Button
            nativeButton={false}
            role="link"
            variant="outline"
            render={<a href={repositoryUrl} />}
          >
            Source repository
          </Button>
        </div>
      </header>

      <div className="grid min-w-0 gap-9 pt-8 sm:pt-10 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12">
        <nav
          aria-label="On this page"
          className="self-start border-b pb-6 text-sm lg:sticky lg:top-8 lg:border-0 lg:pb-0"
        >
          <p className="mb-3 font-medium">On this page</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 lg:grid-cols-1">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded-sm py-2 leading-5 text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <article
          aria-label="About T3 Shades and catalog credits"
          className="min-w-0 space-y-12 text-pretty sm:space-y-16"
        >
          <AboutSection id="the-project" title="The project">
            <div className="max-w-xl space-y-5 text-base leading-7">
              <p>
                A Shade is a complete theme bundle. It contains a T3 Code
                palette, descriptive metadata and any custom CSS or sidecar
                background artwork supplied for its appearance. The registry,
                gallery and CLI help you find, inspect and install those files
                together.
              </p>
              <p>
                Gallery previews use validated palette colors and prepared
                artwork with illustrative interface content. Contributor CSS
                never runs in the gallery, so these previews are approximations.
                Review the files before installation and check the full custom
                styling in T3 Code.
              </p>
              <p>
                The{" "}
                <Link href="/install/" className={textLinkClassName}>
                  installation guide
                </Link>{" "}
                explains how to inspect a bundle, install it and apply it
                separately in the app.
              </p>
            </div>
          </AboutSection>

          <AboutSection id="maintainer" title="Maintainer">
            <div className="max-w-xl space-y-5 text-base leading-7">
              <p>
                Maintained by Yash Kumar Singh, a software engineer in Delhi,
                India.
              </p>
              <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm leading-6">
                <a href={maintainerWebsiteUrl} className={textLinkClassName}>
                  Portfolio
                </a>
                <a href={maintainerProfileUrl} className={textLinkClassName}>
                  GitHub
                </a>
                <a href={maintainerLinkedInUrl} className={textLinkClassName}>
                  LinkedIn
                </a>
                <a href={maintainerLeetCodeUrl} className={textLinkClassName}>
                  LeetCode
                </a>
              </p>
            </div>
          </AboutSection>

          <AboutSection id="contribute-and-report" title="Contribute & report">
            <div className="max-w-xl space-y-5 text-base leading-7">
              <p>
                To share a Shade, follow the{" "}
                <Link href="/contribute/" className={textLinkClassName}>
                  contribution guide
                </Link>{" "}
                and submit a complete bundle for repository review. Include
                accurate authorship, source information and artwork terms. The
                website does not accept direct uploads.
              </p>
              <p>
                For a bug, incorrect credit or artwork rights concern, open an
                issue in the{" "}
                <a
                  href={`${repositoryUrl}/issues`}
                  className={textLinkClassName}
                >
                  source repository issue tracker
                </a>
                . Include the Shade name or page, what needs attention and any
                relevant source or permission information. For installation
                problems, also include your operating system, command and error
                message, with private paths or other personal details removed.
              </p>
            </div>
          </AboutSection>

          <AboutSection
            id="rights-and-attribution"
            title="Rights & attribution"
          >
            <div className="max-w-xl space-y-5 text-base leading-7">
              <p>
                Theme-code licenses and artwork rights are separate. A license
                such as MIT applies to the theme code; it does not establish
                permission to reuse or redistribute a wallpaper.
              </p>
              <p>
                The credits below reproduce the author and artwork information
                recorded in the prepared catalog. A fan-art description or a
                supplied image does not establish redistribution permission.
                Artwork rights remain unverified unless separately confirmed;
                public distribution requires a maintainer rights review.
              </p>
              <p>
                Each Shade detail page includes its full recorded attribution,
                rights notes and original manifest alongside the download files.
                Review those terms before using or sharing a bundle.
              </p>
            </div>
          </AboutSection>

          <AboutSection id="shade-credits" title="Shade credits">
            <p className="max-w-xl text-base leading-7">
              Credits follow the current catalog. Missing artwork sources or
              artist credits are shown as recorded, so a theme author is never
              assumed to be the artwork creator.
            </p>
            <ul className="min-w-0 divide-y border-y py-7 sm:py-8">
              {shades.map((shade) => (
                <ShadeCredit key={shade.id} shade={shade} />
              ))}
            </ul>
            <p className="max-w-lg pt-1 text-sm leading-7 text-muted-foreground">
              Found a Shade you want to try?{" "}
              <Link href="/" className={`${textLinkClassName} text-foreground`}>
                Return to the gallery
              </Link>{" "}
              to compare its palette previews.
            </p>
          </AboutSection>
        </article>
      </div>
    </div>
  )
}
