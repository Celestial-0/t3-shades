/** Raw image/download URLs need the build-time prefix; Next Link adds it itself. */
export function assetPath(
  relative: string,
  basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? ""
): string {
  if (
    !/^\/marketplace\/(?:[a-z0-9-]+\/[a-zA-Z0-9_-]+\.(?:json|jpg|png|webp|zip|txt)|catalog\.json)$/.test(
      relative
    ) ||
    relative.includes("..")
  ) {
    throw new Error("Only prepared marketplace assets may be linked")
  }
  if (basePath && !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(basePath))
    throw new Error("Invalid base path")
  return `${basePath}${relative}`
}
