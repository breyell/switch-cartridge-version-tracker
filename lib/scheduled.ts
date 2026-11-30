import type { Db } from "@/lib/db/types";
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
}

/** The daily job: sync the sheet, then — only if the sync succeeded — send digests. */
export async function runScheduled(
  deps: ScheduledDeps,
): Promise<{ sync: SyncResult; digests: { sent: number; failed: number } | null }> {
  const now = deps.now ?? Date.now();
  const sync = await runSync(deps.db, { fetcher: deps.fetcher, now });
  console.log(JSON.stringify({ event: "sync", ...sync, eventCount: sync.eventIds.length, eventIds: undefined }));
  if (sync.status !== "ok" || deps.emailEnabled === false) return { sync, digests: null };
  const digests = await sendDigests(deps.db, deps.channel, { appUrl: deps.appUrl, unsubscribeSecret: deps.unsubscribeSecret, now });
  console.log(JSON.stringify({ event: "digests", ...digests }));
  return { sync, digests };
}
