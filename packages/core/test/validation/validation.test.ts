import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  contrastRatio,
  decodeCssEscapes,
  detectImageFormat,
  isValidCssColor,
  parseToRgb,
  THEME_COLOR_ROLES,
  validateShadeManifest,
  validateShadeDirectory,
  validateAllShades,
  validateBackgroundImage,
  validateThemeCss,
  validateThemeFile
} from "../../src/index.js";

import { VALID_PNG_BYTES } from "../support/image-fixture.js";

test("has all 61 documented T3 Code color roles", () => {
  assert.equal(THEME_COLOR_ROLES.length, 61);
  assert.ok(THEME_COLOR_ROLES.includes("canvas"));
  assert.ok(THEME_COLOR_ROLES.includes("messageAction"));
  assert.ok(THEME_COLOR_ROLES.includes("terminalScrollbarHover"));
});

test("color validation accepts hex, named, and oklch while rejecting var()", () => {
  assert.equal(isValidCssColor("#07142a"), true);
  assert.equal(isValidCssColor("#79d9ff80"), true);
  assert.equal(isValidCssColor("oklch(0.72 0.14 210 / 80%)"), true);
  assert.equal(isValidCssColor("color(display-p3 0.2 0.8 0.9)"), true);
  assert.equal(isValidCssColor("rebeccapurple"), true);

  assert.equal(isValidCssColor("var(--accent)"), false);
  assert.equal(isValidCssColor("red; background: url(evil)"), false);
  assert.equal(isValidCssColor(""), false);
});

test("raster validation decodes compressed pixels rather than accepting a plausible container", async () => {
  const corruptWebp = Buffer.from("5249464612000000574542505650384c060000002f0000000000", "hex");
  await assert.rejects(async () => { await validateBackgroundImage(corruptWebp, "background.webp"); });
  const valid = await validateBackgroundImage(VALID_PNG_BYTES, "background.png");
  assert.equal(valid.width, 1);
  assert.equal(valid.height, 1);
});

test("literal color validation rejects malformed functions and inherited names without throwing", () => {
  for (const color of ["constructor", "__proto__", "toString", "rgb(bogus)", "oklch(nonsense)", "rgb(1,,2,3)", "hsl(0wat 100% 50%)", "color(unknown 1 0 0)", "currentColor"]) {
    assert.equal(isValidCssColor(color), false, color);
    assert.equal(parseToRgb(color), null, color);
  }
  for (const color of ["hwb(0 0% 0%)", "lab(50% 0 0)", "lch(50% 0 0)", "color(display-p3 1 0 0)"]) {
    assert.equal(isValidCssColor(color), true, color);
    assert.ok(parseToRgb(color), color);
  }
});

test("contrast computation parses hex, rgb, hsl, and oklch", () => {
  assert.deepEqual(parseToRgb("#000"), { r: 0, g: 0, b: 0, a: 1 });
  assert.deepEqual(parseToRgb("hsl(0 100% 50%)"), { r: 255, g: 0, b: 0, a: 1 });
  const ratio = contrastRatio("#ffffff", "#000000");
  assert.equal(ratio, 21);

  const oklchRgb = parseToRgb("oklch(1 0 0)");
  if (!oklchRgb) assert.fail("expected oklch(1 0 0) to parse");
  assert.equal(oklchRgb.r, 255);
  assert.equal(oklchRgb.g, 255);
  assert.equal(oklchRgb.b, 255);
});

test("css validator blocks obfuscated @import, image-set, and external url()", () => {
  assert.equal(decodeCssEscapes("@\\69mport 'evil.css';"), "@import 'evil.css';");

  const importRes = validateThemeCss("/* c */ @\\69mport url('https://evil.test/x.css');");
  assert.ok(importRes.issues.some((i) => i.code === "CSS_DISALLOWED_IMPORT"));
  assert.ok(importRes.issues.some((i) => i.code === "CSS_DISALLOWED_URL"));

  const escapedUrl = validateThemeCss(`.a { background: \\75rl("https://tracker.invalid/p.png"); }`);
  assert.ok(escapedUrl.issues.some((i) => i.code === "CSS_DISALLOWED_URL"));

  const imageSetRes = validateThemeCss(`.a { background: image-set(url(#a) 1x); }`);
  assert.ok(imageSetRes.issues.some((i) => i.code === "CSS_DISALLOWED_IMAGE_SET"));

  const svgDataOk = validateThemeCss(
    `[data-workspace-area="conversation"] { background-image: url("data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E"), var(--theme-background-image, none); }`,
    { expectsBackgroundImage: true }
  );
  assert.equal(svgDataOk.issues.filter((i) => i.severity === "error").length, 0);
});

test("validateThemeFile rejects same-appearance variants and unknown roles", () => {
  const res = validateThemeFile({
    version: 1,
    name: "Bad Theme",
    appearance: "dark",
    colors: {
      canvas: "#000000",
      notARole: "#ffffff"
    },
    variants: {
      dark: {
        canvas: "#111111"
      }
    }
  });

  const codes = new Set(res.issues.map((i) => i.code));
  assert.ok(codes.has("UNKNOWN_COLOR_ROLE"));
  assert.ok(codes.has("SAME_APPEARANCE_VARIANT"));
});

