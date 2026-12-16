import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { cartRevision, game, ownedCart, watch } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import { imageKeysFor } from "@/lib/images/queries";
import { cleanDownloadSize, cleanVersionOnCart } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";
import { type CartStatus, cartStatus } from "./status";

/** A user-facing validation problem (bad region, unknown game). */
export class CollectionError extends Error {
  override name = "CollectionError";
}

export type RevisionChoice = { kind: "known"; number: number; extra: string } | { kind: "unknown" } | { kind: "key_card" };

export interface OwnedCartInput {
  gameId: number;
  region: string;
  revision: RevisionChoice;
  note?: string;
}

const revisionColumns = (r: RevisionChoice) => ({
  revisionNumber: r.kind === "known" ? r.number : null,
  revisionExtra: r.kind === "known" ? r.extra : "",
  isKeyCard: r.kind === "key_card",
});

async function assertRegion(db: Db, gameId: number, region: string) {
  const [row] = await db
    .select({ id: cartRevision.id })
    .from(cartRevision)
    .where(and(eq(cartRevision.gameId, gameId), eq(cartRevision.region, region), eq(cartRevision.isCurrent, true)))
    .limit(1);
  if (!row) throw new CollectionError(`That game isn’t listed for region ${region}.`);
}

export async function addOwnedCart(db: Db, userId: string, input: OwnedCartInput, now = Date.now()): Promise<number> {
  await assertRegion(db, input.gameId, input.region);
  const [row] = await db
    .insert(ownedCart)
    .values({ userId, gameId: input.gameId, region: input.region, note: input.note?.trim() ?? "", createdAt: now, ...revisionColumns(input.revision) })
    .returning({ id: ownedCart.id });
  return row.id;
}

const mine = (userId: string, id: number) => and(eq(ownedCart.id, id), eq(ownedCart.userId, userId));

/** Changes revision and/or note. Returns false if the cart isn't this user's. */
export async function updateOwnedCart(
  db: Db,
  userId: string,
  id: number,
  input: { revision?: RevisionChoice; note?: string },
): Promise<boolean> {
  const set = {
    ...(input.revision ? revisionColumns(input.revision) : {}),
    ...(input.note !== undefined ? { note: input.note.trim() } : {}),
  };
  if (!Object.keys(set).length) return false;
  const rows = await db.update(ownedCart).set(set).where(mine(userId, id)).returning({ id: ownedCart.id });
  return rows.length > 0;
}

export async function removeOwnedCart(db: Db, userId: string, id: number): Promise<boolean> {
  return (await db.delete(ownedCart).where(mine(userId, id)).returning({ id: ownedCart.id })).length > 0;
}

/** Points a cart at another game (used when the sheet renamed a game). */
export async function relinkOwnedCart(db: Db, userId: string, id: number, newGameId: number): Promise<boolean> {
  const [g] = await db.select({ id: game.id }).from(game).where(eq(game.id, newGameId));
  if (!g) return false;
  return (await db.update(ownedCart).set({ gameId: newGameId }).where(mine(userId, id)).returning({ id: ownedCart.id })).length > 0;
}

export async function setWatch(
  db: Db,
  userId: string,
  input: { gameId: number; region: string; completeOnly: boolean },
  now = Date.now(),
): Promise<void> {
  await assertRegion(db, input.gameId, input.region);
  await db
    .insert(watch)
    .values({ userId, ...input, createdAt: now })
    .onConflictDoUpdate({ target: [watch.userId, watch.gameId, watch.region], set: { completeOnly: input.completeOnly } });
}

export async function removeWatch(db: Db, userId: string, id: number): Promise<boolean> {
  return (await db.delete(watch).where(and(eq(watch.id, id), eq(watch.userId, userId))).returning({ id: watch.id })).length > 0;
}

export interface OwnedCartView {
  id: number;
  gameId: number;
  gameName: string;
  platform: Platform;
  region: string;
  revisionNumber: number | null;
  revisionExtra: string;
  isKeyCard: boolean;
  note: string;
  missing: boolean;
  latestRevision: number | null;
  status: CartStatus;
}

type RegionRowSummary = {
  revisionNumber: number | null;
  versionOnCart: string;
  downloadSize: string;
  completeOnCart: boolean;
  isKeyCard: boolean;
};
type RegionRows = Map<string, RegionRowSummary[]>;

