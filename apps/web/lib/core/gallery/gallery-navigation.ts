import {
  DEFAULT_GALLERY_QUERY,
  parseGalleryQuery,
  serializeGalleryQuery,
  type GalleryQuery,
} from "./gallery-query"

interface GalleryLocationHost {
  location: Pick<Location, "pathname" | "search" | "hash">
  history: { pushState(data: unknown, unused: string, url: string): void }
  addEventListener(type: string, listener: EventListener): void
  removeEventListener(type: string, listener: EventListener): void
}

/** Browser history is the only client query store; popstate also restores every control. */
export function createGalleryNavigation(host: GalleryLocationHost) {
  const listeners = new Set<() => void>()
  function update(patch: Partial<GalleryQuery>) {
    const search = serializeGalleryQuery({
      ...parseGalleryQuery(host.location.search),
      ...patch,
    })
    if (search === host.location.search.replace(/^\?/, "")) return
    host.history.pushState(
      null,
      "",
      `${host.location.pathname}${search ? `?${search}` : ""}${host.location.hash}`
    )
    listeners.forEach((listener) => listener())
  }
  return {
    read: () => parseGalleryQuery(host.location.search),
    getSnapshot: () => host.location.search,
    subscribe(listener: () => void) {
      listeners.add(listener)
      host.addEventListener("popstate", listener)
      return () => {
        listeners.delete(listener)
        host.removeEventListener("popstate", listener)
      }
    },
    update,
    reset: () => update(DEFAULT_GALLERY_QUERY),
  }
}
