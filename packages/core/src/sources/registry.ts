import path from "node:path";
import { createHash } from "node:crypto";
import { DEFAULT_GITHUB_REPOSITORY } from "../constants.js";
import { resolveSwatches } from "../registry/palette.js";
import { parseRegistryIndex } from "../registry/registry-schema.js";
import { captureShadeSources, type ShadeSourceBundle } from "./bundles.js";
import type { AllShadesValidationResult, RegistryEntry, RegistryIndex } from "../types.js";

export interface RegistrySourceBundle extends ShadeSourceBundle { entry: RegistryEntry }

/** Internal awaited consumption; public builders never expose originals or callbacks. */
export async function captureRegistrySources(
  repoRoot: string,
  options?: { repository?: string; shadesDir?: string; sourceRevision?: string },
  consume?: (bundle: RegistrySourceBundle) => Promise<void>
): Promise<{ index: RegistryIndex; validation: AllShadesValidationResult; checkpoint: () => Promise<void> }> {
  const shades: RegistryEntry[] = [];
  const { validation, checkpoint } = await captureShadeSources(options?.shadesDir ?? path.join(repoRoot, "shades"), {
    containedRoot: repoRoot,
    consume: async (bundle) => {
      const { validation: result, originals } = bundle;
      const { manifest, theme } = result;
      const entry: RegistryEntry = {
        id: manifest.id, name: manifest.name, tagline: manifest.tagline,
        ...(manifest.description ? { description: manifest.description } : {}),
        author: manifest.author, tags: manifest.tags, license: manifest.license,
        ...(manifest.artwork ? { artwork: manifest.artwork } : {}),
        ...(manifest.compatibility ? { compatibility: manifest.compatibility } : {}),
        createdAt: manifest.createdAt, appearance: theme.appearance,
        supportsLightVariant: Boolean(theme.variants?.light) || theme.appearance === "light",
        supportsDarkVariant: Boolean(theme.variants?.dark) || theme.appearance === "dark",
        hasCss: Boolean(theme.css && theme.css.length > 0), cssLength: theme.css?.length ?? 0,
        isAnimated: result.isAnimated, hasBackground: result.backgroundFile !== null,
        backgroundFile: result.backgroundFile, backgroundSizeBytes: result.backgroundSizeBytes,
        colorRoleCount: Object.keys(theme.colors).length, swatches: resolveSwatches(theme),
        files: { shade: `shades/${result.id}/shade.json`, theme: `shades/${result.id}/theme.json`, background: result.backgroundFile ? `shades/${result.id}/${result.backgroundFile}` : null },
        sha256: {
          theme: createHash("sha256").update(originals.theme).digest("hex"),
          background: originals.background ? createHash("sha256").update(originals.background).digest("hex") : null
        }
      };
      // Registry output must not share nested metadata with the consumer's facts.
      shades.push(structuredClone(entry));
      if (consume) await consume({ ...bundle, entry: structuredClone(entry) });
    }
  });
  if (!validation.valid) {
    const failing = validation.results.filter((result) => !result.valid).map((result) =>
      `${result.id}:\n${result.issues.filter((issue) => issue.severity === "error").map((issue) => `  - [${issue.code}] ${issue.message}`).join("\n")}`
    ).join("\n");
    throw new SourceValidationError(validation, `Registry validation failed:\n${failing}`);
  }
  shades.sort((a, b) => a.id.localeCompare(b.id));
  const index = parseRegistryIndex({ schemaVersion: 1, repository: options?.repository ?? DEFAULT_GITHUB_REPOSITORY,
    ...(options?.sourceRevision !== undefined ? { sourceRevision: options.sourceRevision } : {}), shadeCount: shades.length, shades });
  return { index, validation, checkpoint };
}

export class SourceValidationError extends Error {
  constructor(readonly validation: AllShadesValidationResult, message: string) {
    super(message);
    this.name = "SourceValidationError";
  }
}
