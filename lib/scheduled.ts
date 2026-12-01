import type { Db } from "@/lib/db/types";
import { type BoxFinder, type ImageBatchResult, runImageBatch } from "@/lib/images/run";
import type { Shrinker } from "@/lib/images/shrink";
import type { NotificationChannel } from "@/lib/notify/channel";
import { sendDigests } from "@/lib/notify/run";
import { type SyncResult, runSync } from "@/lib/sync/run";

export interface ScheduledDeps {
  db: Db;
  channel: NotificationChannel;
  fetcher?: typeof fetch;
  appUrl: string;
  unsubscribeSecret: string;
  now?: number;
  /** False until a sending domain is onboarded; the sync still runs, digests wait. */
  emailEnabled?: boolean;
  /** Box and cartridge images; skipped when absent. */
  images?: { bucket: R2Bucket; shrink: Shrinker; switch2Box?: BoxFinder; fetcher?: typeof fetch; limit?: number };
}

export type ScheduledResult = {
  sync: SyncResult;
  digests: { sent: number; failed: number } | null;
  images: ImageBatchResult | { error: string } | null;
};

/**
 * The daily job: sync the sheet, then — only if the sync succeeded — send digests, then fetch a
 * batch of images. An image failure never affects the sync or the digests.
 */
export async function runScheduled(deps: ScheduledDeps): Promise<ScheduledResult> {
  const now = deps.now ?? Date.now();
  const sync = await runSync(deps.db, { fetcher: deps.fetcher, now });
  console.log(JSON.stringify({ event: "sync", ...sync, eventCount: sync.eventIds.length, eventIds: undefined }));
  let digests: ScheduledResult["digests"] = null;
  if (sync.status === "ok" && deps.emailEnabled !== false) {
    digests = await sendDigests(deps.db, deps.channel, { appUrl: deps.appUrl, unsubscribeSecret: deps.unsubscribeSecret, now });
    console.log(JSON.stringify({ event: "digests", ...digests }));
  }
  return { sync, digests, images: await runImages(deps, now) };
}

async function runImages(deps: ScheduledDeps, now: number): Promise<ScheduledResult["images"]> {
  if (!deps.images) return null;
  const { bucket, shrink, switch2Box, fetcher, limit } = deps.images;
  try {
    const images = await runImageBatch(deps.db, bucket, { fetcher: fetcher ?? deps.fetcher, now, limit, switch2Box, shrink });
    console.log(JSON.stringify({ event: "images", ...images }));
    return images;
  } catch (e) {
    console.error(JSON.stringify({ event: "images_error", message: String(e) }));
    return { error: String(e) };
  }
}
