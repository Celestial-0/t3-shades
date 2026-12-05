import Image from "next/image"
import type { CSSProperties } from "react"
import type { ThemeAppearance } from "@t3-shades/core"
import type { CatalogShade } from "@/lib/core/catalog/catalog-types"
import { assetPath } from "@/lib/core/catalog/asset-path"
import { Backlight } from "@/components/ui/backlight"
import { cn } from "@/lib/utils"

/** Fixed read-only illustration. Only prepared literal palettes and raster URLs enter styles. */
export function ShadePreview({
  shade,
  appearance = shade.appearance,
  className,
  captionClassName,
}: {
  shade: CatalogShade
  appearance?: ThemeAppearance
  className?: string
  captionClassName?: string
}) {
  const palette =
    appearance === shade.appearance
      ? shade.swatches.base
      : (shade.swatches[appearance] ?? shade.swatches.base)
  const effectiveAppearance =
    appearance !== shade.appearance && !shade.swatches[appearance]
      ? shade.appearance
      : appearance
  if (!Object.values(palette).every(isCanonicalOklchColor))
    throw new Error("Preview requires a prepared literal palette")

  const previewStyle = {
    "--background": palette.canvas,
    "--foreground": palette.text,
    "--card": palette.surface,
    "--card-foreground": palette.text,
    "--sidebar": palette.sidebar,
    "--sidebar-foreground": palette.text,
    "--primary": palette.accent,
  } as CSSProperties

  return (
    <figure className={cn("min-w-0", className)}>
      <div className="relative isolate">
        <div
          aria-hidden="true"
          data-slot="preview-backlight"
          className="pointer-events-none absolute inset-0 -z-10"
          style={{ "--primary": palette.accent } as CSSProperties}
        >
          <Backlight
            blur={16}
            className="h-full opacity-30 [&>div]:h-full [&>svg]:absolute"
          >
            <div className="h-full rounded-lg bg-primary" />
          </Backlight>
        </div>
        <div
          aria-label={`${shade.name}, ${appearance} palette illustration`}
          role="img"
          className={cn(
            "overflow-hidden rounded-lg text-foreground",
            effectiveAppearance === "dark"
              ? "bg-palette-dark-underlay"
              : "bg-palette-light-underlay"
          )}
          style={previewStyle}
        >
          <div className="flex items-center justify-between gap-2 border-b border-current/15 bg-card px-4 py-3 text-xs text-card-foreground">
            <span className="font-medium">T3 Code / sample workspace</span>
            <span className="capitalize">{appearance}</span>
          </div>
          <div className="grid min-h-64 grid-cols-[minmax(0,1fr)] sm:min-h-72 sm:grid-cols-[7rem_minmax(0,1fr)]">
            <aside className="hidden flex-col gap-5 border-r border-current/15 bg-sidebar p-4 text-xs text-sidebar-foreground sm:flex">
              <span className="font-medium">Workspace</span>
              <span>Design notes</span>
              <span className="text-primary">Palette study</span>
              <span>Local changes</span>
              <span className="mt-auto">Illustrative project</span>
            </aside>
            <div className="relative isolate flex min-w-0 flex-col justify-end gap-4 p-5 sm:p-6">
              {shade.assets.preview ? (
                <Image
                  src={assetPath(shade.assets.preview.path)}
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 500px, 100vw"
                  className="-z-20 object-cover"
                />
              ) : null}
              <div
                data-slot="preview-artwork-overlay"
                className={cn(
                  "absolute inset-0 -z-10",
                  shade.assets.preview
                    ? "bg-linear-to-b from-background/65 from-30% to-background/20"
                    : "bg-background"
                )}
              />
              <div className="space-y-2 text-sm leading-relaxed">
                <p className="font-medium">A workspace in your colors.</p>
                <p>Explore the palette, then make it your own in T3 Code.</p>
              </div>
              <pre className="overflow-hidden rounded-md border border-current/20 bg-card p-3 text-xs leading-6 text-card-foreground">
                <code>
                  <span className="text-primary">const</span>
                  {' shade = {\n  palette: "'}
                  {appearance}
                  {'",\n  workspace: "yours"\n}'}
                </code>
              </pre>
              <div className="rounded-md border border-current/25 bg-card px-3 py-3 text-xs text-card-foreground">
                Illustrative composer · no messages are sent
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption
        className={cn(
          "mt-2 text-xs leading-relaxed text-muted-foreground",
          captionClassName
        )}
      >
        Palette + artwork approximation · illustrative content.{" "}
        {shade.hasCss
          ? "Custom CSS applies only in T3 Code."
          : "Actual app rendering may differ."}
      </figcaption>
    </figure>
  )
}

const decimal = String.raw`(?:0|[1-9]\d*)(?:\.\d{0,5}[1-9])?`
const chroma = String.raw`(?:${decimal}|[1-9](?:\.\d{0,15}[1-9])?e(?:2[1-9]|[3-9]\d|\d{3,}))`
const canonicalOklch = new RegExp(
  String.raw`^oklch\((${decimal}) (${chroma}) (${decimal})(?: / (${decimal}))?\)$`
)

function isCanonicalOklchColor(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 128) return false
  const match = canonicalOklch.exec(value)
  if (!match) return false

  const [, lightnessText, chromaText, hueText, alphaText] = match
  const lightness = Number(lightnessText)
  const chromaValue = Number(chromaText)
  const hue = Number(hueText)
  const alpha = alphaText === undefined ? undefined : Number(alphaText)
  const canonicalChroma = chromaText.includes("e")
    ? chromaValue >= 1e21 &&
      String(chromaValue).replace("e+", "e") === chromaText
    : chromaValue < 1e21 && String(chromaValue) === chromaText

  return (
    Number.isFinite(lightness) &&
    lightness >= 0 &&
    lightness <= 1 &&
    Number.isFinite(chromaValue) &&
    chromaValue >= 0 &&
    canonicalChroma &&
    Number.isFinite(hue) &&
    hue >= 0 &&
    hue < 360 &&
    (chromaValue !== 0 || hue === 0) &&
    (alpha === undefined || (Number.isFinite(alpha) && alpha >= 0 && alpha < 1))
  )
}
