import { and, eq } from "drizzle-orm";
import { game, versionImage } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import type { Platform } from "@/lib/sheet/types";
import { candidatesFor, type ImageCandidate, type ImageKind } from "./candidates";
import { fetchImage } from "./fetch";

/** Finds Switch 2 box art candidates (IGDB); "error" means try again next run. */
export type BoxFinder = (version: { id: number; platform: Platform; displayName: string }) => Promise<ImageCandidate[] | "error">;

export type ImageBatchResult = {
  versions: number;
  found: number;
  missing: number;
  errors: number;
  /** Non-US images re-checked with nothing better available. */
  kept: number;
  /** Kinds left for the next run because the fetch budget ran out. */
  deferred: number;
};

export type ImageBatchOptions = {
  fetcher?: typeof fetch;
  now: number;
  /** Versions per run. */
  limit?: number;
  /** Downloads in flight at once. */
  concurrency?: number;
  /** Outbound requests per run, so a run stays well inside the Workers subrequest limit. */
  maxFetches?: number;
  switch2Box?: BoxFinder;
};

const RECHECK_MS = 30 * 86_400_000;

type Existing = { status: "found" | "missing" | "blocked"; region: string | null; rank: number | null; r2Key: string | null; checkedAt: number } | null;
type PendingVersion = { id: number; platform: Platform; displayName: string; box: Existing; cart: Existing };
type Outcome = "found" | "missing" | "kept" | "error" | "deferred" | "skip";

/** Whether a kind needs work: never checked, or missing/non-US and checked over 30 days ago. Blocked and US images never. */
function due(e: Existing, cutoff: number): boolean {
  if (!e) return true;
  if (e.checkedAt >= cutoff) return false;
  return e.status === "missing" || (e.status === "found" && e.region !== "US");
}

/**
 * One batch of the image job: for up to `limit` present versions that need it, find the best box
 * art and cartridge image, copy it into R2 and record it in `version_image`. Network failures
 * write nothing, so they are retried next run.
 */
export async function runImageBatch(db: Db, bucket: R2Bucket, opts: ImageBatchOptions): Promise<ImageBatchResult> {
  const cutoff = opts.now - RECHECK_MS;
  const pending = await pendingVersions(db, cutoff, opts.limit ?? 150);
  const result: ImageBatchResult = { versions: pending.length, found: 0, missing: 0, errors: 0, kept: 0, deferred: 0 };
  if (pending.length === 0) return result;

  const rows = await currentRows(db, pending.map((v) => v.id));
  const ctx = { db, bucket, fetcher: opts.fetcher ?? fetch, now: opts.now, switch2Box: opts.switch2Box, budget: { left: opts.maxFetches ?? 1000 } };
  const tasks = pending.flatMap((v) =>
    (["box", "cart"] as const).filter((kind) => due(v[kind], cutoff)).map((kind) => ({ v, kind })),
  );

  await pool(tasks, opts.concurrency ?? 4, async ({ v, kind }) => {
    let outcome: Outcome;
    try {
      outcome = await processKind(ctx, { ...v, rows: rows.get(v.id) ?? [] }, kind, v[kind]);
    } catch (e) {
      console.error(JSON.stringify({ event: "image_error", gameId: v.id, kind, message: String(e) }));
      outcome = "error";
    }
    if (outcome === "found") result.found++;
    else if (outcome === "missing") result.missing++;
    else if (outcome === "kept") result.kept++;
    else if (outcome === "error") result.errors++;
    else if (outcome === "deferred") result.deferred++;
  });
  return result;
}

type Ctx = { db: Db; bucket: R2Bucket; fetcher: typeof fetch; now: number; switch2Box?: BoxFinder; budget: { left: number } };

async function processKind(
  ctx: Ctx,
  v: PendingVersion & { rows: { region: string | null; cartCode: string }[] },
  kind: ImageKind,
  existing: Existing,
): Promise<Outcome> {
  let candidates: ImageCandidate[] | "error" = [];
  if (kind === "box" && v.platform === "switch2") {
    if (ctx.switch2Box) {
      if (ctx.budget.left-- <= 0) return "deferred";
      candidates = await ctx.switch2Box({ id: v.id, platform: v.platform, displayName: v.displayName });
    }
  } else {
    candidates = candidatesFor(v, kind);
  }
  if (candidates === "error") return "error";

  // A found image is only re-checked for a better-ranked one.
  const upgrading = existing?.status === "found";
  const tries = candidates
    .filter((c) => !upgrading || c.rank < (existing.rank ?? Number.POSITIVE_INFINITY))
    .sort((a, b) => a.rank - b.rank);

  for (const c of tries) {
    if (ctx.budget.left-- <= 0) return "deferred";
    const image = await fetchImage(ctx.fetcher, c.url);
    if (image === "error") return "error";
    if (image === "absent") continue;
    await ctx.bucket.put(c.key, image.body, { httpMetadata: { contentType: image.contentType } });
    await upsert(ctx.db, v.id, kind, { status: "found", source: c.source, region: c.region, r2Key: c.key, rank: c.rank, checkedAt: ctx.now });
    if (existing?.r2Key && existing.r2Key !== c.key) await releaseKey(ctx.db, ctx.bucket, existing.r2Key);
    return "found";
  }

  if (upgrading) {
    await ctx.db.update(versionImage).set({ checkedAt: ctx.now }).where(and(eq(versionImage.gameId, v.id), eq(versionImage.kind, kind)));
    return "kept";
  }
  await upsert(ctx.db, v.id, kind, { status: "missing", source: null, region: null, r2Key: null, rank: null, checkedAt: ctx.now });
  return "missing";
}

