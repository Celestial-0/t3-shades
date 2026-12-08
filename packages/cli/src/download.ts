/** Trusted fetch-compatible adapter; honor RequestInit, including abort and redirect policy. */
export type DownloadFetcher = (url: string, init?: RequestInit) => Promise<Response>;

export async function fetchBytes(url: string, maxBytes: number, timeoutMs = 15_000,
  fetcher: DownloadFetcher = fetch): Promise<Buffer> {
  const parsed = new URL(url);
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error("Downloads require an HTTP(S) URL without credentials.");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15_000) throw new Error("Download timeout must be 1..15000 ms.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error("Download timed out.")), timeoutMs);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const res = await fetcher(url, { headers: { "User-Agent": "t3-shades-cli/0.0.4" }, signal: controller.signal, redirect: "error" });
    if (!res.ok) throw new Error(`Failed to download ${url} (HTTP ${res.status}).`);
    const length = res.headers.get("content-length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) throw new Error(`Download exceeds ${maxBytes} byte limit.`);
    if (!res.body) throw new Error("Download body is empty.");
    reader = res.body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw new Error(`Download exceeds ${maxBytes} byte limit.`);
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  } finally {
    controller.abort();
    await reader?.cancel().catch(() => {});
    clearTimeout(timeout);
  }
}
