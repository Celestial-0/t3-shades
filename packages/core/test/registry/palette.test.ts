import assert from "node:assert/strict";
import test from "node:test";
import { converter, parse } from "culori";
import { contrastRatio, extractSwatches, isValidCssColor, parseToRgb, validateThemeFile } from "../../src/index.js";

test("sparse palettes use the base-vega appearance defaults in canonical OKLCH", () => {
  const light = validateThemeFile({ version: 1, name: "Sparse", appearance: "light", colors: { text: "black" } });
  const dark = validateThemeFile({ version: 1, name: "Sparse", appearance: "dark", colors: { text: "white" } });
  assert.ok(light.theme);
  assert.ok(dark.theme);
  assert.equal(extractSwatches(light.theme).base.canvas, "oklch(1 0 0)");
  assert.equal(extractSwatches(dark.theme).base.canvas, "oklch(0.141 0.005 285.823)");
});

test("source literals round trip through derived OKLCH without clipping P3 or quantizing alpha", () => {
  const inputs = [
    "#80808080", "color(display-p3 1 0 0 / 37%)"
  ];
  const toOklch = converter("oklch");
  const canonical = /^oklch\((?:0|1|0\.\d{1,6}) (?:0|[1-9]\d*|(?:0|[1-9]\d*)\.\d{1,6}) (?:0|[1-9]\d*|(?:0|[1-9]\d*)\.\d{1,6})(?: \/ (?:0|0\.\d{1,6}))?\)$/;
  for (const input of inputs) {
    const theme = validateThemeFile({ version: 1, name: "Round trip", appearance: "dark", colors: { accent: input } }).theme;
    assert.ok(theme, input);
    const serialized = extractSwatches(theme).base.accent;
    assert.match(serialized, canonical, input);
    if (input === inputs[1]) assert.equal(serialized, "oklch(0.648574 0.299485 28.958133 / 0.37)");
    const original = toOklch(parse(input)!);
    const restored = toOklch(parse(serialized)!);
    for (const channel of ["l", "c"] as const) {
      assert.ok(Math.abs(original[channel] - restored[channel]) <= 0.0000005, `${input}: ${channel}`);
    }
    assert.ok(Math.abs((original.alpha ?? 1) - (restored.alpha ?? 1)) <= 0.0000005, `${input}: alpha`);
    if (original.c >= 0.0000005) {
      const difference = Math.abs((original.h ?? 0) - (restored.h ?? 0)) % 360;
      assert.ok(Math.min(difference, 360 - difference) <= 0.0000005, `${input}: hue`);
    }
  }
});

test("variant roles inherit base colors before top-level defaults and messageAction follows effective accent only when absent", () => {
  const theme = validateThemeFile({
    version: 1, name: "Precedence", appearance: "light",
    canvas: "oklch(0.1 0 0)", accent: "oklch(0.2 0 0)",
    colors: { canvas: "oklch(0.3 0 0)", accent: "oklch(0.4 0 0)", messageAction: "oklch(0.5 0 0)" },
    variants: { dark: { canvas: "oklch(0.6 0 0)", accent: "oklch(0.7 0 0)" } }
  }).theme;
  assert.ok(theme);
  const swatches = extractSwatches(theme);
  assert.equal(swatches.base.canvas, "oklch(0.3 0 0)");
  assert.equal(swatches.base.accent, "oklch(0.4 0 0)");
  assert.equal(swatches.dark?.canvas, "oklch(0.6 0 0)");
  assert.equal(swatches.dark?.accent, "oklch(0.7 0 0)");
  assert.equal(swatches.dark?.messageAction, "oklch(0.5 0 0)");
  assert.equal(swatches.dark?.surface, "oklch(0.21 0.006 285.885)");
  assert.equal(swatches.light, undefined);
  const withoutAction = { ...theme, colors: { surface: "oklch(0.8 0 0)" } };
  const topFallbacks = extractSwatches(withoutAction);
  assert.equal(topFallbacks.base.canvas, "oklch(0.1 0 0)");
  assert.equal(topFallbacks.base.accent, "oklch(0.2 0 0)");
  assert.equal(topFallbacks.base.messageAction, "oklch(0.2 0 0)");
  assert.equal(topFallbacks.dark?.surface, "oklch(0.8 0 0)");
  assert.equal(topFallbacks.dark?.messageAction, "oklch(0.7 0 0)");
  const explicit = extractSwatches({ ...withoutAction, variants: { dark: { messageAction: "oklch(0.9 0 0)" } } });
  assert.equal(explicit.dark?.messageAction, "oklch(0.9 0 0)");
  assert.ok(validateThemeFile({ ...theme, variants: { dark: {} } }).issues.some((issue) => issue.code === "EMPTY_COLORS"));
});

