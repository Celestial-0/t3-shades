import { cliMetadata } from "./metadata.js";
import { CommandError } from "./errors.js";

/** Trusted fetch-compatible adapter; honor RequestInit, including abort and redirect policy. */
export type DownloadFetcher = (url: string, init?: RequestInit) => Promise<Response>;

export async function fetchBytes(url: string, maxBytes: number, timeoutMs = 15_000,
  fetcher: DownloadFetcher = fetch): Promise<Buffer> {
  let parsed: URL;
  try { parsed = new URL(url); } catch (cause) { throw new CommandError("SOURCE_CONFIG_INVALID", "Downloads require a valid HTTP(S) URL without credentials.", { details: { url }, cause }); }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new CommandError("SOURCE_CONFIG_INVALID", "Downloads require an HTTP(S) URL without credentials.", { details: { url } });
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15_000) throw new CommandError("SOURCE_CONFIG_INVALID", "Download timeout must be 1..15000 ms.", { details: { timeoutMs, url } });
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; controller.abort(new Error("Download timed out.")); }, timeoutMs);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    let res: Response;
    try { res = await fetcher(url, { headers: { "User-Agent": `t3-shades-cli/${cliMetadata.version}` }, signal: controller.signal, redirect: "error" }); }
    catch (cause) {
      if (cause instanceof CommandError) throw cause;
      throw new CommandError(timedOut ? "DOWNLOAD_TIMEOUT" : "DOWNLOAD_FAILED", timedOut ? `Download timed out: ${url}` : `Download failed: ${url}`, { details: { url }, cause });
    }
    if (!res.ok) throw new CommandError("DOWNLOAD_FAILED", `Failed to download ${url} (HTTP ${res.status}).`, { details: { url, status: res.status } });
    const length = res.headers.get("content-length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) throw new CommandError("DOWNLOAD_FAILED", `Download exceeds ${maxBytes} byte limit.`, { details: { url, maxBytes, contentLength: length } });
    if (!res.body) throw new CommandError("DOWNLOAD_FAILED", "Download body is empty.", { details: { url } });
    reader = res.body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      let done: boolean;
      let value: Uint8Array | undefined;
      try { const chunk = await reader.read(); done = chunk.done; value = chunk.value; } catch (cause) {
        throw new CommandError(timedOut ? "DOWNLOAD_TIMEOUT" : "DOWNLOAD_FAILED", timedOut ? `Download timed out: ${url}` : `Download failed while reading: ${url}`, { details: { url }, cause });
      }
      if (done) break;
      if (value === undefined) throw new CommandError("DOWNLOAD_FAILED", `Download body ended unexpectedly: ${url}`, { details: { url } });
      total += value.byteLength;
      if (total > maxBytes) throw new CommandError("DOWNLOAD_FAILED", `Download exceeds ${maxBytes} byte limit.`, { details: { url, maxBytes, actualBytes: total } });
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  } catch (cause) {
    if (cause instanceof CommandError) throw cause;
    throw new CommandError(timedOut ? "DOWNLOAD_TIMEOUT" : "DOWNLOAD_FAILED", timedOut ? `Download timed out: ${url}` : `Download failed: ${url}`, { details: { url }, cause });
  } finally {
    controller.abort();
    await reader?.cancel().catch(() => {});
    clearTimeout(timeout);
  }
}