test("validateShadeManifest enforces id format, reserved ids, and directory match", () => {
  const reserved = validateShadeManifest({
    schemaVersion: 1,
    id: "t3-frost",
    name: "Frost",
    tagline: "Cold blue",
    author: { github: "Celestial-0" },
    tags: ["dark"],
    license: "MIT",
    createdAt: "2026-12-03"
  });
  assert.ok(reserved.issues.some((i) => i.code === "RESERVED_SHADE_ID"));

  const mismatch = validateShadeManifest(
    {
      schemaVersion: 1,
      id: "frost",
      name: "Frost",
      tagline: "Cold blue",
      author: { github: "Celestial-0" },
      tags: ["dark"],
      license: "MIT",
      createdAt: "2026-12-03"
    },
    "other-dir"
  );
  assert.ok(mismatch.issues.some((i) => i.code === "SHADE_ID_MISMATCH"));
});

const manifestFixture = {
  schemaVersion: 1, id: "frost", name: " Frost ", tagline: " Cold blue ",
  author: { github: "Celestial-0" }, tags: ["dark"], license: "MIT", createdAt: "2024-02-29"
};

test("manifest validation rejects nonportable IDs and malformed optional metadata and returns clean data", () => {
  for (const id of ["con", "nul", "aux", "prn", "com1", "lpt9", "conin", "conout"]) {
    assert.equal(validateShadeManifest({ ...manifestFixture, id }).manifest, undefined, id);
  }
  for (const update of [
    { name: "Frost\u001b[2J" }, { tagline: "Clear\u0000screen" },
    { createdAt: "2026-02-29" }, { createdAt: "2026-99-99" },
    { author: { github: "Celestial-0", url: "https://" } },
    { author: { github: "Celestial-0", name: "x".repeat(121) } },
    { artwork: { file: "background.png", license: "CC0", source: {} } },
    { artwork: { file: "background.png", license: "CC0", source: "javascript:alert(1)" } },
    { artwork: { file: "background.png", license: "CC0", source: "Original", credit: 42 } },
    { compatibility: { t3CodeVersion: {} } }, { compatibility: "latest" },
    { license: "x".repeat(401) }
  ]) assert.equal(validateShadeManifest({ ...manifestFixture, ...update }).manifest, undefined, JSON.stringify(update));
  const valid = validateShadeManifest({ ...manifestFixture, extra: "discard", author: { github: "Celestial-0", extra: "discard" } }).manifest;
  assert.equal(valid?.name, "Frost");
  assert.equal(Object.hasOwn(valid!, "extra"), false);
  assert.equal(Object.hasOwn(valid!.author, "extra"), false);
  assert.equal(validateShadeManifest(Object.create(manifestFixture)).manifest, undefined);
});

test("bundle validation rejects truncated images, oversized JSON, missing rights and linked files", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "t3-shades-bounds-"));
  const dir = path.join(root, "frost");
  try {
    await mkdir(dir);
    await writeFile(path.join(dir, "shade.json"), JSON.stringify({ ...manifestFixture, name: "Frost", artwork: { file: "background.png", source: "Original by test author", license: "CC0" } }));
    await writeFile(path.join(dir, "theme.json"), JSON.stringify({ version: 1, name: "Frost", appearance: "light", colors: { text: "black" } }));
    await writeFile(path.join(dir, "background.png"), VALID_PNG_BYTES.subarray(0, 16));
    assert.equal((await validateShadeDirectory(dir)).valid, false, "truncated image");
    await writeFile(path.join(dir, "background.png"), VALID_PNG_BYTES);
    assert.equal((await validateShadeDirectory(dir)).valid, true, "complete raster");
    await writeFile(path.join(dir, "shade.json"), JSON.stringify({ ...manifestFixture, name: "Frost" }));
    assert.equal((await validateShadeDirectory(dir)).valid, false, "rights metadata required");
    await writeFile(path.join(dir, "theme.json"), " ".repeat(512 * 1024 + 1));
    const oversized = await validateShadeDirectory(dir);
    assert.ok(oversized.issues.some((i) => /limit|large/i.test(i.message)));
    await rm(path.join(dir, "theme.json"));
    await symlink(root, path.join(dir, "theme.json"), "junction");
    assert.equal((await validateShadeDirectory(dir)).valid, false, "linked canonical file");
    await writeFile(path.join(root, "stray.json"), "{}");
    assert.equal((await validateAllShades(root)).valid, false, "top-level files must not disappear from validation");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("detectImageFormat verifies magic bytes", () => {
  assert.equal(detectImageFormat(VALID_PNG_BYTES), ".png");
  assert.equal(detectImageFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), ".jpg");
  assert.equal(detectImageFormat(Buffer.from("RIFF1234WEBP")), ".webp");
  assert.equal(detectImageFormat(Buffer.from("<svg></svg>")), null);
});
