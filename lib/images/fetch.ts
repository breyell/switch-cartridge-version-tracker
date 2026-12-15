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

/** Width and height read from a JPEG, PNG or GIF header; null when the format or header isn't understood. */
export function imageSize(image: FetchedImage): { width: number; height: number } | null {
  const b = new Uint8Array(image.body);
  if (image.contentType === "image/png" && b.length >= 24) {
    const v = new DataView(image.body);
    return { width: v.getUint32(16), height: v.getUint32(20) };
  }
  if (image.contentType === "image/gif" && b.length >= 10) return { width: b[6] | (b[7] << 8), height: b[8] | (b[9] << 8) };
  if (image.contentType === "image/jpeg") {
    // Walk the segments to the first start-of-frame marker (C0–CF, except C4, C8 and CC).
    let i = 2;
    while (i + 9 < b.length && b[i] === 0xff) {
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: (b[i + 7] << 8) | b[i + 8], height: (b[i + 5] << 8) | b[i + 6] };
      }
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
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