/** Current sheet rows for every game+region the user owns or watches — joined, so no IN lists. */
async function regionRowsFor(db: Db, joinTable: typeof ownedCart | typeof watch, userId: string): Promise<RegionRows> {
  const rows = await db
    .selectDistinct({
      id: cartRevision.id,
      gameId: cartRevision.gameId,
      region: cartRevision.region,
      revisionNumber: cartRevision.revisionNumber,
      versionOnCart: cartRevision.versionOnCart,
      downloadSize: cartRevision.downloadSize,
      completeOnCart: cartRevision.completeOnCart,
      isKeyCard: cartRevision.isKeyCard,
    })
    .from(cartRevision)
    .innerJoin(joinTable, and(eq(joinTable.gameId, cartRevision.gameId), eq(joinTable.region, cartRevision.region)))
    .where(and(eq(joinTable.userId, userId), eq(cartRevision.isCurrent, true)));
  const map: RegionRows = new Map();
  for (const r of rows) {
    const key = `${r.gameId}|${r.region}`;
    map.set(key, [...(map.get(key) ?? []), r]);
  }
  return map;
}

const latest = (rows: { revisionNumber: number | null }[]) =>
  rows.reduce<number | null>((m, r) => (r.revisionNumber !== null && (m === null || r.revisionNumber > m) ? r.revisionNumber : m), null);

export async function getCollection(db: Db, userId: string): Promise<OwnedCartView[]> {
  const owned = await db
    .select({
      id: ownedCart.id, gameId: ownedCart.gameId, gameName: game.displayName, platform: game.platform, region: ownedCart.region,
      revisionNumber: ownedCart.revisionNumber, revisionExtra: ownedCart.revisionExtra, isKeyCard: ownedCart.isKeyCard,
      note: ownedCart.note, missingSince: game.missingSince,
    })
    .from(ownedCart)
    .innerJoin(game, eq(game.id, ownedCart.gameId))
    .where(eq(ownedCart.userId, userId))
    .orderBy(
      asc(sql`coalesce(nullif(${game.familyKey}, ''), lower(${game.displayName}))`),
      desc(game.platform),
      asc(sql`lower(${game.displayName})`),
      asc(ownedCart.region),
      asc(ownedCart.id),
    );
  const regionRows = await regionRowsFor(db, ownedCart, userId);
  return owned.map(({ missingSince, ...o }) => {
    const rows = regionRows.get(`${o.gameId}|${o.region}`) ?? [];
    return {
      ...o,
      missing: missingSince !== null,
      latestRevision: latest(rows),
      status: cartStatus({ ownedRevision: o.revisionNumber, isKeyCard: o.isKeyCard, gameMissing: missingSince !== null, regionRows: rows }),
    };
  });
}

export interface LedgerCartView extends OwnedCartView {
  boxImage: string | null;
  latestVersionOnCart: string;
  latestDownloadSize: string;
  latestCompleteOnCart: boolean;
  latestIsKeyCard: boolean;
  ownedVersionOnCart: string;
  ownedDownloadSize: string;
  ownedCompleteOnCart: boolean;
}

