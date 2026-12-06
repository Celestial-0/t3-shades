import { describe, expect, test } from "bun:test"
import { catalogShade } from "../../../test/fixtures/catalog-shade"
import {
  filterShades,
  parseGalleryQuery,
  serializeGalleryQuery,
} from "./gallery-query"

describe("gallery discovery", () => {
  test("finds Shades through every descriptive metadata field", () => {
    const shade = {
      ...catalogShade,
      id: "fixture-id",
      name: "Midnight Example",
      tagline: "Gentle horizon",
      description: "Cobalt accents",
      author: { github: "fixture-owner", name: "Display Author" },
      tags: ["searchable-tag"],
    }
    for (const term of [
      "fixture-id",
      "MIDNIGHT EXAMPLE",
      "gentle horizon",
      "cobalt",
      "fixture-owner",
      "display author",
      "searchable-tag",
    ]) {
      expect(
        filterShades(
          [shade, catalogShade],
          parseGalleryQuery(`q=${encodeURIComponent(term)}`)
        ).map((s) => s.id)
      ).toEqual(["fixture-id"])
    }
    expect(
      filterShades([shade], parseGalleryQuery("q=NO+SUCH+SHADE"))
    ).toEqual([])
  })
  test("combines capability filters with deterministic ordering", () => {
    const matching = {
      ...catalogShade,
      id: "match",
      name: "Match",
      tags: ["animated"],
      supportsLightVariant: true,
      hasBackground: true,
      isAnimated: true,
      hasCss: true,
    }
    const shades = [
      matching,
      ...[
        { id: "dark-only", supportsLightVariant: false },
        { id: "static", isAnimated: false },
        { id: "palette-only", hasBackground: false },
        { id: "no-css", hasCss: false },
        { id: "other-tag", tags: ["minimal"] },
      ].map((overrides) => ({ ...matching, ...overrides, name: overrides.id })),
    ]
    const light = parseGalleryQuery(
      "appearance=light&tag=animated&background=yes&animation=yes&css=yes"
    )
    expect(filterShades(shades, light).map((s) => s.id)).toEqual(["match"])
    expect(
      filterShades(shades, parseGalleryQuery("appearance=light")).map(
        (shade) => shade.id
      )
    ).toEqual([
      "match",
      "no-css",
      "other-tag",
      "palette-only",
      "static",
    ])
    expect(
      filterShades(shades, parseGalleryQuery("background=no")).map((s) => s.id)
    ).toEqual(["palette-only"])
    expect(
      filterShades(shades, parseGalleryQuery("animation=no")).map(
        (s) => s.id
      )
    ).toEqual(["static"])
    const tied = shades
      .map((s) => ({ ...s, name: "Same", createdAt: "2026-12-03" }))
      .reverse()
    expect(
      filterShades(tied, parseGalleryQuery("sort=newest")).map((s) => s.id)
    ).toEqual(shades.map(({ id }) => id).sort())
    const dated = tied.map((s) => ({
      ...s,
      createdAt: s.id === "static" ? "2020-01-01" : "2026-12-03",
    }))
    expect(filterShades(dated, parseGalleryQuery("sort=oldest"))[0].id).toBe(
      "static"
    )
  })
  test("roundtrips a shareable query and normalizes unknown choices", () => {
    const query = parseGalleryQuery(
      "q=cryo+stars&appearance=light&tag=animated&background=yes&animation=no&css=yes&sort=oldest"
    )
    expect(parseGalleryQuery(serializeGalleryQuery(query))).toEqual(query)
    expect(
      serializeGalleryQuery(
        parseGalleryQuery("appearance=purple&sort=random&css=maybe&tracking=1")
      )
    ).toBe("")
  })
})
