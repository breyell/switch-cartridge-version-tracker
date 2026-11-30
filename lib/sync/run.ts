import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/types";
import * as schema from "@/lib/db/schema";
import { buildSnapshot } from "@/lib/sheet/parse";
import { fetchAllTabs } from "@/lib/sheet/sources";
import { diffSnapshot } from "./diff";
import { loadSyncState, writeSnapshot } from "./persist";
import { checkSanity } from "./sanity";

export interface SyncResult {
  status: "ok" | "aborted" | "failed";
  syncRunId: number;
  eventIds: number[];
  reason?: string;
}

/** Fetch → parse → sanity-check → diff → persist. Never throws; the result says what happened. */
export async function runSync(
  db: Db,
  opts: { fetcher?: typeof fetch; now?: number } = {},
): Promise<SyncResult> {
  const now = opts.now ?? Date.now();
  const [run] = await db.insert(schema.syncRun).values({ startedAt: now, status: "running" }).returning({ id: schema.syncRun.id });
  const finish = async (status: "aborted" | "failed", reason: string): Promise<SyncResult> => {
    await db.update(schema.syncRun).set({ status, finishedAt: now, error: reason }).where(eq(schema.syncRun.id, run.id));
    return { status, syncRunId: run.id, eventIds: [], reason };
  };

  try {
    const snapshot = buildSnapshot(await fetchAllTabs(opts.fetcher));
    const state = await loadSyncState(db);
    const sanity = checkSanity(snapshot, state.prevCounts);
    if (!sanity.ok) return await finish("aborted", sanity.reason);

    const currentGames = new Set(snapshot.current.map((r) => `${r.platform}|${r.nameKey}`));
    const orphans = new Set(snapshot.past.filter((r) => !currentGames.has(`${r.platform}|${r.nameKey}`)).map((r) => r.displayName));
    if (orphans.size) snapshot.warnings.push(`${orphans.size} past-revision games not found on current tabs: ${[...orphans].slice(0, 20).join(", ")}`);

    const { events, highWater } = diffSnapshot(state.highWater, snapshot.current);
    const eventIds = await writeSnapshot(db, snapshot, events, highWater, run.id, now);
    return { status: "ok", syncRunId: run.id, eventIds };
  } catch (e) {
    return await finish("failed", e instanceof Error ? e.message : String(e));
  }
}