/** Enriches owned carts with box art, software version, and download size for the Collection Ledger table. */
export async function enrichCollectionForLedger(db: Db, carts: OwnedCartView[]): Promise<LedgerCartView[]> {
  if (!carts.length) return [];
  const gameIds = [...new Set(carts.map((c) => c.gameId))];
  const [images, revRows] = await Promise.all([
    imageKeysFor(db, gameIds),
    db
      .select({
        gameId: cartRevision.gameId,
        region: cartRevision.region,
        revisionNumber: cartRevision.revisionNumber,
        revisionExtra: cartRevision.revisionExtra,
        versionOnCart: cartRevision.versionOnCart,
        downloadSize: cartRevision.downloadSize,
        completeOnCart: cartRevision.completeOnCart,
        isKeyCard: cartRevision.isKeyCard,
        isCurrent: cartRevision.isCurrent,
      })
      .from(cartRevision)
      .where(inArray(cartRevision.gameId, gameIds)),
  ]);

  const currentByKey = new Map<string, typeof revRows>();
  const pastByGame = new Map<number, typeof revRows>();
  for (const r of revRows) {
    if (r.isCurrent) {
      if (!r.region) continue;
      const key = `${r.gameId}|${r.region}`;
      const list = currentByKey.get(key);
      if (list) list.push(r);
      else currentByKey.set(key, [r]);
    } else {
      const list = pastByGame.get(r.gameId);
      if (list) list.push(r);
      else pastByGame.set(r.gameId, [r]);
    }
  }

  return carts.map((c) => {
    const rows = [...(currentByKey.get(`${c.gameId}|${c.region}`) ?? [])].sort(
      (a, b) => (b.revisionNumber ?? -1) - (a.revisionNumber ?? -1),
    );
    const top = rows[0];
    // Only the newest print counts: an older complete print doesn't make the latest one complete.
    const latestRows = top ? rows.filter((r) => r.revisionNumber === top.revisionNumber) : [];
    const latestCompleteOnCart = latestRows.some((r) => r.completeOnCart && !r.isKeyCard);
    const latestIsKeyCard = latestRows.length > 0 && latestRows.every((r) => r.isKeyCard);
    const latestReal = latestRows.filter((r) => !r.isKeyCard);
    const latestFacts = latestReal.length ? latestReal : latestRows;

    const pastRows = pastByGame.get(c.gameId) ?? [];
    const ownedRow = c.isKeyCard
      ? rows.find((r) => r.isKeyCard)
      : c.revisionNumber !== null
        ? rows.find((r) => !r.isKeyCard && r.revisionNumber === c.revisionNumber && r.revisionExtra === c.revisionExtra) ??
          rows.find((r) => !r.isKeyCard && r.revisionNumber === c.revisionNumber) ??
          pastRows.find((r) => r.revisionNumber === c.revisionNumber && r.revisionExtra === c.revisionExtra) ??
          pastRows.find((r) => r.revisionNumber === c.revisionNumber)
        : undefined;
    const ownedCompleteOnCart = Boolean(ownedRow && ownedRow.isCurrent && ownedRow.completeOnCart && !ownedRow.isKeyCard);

    return {
      ...c,
      boxImage: images.get(c.gameId)?.box ?? null,
      latestVersionOnCart: latestFacts.map((r) => cleanVersionOnCart(r.versionOnCart)).find(Boolean) ?? "",
      latestDownloadSize: latestCompleteOnCart ? "" : latestFacts.map((r) => cleanDownloadSize(r.downloadSize)).find(Boolean) ?? "",
      latestCompleteOnCart,
      latestIsKeyCard,
      ownedVersionOnCart: ownedRow ? cleanVersionOnCart(ownedRow.versionOnCart) : "",
      ownedDownloadSize: ownedRow && ownedRow.isCurrent && !ownedCompleteOnCart ? cleanDownloadSize(ownedRow.downloadSize) : "",
      ownedCompleteOnCart,
    };
  });
}

export interface WatchView {
  id: number;
  gameId: number;
  gameName: string;
  platform: Platform;
  region: string;
  completeOnly: boolean;
  latestRevision: number | null;
  hasComplete: boolean;
  latestVersionOnCart: string;
  latestDownloadSize: string;
  latestCompleteOnCart: boolean;
}

export async function getWatchlist(db: Db, userId: string): Promise<WatchView[]> {
  const watches = await db
    .select({
      id: watch.id, gameId: watch.gameId, gameName: game.displayName, platform: game.platform, region: watch.region, completeOnly: watch.completeOnly,
    })
    .from(watch)
    .innerJoin(game, eq(game.id, watch.gameId))
    .where(eq(watch.userId, userId))
    .orderBy(
      asc(sql`coalesce(nullif(${game.familyKey}, ''), lower(${game.displayName}))`),
      desc(game.platform),
      asc(sql`lower(${game.displayName})`),
      asc(watch.region),
    );
  const regionRows = await regionRowsFor(db, watch, userId);
  return watches.map((w) => {
    const rows = [...(regionRows.get(`${w.gameId}|${w.region}`) ?? [])].sort(
      (a, b) => (b.revisionNumber ?? -1) - (a.revisionNumber ?? -1),
    );
    const top = rows[0];
    const latestRows = top ? rows.filter((r) => r.revisionNumber === top.revisionNumber) : [];
    const latestCompleteOnCart = latestRows.some((r) => r.completeOnCart && !r.isKeyCard);
    const latestReal = latestRows.filter((r) => !r.isKeyCard);
    const latestFacts = latestReal.length ? latestReal : latestRows;
    return {
      ...w,
      latestRevision: latest(rows),
      hasComplete: rows.some((r) => r.completeOnCart),
      latestVersionOnCart: latestFacts.map((r) => cleanVersionOnCart(r.versionOnCart)).find(Boolean) ?? "",
      latestDownloadSize: latestCompleteOnCart ? "" : latestFacts.map((r) => cleanDownloadSize(r.downloadSize)).find(Boolean) ?? "",
      latestCompleteOnCart,
    };
  });
}
