import { MAX_CSS_LENGTH } from "../constants.js";
import type { ValidationIssue } from "../types.js";

/**
 * Strips CSS comments outside of string literals so obfuscated tokens like
 * `/*x* /@import` are caught cleanly without breaking `data:image/svg+xml` URLs.
 */
export function stripCssComments(css: string): string {
  let out = "";
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    const next = css[i + 1];

    if (quote) {
      out += ch;
      if (ch === "\\" && next !== undefined) {
        out += next;
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
      continue;
    }

    if (ch === "/" && next === "*") {
      const end = css.indexOf("*/", i + 2);
      if (end === -1) break;
      out += " ";
      i = end + 1;
      continue;
    }

    out += ch;
  }

  return out;
}

/**
 * Decodes CSS backslash escape sequences (`\XX ` hex and `\c` character escapes)
 * so bypass attempts like `\75rl(https://...)` or `@\69mport` are normalized.
 */
export function decodeCssEscapes(css: string): string {
  return css.replace(/\\([0-9a-fA-F]{1,6})\s?|\\([^\r\n\f0-9a-fA-F])/g, (_m, hex: string, ch: string) => {
    if (hex) {
      const code = parseInt(hex, 16);
      if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        return "\ufffd";
      }
      return String.fromCodePoint(code);
    }
    return ch;
  });
}

/**
 * Extracts `url(...)` arguments while respecting single/double quotes so embedded
 * SVG `data:` URIs containing parentheses aren't split prematurely.
 */
export function extractUrlCalls(css: string): string[] {
  const results: string[] = [];
  const lower = css.toLowerCase();
  let index = 0;

  while (index < lower.length) {
    const matchPos = lower.indexOf("url(", index);
    if (matchPos === -1) break;

    const prevChar = matchPos > 0 ? lower[matchPos - 1] : "";
    if (/[a-z0-9_-]/i.test(prevChar)) {
      index = matchPos + 4;
      continue;
    }

    let cursor = matchPos + 4;
    while (cursor < css.length && /\s/.test(css[cursor])) cursor++;

    let quote: "'" | '"' | null = null;
    if (css[cursor] === "'" || css[cursor] === '"') {
      quote = css[cursor] as "'" | '"';
      cursor++;
    }

    let value = "";
    let closed = false;
    while (cursor < css.length) {
      const ch = css[cursor];
      if (quote) {
        if (ch === "\\" && cursor + 1 < css.length) {
          value += ch + css[cursor + 1];
          cursor += 2;
          continue;
        }
        if (ch === quote) {
          cursor++;
          while (cursor < css.length && /\s/.test(css[cursor])) cursor++;
          if (css[cursor] === ")") closed = true;
          break;
        }
        value += ch;
        cursor++;
      } else {
        if (ch === ")") {
          closed = true;
          break;
        }
        value += ch;
        cursor++;
      }
    }

    results.push(value.trim());
    index = closed ? cursor + 1 : matchPos + 4;
  }

  return results;
}

export interface CssValidationResult {
  issues: ValidationIssue[];
  isAnimated: boolean;
}

export function validateThemeCss(
  css: string,
  options?: { expectsBackgroundImage?: boolean }
): CssValidationResult {
  const issues: ValidationIssue[] = [];

  if (css.length > MAX_CSS_LENGTH) {
    issues.push({
      severity: "error",
      code: "CSS_TOO_LONG",
      path: "theme.json#/css",
      message: `css exceeds T3 Code's ${MAX_CSS_LENGTH.toLocaleString()} character limit (${css.length.toLocaleString()} chars).`
    });
  }

  const stripped = stripCssComments(css);
  const normalized = decodeCssEscapes(stripped);

  if (/@import\b/i.test(normalized)) {
    issues.push({
      severity: "error",
      code: "CSS_DISALLOWED_IMPORT",
      path: "theme.json#/css",
      message: "CSS @import is blocked by T3 Code."
    });
  }

  if (/(?:-webkit-)?image-set\s*\(/i.test(normalized)) {
    issues.push({
      severity: "error",
      code: "CSS_DISALLOWED_IMAGE_SET",
      path: "theme.json#/css",
      message: "CSS image-set() is blocked by T3 Code."
    });
  }

  if (/expression\s*\(|behavior\s*:/i.test(normalized)) {
    issues.push({
      severity: "error",
      code: "CSS_UNSAFE_DIRECTIVE",
      path: "theme.json#/css",
      message: "Legacy CSS script directives (expression/behavior) are not allowed."
    });
  }

  const urlCalls = extractUrlCalls(normalized);
  for (const target of urlCalls) {
    const trimmedTarget = target.trim();
    const lowerTarget = trimmedTarget.toLowerCase();

    if (lowerTarget.startsWith("#")) {
      continue;
    }

    if (lowerTarget.startsWith("data:")) {
      if (!lowerTarget.startsWith("data:image/")) {
        issues.push({
          severity: "error",
          code: "CSS_UNSAFE_DATA_URL",
          path: "theme.json#/css",
          message: `url(data:...) is restricted to image MIME types (found "${trimmedTarget.slice(0, 40)}").`
        });
      }
      continue;
    }

    issues.push({
      severity: "error",
      code: "CSS_DISALLOWED_URL",
      path: "theme.json#/css",
      message: `External or file url("${trimmedTarget.slice(0, 80)}") is blocked by T3 Code; only data:image/... and #id are allowed.`
    });
  }

  const isAnimated = /@keyframes\b|animation(?:-name)?\s*:/i.test(normalized);
  if (isAnimated && !/prefers-reduced-motion/i.test(normalized)) {
    issues.push({
      severity: "warning",
      code: "CSS_MISSING_REDUCED_MOTION",
      path: "theme.json#/css",
      message: "Animated CSS should include a `@media (prefers-reduced-motion: reduce)` rule."
    });
  }

  if (options?.expectsBackgroundImage && !normalized.includes("--theme-background-image")) {
    issues.push({
      severity: "warning",
      code: "CSS_UNUSED_BACKGROUND_VAR",
      path: "theme.json#/css",
      message: "Shade includes a sidecar background image, but `css` does not reference `var(--theme-background-image)`."
    });
  }

  return { issues, isAnimated };
}
