import { execFile } from "node:child_process";
import { lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Run the current executable contract against built output; compilation belongs to the caller. */
export async function verifyCliCommands(root: string) {
  const executable = path.join(root, "packages", "cli", "dist", "bin.js");
  const entry = await lstat(executable).catch((cause) => {
    throw new Error(`Built CLI is missing: ${executable}. Run the workspace build first.`, { cause });
  });
  if (!entry.isFile()) throw new Error(`Built CLI must be a regular file: ${executable}`);
  await new Promise<void>((resolve, reject) => {
    execFile(process.execPath, ["test", "./packages/cli/test/commands"], {
      cwd: root,
      env: { ...process.env, T3_SHADES_TEST_BIN: executable },
      encoding: "utf8",
      timeout: 120_000,
      maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (stdout) process.stdout.write(stdout);
      if (stderr) process.stderr.write(stderr);
      if (error) reject(new Error(`Built CLI command verification failed for ${executable}: ${error.message}`, { cause: error }));
      else resolve();
    });
  });
  return { executable, verified: true };
}

if (import.meta.main) {
  try {
    const root = fileURLToPath(new URL("../../", import.meta.url));
    console.log(JSON.stringify(await verifyCliCommands(root), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
