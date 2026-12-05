import type { ReactNode } from "react"
import Link from "next/link"
import { buildInstallCommand } from "@t3-shades/core"
import { CopyText } from "@/components/core/shade-detail/copy-text"

const sections = [
  { id: "choose-and-inspect", title: "Choose & inspect" },
  { id: "install-and-apply", title: "Install & apply" },
  { id: "themes-directory", title: "Find your themes directory" },
  { id: "manual-installation", title: "Install files manually" },
  { id: "source-checkout", title: "Use a source checkout" },
  { id: "update-and-remove", title: "Update & remove" },
  { id: "troubleshooting", title: "Troubleshooting" },
] as const

const linkClassName =
  "rounded-sm underline underline-offset-4 outline-none hover:decoration-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-sm wrap-anywhere text-foreground">
      {children}
    </code>
  )
}

function Command({ label, text }: { label: string; text: string }) {
  return (
    <pre
      tabIndex={0}
      role="region"
      aria-label={label}
      className="max-w-full overflow-x-auto rounded-md border bg-muted/40 p-4 font-mono text-xs leading-6 outline-none select-text focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
    >
      <code>{text}</code>
    </pre>
  )
}

function GuideSection({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-5 border-t pt-8">
      <h2
        id={id}
        tabIndex={-1}
        className="scroll-mt-8 rounded-sm text-2xl leading-tight font-semibold tracking-tight text-balance outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {title}
      </h2>
      <div className="space-y-5 text-base leading-7 text-pretty break-words">
        {children}
      </div>
    </section>
  )
}

