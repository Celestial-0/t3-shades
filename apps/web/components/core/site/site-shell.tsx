import Image from "next/image"
import Link from "next/link"
import brandIcon from "@/app/icon.svg"
import { SiteAppearance } from "./site-appearance"
import { GitHubStarButton } from "./github-star-button"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"

export function SiteShell({
  children,
  showBrowse = true,
  currentPage,
}: {
  children: React.ReactNode
  showBrowse?: boolean
  currentPage?: "browse" | "install" | "contribute" | "about"
}) {
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-7xl flex-col px-4 sm:px-8">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-background p-3 text-sm focus:not-sr-only focus:absolute focus:top-2 focus:left-4 focus-visible:ring-2 focus-visible:ring-ring"
      >
        Skip to content
      </a>
      <header className="flex min-h-20 flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b py-4 md:grid md:grid-cols-[minmax(0,1fr)_auto_auto]">
        <Link
          href="/"
          aria-current={currentPage === "browse" ? "page" : undefined}
          className="inline-flex w-fit shrink-0 items-center gap-2.5 rounded-sm text-lg font-semibold tracking-tight whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          <Image
            src={brandIcon}
            alt=""
            width={36}
            height={36}
            className="size-9 shrink-0"
          />
          <span className="font-logo">T3 Shades</span>
        </Link>
        <nav
          aria-label="Main navigation"
          className="order-last -mx-2.5 flex w-full min-w-0 flex-wrap items-center gap-1 md:order-none md:col-start-2 md:row-start-1 md:mx-0 md:w-auto"
        >
          {[
            { id: "browse", href: "/", label: "Browse" },
            { id: "install", href: "/install/", label: "Install" },
            { id: "contribute", href: "/contribute/", label: "Contribute" },
            { id: "about", href: "/about/", label: "About" },
          ]
            .filter((link) => showBrowse || link.id !== "browse")
            .map((link) => (
              <Button
                key={link.id}
                nativeButton={false}
                role="link"
                variant="ghost"
                className="aria-[current=page]:bg-muted aria-[current=page]:text-foreground"
                render={
                  <Link
                    href={link.href}
                    aria-current={currentPage === link.id ? "page" : undefined}
                  />
                }
              >
                {link.label}
              </Button>
            ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:col-start-3 md:row-start-1">
          <Separator
            orientation="vertical"
            className="mr-2 hidden h-5 md:block data-vertical:self-center"
          />
          <GitHubStarButton />
          <SiteAppearance />
        </div>
      </header>
      <main id="main-content" className="flex-1 py-8 sm:py-10">
        {children}
      </main>
      <footer className="mt-12 flex flex-col gap-2 border-t py-6 text-xs leading-relaxed text-muted-foreground sm:flex-row sm:justify-between">
        <p>For the love of a good theme.</p>
        <p>
          Built by{" "}
          <a
            href="https://github.com/Celestial-0"
            className="rounded-sm font-medium text-foreground underline underline-offset-4 outline-none hover:decoration-foreground/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Yash Kumar Singh
          </a>
          .
        </p>
      </footer>
    </div>
  )
}
