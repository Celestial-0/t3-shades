import { afterEach, expect, test } from "bun:test"
import { GlobalRegistrator } from "@happy-dom/global-registrator"
import { buildInstallCommand } from "@t3-shades/core"
import type { CatalogShade } from "../../lib/core/catalog/catalog-types"
import { detailAgentInstructions } from "../../lib/core/shade-detail/detail-install"

GlobalRegistrator.register({ url: "http://localhost/" })
// Match detail tests: Happy DOM's partial Web Animations API rejects cancellation.
// Browser checks cover native motion; DOM tests use Motion's JavaScript fallback.
Reflect.deleteProperty(Element.prototype, "animate")
const { render, screen, fireEvent, cleanup, act, within } =
  await import("@testing-library/react")
const { Gallery } = await import("../../components/core/gallery/gallery")
const { ShadePreview } =
  await import("../../components/core/shade-preview/shade-preview")
const { ThemeProvider } =
  await import("../../components/core/site/theme-provider")
const { SiteAppearance } =
  await import("../../components/core/site/site-appearance")
const { default: userEvent } = await import("@testing-library/user-event")

const asset = {
  path: "/marketplace/example/example.json",
  filename: "example.json",
  sizeBytes: 2,
  sha256: "a".repeat(64),
}
const palette = {
  canvas: "oklch(0.141 0.005 285.823)",
  surface: "oklch(0.21 0.006 285.885)",
  sidebar: "oklch(0.21 0.006 285.885)",
  text: "oklch(0.985 0 0)",
  accent: "oklch(0.72 0.14 250)",
  messageAction: "oklch(0.72 0.14 250)",
}
const shade: CatalogShade = {
  id: "example",
  name: "Example Shade",
  tagline: "An illustrative test Shade",
  description: "A complete local bundle",
  author: { github: "example" },
  tags: ["minimal"],
  license: "MIT",
  createdAt: "2026-12-03",
  appearance: "dark",
  supportsDarkVariant: true,
  supportsLightVariant: true,
  hasBackground: false,
  hasCss: true,
  cssLength: 24,
  isAnimated: false,
  backgroundFile: null,
  backgroundSizeBytes: null,
  colorRoleCount: 6,
  swatches: {
    base: palette,
    light: {
      ...palette,
      canvas: "oklch(0.985 0 0)",
      text: "oklch(0.21 0.006 285.885)",
    },
  },
  files: {
    theme: "shades/example/theme.json",
    shade: "shades/example/shade.json",
    background: null,
  },
  sha256: { theme: asset.sha256, background: null },
  assets: {
    theme: asset,
    manifest: { ...asset, path: "/marketplace/example/shade.json" },
    background: null,
    preview: null,
    bundle: {
      ...asset,
      path: "/marketplace/example/example.zip",
      filename: "example.zip",
    },
    attribution: { ...asset, path: "/marketplace/example/ATTRIBUTION.txt" },
    instructions: { ...asset, path: "/marketplace/example/INSTALL.txt" },
  },
}

function installInstructions(shades: CatalogShade[]) {
  return Object.fromEntries(
    shades.map((shade) => [
      shade.id,
      {
        command: buildInstallCommand(shade.id),
        agentText: detailAgentInstructions(shade).text,
      },
    ])
  )
}

afterEach(() => {
  cleanup()
  window.history.replaceState(null, "", "/")
})

