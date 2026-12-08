import path from "node:path";
import {
  ALLOWED_BACKGROUND_EXTENSIONS,
  MAX_BACKGROUND_BYTES,
  readBoundedFile,
  regularFileInfo,
  validateBackgroundImage
} from "@t3-shades/core";
import { CommandError } from "./errors.js";

interface PersonalSidecar {
  bytes: Buffer;
  extension: ".jpg" | ".png" | ".webp";
}

/** Read same-ID artwork from a caller-selected directory for an already validated ID. */
export async function readPersonalSidecar(sourceDir: string, id: string, context: "installing" | "packing"): Promise<PersonalSidecar | null> {
  let sidecar: PersonalSidecar | null = null;
  for (const ext of ALLOWED_BACKGROUND_EXTENSIONS) {
    const candidate = path.join(sourceDir, `${id}${ext}`);
    if (await regularFileInfo(candidate)) {
      if (sidecar) throw new CommandError("SOURCE_INVALID", `Multiple source sidecars; keep exactly one background image before ${context}.`, { details: { path: sourceDir, id } });
      const bytes = await readBoundedFile(candidate, MAX_BACKGROUND_BYTES, sourceDir);
      try { await validateBackgroundImage(bytes, candidate); }
      catch (cause) { throw new CommandError("VALIDATION_FAILED", (cause as Error).message, { details: { id, path: candidate }, cause }); }
      sidecar = { bytes, extension: ext === ".jpeg" ? ".jpg" : ext };
    }
  }
  return sidecar;
}
