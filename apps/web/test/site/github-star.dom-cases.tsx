import { afterEach, expect, mock, spyOn, test } from "bun:test"
import { GlobalRegistrator } from "@happy-dom/global-registrator"

GlobalRegistrator.register({ url: "http://localhost/" })
const { render, screen, cleanup, fireEvent, waitFor } =
  await import("@testing-library/react")
const { GitHubStarButton } =
  await import("../../components/core/site/github-star-button")

afterEach(() => {
  cleanup()
  mock.restore()
})

test("refreshes and displays the new count after returning from GitHub", async () => {
  const request = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ stargazers_count: 12 }))
    .mockResolvedValueOnce(Response.json({ stargazers_count: 13 }))
  render(<GitHubStarButton />)
  const link = await screen.findByRole("link", { name: /\(12 stars\)/ })

  fireEvent.focus(window)
  expect(request).toHaveBeenCalledTimes(1)
  link.addEventListener("click", (event) => event.preventDefault())
  fireEvent.click(link)
  fireEvent.focus(window)

  await screen.findByRole("link", { name: /\(13 stars\)/ })
  expect(request).toHaveBeenCalledTimes(2)
})

test("ignores invalid data and network failures without inventing a count", async () => {
  const request = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ stargazers_count: -1 }))
    .mockRejectedValueOnce(new TypeError("Network unavailable"))
  render(<GitHubStarButton />)
  const link = screen.getByRole("link", {
    name: "Star on GitHub (opens in a new tab)",
  })
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
  link.addEventListener("click", (event) => event.preventDefault())
  fireEvent.click(link)
  fireEvent.focus(window)
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
  expect(link.textContent).not.toContain("stars")
})
