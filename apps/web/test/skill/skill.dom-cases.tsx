import { afterEach, expect, test } from "bun:test"
import { GlobalRegistrator } from "@happy-dom/global-registrator"

GlobalRegistrator.register({ url: "http://localhost/" })
// Match the other DOM suites: native browser checks own Web Animations.
Reflect.deleteProperty(Element.prototype, "animate")
const { render, cleanup, fireEvent, act, within } =
  await import("@testing-library/react")
const { SkillCommand } =
  await import("../../components/core/skill/skill-command")
const { ContributionSkill } =
  await import("../../components/core/contribution/contribution-skill")
const clipboardDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard"
)

afterEach(() => {
  cleanup()
  if (clipboardDescriptor)
    Object.defineProperty(navigator, "clipboard", clipboardDescriptor)
  else Reflect.deleteProperty(navigator, "clipboard")
})

test.each([
  "bunx t3-shades@latest skill install create-t3-shade",
  "$create-t3-shade /path/to/wallpaper.png",
  "bun packages/cli/dist/bin.js skill install create-t3-shade",
  "bunx t3-shades@latest skill install contribute-t3-shade",
  '$contribute-t3-shade "My Shade"',
  "bun packages/cli/dist/bin.js skill install contribute-t3-shade",
])("SkillCommand copies the displayed command: %s", async (command) => {
  const copied: string[] = []
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => void copied.push(text) },
  })
  const view = render(<SkillCommand command={command} label="Copy command" />)
  expect(view.getByText(command, { selector: "code" }).textContent).toBe(
    command
  )
  await act(async () => {
    fireEvent.click(view.getByRole("button", { name: "Copy command" }))
  })
  expect(copied).toEqual([command])
  const button = view.getByRole("button", { name: "Copy command" })
  expect(within(button).getByRole("status").textContent).toBe("Copied")
  expect(view.getAllByRole("status")).toHaveLength(1)
  expect(view.container.querySelector("p")).toBeNull()
})

test.each(["missing", "rejected"])(
  "a %s clipboard leaves the command selectable and a retry succeeds",
  async (clipboard) => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value:
        clipboard === "missing"
          ? undefined
          : {
              writeText: async () => {
                throw new Error("Permission denied")
              },
            },
    })
    const command = "bunx t3-shades@latest skill install contribute-t3-shade"
    const view = render(<SkillCommand command={command} label="Copy command" />)
    const button = view.getByRole("button", { name: "Copy command" })
    const text = view.getByLabelText("Copy command text")
    await act(async () => fireEvent.click(button))
    expect(within(button).getByRole("status").textContent).toContain(
      "Copy failed. Retry"
    )
    expect(within(button).getByRole("status").textContent).toContain(
      "select and copy the text manually"
    )
    expect(view.container.querySelector("p")).toBeNull()
    expect(text.textContent).toBe(command)
    text.focus()
    expect(document.activeElement).toBe(text)
    const selection = window.getSelection()!
    const range = document.createRange()
    range.selectNodeContents(text)
    selection.removeAllRanges()
    selection.addRange(range)
    expect(selection.toString()).toBe(command)

    let copied = ""
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          copied = value
        },
      },
    })
    await act(async () => {
      fireEvent.click(button)
    })
    expect(copied).toBe(command)
    expect(within(button).getByRole("status").textContent).toBe("Copied")
  }
)

test("Agent Contribution copies skill bootstrap instructions and offers selectable text when copying fails", async () => {
  const copied: string[] = []
  let rejectClipboard = false
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        if (rejectClipboard) throw new Error("Permission denied")
        copied.push(text)
      },
    },
  })
  const view = render(
    <ContributionSkill>
      <h1>Publish a Shade</h1>
    </ContributionSkill>
  )
  const button = view.getByRole("button", { name: "Agent Contribution" })
  await act(async () => fireEvent.click(button))
  expect(copied).toHaveLength(1)
  expect(copied[0]).toContain(
    "Check whether the contribute-t3-shade skill is available"
  )
  expect(copied[0]).toContain("If it is, use it")
  expect(copied[0]).toContain("If it is not, install it")
  expect(copied[0]).toContain(
    "bunx t3-shades@latest skill install contribute-t3-shade"
  )
  expect(copied[0]).toContain(
    "Reload the available skills, then use contribute-t3-shade"
  )
  expect(copied[0]).toContain("theme's name, ID, or source path")
  expect(copied[0]).toContain("rather than switching to a local checkout")
  expect(copied[0]).not.toContain("packages/cli/dist/bin.js")
  expect(copied[0]).not.toContain("artwork permission")
  expect(copied[0]).not.toContain("local Markdown PR draft")
  expect(within(button).getByRole("status").textContent).toBe("Copied")

  rejectClipboard = true
  await act(async () => fireEvent.click(button))
  expect(within(button).getByRole("status").textContent).toContain(
    "Copy failed. Retry"
  )
  expect(within(button).getByRole("status").textContent).toContain(
    "Select the prompt below"
  )
  expect(view.getAllByRole("status")).toHaveLength(1)
  expect(
    view.getByRole("region", { name: "Agent contribution skill instruction" })
      .textContent
  ).toBe(copied[0])
  rejectClipboard = false
  await act(async () => fireEvent.click(button))
  expect(copied.at(-1)).toBe(copied[0])
  expect(
    view.queryByRole("region", { name: "Agent contribution skill instruction" })
  ).toBeNull()
})
