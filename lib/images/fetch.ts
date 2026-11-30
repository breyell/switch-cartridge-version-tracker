export type FetchedImage = { body: ArrayBuffer; contentType: string };

const MB = 1024 * 1024;

/**
 * Download one image. "absent" means the source answered and has no usable image there (404,
 * not an image, too big); "error" means we couldn't tell (network failure, timeout, 5xx, 429),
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
    res = await fetcher(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000), headers: { "user-agent": "cart-revisions-image-cache" } });
  } catch {
    return "error";
  }
  if (res.status >= 500 || res.status === 429) return discard(res, "error");
  if (res.status !== 200) return discard(res, "absent");
  const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("image/")) return discard(res, "absent");
  if (Number(res.headers.get("content-length") ?? 0) > maxBytes) return discard(res, "absent");
  let body: ArrayBuffer;
  try {
    body = await res.arrayBuffer();
  } catch {
    return "error";
  }
  if (body.byteLength === 0 || body.byteLength > maxBytes) return "absent";
  return { body, contentType };
}

async function discard<T>(res: Response, result: T): Promise<T> {
  await res.body?.cancel().catch(() => {});
  return result;
}
