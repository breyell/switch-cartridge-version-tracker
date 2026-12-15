import { and, eq } from "drizzle-orm";
import { game, versionImage } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import type { Platform } from "@/lib/sheet/types";
import { candidatesFor, type ImageCandidate, type ImageKind } from "./candidates";
import { type FetchedImage, fetchImage, imageSize } from "./fetch";
import { launchboxCandidates, type LaunchboxLookup } from "./launchbox";
import type { Shrinker } from "./shrink";

/** Finds Switch 2 box art candidates (the Nintendo store); "error" means try again next run. */
export type BoxFinder = (version: { id: number; platform: Platform; displayName: string }) => Promise<ImageCandidate[] | "error">;

/** Budget charged per box finder call: a store search plus the pages it reads (see nintendo.ts). */
const FINDER_COST = 3;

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
  /** Gap-filling images from the LaunchBox Games Database; defaults to the bundled index. */
  launchbox?: LaunchboxLookup;
  /** Resizes and re-encodes each download before it is stored. */
  shrink: Shrinker;
};

const DAY_MS = 86_400_000;
/** Missing images, and found ones from outside the US, are looked for again after this long. */
const RECHECK_MS = 30 * DAY_MS;
/** A source that couldn't be reached is tried again after this long. */
const RETRY_MS = DAY_MS;

type Status = "found" | "missing" | "error" | "blocked";
type Existing = { status: Status; region: string | null; rank: number | null; r2Key: string | null; nextCheckAt: number | null } | null;
type PendingVersion = { id: number; platform: Platform; displayName: string; box: Existing; cart: Existing };
type Outcome = "found" | "missing" | "kept" | "error" | "deferred";

/** Whether a kind needs work now: never looked at, or its next check is due. US and blocked images have none. */
function due(e: Existing, now: number): boolean {
  return !e || (e.nextCheckAt !== null && e.nextCheckAt <= now);
}

/**
 * One batch of the image job: for up to `limit` present versions that need it, find the best box
 * art and cartridge image, copy it into R2 and record it in `version_image`. Versions never looked
 * at go first, then the longest overdue. A source that can't be reached is retried the next day
 * and is never recorded as "no image".
 */
export async function runImageBatch(db: Db, bucket: R2Bucket, opts: ImageBatchOptions): Promise<ImageBatchResult> {
  const pending = await pendingVersions(db, opts.now, opts.limit ?? 150);
  const result: ImageBatchResult = { versions: pending.length, found: 0, missing: 0, errors: 0, kept: 0, deferred: 0 };
  if (pending.length === 0) return result;

  const rows = await currentRows(db, pending.map((v) => v.id));
  const ctx: Ctx = {
    db, bucket, fetcher: opts.fetcher ?? fetch, now: opts.now, switch2Box: opts.switch2Box, shrink: opts.shrink,
    launchbox: opts.launchbox ?? launchboxCandidates,
    budget: { left: opts.maxFetches ?? 1000 },
  };
  const tasks = pending.flatMap((v) =>
    (["box", "cart"] as const).filter((kind) => due(v[kind], opts.now)).map((kind) => ({ v, kind })),
  );

  await pool(tasks, opts.concurrency ?? 2, async ({ v, kind }) => {
    let outcome: Outcome;
    try {
      outcome = await processKind(ctx, { ...v, rows: rows.get(v.id) ?? [] }, kind, v[kind]);
    } catch (e) {
      console.error(JSON.stringify({ event: "image_error", gameId: v.id, kind, message: String(e) }));
      outcome = "error";
    }
    if (outcome === "error") await markError(ctx, v.id, kind, v[kind]);
    if (outcome === "found") result.found++;
    else if (outcome === "missing") result.missing++;
    else if (outcome === "kept") result.kept++;
    else if (outcome === "error") result.errors++;
    else if (outcome === "deferred") result.deferred++;
  });
  return result;
}

type Ctx = {
  db: Db; bucket: R2Bucket; fetcher: typeof fetch; now: number; switch2Box?: BoxFinder; launchbox: LaunchboxLookup; shrink: Shrinker;
  budget: { left: number };
};

