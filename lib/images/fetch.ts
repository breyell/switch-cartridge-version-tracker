export type FetchedImage = { body: ArrayBuffer; contentType: string };

const MB = 1024 * 1024;

/**
 * Download one image. "absent" means the source answered and has no usable image there (404/410,
 * not an image, too big); "error" means we couldn't tell (network failure, timeout, any other status),
 * so the caller should try again on a later run instead of recording it as missing.
 */
export async function fetchImage(
  fetcher: typeof fetch,
  url: string,
  opts: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<FetchedImage | "absent" | "error"> {
  const maxBytes = opts.maxBytes ?? 2 * MB;
  let res: Response;
  try {
    res = await fetcher(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000), headers: { "user-agent": "cart-revisions-image-cache" } });
  } catch (e) {
    return logged(url, String(e));
  }
  // Only 404/410 say "no image here"; a 403 or 429 is a refusal, so we ask again later.
  if (res.status === 404 || res.status === 410) return discard(res, "absent");
  if (res.status !== 200) {
    await discard(res, null);
    return logged(url, `HTTP ${res.status}`);
  }
  const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  // Raster formats only: an SVG served from our own origin could run script.
  const magic = MAGIC.get(contentType);
  if (!magic) return discard(res, "absent");
  if (Number(res.headers.get("content-length") ?? 0) > maxBytes) return discard(res, "absent");
  const body = await readCapped(res, maxBytes);
  if (body === "error") return logged(url, "body read failed");
  if (body === "absent") return body;
  if (body.byteLength === 0 || !magic(new Uint8Array(body, 0, Math.min(body.byteLength, 12)))) return "absent";
  return { body, contentType };
}

const starts = (bytes: number[]) => (b: Uint8Array) => bytes.every((x, i) => b[i] === x);

/** Accepted content types, each with a check of the file's leading bytes. */
const MAGIC = new Map<string, (head: Uint8Array) => boolean>([
  ["image/jpeg", starts([0xff, 0xd8, 0xff])],
  ["image/png", starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ["image/gif", starts([0x47, 0x49, 0x46, 0x38])],
  ["image/webp", (b) => starts([0x52, 0x49, 0x46, 0x46])(b) && starts([0x57, 0x45, 0x42, 0x50])(b.subarray(8))],
]);

/** Read the body, giving up as soon as it passes `maxBytes` instead of buffering all of it. */
async function readCapped(res: Response, maxBytes: number): Promise<ArrayBuffer | "absent" | "error"> {
  if (!res.body) return new ArrayBuffer(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return "absent";
      }
      chunks.push(value);
    }
  } catch {
    return "error";
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out.buffer;
}

/** Record why a download couldn't be judged, so throttling or outages show up in Workers logs. */
function logged(url: string, reason: string): "error" {
  console.warn(JSON.stringify({ event: "image_fetch_error", url, reason }));
  return "error";
}

async function discard<T>(res: Response, result: T): Promise<T> {
  await res.body?.cancel().catch(() => {});
  return result;
}