test("contextual, executable and non-finite colors never reach derived palettes, while low contrast remains a warning", () => {
  for (const accent of ["var(--accent)", "calc(1)", "url(https://example.com)", "red; color: blue", "r\\65 d", "red/*x*/", "oklch(Infinity 0 0)", "oklch(0.5 0.2 1e999)", "constructor", "rgb(bogus)", "currentColor"]) {
    const result = validateThemeFile({ version: 1, name: "Unsafe", appearance: "dark", colors: { accent } });
    assert.equal(result.theme, undefined, accent);
    assert.throws(() => extractSwatches({ version: 1, name: "Unsafe", appearance: "dark", colors: { accent } }), /Invalid .*palette color/, accent);
  }
  const lowContrast = validateThemeFile({ version: 1, name: "Warning", appearance: "light", colors: { text: "white", canvas: "white" } });
  assert.ok(lowContrast.theme);
  assert.ok(lowContrast.issues.some((issue) => issue.code === "LOW_CONTRAST" && issue.severity === "warning"));
  const translucent = validateThemeFile({ version: 1, name: "Alpha", appearance: "dark", colors: { text: "white", canvas: "oklch(1 0 0 / 0.37)" } });
  assert.ok(translucent.theme);
  assert.deepEqual(translucent.contrast, []);
  assert.equal(extractSwatches(translucent.theme).base.canvas, "oklch(1 0 0 / 0.37)");
  const inherited = validateThemeFile({ version: 1, name: "Sparse", appearance: "dark", colors: { text: "white", canvas: "black" }, variants: { light: { text: "black" } } });
  assert.equal(inherited.contrast.find((r) => r.scope === "variant.light" && r.pair === "text / canvas")?.ratio, 1);
});

test("canonical OKLCH normalizes hue, achromatic colors, rounding, negative zero and alpha", () => {
  const result = validateThemeFile({
    version: 1, name: "Numeric", appearance: "dark",
    colors: {
      canvas: "oklch(-0 -0 -0 / 0.0000001)",
      surface: "oklch(0.6 0.1 -30 / 2)",
      sidebar: "oklch(0.6 0.0000001 180 / 0.9999999)",
      accent: "oklch(0.123456789 0.234567891 719.9999999 / 0.333333333)",
      text: "oklch(0.5 0 222)",
      messageAction: "oklch(0.5 0.1 720)"
    }
  });
  assert.ok(result.theme);
  const first = extractSwatches(result.theme);
  assert.deepEqual(first.base, {
    canvas: "oklch(0 0 0 / 0)",
    surface: "oklch(0.6 0.1 330)",
    sidebar: "oklch(0.6 0 0)",
    accent: "oklch(0.123457 0.234568 0 / 0.333333)",
    text: "oklch(0.5 0 0)",
    messageAction: "oklch(0.5 0.1 0)"
  });
  assert.equal(parseToRgb(result.theme.colors.sidebar!)?.a, 0.9999999);
  assert.equal(contrastRatio("black", result.theme.colors.sidebar!), null);
  assert.notEqual(contrastRatio("black", first.base.sidebar), null);
  const canonical = validateThemeFile({ ...result.theme, colors: first.base });
  assert.ok(canonical.theme);
  assert.deepEqual(extractSwatches(canonical.theme), first);
});

