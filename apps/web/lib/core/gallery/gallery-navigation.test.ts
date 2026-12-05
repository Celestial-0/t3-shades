import { expect, test } from "bun:test"
import { createGalleryNavigation } from "./gallery-navigation"

test("gallery URL survives refresh, back/forward and reset, including a base path", () => {
  const events = new EventTarget()
  const entries = ["https://local.test/t3-shades/?q=doom#results"]
  let current = 0
  const host = {
    get location() {
      return new URL(entries[current])
    },
    history: {
      pushState(_data: unknown, _unused: string, url: string) {
        entries.splice(++current)
        entries.push(new URL(url, entries[current - 1]).href)
      },
    },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  }
  const navigation = createGalleryNavigation(host)
  let notifications = 0
  const unsubscribe = navigation.subscribe(() => notifications++)
  expect(navigation.read().q).toBe("doom")
  navigation.update({ q: "", appearance: "light", animation: "yes" })
  expect(host.location.pathname).toBe("/t3-shades/")
  expect(host.location.hash).toBe("#results")
  expect(createGalleryNavigation(host).read().animation).toBe("yes")
  navigation.reset()
  expect(host.location.search).toBe("")
  current--
  events.dispatchEvent(new Event("popstate"))
  expect(navigation.read().appearance).toBe("light")
  current--
  events.dispatchEvent(new Event("popstate"))
  expect(navigation.read().q).toBe("doom")
  current++
  events.dispatchEvent(new Event("popstate"))
  expect(navigation.read().animation).toBe("yes")
  expect(notifications).toBe(5)
  unsubscribe()
  events.dispatchEvent(new Event("popstate"))
  expect(notifications).toBe(5)
})
