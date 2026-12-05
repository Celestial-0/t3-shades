import type { Metadata } from "next"
import { InstallGuide } from "@/components/core/install/install-guide"
import { SiteShell } from "@/components/core/site/site-shell"

export const metadata: Metadata = {
  title: "Install & troubleshooting",
  description:
    "Inspect, install and apply a complete Shade for T3 Code. Find dry-run commands, manual installation, updates, removal and troubleshooting help.",
}

export default function InstallPage() {
  return (
    <SiteShell currentPage="install">
      <InstallGuide />
    </SiteShell>
  )
}
