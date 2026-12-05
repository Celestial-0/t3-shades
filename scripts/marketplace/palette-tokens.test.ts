import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import {
  renderPaletteDefaultsCss,
  writePaletteDefaultsCss,
} from "./palette-tokens.mjs";

const defaults = JSON.parse(
  await readFile(
    new URL(
      "../../packages/core/src/registry/palette-defaults.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

test("app token CSS deterministically maps the shared appearance defaults", async () => {
  const css = renderPaletteDefaultsCss(defaults);

  expect(renderPaletteDefaultsCss(defaults)).toBe(css);
  expect(css).toContain("--background: oklch(1 0 0);");
  expect(css).toContain("--foreground: oklch(0.141 0.005 285.823);");
  expect(css).toContain("--card: oklch(1 0 0);");
  expect(css).toContain("--sidebar: oklch(0.985 0 0);");
  expect(css).toContain("--primary: oklch(0.21 0.006 285.885);");
  expect(css).toContain("--palette-dark-underlay: oklch(0.141 0.005 285.823);");
  expect(css).toContain(
    "--color-palette-dark-underlay: var(--palette-dark-underlay);",
  );
  expect(css).not.toContain("--accent:");
  expect(writePaletteDefaultsCss()).toBe(css);
  expect(
    await readFile(
      new URL(
        "../../apps/web/app/palette-defaults.generated.css",
        import.meta.url,
      ),
      "utf8",
    ),
  ).toBe(css);
});

test("app token CSS rejects incomplete or unsafe default records", () => {
  expect(() => renderPaletteDefaultsCss({ ...defaults, extra: {} })).toThrow(
    "invalid palette defaults",
  );
  expect(() =>
    renderPaletteDefaultsCss({
      ...defaults,
      light: { ...defaults.light, canvas: "var(--danger)" },
    }),
  ).toThrow("invalid palette defaults");
});
