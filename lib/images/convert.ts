import { eq, sql } from "drizzle-orm";
import { versionImage } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import type { ImageKind } from "./candidates";
import type { Shrinker } from "./shrink";

export type ConvertResult = { converted: number; failed: number; lost: number; remaining: number };

/**
 * One-off: shrink GameTDB images stored before WebP (`.jpg`/`.png` keys) to their `.webp` key, point
 * every row at it, and delete the original. Run in batches until `remaining` is 0. An original that
 * is gone from R2 is "lost": its rows are queued for the image job to fetch again.
 */
export async function convertStoredImages(db: Db, bucket: R2Bucket, shrink: Shrinker, opts: { limit?: number; now: number }): Promise<ConvertResult> {
  const legacy = sql`${versionImage.status} = 'found' AND ${versionImage.r2Key} LIKE 'gametdb/%' AND ${versionImage.r2Key} NOT LIKE '%.webp'`;
  const keys = await db
    .selectDistinct({ key: versionImage.r2Key, kind: versionImage.kind })
    .from(versionImage)
    .where(legacy)
    .orderBy(versionImage.r2Key)
    .limit(opts.limit ?? 100);
  const result: ConvertResult = { converted: 0, failed: 0, lost: 0, remaining: 0 };

  for (const { key, kind } of keys as { key: string; kind: ImageKind }[]) {
    try {
      const object = await bucket.get(key);
      if (!object) {
        await db
          .update(versionImage)
          .set({ status: "error", source: null, region: null, rank: null, r2Key: null, nextCheckAt: opts.now })
          .where(eq(versionImage.r2Key, key));
        result.lost++;
        continue;
      }
      const original = { body: await object.arrayBuffer(), contentType: object.httpMetadata?.contentType ?? "" };
      const stored = await shrink(original, kind);
      const webpKey = key.replace(/\.(?:jpg|png)$/, ".webp");
      await bucket.put(webpKey, stored.body, { httpMetadata: { contentType: stored.contentType } });
      await db.update(versionImage).set({ r2Key: webpKey }).where(eq(versionImage.r2Key, key));
      await bucket.delete(key);
      result.converted++;
    } catch (e) {
      console.error(JSON.stringify({ event: "image_convert_error", key, message: String(e) }));
      result.failed++;
    }
  }

  const [{ n }] = await db.select({ n: sql<number>`COUNT(DISTINCT ${versionImage.r2Key})` }).from(versionImage).where(legacy);
  result.remaining = n;
  return result;
}