export function InstallGuide() {
  return (
    <div className="mx-auto grid max-w-5xl min-w-0 gap-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-12 lg:gap-y-10">
      <header className="max-w-xl min-w-0 space-y-5 lg:col-start-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
          Install &amp; troubleshooting
        </h1>
        <p className="text-base leading-7 text-pretty">
          Use Bun 1.2 or later. Start with a dry run: it verifies the complete
          Shade and its destination without writing files.
        </p>
        <CopyText
          label="dry-run command"
          text={buildInstallCommand("tsaritsa", { dryRun: true })}
        />
        <p className="max-w-lg text-sm leading-6 text-pretty text-muted-foreground">
          Tsaritsa is the example throughout this guide. Replace{" "}
          <Code>tsaritsa</Code> with your Shade ID. Public package and hosted
          registry availability are unconfirmed. If either is unavailable, stop
          and deliberately use a{" "}
          <a href="#source-checkout" className={linkClassName}>
            trusted source checkout
          </a>
          .
        </p>
      </header>

      <nav
        aria-label="On this page"
        className="min-w-0 self-start border-y py-5 text-sm lg:sticky lg:top-8 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:border-0 lg:py-0"
      >
        <p className="mb-3 font-medium">On this page</p>
        <ul className="grid grid-cols-2 gap-x-5 gap-y-1 sm:grid-cols-3 lg:block lg:space-y-1">
          {sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="block rounded-sm py-2.5 leading-5 text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <article
        aria-label="Shade installation guide"
        className="max-w-xl min-w-0 space-y-12 lg:col-start-2"
      >
        <GuideSection id="choose-and-inspect" title="Choose & inspect">
          <p>
            Start in the{" "}
            <Link href="/" className={linkClassName}>
              Shade gallery
            </Link>
            . Open a Shade to review its palettes, custom CSS, background,
            attribution and declared compatibility. Theme-code licensing and
            artwork rights are separate.
          </p>
          <p>
            The CLI uses an ID such as <Code>tsaritsa</Code>, rather than the
            display name. List the available IDs and inspect your choice:
          </p>
          <Command
            label="List Shades and inspect Tsaritsa"
            text={[
              "bunx t3-shades@latest list",
              "bunx t3-shades@latest info tsaritsa",
            ].join("\n")}
          />
          <p>
            Add <Code>--json</Code> to <Code>info</Code> to inspect the registry
            hashes. A Shade’s detail page provides expected SHA-256 hashes,
            complete downloads and instructions for that bundle. See the{" "}
            <Link
              href="/shades/tsaritsa/#source-install"
              className={linkClassName}
            >
              Tsaritsa installation instructions
            </Link>{" "}
            for an example. Check the result in your version of T3 Code;
            declared compatibility has not been independently verified here.
          </p>
        </GuideSection>

        <GuideSection id="install-and-apply" title="Install & apply">
          <ol className="list-decimal space-y-3 pl-6 marker:text-muted-foreground">
            <li>
              Run the dry-run command above with your chosen ID. Confirm the
              destination and compare the bundle’s expected hashes with its
              detail page. Review the JSON, including custom CSS, and
              attribution.
            </li>
            <li>
              Back up and preserve any existing same-ID JSON and background
              files. Stop on conflicts, hash mismatches or validation failures.
            </li>
            <li>
              After successful checks and review, run the installation command
              separately. Keep the same destination and source settings.
            </li>
          </ol>
          <CopyText
            label="install command"
            text={buildInstallCommand("tsaritsa")}
          />
          <p>
            Installation writes files; it does not apply the Shade. Select the
            installed Shade separately in T3 Code, or explicitly ask its agent
            to apply that ID. Check the actual palette, custom styling and
            background in the app before considering the change finished.
          </p>
          <p>
            Prefer your T3 Code agent to handle the files? Each detail page has
            a{" "}
            <Link
              href="/shades/tsaritsa/#agent-install"
              className={linkClassName}
            >
              copyable agent prompt
            </Link>{" "}
            using the same dry-run and preservation checks. Review it first;
            applying the Shade still requires a separate decision.
          </p>
        </GuideSection>

        <GuideSection id="themes-directory" title="Find your themes directory">
          <p>
            The default is <Code>~/.t3/userdata/themes</Code>. On Windows, this
            is <Code>.t3/userdata/themes</Code> under your user profile. The CLI
            chooses the first configured destination in this order:
          </p>
          <ol className="list-decimal space-y-3 pl-6 marker:text-muted-foreground">
            <li>
              <Code>--dir &lt;themes-directory&gt;</Code>: an explicit themes
              directory.
            </li>
            <li>
              <Code>T3_THEMES_DIR</Code>: the themes directory directly.
            </li>
            <li>
              <Code>T3_USERDATA_DIR</Code>: a userdata directory, with{" "}
              <Code>themes</Code> appended.
            </li>
            <li>
              The default <Code>~/.t3/userdata/themes</Code>.
            </li>
          </ol>
          <p>
            Confirm this is the directory your T3 Code installation reads. A
            custom CLI destination does not reconfigure T3 Code. Use the same{" "}
            <Code>--dir</Code> or environment settings for the dry run,
            installation and removal.
          </p>
        </GuideSection>

        <GuideSection id="manual-installation" title="Install files manually">
          <p>
            Manual installation is a separate option for a reviewed bundle.
            Follow the Shade’s{" "}
            <Link href="/shades/tsaritsa/#downloads" className={linkClassName}>
              download section and included installation notes
            </Link>
            . Do not use manual copying to work around a hash or validation
            failure.
          </p>
          <ol className="list-decimal space-y-3 pl-6 marker:text-muted-foreground">
            <li>
              Download the complete ZIP, or the install-ready JSON and its
              sidecar background together. Keep the attribution and manual
              notes. Review rights and custom CSS, verify the listed hashes and
              follow <Code>INSTALL.txt</Code> for staging and validation.
            </li>
            <li>
              Locate the themes directory and back up every existing file with
              that ID, including background files without a matching JSON.
              Preserve them before agreeing to any replacement or removal. Stop
              if an affected path is a symlink or a special file.
            </li>
            <li>
              Extract the ZIP, then copy the install-ready theme and background
              beside each other in the themes directory. For Tsaritsa, these are{" "}
              <Code>tsaritsa.json</Code> and <Code>tsaritsa.jpg</Code>.
            </li>
            <li>
              Verify the copied files, then apply the Shade separately in T3
              Code. Keep your backups until you have checked the result.
            </li>
          </ol>
          <p>
            Source files named <Code>theme.json</Code> and{" "}
            <Code>background.&lt;ext&gt;</Code> must use the Shade ID when
            installed: <Code>&lt;id&gt;.json</Code> and{" "}
            <Code>&lt;id&gt;.&lt;ext&gt;</Code>. Install-ready downloads already
            have these names; JPEG downloads use <Code>.jpg</Code>. The manifest
            and <Code>_preview.webp</Code> are metadata and an illustration,
            respectively, and are not installed theme files.
          </p>
        </GuideSection>

        <GuideSection id="source-checkout" title="Use a source checkout">
          <p>
            If the release package or registry is unavailable, obtain a source
            checkout from a maintainer you trust. Use the checkout’s pinned Bun
            version for its build. Run these commands separately from the
            repository root and stop if any fails:
          </p>
          <Command
            label="Prepare a trusted source checkout and dry-run an installation"
            text={[
              "bun install --frozen-lockfile",
              "bun run build",
              "bun packages/cli/dist/bin.js list --local",
              "bun packages/cli/dist/bin.js info tsaritsa --local",
              buildInstallCommand("tsaritsa", { local: true, dryRun: true }),
            ].join("\n")}
          />
          <p>
            <Code>--local</Code> reads this checkout’s registry and bundles. It
            may describe a different revision from the website, so compare its
            bundle hashes with the detail page and preserve existing files.
            After successful checks and review, install separately:
          </p>
          <Command
            label="Install Tsaritsa from the reviewed source checkout"
            text={buildInstallCommand("tsaritsa", { local: true })}
          />
          <details className="min-w-0 border-y py-5">
            <summary className="cursor-pointer rounded-sm text-sm leading-6 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Remote repositories and registry overrides
            </summary>
            <div className="mt-4 max-w-lg space-y-4 text-sm leading-7">
              <p>
                Remote commands default to <Code>Celestial-0/t3-shades</Code> on
                mutable <Code>main</Code>. For a consistent index and assets,
                supply a trusted <Code>--repo &lt;owner/repository&gt;</Code>{" "}
                and <Code>--branch &lt;full-immutable-commit&gt;</Code>. Keep
                both identical for inspection, dry-run and installation.
              </p>
              <p>
                <Code>T3_SHADES_REPO</Code> and <Code>T3_SHADES_BRANCH</Code>{" "}
                supply defaults that explicit flags override.{" "}
                <Code>T3_SHADES_REGISTRY_URL</Code> changes only the index URL.
                It does not rebase asset downloads, even if the index declares
                another repository. Configure the matching artifact repository
                and revision explicitly.
              </p>
            </div>
          </details>
        </GuideSection>

        <GuideSection id="update-and-remove" title="Update & remove">
          <div className="space-y-4">
            <h3 className="text-lg font-semibold tracking-tight">
              Check an update before replacing files
            </h3>
            <p>
              Use <Code>install</Code> again, starting with the dry run and your
              intended source and destination. If files already match,
              installation reports <Code>up-to-date</Code>. Differing files,
              including an older release or a stale sidecar, are preserved and
              stop the operation.
            </p>
            <p>
              Back up the JSON and every same-ID sidecar outside the themes
              directory, then compare the changes. If you decide to replace
              them, move the reviewed existing files out of the themes directory
              before repeating the dry run and installation. Keep the backups
              until you have verified the result in T3 Code.
            </p>
          </div>
          <div className="space-y-4 pt-3">
            <h3 className="text-lg font-semibold tracking-tight">
              Preview removal, then uninstall
            </h3>
            <p>
              Switch to another Shade in T3 Code and back up anything you want
              to keep. Check which files would be removed:
            </p>
            <Command
              label="Preview uninstalling Tsaritsa without removing files"
              text="bunx t3-shades@latest uninstall tsaritsa --dry-run"
            />
            <p>
              Uninstall removes the matching JSON and all same-ID{" "}
              <Code>.jpg</Code>, <Code>.jpeg</Code>, <Code>.png</Code> and{" "}
              <Code>.webp</Code> sidecars, including edited files. It does not
              check their contents against the registry. After reviewing the
              list and destination, run removal separately:
            </p>
            <Command
              label="Remove the reviewed Tsaritsa files"
              text="bunx t3-shades@latest uninstall tsaritsa"
            />
            <p className="max-w-lg text-sm leading-6 text-muted-foreground">
              For a built checkout, use{" "}
              <Code>bun packages/cli/dist/bin.js</Code> in place of{" "}
              <Code>bunx t3-shades@latest</Code>. Uninstall works on the
              destination files and does not read the Shade registry.
            </p>
          </div>
        </GuideSection>

        <GuideSection id="troubleshooting" title="Troubleshooting">
          <div className="space-y-7">
            <div className="space-y-2">
              <h3 className="text-lg font-semibold tracking-tight">
                Package or registry unavailable
              </h3>
              <p>
                Stop the command. Public availability has not been confirmed
                here. Check your connection and source settings, or deliberately
                use the trusted source-checkout path above. Do not bypass
                verification or substitute unverified downloads.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold tracking-tight">
                “File has local differences”
              </h3>
              <p>
                The installer found different bytes in an existing JSON or
                sidecar, or a background that would need removal. Even an
                expected update needs review. Preserve those files and follow
                the update steps before changing anything.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold tracking-tight">
                Hash, palette or validation failure
              </h3>
              <p>
                Keep your existing files. The index and assets may come from
                different revisions, or the bundle may be invalid. Confirm the
                source and immutable revision, compare the detail-page hashes
                and report the exact error. A canonical-palette mismatch needs a
                matching client and regenerated registry; do not disable checks.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold tracking-tight">
                Shade does not appear in T3 Code
              </h3>
              <p>
                Confirm the reported destination is the directory T3 Code reads
                and the installed file is named <Code>&lt;id&gt;.json</Code>.
                Check that installation succeeded rather than only running a dry
                run, then select the Shade separately in the app.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold tracking-tight">
                Background missing
              </h3>
              <p>
                Check that the bundle includes a background and the original
                sidecar sits beside the JSON with the same ID. A source file
                still named <Code>background.jpg</Code> needs its install-ready
                name. The gallery’s <Code>_preview.webp</Code> is not the
                wallpaper. If you authored the CSS, reference{" "}
                <Code>var(--theme-background-image)</Code> directly, without
                wrapping it in <Code>url()</Code>.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold tracking-tight">
                Light appearance unavailable
              </h3>
              <p>
                Some Shades only provide a dark palette. Check the detail page’s
                bundle capabilities and choose a Shade with a light palette if
                you need one. The website’s appearance control changes the site;
                it does not add variants to a Shade.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-semibold tracking-tight">
                The installed Shade looks different from the preview
              </h3>
              <p>
                Gallery previews approximate palettes and artwork using
                illustrative content. They never execute contributor CSS. Custom
                styling, animation and actual T3 Code rendering must be checked
                in the app; the preview is not a compatibility guarantee.
              </p>
            </div>
          </div>
          <p className="max-w-lg border-t pt-5 text-sm leading-7 text-muted-foreground">
            When asking for help, include the Shade ID, command, destination,
            exact error and your Bun and T3 Code versions. See{" "}
            <Link href="/about/" className={linkClassName}>
              About T3 Shades
            </Link>{" "}
            for project and reporting information, or the{" "}
            <Link href="/contribute/" className={linkClassName}>
              contribution guide
            </Link>{" "}
            to prepare a bundle fix.
          </p>
        </GuideSection>
      </article>
    </div>
  )
}