test("gallery controls restore URL state and recover from an empty result", async () => {
  window.history.replaceState(null, "", "/?q=missing")
  render(
    <Gallery
      shades={[shade]}
      installInstructions={installInstructions([shade])}
    />
  )
  expect(
    (screen.getByLabelText("Find a Shade") as HTMLInputElement).value
  ).toBe("missing")
  expect(screen.getByText("No Shades match your search")).toBeTruthy()
  expect(screen.getByText("0 of 1 Shade match")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Show all Shades" }))
  expect(window.location.search).toBe("")
  expect(screen.getByRole("heading", { name: "Example Shade" })).toBeTruthy()
  expect(screen.getByLabelText("Tag").textContent).toContain("All tags")
  fireEvent.change(screen.getByLabelText("Find a Shade"), {
    target: { value: "missing" },
  })
  expect(window.location.search).toBe("?q=missing")
  await act(async () => {
    window.history.replaceState(null, "", "/?appearance=light&css=yes")
    window.dispatchEvent(new PopStateEvent("popstate"))
  })
  expect(
    (screen.getByLabelText("Find a Shade") as HTMLInputElement).value
  ).toBe("")
  expect(screen.getByText("1 of 1 Shade match")).toBeTruthy()
  expect(screen.getByLabelText("Palette support").textContent).toContain(
    "Supports light"
  )
  expect(screen.getByLabelText("Custom CSS").textContent).toContain("With")
})

test("preview variant switches independently from site appearance and labels its limitations", () => {
  render(
    <ThemeProvider>
      <SiteAppearance />
      <Gallery
        shades={[shade]}
        installInstructions={installInstructions([shade])}
      />
    </ThemeProvider>
  )
  fireEvent.click(screen.getByRole("button", { name: "Light" }))
  const preview = screen.getByRole("img")
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
    "light palette"
  )
  expect(preview.style.getPropertyValue("--background")).toBe(
    shade.swatches.light!.canvas
  )
  expect(preview.className).toContain("bg-palette-light-underlay")
  fireEvent.click(
    screen.getByRole("button", { name: /Toggle site appearance/ })
  )
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
    "light palette"
  )
  expect(preview.style.getPropertyValue("--background")).toBe(
    shade.swatches.light!.canvas
  )
  expect(preview.className).toContain("bg-palette-light-underlay")
  expect(
    screen.getByText(/Palette \+ artwork approximation/).textContent
  ).toContain("Custom CSS applies only in T3 Code")
  expect(
    document.querySelector("iframe, [srcdoc], style[data-contributor]")
  ).toBeNull()
  expect(screen.queryByRole("link", { name: "Download bundle" })).toBeNull()
})

test("gallery cards copy the detail-page Bun command and agent request for the matching Shade", async () => {
  const shades = [
    shade,
    {
      ...shade,
      id: "other",
      name: "Other Shade",
      author: { github: "another-author", name: "Another Author" },
    },
  ]
  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    "clipboard"
  )
  let copied = ""
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (value: string) => {
        copied = value
      },
    },
  })

  try {
    render(
      <Gallery
        shades={shades}
        installInstructions={installInstructions(shades)}
      />
    )

    for (const item of shades) {
      const card = within(screen.getByRole("article", { name: item.name }))
      // Next adds basePath during compilation, which direct Bun rendering bypasses.
      // Export verification checks the built links with the configured prefix.
      const detailPath = `/shades/${item.id}`
      expect(card.queryByRole("link", { name: "View Shade" })).toBeNull()
      expect(card.queryByRole("link", { name: "Download bundle" })).toBeNull()
      expect(
        card
          .getByRole("link", { name: `View ${item.name}` })
          .getAttribute("href")
          ?.replace(/\/$/, "")
      ).toBe(detailPath)
      expect(
        card
          .getByRole("link", { name: item.name })
          .getAttribute("href")
          ?.replace(/\/$/, "")
      ).toBe(detailPath)

      const authorName = item.author.name ?? `@${item.author.github}`
      const author = card.getByRole("link", { name: `${authorName} on GitHub` })
      expect(author.getAttribute("href")).toBe(
        `https://github.com/${item.author.github}`
      )
      expect(author.textContent).toBe(authorName)

      const bun = card.getByRole("button", { name: "Copy Bun install" })
      await act(async () => {
        fireEvent.click(bun)
      })
      expect(copied).toBe(buildInstallCommand(item.id))
      expect(bun.getAttribute("data-copy-status")).toBe("copied")

      const agent = card.getByRole("button", { name: "Copy for agent" })
      await act(async () => {
        fireEvent.click(agent)
      })
      expect(copied).toBe(detailAgentInstructions(item).text)
      expect(agent.getAttribute("data-copy-status")).toBe("copied")
    }
    expect(window.location.pathname).toBe("/")
  } finally {
    if (originalClipboard)
      Object.defineProperty(navigator, "clipboard", originalClipboard)
    else Reflect.deleteProperty(navigator, "clipboard")
  }
})

