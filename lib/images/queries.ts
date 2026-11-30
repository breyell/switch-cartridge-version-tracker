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

/**
 * The /img/{key} response. Only keys recorded as found are served, so the bucket can't be read by
 * guessing paths, and a blocked image disappears even if its object lingers.
 */
export async function serveImage(db: Db, bucket: R2Bucket, key: string): Promise<Response> {
  const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "public, max-age=300" } });
  if (!key) return notFound();
  const recorded = await db.$client
    .prepare("SELECT 1 FROM version_image WHERE r2_key = ?1 AND status = 'found' LIMIT 1")
    .bind(key)
    .first();
  if (!recorded) return notFound();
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
