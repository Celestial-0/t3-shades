import { afterEach, expect, test } from "bun:test"
import { GlobalRegistrator } from "@happy-dom/global-registrator"
import { buildInstallCommand } from "@t3-shades/core"
import type { CatalogShade } from "../../lib/core/catalog/catalog-types"
import { detailAgentInstructions } from "../../lib/core/shade-detail/detail-install"
import { catalogShade as shade } from "../fixtures/catalog-shade"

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

const palette = shade.swatches.base
const previewColors = shade.previewColors.base

function installInstructions(shades: CatalogShade[]) {
  return Object.fromEntries(
    shades.map((shade) => [
      shade.id,
      {
        command: buildInstallCommand(shade.id),
        agentText: detailAgentInstructions(shade.id),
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
  fireEvent.click(screen.getByRole("button", { name: "Show all Shades" }))
  expect(window.location.search).toBe("")
  expect(screen.getByRole("heading", { name: "Example Shade" })).toBeTruthy()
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
  fireEvent.click(
    screen.getByRole("button", { name: /Toggle site appearance/ })
  )
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
    "light palette"
  )
  expect(preview.style.getPropertyValue("--background")).toBe(
    shade.swatches.light!.canvas
  )
  expect(
    screen.getByText(/Palette \+ artwork approximation/).textContent
  ).toContain("Custom CSS applies only in T3 Code")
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
  const originalExecCommand = Object.getOwnPropertyDescriptor(
    document,
    "execCommand"
  )
  let denied = false
  let copied = ""
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (value: string) => {
        if (denied) throw new Error("Clipboard access denied")
        copied = value
      },
    },
  })
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: () => false,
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
      const bun = card.getByRole("button", { name: "Copy Bun install" })
      await act(async () => {
        fireEvent.click(bun)
      })
      expect(copied).toBe(buildInstallCommand(item.id))

      const agent = card.getByRole("button", { name: "Copy for agent" })
      await act(async () => {
        fireEvent.click(agent)
      })
      expect(copied).toBe(detailAgentInstructions(item.id))
    }
    const firstCard = within(screen.getByRole("article", { name: shade.name }))
    const retry = firstCard.getByRole("button", { name: "Copy Bun install" })
    denied = true
    await act(async () => {
      fireEvent.click(retry)
    })
    expect(retry.getAttribute("data-copy-status")).toBe("error")
    denied = false
    await act(async () => {
      fireEvent.click(retry)
    })
    expect(retry.getAttribute("data-copy-status")).toBe("copied")
    expect(copied).toBe(buildInstallCommand(shade.id))
  } finally {
    if (originalClipboard)
      Object.defineProperty(navigator, "clipboard", originalClipboard)
    else Reflect.deleteProperty(navigator, "clipboard")
    if (originalExecCommand)
      Object.defineProperty(document, "execCommand", originalExecCommand)
    else Reflect.deleteProperty(document, "execCommand")
  }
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
    "oklch(1.1 0.1 0)",
    "oklch(0.5 0.1 360)",
    "oklch(0.5 0.1 0 / 1)",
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
  expect(() =>
    render(
      <ShadePreview
        shade={{
          ...shade,
          previewColors: {
            base: { ...previewColors, toolbar: 'url("https://bad.test")' },
          },
        }}
      />
    )
  ).toThrow("prepared literal palette")
})