/**
 * Admin escape hatch for wrong art: remove the stored image and never look for this one again,
 * so the placeholder shows. Returns false when the version doesn't exist.
 */
export async function blockImage(db: Db, bucket: R2Bucket, gameId: number, kind: ImageKind): Promise<boolean> {
  const [g] = await db.select({ id: game.id }).from(game).where(eq(game.id, gameId));
  if (!g) return false;
  const [old] = await db.select().from(versionImage).where(and(eq(versionImage.gameId, gameId), eq(versionImage.kind, kind)));
  await upsert(db, gameId, kind, { status: "blocked", source: null, region: null, r2Key: null, rank: null, checkedAt: old?.checkedAt ?? 0 });
  if (old?.r2Key) await releaseKey(db, bucket, old.r2Key);
  return true;
}

type Values = Omit<typeof versionImage.$inferInsert, "gameId" | "kind">;

async function upsert(db: Db, gameId: number, kind: ImageKind, values: Values) {
  await db
    .insert(versionImage)
    .values({ gameId, kind, ...values })
    .onConflictDoUpdate({ target: [versionImage.gameId, versionImage.kind], set: values });
}

/** Delete an R2 object once no version uses it (two versions can share a product code's art). */
async function releaseKey(db: Db, bucket: R2Bucket, key: string) {
  const [inUse] = await db.select({ gameId: versionImage.gameId }).from(versionImage).where(eq(versionImage.r2Key, key)).limit(1);
  if (!inUse) await bucket.delete(key);
}

async function pendingVersions(db: Db, cutoff: number, limit: number): Promise<PendingVersion[]> {
  const dueSql = (t: "b" | "c") =>
    `(${t}.status IS NULL OR (${t}.checked_at < ?1 AND (${t}.status = 'missing' OR (${t}.status = 'found' AND ${t}.region <> 'US'))))`;
  const { results } = await db.$client
    .prepare(
      `SELECT g.id, g.platform, g.display_name AS displayName,
              b.status AS bStatus, b.region AS bRegion, b.rank AS bRank, b.r2_key AS bKey, b.checked_at AS bChecked,
              c.status AS cStatus, c.region AS cRegion, c.rank AS cRank, c.r2_key AS cKey, c.checked_at AS cChecked
         FROM game g
         LEFT JOIN version_image b ON b.game_id = g.id AND b.kind = 'box'
         LEFT JOIN version_image c ON c.game_id = g.id AND c.kind = 'cart'
        WHERE g.missing_since IS NULL AND (${dueSql("b")} OR ${dueSql("c")})
        ORDER BY g.id
        LIMIT ?2`,
    )
    .bind(cutoff, limit)
    .all<Record<string, string | number | null>>();
  const existing = (r: Record<string, string | number | null>, p: "b" | "c"): Existing =>
    r[`${p}Status`] === null
      ? null
      : {
          status: r[`${p}Status`] as "found" | "missing" | "blocked",
          region: r[`${p}Region`] as string | null,
          rank: r[`${p}Rank`] as number | null,
          r2Key: r[`${p}Key`] as string | null,
          checkedAt: r[`${p}Checked`] as number,
        };
  return results.map((r) => ({
    id: r.id as number,
    platform: r.platform as Platform,
    displayName: r.displayName as string,
    box: existing(r, "b"),
    cart: existing(r, "c"),
  }));
}

/** Region and cart code of each version's current sheet rows. */
async function currentRows(db: Db, ids: number[]) {
  const { results } = await db.$client
    .prepare(
      "SELECT game_id AS gameId, region, cart_code AS cartCode FROM cart_revision WHERE is_current = 1 AND game_id IN (SELECT value FROM json_each(?1))",
    )
    .bind(JSON.stringify(ids))
    .all<{ gameId: number; region: string | null; cartCode: string }>();
  const byGame = new Map<number, { region: string | null; cartCode: string }[]>();
  for (const r of results) byGame.set(r.gameId, [...(byGame.get(r.gameId) ?? []), { region: r.region, cartCode: r.cartCode }]);
  return byGame;
}

/** Run `fn` over `items` with at most `n` in flight. */
async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}
