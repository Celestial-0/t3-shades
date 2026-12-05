import { cp, mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { prepareMarketplace } from "../../../../scripts/marketplace/prepare-marketplace"

/** Each isolated route/DOM process prepares real seed bytes without changing the checkout. */
export async function createDetailFixture() {
  const temporaryRoot = path.join(tmpdir(), "opencode")
  await mkdir(temporaryRoot, { recursive: true })
  const root = await mkdtemp(path.join(temporaryRoot, "shade-detail-"))
  const checkout = fileURLToPath(new URL("../../../../", import.meta.url))
  const previousDirectory = process.cwd()
  try {
    await cp(path.join(checkout, "shades"), path.join(root, "shades"), {
      recursive: true,
    })
    await prepareMarketplace(root)
    process.chdir(path.join(root, "apps/web"))
    return {
      root,
      async dispose() {
        process.chdir(previousDirectory)
        await rm(root, { recursive: true, force: true })
      },
    }
  } catch (error) {
    await rm(root, { recursive: true, force: true })
    throw error
  }
}
