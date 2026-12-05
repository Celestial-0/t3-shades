import { expect, test } from "bun:test"
import { assetPath } from "./asset-path"

test("only allowlisted local assets receive the optional export base path", () => {
  expect(
    assetPath("/marketplace/doctor-doom/doctor-doom.zip", "/t3-shades")
  ).toBe("/t3-shades/marketplace/doctor-doom/doctor-doom.zip")
  expect(assetPath("/marketplace/catalog.json", "")).toBe(
    "/marketplace/catalog.json"
  )
  for (const value of [
    "https://bad.test/image.png",
    "//bad.test/a",
    "/marketplace/doctor-doom/../other.zip",
    "/marketplace/doctor-doom/a.svg",
    "/shades/doctor-doom/theme.json",
  ]) {
    expect(() => assetPath(value)).toThrow()
  }
  expect(() =>
    assetPath("/marketplace/doctor-doom/doctor-doom.zip", "//bad.test")
  ).toThrow()
})
