import { describe, expect, test } from "bun:test"
import { fileURLToPath } from "node:url"
import { buildRegistryIndex } from "../../../../../packages/core/src/registry/registry"
import {
  filterShades,
  getTagFacets,
  parseGalleryQuery,
  serializeGalleryQuery,
} from "./gallery-query"

const { index } = await buildRegistryIndex(
  fileURLToPath(new URL("../../../../../", import.meta.url))
)

const catalogIds = [
  "blackhole",
  "doctor-doom",
  "ferrari-296-evo",
  "gojo-hollow-purple",
  "goku-perfected",
  "ken-kaneki-blood",
  "red-dragon-emperor",
  "sasuke-amoled",
  "skirk",
  "spider-man-2099",
  "spider-man-2099-amoled",
  "tsaritsa",
]

describe("gallery discovery", () => {
  test("finds real Shades through every descriptive metadata field", () => {
    expect(index.shades.map((shade) => shade.id)).toEqual(catalogIds)
    for (const id of catalogIds) {
      expect(
        filterShades(index.shades, parseGalleryQuery(`q=${id}`)).map(
          (shade) => shade.id
        )
      ).toContain(id)
    }
    for (const term of [
      "doctor-doom",
      "doom",
      "Doctor Doom",
      "Celestial-0",
      "Latverian",
      "custom-css",
      "blurred headers",
    ]) {
      expect(
        filterShades(
          index.shades,
          parseGalleryQuery(`q=${encodeURIComponent(term)}`)
        ).map((s) => s.id)
      ).toContain("doctor-doom")
    }
    expect(
      filterShades(index.shades, parseGalleryQuery("q=NO+SUCH+SHADE"))
    ).toEqual([])
  })
  test("combines capability filters, tag facets and deterministic ordering", () => {
    const light = parseGalleryQuery(
      "appearance=light&tag=animated&background=yes&animation=yes&css=yes"
    )
    expect(filterShades(index.shades, light).map((s) => s.id)).toEqual([
      "gojo-hollow-purple",
      "skirk",
      "spider-man-2099",
      "tsaritsa",
    ])
    expect(
      filterShades(index.shades, parseGalleryQuery("appearance=light")).map(
        (shade) => shade.id
      )
    ).toEqual([
      "blackhole",
      "doctor-doom",
      "ferrari-296-evo",
      "gojo-hollow-purple",
      "red-dragon-emperor",
      "skirk",
      "spider-man-2099",
      "spider-man-2099-amoled",
      "tsaritsa",
    ])
    expect(
      filterShades(index.shades, parseGalleryQuery("background=no"))
    ).toEqual([])
    expect(
      filterShades(index.shades, parseGalleryQuery("animation=no")).map(
        (s) => s.id
      )
    ).toEqual([
      "blackhole",
      "doctor-doom",
      "ferrari-296-evo",
      "goku-perfected",
      "ken-kaneki-blood",
      "red-dragon-emperor",
      "sasuke-amoled",
      "spider-man-2099-amoled",
    ])
    expect(getTagFacets(index.shades)).toEqual([
      "animated",
      "artwork",
      "custom-css",
      "dark",
      "glass",
      "light-variant",
    ])
    const tied = index.shades
      .map((s) => ({ ...s, name: "Same", createdAt: "2026-12-03" }))
      .reverse()
    expect(
      filterShades(tied, parseGalleryQuery("sort=newest")).map((s) => s.id)
    ).toEqual(catalogIds)
    const dated = tied.map((s) => ({
      ...s,
      createdAt: s.id === "tsaritsa" ? "2020-01-01" : "2026-12-03",
    }))
    expect(filterShades(dated, parseGalleryQuery("sort=oldest"))[0].id).toBe(
      "tsaritsa"
    )
    expect(index.shades[0].name).toBe("Blackhole")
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
    expect(
      filterShades(
        [
          {
            ...index.shades[0],
            author: { ...index.shades[0].author, name: "Display Author" },
          },
        ],
        parseGalleryQuery("q=display+author")
      )
    ).toHaveLength(1)
  })
})
