import { captureShadeDirectory, captureShadeSources } from "../sources/bundles.js";
import type { AllShadesValidationResult, ShadeValidationResult } from "../types.js";

export { isPlainObject, isHttpUrl, isReservedShadeId, detectImageFormat, validateThemeFile, validateShadeManifest } from "./content.js";

export async function validateShadeDirectory(shadeDir: string): Promise<ShadeValidationResult> {
  return captureShadeDirectory(shadeDir);
}

export async function validateAllShades(shadesRoot: string): Promise<AllShadesValidationResult> {
  return (await captureShadeSources(shadesRoot)).validation;
}
