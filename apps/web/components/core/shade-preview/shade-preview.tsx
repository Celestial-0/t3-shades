import Image from "next/image"
import type { CSSProperties } from "react"
import type { ThemeAppearance } from "@t3-shades/core"
import type { CatalogShade } from "@/lib/core/catalog/catalog-types"
import { assetPath } from "@/lib/core/catalog/asset-path"
import { Backlight } from "@/components/ui/backlight"
import { PreviewWorkspace } from "./preview-workspace"
import { cn } from "@/lib/utils"

/** Fixed read-only illustration. Only prepared literal palettes and raster URLs enter styles. */
export function ShadePreview({
  shade,
  appearance = shade.appearance,
  className,
  captionClassName,
  artworkLoading = "lazy",
}: {
  shade: CatalogShade
  appearance?: ThemeAppearance
  className?: string
  captionClassName?: string
  artworkLoading?: "eager" | "lazy"
}) {
  const swatches =
    appearance === shade.appearance
      ? shade.swatches.base
      : (shade.swatches[appearance] ?? shade.swatches.base)
  const effectiveAppearance =
    appearance !== shade.appearance && !shade.swatches[appearance]
      ? shade.appearance
      : appearance
  const palette = {
    ...swatches,
    ...(effectiveAppearance === shade.appearance
      ? shade.previewColors.base
      : shade.previewColors[effectiveAppearance]),
  }
  if (!Object.values(palette).every(isCanonicalOklchColor))
    throw new Error("Preview requires a prepared literal palette")

  const previewStyle = {
    "--background": palette.canvas,
    "--foreground": palette.text,
    "--card": palette.surface,
    "--card-foreground": palette.text,
    "--sidebar": palette.sidebar,
    "--primary": palette.accent,
    "--preview-toolbar": palette.toolbar,
    "--preview-toolbar-foreground": palette.toolbarForeground,
    "--preview-toolbar-border": palette.toolbarBorder,
    "--preview-toolbar-control": palette.toolbarControl,
    "--preview-toolbar-control-foreground": palette.toolbarControlForeground,
    "--preview-raised": palette.surfaceRaised,
    "--preview-overlay": palette.surfaceOverlay,
    "--preview-composer-outline":
      effectiveAppearance === "dark"
        ? "color-mix(in srgb, var(--preview-input) 30%, var(--background))"
        : palette.toolbarBorder,
    "--preview-composer-shadow":
      effectiveAppearance === "dark"
        ? "inset 0 0.0653cqw color-mix(in srgb, var(--preview-input) 12%, transparent)"
        : "0 0.5222cqw 1.5666cqw -0.5222cqw #0003",
    "--preview-muted": palette.textMuted,
    "--preview-border": palette.border,
    "--preview-input": palette.input,
    "--sidebar-foreground": palette.sidebarForeground,
    "--preview-sidebar-muted": palette.sidebarMutedForeground,
    "--preview-sidebar-border": palette.sidebarBorder,
    "--preview-sidebar-control": palette.sidebarControlSurface,
    "--preview-action": palette.messageAction,
    "--preview-action-foreground": palette.messageActionForeground,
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
            className="h-full opacity-15 [&>div]:h-full [&>svg]:absolute"
          >
            <div className="h-full rounded-lg bg-primary" />
          </Backlight>
        </div>
        <div
          aria-label={`${shade.name}, ${appearance} palette illustration of the T3 Code new-thread screen`}
          role="img"
          className={cn(
            "@container/preview relative aspect-[1532/850] overflow-hidden rounded-lg border border-foreground/15 text-foreground",
            effectiveAppearance === "dark"
              ? "bg-palette-dark-underlay"
              : "bg-palette-light-underlay"
          )}
          style={previewStyle}
        >
          <PreviewWorkspace>
            {shade.assets.preview ? (
              <Image
                src={assetPath(shade.assets.preview.path)}
                alt=""
                loading={artworkLoading}
                fill
                sizes="(min-width: 1536px) 1000px, (min-width: 1024px) 75vw, 100vw"
                className="-z-20 object-cover"
              />
            ) : null}
            <div
              data-slot="preview-artwork-overlay"
              className={cn(
                "absolute inset-0 -z-10",
                !shade.assets.preview
                  ? "bg-background"
                  : effectiveAppearance === "dark"
                    ? "bg-background/85"
                    : "bg-background/90"
              )}
            />
          </PreviewWorkspace>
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