test("preview scopes canonical swatches to semantic illustration tokens", () => {
  render(<ShadePreview shade={shade} />)

  const preview = screen.getByRole("img")
  expect(preview.className).toContain("bg-palette-dark-underlay")
  expect(preview.className).toContain("text-foreground")
  expect(preview.style.getPropertyValue("--background")).toBe(palette.canvas)
  expect(preview.style.getPropertyValue("--foreground")).toBe(palette.text)
  expect(preview.style.getPropertyValue("--card")).toBe(palette.surface)
  expect(preview.style.getPropertyValue("--sidebar")).toBe(palette.sidebar)
  expect(preview.style.getPropertyValue("--primary")).toBe(palette.accent)
  expect(preview.querySelector(".bg-card.text-card-foreground")).toBeTruthy()
  expect(
    preview.querySelector(".bg-sidebar.text-sidebar-foreground")
  ).toBeTruthy()
  expect(preview.querySelector(".text-primary")).toBeTruthy()
  expect(preview.getAttribute("style")).not.toMatch(/background-color|color:/)
})

test("unsupported preview appearance keeps its base palette underlay", () => {
  render(
    <ShadePreview
      shade={{ ...shade, swatches: { base: palette } }}
      appearance="light"
    />
  )

  const preview = screen.getByRole("img")
  expect(preview.getAttribute("aria-label")).toContain("light palette")
  expect(preview.className).toContain("bg-palette-dark-underlay")
  expect(preview.className).not.toContain("bg-palette-light-underlay")
})

test("neighboring previews keep their validated palette values isolated", () => {
  const otherPalette = {
    ...palette,
    canvas: "oklch(0.36 0.08 30)",
  }
  render(
    <>
      <ShadePreview shade={shade} />
      <ShadePreview
        shade={{
          ...shade,
          id: "other",
          name: "Other Shade",
          swatches: { base: otherPalette },
        }}
      />
    </>
  )

  const [first, second] = screen.getAllByRole("img")
  expect(first.style.getPropertyValue("--background")).toBe(palette.canvas)
  expect(second.style.getPropertyValue("--background")).toBe(
    otherPalette.canvas
  )
  expect(first.className).toContain("bg-palette-dark-underlay")
  expect(second.className).toContain("bg-palette-dark-underlay")
})

test("preview accepts canonical scientific chroma without broadening to invalid CSS", () => {
  const chromatic = "oklch(0.5 1e100 359.999999 / 0.123456)"
  const validShade = {
    ...shade,
    swatches: { base: { ...palette, canvas: chromatic } },
  }
  render(<ShadePreview shade={validShade} />)
  expect(screen.getByRole("img").style.getPropertyValue("--background")).toBe(
    chromatic
  )

  for (const canvas of [
    "oklch(0.5 Infinity 0)",
    "oklch(0.5 1e999 0)",
    "oklch(0.5 1e+21 0)",
    "oklch(0.5 1000000000000000000000 0)",
    "oklch(0.5 0 1)",
    "oklch(1.1 0.1 0)",
    "oklch(0.5 0.1 360)",
    "oklch(0.5 0.1 0 / 1)",
    "oklch(0.500000 0.1 0)",
    "oklch(0.5 0.1 20)\n",
    `oklch(0.5 ${"1".repeat(121)} 0)`,
  ]) {
    expect(() =>
      render(
        <ShadePreview
          shade={{ ...shade, swatches: { base: { ...palette, canvas } } }}
        />
      )
    ).toThrow("prepared literal palette")
    cleanup()
  }
})

test("preview refuses an unprepared color instead of interpreting contributed CSS", () => {
  expect(() =>
    render(
      <ShadePreview
        shade={{
          ...shade,
          swatches: { base: { ...palette, canvas: 'url("https://bad.test")' } },
        }}
      />
    )
  ).toThrow("prepared literal palette")
})

test("keyboard can choose a facet and typing d has no site-wide shortcut", async () => {
  const user = userEvent.setup({ document: window.document })
  render(
    <ThemeProvider>
      <Gallery
        shades={[shade]}
        installInstructions={installInstructions([shade])}
      />
    </ThemeProvider>
  )
  const original = document.documentElement.className
  await user.keyboard("d")
  expect(document.documentElement.className).toBe(original)
  const appearance = screen.getByRole("combobox", { name: "Palette support" })
  appearance.focus()
  await user.keyboard("[ArrowDown]")
  await user.keyboard("[End][Enter]")
  expect(window.location.search).toBe("?appearance=light")
  expect(appearance.textContent).toContain("Supports light")
})
