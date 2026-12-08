import { ArtifactCleanupError, FileError } from "@t3-shades/core";

export type CommandErrorCode =
  | "USAGE" | "INPUT_MISSING" | "SHADE_NOT_FOUND" | "INVALID_JSON"
  | "VALIDATION_FAILED" | "SOURCE_INVALID" | "SOURCE_CONFIG_INVALID"
  | "LOCAL_CONFLICT" | "INTEGRITY_MISMATCH" | "DOWNLOAD_FAILED" | "DOWNLOAD_TIMEOUT"
  | "RECOVERY_REQUIRED" | "TRANSACTION_FAILED" | "CLEANUP_FAILED"
  | "FILE_UNSAFE" | "FILE_TOO_LARGE" | "FILE_CHANGED" | "IO_ERROR" | "INTERNAL_ERROR";

export type CommandEffect = "none" | "rolled-back" | "published" | "recovery-required" | "unknown";

/** Origin facts for callers as well as the executable. Causes are never serialized. */
export class CommandError extends Error {
  readonly details: Record<string, unknown> & { effect: CommandEffect };
  readonly hint?: string;

  constructor(readonly code: CommandErrorCode, message: string, options: {
    effect?: CommandEffect;
    details?: Record<string, unknown>;
    hint?: string;
    cause?: unknown;
  } = {}) {
    super(message, { cause: options.cause });
    this.name = "CommandError";
    this.details = { ...options.details, effect: options.effect ?? "none" };
    this.hint = options.hint;
  }
}

/** Keep library callers' SyntaxError contract while adding executable facts. */
class InvalidJsonError extends SyntaxError {
  readonly code = "INVALID_JSON" as const;
  readonly details: Record<string, unknown> & { effect: CommandEffect };
  readonly hint = "Correct the JSON source and retry.";

  constructor(message: string, source: { path: string } | { url: string }, cause: unknown) {
    super(message, { cause });
    this.name = "SyntaxError";
    this.details = { effect: "none", ...source };
  }
}

export function parseJson(text: string, source: { path: string } | { url: string }): unknown {
  try { return JSON.parse(text) as unknown; } catch (cause) {
    throw new InvalidJsonError(`Invalid JSON in ${"path" in source ? source.path : source.url}: ${cause instanceof Error ? cause.message : String(cause)}`, source, cause);
  }
}

export function errorDocument(error: unknown): { schemaVersion: 1; error: Pick<CommandError, "code" | "message" | "hint" | "details"> } {
  if (error instanceof ArtifactCleanupError) {
    const primary = error.primary ? errorDocument(error.primary.error).error : undefined;
    return errorDocument(new CommandError(primary?.code ?? "CLEANUP_FAILED", error.message, {
      effect: error.published ? "published" : "none",
      details: { ...primary?.details, path: primary?.details.path ?? error.path,
        stagingPath: error.stagingPath, stagingCleanupError: String(error.cleanupError) },
      hint: primary?.hint ?? "Preserve the reported output and inspect the staging directory before removing it manually.", cause: error
    }));
  }
  const fileCodes = { missing: "INPUT_MISSING", unsafe: "FILE_UNSAFE", "too-large": "FILE_TOO_LARGE", changed: "FILE_CHANGED" } as const;
  const diagnostic = error instanceof CommandError ? error
    : error instanceof InvalidJsonError ? new CommandError(error.code, error.message, { details: error.details, hint: error.hint, cause: error })
    : error instanceof FileError ? new CommandError(fileCodes[error.reason], error.message, { details: { path: error.path }, cause: error })
    : new CommandError("INTERNAL_ERROR", error instanceof Error ? error.message : String(error), { effect: "unknown", cause: error });
  return {
    schemaVersion: 1,
    error: {
      code: diagnostic.code,
      message: diagnostic.message,
      ...(diagnostic.hint ? { hint: diagnostic.hint } : {}),
      details: diagnostic.details
    }
  };
}
