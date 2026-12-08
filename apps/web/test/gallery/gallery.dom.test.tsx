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
const { HomepageScroll } =
  await import("../../components/core/site/homepage-scroll")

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

test("homepage scrolling follows live reduced motion changes and cleans up", async () => {
  const originalMatchMedia = window.matchMedia
  const query = "(prefers-reduced-motion: reduce)"
  const media = originalMatchMedia.call(window, query)
  let reduced = false
  Object.defineProperty(media, "matches", { get: () => reduced })
  window.matchMedia = (value) =>
    value === query ? media : originalMatchMedia.call(window, value)

  try {
    const view = render(<HomepageScroll />)
    expect(document.documentElement.classList.contains("lenis")).toBe(true)
    await act(async () => {
      reduced = true
      media.dispatchEvent(new Event("change"))
    })
    expect(document.documentElement.classList.contains("lenis")).toBe(false)
    await act(async () => {
      reduced = false
      media.dispatchEvent(new Event("change"))
    })
    expect(document.documentElement.classList.contains("lenis")).toBe(true)
    view.unmount()
    expect(document.documentElement.classList.contains("lenis")).toBe(false)
  } finally {
    cleanup()
    window.matchMedia = originalMatchMedia
  }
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
  const resultStatus = within(document.getElementById("results")!).getByRole(
    "status"
  )
  expect(resultStatus.getAttribute("aria-atomic")).toBe("true")
  expect(
    within(resultStatus).getByText("0 of 1 Shade match", {
      selector: ".sr-only",
    })
  ).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Show all Shades" }))
  expect(window.location.search).toBe("")
  expect(screen.getByRole("heading", { name: "Example Shade" })).toBeTruthy()
  expect(
    within(resultStatus).getByText("1 of 1 Shade available", {
      selector: ".sr-only",
    })
  ).toBeTruthy()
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
  expect(
    document.querySelector("iframe, [srcdoc], style[data-contributor]")
  ).toBeNull()
  const workspace = screen
    .getByRole("img")
    .querySelector('[aria-hidden="true"].pointer-events-none')
  expect(
    (workspace as HTMLElement | null)?.style.getPropertyValue(
      "text-size-adjust"
    )
  ).toBe("none")
})

test("gallery cards omit the outer border but keep preview and focus boundaries", () => {
  render(
    <Gallery
      shades={[shade]}
      installInstructions={installInstructions([shade])}
    />
  )
  const card = screen.getByRole("article", { name: shade.name })
  expect(card.classList.contains("border-0")).toBe(true)
  const previewLink = within(card).getByRole("link", {
    name: `View ${shade.name}`,
  })
  expect(previewLink.className).toContain("focus-visible:ring-2")
  expect(screen.getByRole("img").className).toContain("border")
  const copyButton = within(card).getByRole("button", {
    name: "Copy Bun install",
  })
  expect(copyButton.className).toContain("border")
  expect(copyButton.parentElement?.className).not.toContain("border-t")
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
    expect(within(retry).getByRole("status").textContent).toContain(
      "Open this Shade for selectable install instructions"
    )
    expect(
      firstCard
        .getAllByRole("status")
        .every((status) => status.closest("button"))
    ).toBe(true)
    expect(retry.getAttribute("data-copy-status")).toBe("error")
    denied = false
    await act(async () => {
      fireEvent.click(retry)
    })
    expect(retry.getAttribute("data-copy-status")).toBe("copied")
    expect(
      firstCard.queryByText(
        /Open this Shade for selectable install instructions/
      )
    ).toBeNull()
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