test("finite large chroma stays canonical and valid within the existing literal length limit", () => {
  for (const [input, expected] of [
    ["oklch(.5 1e102 359.999999 / .123456)", "oklch(0.5 1e102 359.999999 / 0.123456)"]
  ]) {
    const result = validateThemeFile({ version: 1, name: "Finite", appearance: "dark", colors: { accent: input } });
    assert.ok(result.theme);
    const derived = extractSwatches(result.theme);
    assert.equal(derived.base.accent, expected);
    assert.equal(isValidCssColor(derived.base.accent), true);
    const canonical = validateThemeFile({ ...result.theme, colors: derived.base });
    assert.ok(canonical.theme);
    assert.deepEqual(extractSwatches(canonical.theme), derived);
  }
});

test("accepted CSS missing channels become finite used values while missing alpha stays transparent", () => {
  for (const [accent, expected] of [
    ["oklch(none none none)", "oklch(0 0 0)"],
    ["oklch(.5 .1 20 / none)", "oklch(0.5 0.1 20 / 0)"],
    ["oklab(none .1 .1)", "oklch(0 0.141421 45)"]
  ]) {
    const result = validateThemeFile({ version: 1, name: "Missing", appearance: "dark", colors: { accent } });
    assert.ok(result.theme, accent);
    assert.equal(extractSwatches(result.theme).base.accent, expected, accent);
    assert.equal(result.theme.colors.accent, accent);
  }
  const literal = "oklch(0 0 0 / none)";
  const transparentText = validateThemeFile({ version: 1, name: "Missing alpha", appearance: "light", colors: { text: literal, canvas: "white" } });
  assert.ok(transparentText.theme);
  const report = transparentText.contrast.find((entry) => entry.pair === "text / canvas");
  assert.equal(report?.ratio, 1);
  assert.equal(report?.passed, false);
  assert.ok(transparentText.issues.some((issue) => issue.code === "LOW_CONTRAST" && issue.severity === "warning"));
  assert.equal(transparentText.theme.colors.text, literal);
  const swatches = extractSwatches(transparentText.theme).base;
  assert.equal(swatches.text, "oklch(0 0 0 / 0)");
  assert.equal(contrastRatio(swatches.text, swatches.canvas), 1);

  const opaqueText = validateThemeFile({ ...transparentText.theme, colors: { text: "oklch(0 0 0)", canvas: "white" } });
  assert.ok(opaqueText.theme);
  assert.equal(opaqueText.contrast.find((entry) => entry.pair === "text / canvas")?.ratio, 21);
  assert.equal(opaqueText.issues.some((issue) => issue.code === "LOW_CONTRAST"), false);

  const unknownBackdrop = validateThemeFile({ ...transparentText.theme, colors: { text: "white", canvas: literal } });
  assert.ok(unknownBackdrop.theme);
  assert.deepEqual(unknownBackdrop.contrast, []);
  assert.equal(contrastRatio("white", literal), null);
  assert.equal(extractSwatches(unknownBackdrop.theme).base.canvas, "oklch(0 0 0 / 0)");

  // Completing coordinates before admission would silently expand the accepted format set.
  assert.equal(validateThemeFile({ ...transparentText.theme, colors: { text: "rgb(none 0 0)" } }).theme, undefined);
});

test("accepted finite source channels still derive a valid palette when direct conversion overflows", () => {
  for (const [accent, bounded] of [
    ["hsl(0 1e100% 1e100%)", "rgb(0 255 255)"],
    ["color(srgb -1e300 1e300 0 / none)", "rgb(0 255 0 / 0)"]
  ]) {
    const result = validateThemeFile({ version: 1, name: "Overflow", appearance: "dark", colors: { accent } });
    assert.ok(result.theme, accent);
    const swatches = extractSwatches(result.theme);
    assert.equal(swatches.base.accent, extractSwatches({ ...result.theme, colors: { accent: bounded } }).base.accent, accent);
    assert.ok(isValidCssColor(swatches.base.accent), accent);
    assert.deepEqual(extractSwatches({ ...result.theme, colors: swatches.base }), swatches, accent);
    assert.equal(result.theme.colors.accent, accent);
  }
});
