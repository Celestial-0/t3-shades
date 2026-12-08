import type { Metadata } from "next"
import { DM_Sans, Inter, JetBrains_Mono } from "next/font/google"
import localFont from "next/font/local"

import "./globals.css"
import { ThemeProvider } from "@/components/core/site/theme-provider"
import { SiteShell } from "@/components/core/site/site-shell"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

const fontBody = DM_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
})

const fontPreview = Inter({
  subsets: ["latin"],
  variable: "--font-preview",
  display: "swap",
})

const fontHeading = localFont({
  src: "./fonts/chewy/Chewy-Regular.woff2",
  variable: "--font-chewy",
  weight: "400",
  style: "normal",
  display: "swap",
})

const fontLogo = localFont({
  src: "./fonts/dynapuff/DynaPuff-SemiBold.woff2",
  variable: "--font-dynapuff",
  weight: "600",
  style: "normal",
  display: "swap",
})

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
  preload: false,
})

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ""
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
const shareImage = siteUrl
  ? {
      url: new URL(`${basePath}/brand/share.png`, siteUrl).href,
      width: 1200,
      height: 630,
      alt: "T3 Shades: community themes for T3 Code, with the lavender S icon.",
    }
  : undefined

const documentUtilities = [
  "border-border outline-ring/50",
  "[scrollbar-width:thin] [scrollbar-color:var(--muted-foreground)_var(--background)]",
  "[:where(&)_*]:border-border [:where(&)_*]:outline-ring/50",
  "[&_*]:[scrollbar-width:thin] [&_*]:[scrollbar-color:var(--muted-foreground)_var(--background)]",
  "[&_input]:caret-foreground [&_textarea]:caret-foreground",
  "motion-reduce:animate-none! motion-reduce:transition-none! motion-reduce:scroll-auto!",
  "motion-reduce:[&_*]:animate-none! motion-reduce:[&_*]:transition-none! motion-reduce:[&_*]:scroll-auto!",
  "motion-reduce:[&_*::before]:animate-none! motion-reduce:[&_*::before]:transition-none!",
  "motion-reduce:[&_*::after]:animate-none! motion-reduce:[&_*::after]:transition-none!",
].join(" ")

export const metadata: Metadata = {
  title: {
    default: "T3 Shades: community theme gallery",
    template: "%s · T3 Shades",
  },
  description:
    "Discover community palettes and complete Shade bundles for T3 Code. Review approximate previews, attribution and artwork rights before installation.",
  applicationName: "T3 Shades",
  icons: {
    icon: [
      { url: `${basePath}/favicon.ico`, type: "image/x-icon" },
      { url: `${basePath}/icon.svg`, type: "image/svg+xml", sizes: "any" },
    ],
    apple: {
      url: `${basePath}/apple-icon.png`,
      type: "image/png",
      sizes: "180x180",
    },
  },
  openGraph: {
    type: "website",
    siteName: "T3 Shades",
    images: shareImage ? [shareImage] : undefined,
  },
  twitter: {
    card: shareImage ? "summary_large_image" : "summary",
    images: shareImage ? [shareImage] : undefined,
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      data-type="software"
      suppressHydrationWarning
      className={cn(
        "antialiased",
        documentUtilities,
        fontHeading.variable,
        fontLogo.variable,
        fontMono.variable,
        fontPreview.variable,
        "font-sans",
        fontBody.variable
      )}
    >
      <body className="bg-background text-foreground selection:bg-primary selection:text-primary-foreground">
        <ThemeProvider>
          <TooltipProvider>
            <SiteShell>{children}</SiteShell>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
