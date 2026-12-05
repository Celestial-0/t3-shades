import type { Metadata } from "next"
import Link from "next/link"
import { SiteShell } from "@/components/core/site/site-shell"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = {
  title: "Page not found",
  description: "Browse available Shades or read the contribution guide.",
}

export default function NotFound() {
  return (
    <SiteShell>
      <div className="max-w-prose space-y-5 py-12">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          This Shade or page is unavailable
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          The link may be outdated or the Shade may no longer be in this
          catalog. Browse the available bundles, or read how to contribute a
          Shade.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button nativeButton={false} role="link" render={<Link href="/" />}>
            Browse Shades
          </Button>
          <Button
            nativeButton={false}
            role="link"
            variant="outline"
            render={<Link href="/contribute/" />}
          >
            Contribution guide
          </Button>
        </div>
      </div>
    </SiteShell>
  )
}
