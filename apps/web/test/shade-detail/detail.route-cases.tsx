import { afterAll, beforeAll, expect, test } from "bun:test"
import { createDetailFixture } from "./detail-fixture"
import { getCatalog } from "../../lib/core/catalog/catalog"
import { renderToStaticMarkup } from "react-dom/server"

let fixture: Awaited<ReturnType<typeof createDetailFixture>>
beforeAll(async () => {
  fixture = await createDetailFixture()
})
afterAll(async () => {
  await fixture?.dispose()
})

test("unknown Shade params stop both page and metadata, with useful static 404 recovery", async () => {
  const route = await import("../../app/shades/[id]/page")
  const props = { params: Promise.resolve({ id: "missing-shade" }) }
  await expect(route.default(props)).rejects.toThrow(
    "NEXT_HTTP_ERROR_FALLBACK;404"
  )
  await expect(route.generateMetadata(props)).rejects.toThrow(
    "NEXT_HTTP_ERROR_FALLBACK;404"
  )
  const { default: NotFound } = await import("../../app/not-found")
  const html = renderToStaticMarkup(<NotFound />)
  expect(html).toContain("This Shade or page is unavailable")
  expect(html).toContain('href="/"')
  expect(html).toMatch(/href="\/contribute\/?"/)
  expect(html.match(/<main\b/g)).toHaveLength(1)
})

test("detail static params cover the real catalog and metadata awaits route params", async () => {
  const route = await import("../../app/shades/[id]/page")
  const catalog = await getCatalog()
  expect(await route.generateStaticParams()).toEqual(
    catalog.shades.map(({ id }) => ({ id }))
  )
  expect(route.dynamicParams).toBe(false)
  for (const shade of catalog.shades) {
    const metadata = await route.generateMetadata({
      params: Promise.resolve({ id: shade.id }),
    })
    expect(metadata.title).toBe(shade.name)
    expect(metadata.description).toBe(shade.description ?? shade.tagline)
    expect(
      await route.default({ params: Promise.resolve({ id: shade.id }) })
    ).toBeTruthy()
  }
})