async function processKind(
  ctx: Ctx,
  v: PendingVersion & { rows: { region: string | null; cartCode: string }[] },
  kind: ImageKind,
  existing: Existing,
): Promise<Outcome> {
  // GameTDB (Switch 1, by product code), then LaunchBox as a lower-ranked fallback for both consoles.
  const candidates: ImageCandidate[] = [...candidatesFor(v, kind), ...(await ctx.launchbox(v, kind))];
  if (kind === "box" && v.platform === "switch2" && ctx.switch2Box) {
    if (ctx.budget.left < FINDER_COST) return "deferred";
    ctx.budget.left -= FINDER_COST;
    const found = await ctx.switch2Box({ id: v.id, platform: v.platform, displayName: v.displayName });
    if (found === "error") return "error";
    candidates.push(...found);
  }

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
    // LaunchBox's volunteer uploads sometimes file a logo or banner as a box: boxes and carts are portrait.
    if (c.source === "launchbox" && !portrait(image)) continue;
    // A failure here throws: the caller records an error and tries again the next day.
    const stored = await ctx.shrink(image, kind);
    await ctx.bucket.put(c.key, stored.body, { httpMetadata: { contentType: stored.contentType } });
    await upsert(ctx.db, v.id, kind, {
      status: "found", source: c.source, region: c.region, r2Key: c.key, rank: c.rank, checkedAt: ctx.now,
      // US art from a primary source is as good as it gets; anything else (LaunchBox included, which
      // only fills gaps) is looked at again in case better art appears.
      nextCheckAt: c.region === "US" && c.source !== "launchbox" ? null : ctx.now + RECHECK_MS,
    });
    if (existing?.r2Key && existing.r2Key !== c.key) await releaseKey(ctx.db, ctx.bucket, existing.r2Key);
    return "found";
  }

  if (upgrading) {
    await ctx.db
      .update(versionImage)
      .set({ checkedAt: ctx.now, nextCheckAt: ctx.now + RECHECK_MS })
      .where(and(eq(versionImage.gameId, v.id), eq(versionImage.kind, kind)));
    return "kept";
  }
  await upsert(ctx.db, v.id, kind, { ...EMPTY, status: "missing", checkedAt: ctx.now, nextCheckAt: ctx.now + RECHECK_MS });
  return "missing";
}

const EMPTY = { source: null, region: null, r2Key: null, rank: null } as const;

/** Clearly taller than wide, as every box and cartridge is; an image whose size can't be read passes. */
function portrait(image: FetchedImage): boolean {
  const size = imageSize(image);
  return !size || size.height >= size.width * 1.2;
}

/**
 * Couldn't reach the source: try again tomorrow. A found or missing row keeps what it knew; a
 * version never looked at gets an `error` row, which pages treat as "no image yet".
 */
async function markError(ctx: Ctx, gameId: number, kind: ImageKind, existing: Existing) {
  const nextCheckAt = ctx.now + RETRY_MS;
  try {
    if (existing && existing.status !== "error") {
      await ctx.db.update(versionImage).set({ nextCheckAt }).where(and(eq(versionImage.gameId, gameId), eq(versionImage.kind, kind)));
    } else {
      await upsert(ctx.db, gameId, kind, { ...EMPTY, status: "error", checkedAt: ctx.now, nextCheckAt });
    }
  } catch (e) {
    console.error(JSON.stringify({ event: "image_error", gameId, kind, message: String(e) }));
  }
}

/**
 * Admin escape hatch for wrong art: remove the stored image and never look for this one again,
 * so the placeholder shows. Returns false when the version doesn't exist.
 */
export async function blockImage(db: Db, bucket: R2Bucket, gameId: number, kind: ImageKind): Promise<boolean> {
  const [g] = await db.select({ id: game.id }).from(game).where(eq(game.id, gameId));
  if (!g) return false;
  const [old] = await db.select().from(versionImage).where(and(eq(versionImage.gameId, gameId), eq(versionImage.kind, kind)));
  await upsert(db, gameId, kind, { ...EMPTY, status: "blocked", checkedAt: old?.checkedAt ?? 0, nextCheckAt: null });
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

async function pendingVersions(db: Db, now: number, limit: number): Promise<PendingVersion[]> {
  const { results } = await db.$client
    .prepare(
      `SELECT g.id, g.platform, g.display_name AS displayName,
              b.status AS bStatus, b.region AS bRegion, b.rank AS bRank, b.r2_key AS bKey, b.next_check_at AS bNext,
              c.status AS cStatus, c.region AS cRegion, c.rank AS cRank, c.r2_key AS cKey, c.next_check_at AS cNext
         FROM game g
         LEFT JOIN version_image b ON b.game_id = g.id AND b.kind = 'box'
         LEFT JOIN version_image c ON c.game_id = g.id AND c.kind = 'cart'
        WHERE g.missing_since IS NULL
          AND (b.game_id IS NULL OR c.game_id IS NULL OR b.next_check_at <= ?1 OR c.next_check_at <= ?1)
        ORDER BY (b.game_id IS NULL OR c.game_id IS NULL) DESC,
                 MIN(COALESCE(b.next_check_at, ?1), COALESCE(c.next_check_at, ?1)),
                 g.id
        LIMIT ?2`,
    )
    .bind(now, limit)
    .all<Record<string, string | number | null>>();
  const existing = (r: Record<string, string | number | null>, p: "b" | "c"): Existing =>
    r[`${p}Status`] === null
      ? null
      : {
          status: r[`${p}Status`] as Status,
          region: r[`${p}Region`] as string | null,
          rank: r[`${p}Rank`] as number | null,
          r2Key: r[`${p}Key`] as string | null,
          nextCheckAt: r[`${p}Next`] as number | null,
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
