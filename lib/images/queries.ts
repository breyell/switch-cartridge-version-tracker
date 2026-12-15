import type { Db } from "@/lib/db/types";
import type { ImageKind } from "./candidates";

export type VersionImages = Record<ImageKind, string | null>;

/** R2 keys of each version's found images; versions without one get nulls. One query, any number of ids. */
export async function imageKeysFor(db: Db, gameIds: number[]): Promise<Map<number, VersionImages>> {
  const map = new Map<number, VersionImages>(gameIds.map((id) => [id, { box: null, cart: null }]));
  if (gameIds.length === 0) return map;
  const { results } = await db.$client
    .prepare(
      "SELECT game_id AS gameId, kind, r2_key AS r2Key FROM version_image WHERE status = 'found' AND game_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(JSON.stringify(gameIds))
    .all<{ gameId: number; kind: ImageKind; r2Key: string }>();
  for (const r of results) map.get(r.gameId)![r.kind] = r.r2Key;
  return map;
}

const IMMUTABLE = "public, max-age=31536000, immutable";

/** The only keys the image job writes (candidates.ts, nintendo.ts, launchbox.ts, IGDB's `igdb/box/{id}`); anything else is a 404. */
const IMAGE_KEY =
  /^(?:gametdb\/(?:box|cart)\/[A-Z]{2}\/[A-Z0-9]{5}|nintendo\/box\/US\/[0-9]{1,12}|launchbox\/(?:box|cart)\/[A-Z]{2}\/[a-z0-9_-]{1,60}|igdb\/box\/[a-z0-9]{1,40})\.(?:webp|jpg|png)$/;

/**
 * The /img/{key} response, read straight from R2 with no database lookup (it cost every image
 * ~40ms). Only image-job keys are served, and the bucket holds nothing else: blocking an image
 * deletes its object once no version uses it.
 */
export async function serveImage(bucket: R2Bucket, key: string): Promise<Response> {
  const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "public, max-age=300" } });
  if (!IMAGE_KEY.test(key)) return notFound();
  const object = await bucket.get(key);
  if (!object) return notFound();
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "cache-control": IMMUTABLE,
      etag: object.httpEtag,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
