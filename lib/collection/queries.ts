import { and, asc, count, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { cartRevision, changeEvent, game, gameNote, ownedCart, syncRun, watch } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import { normalizeName } from "@/lib/sheet/normalize";
import type { Party, Platform } from "@/lib/sheet/types";

export const PAGE_SIZE = 50;

export interface GameListItem {
  id: number;
  displayName: string;
  platform: Platform;
  party: Party;
  regions: string[];
  hasComplete: boolean;
}

export interface SearchQuery {
  text?: string;
  platform?: Platform;
  party?: Party;
  region?: string;
  hasComplete?: boolean;
  page: number;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Normalised search words with edge punctuation trimmed ("crossing:" → "crossing"); capped to stay under D1's parameter limit. */
function searchWords(text: string): string[] {
  return normalizeName(text)
    .split(" ")
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean)
    .slice(0, 8);
}

const currentRowExists = (extra: SQL) =>
  sql`exists (select 1 from ${cartRevision} where ${cartRevision.gameId} = ${game.id} and ${cartRevision.isCurrent} = 1 and ${extra})`;

/** Browse/search games still on the sheet. Text matches the normalised name, so dashes/quotes/case don't matter. */
export async function searchGames(db: Db, q: SearchQuery): Promise<{ games: GameListItem[]; total: number }> {
  const filters: SQL[] = [isNull(game.missingSince)];
  if (q.text?.trim()) {
    const words = searchWords(q.text);
    if (!words.length) return { games: [], total: 0 };
    for (const w of words) filters.push(sql`${game.nameKey} like ${`%${escapeLike(w)}%`} escape '\\'`);
  }
  if (q.platform) filters.push(eq(game.platform, q.platform));
  if (q.party) filters.push(eq(game.party, q.party));
  if (q.region) filters.push(currentRowExists(sql`${cartRevision.region} = ${q.region}`));
  if (q.hasComplete) filters.push(currentRowExists(sql`${cartRevision.completeOnCart} = 1`));
  const where = and(...filters);

  const [{ total }] = await db.select({ total: count() }).from(game).where(where);
  const page = Math.max(1, Math.floor(q.page) || 1);
  const rows = await db
    .select({ id: game.id, displayName: game.displayName, platform: game.platform, party: game.party })
    .from(game)
    .where(where)
    .orderBy(asc(sql`lower(${game.displayName})`), asc(game.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  if (!rows.length) return { games: [], total };

  const facts = await db
    .select({
      gameId: cartRevision.gameId,
      regions: sql<string>`group_concat(distinct ${cartRevision.region})`,
      hasComplete: sql<number>`max(${cartRevision.completeOnCart})`,
    })
    .from(cartRevision)
    .where(and(eq(cartRevision.isCurrent, true), inArray(cartRevision.gameId, rows.map((r) => r.id))))
    .groupBy(cartRevision.gameId);
  const byId = new Map(facts.map((f) => [f.gameId, f]));
  return {
    total,
    games: rows.map((r) => {
      const f = byId.get(r.id);
      return { ...r, regions: (f?.regions ?? "").split(",").filter(Boolean).sort(), hasComplete: Boolean(f?.hasComplete) };
    }),
  };
}

export type RevisionRow = typeof cartRevision.$inferSelect;

export interface GameDetail {
  id: number;
  displayName: string;
  platform: Platform;
  party: Party;
  missingSince: number | null;
  /** Current revisions per region (alphabetical), highest revision first within each. */
  regions: { region: string; rows: RevisionRow[] }[];
  /** Older revisions; the sheet doesn't record their region. */
  past: RevisionRow[];
  notes: { kind: "sw2_compat" | "drm"; data: Record<string, string> }[];
}

const byRevisionDesc = (a: RevisionRow, b: RevisionRow) => (b.revisionNumber ?? -1) - (a.revisionNumber ?? -1);

export async function getGame(db: Db, id: number): Promise<GameDetail | null> {
  const [g] = await db.select().from(game).where(eq(game.id, id));
  if (!g) return null;
  const revisions = await db.select().from(cartRevision).where(eq(cartRevision.gameId, id));
  const notes = await db.select().from(gameNote).where(eq(gameNote.gameId, id));
  const regionMap = new Map<string, RevisionRow[]>();
  for (const r of revisions.filter((r) => r.isCurrent)) {
    const key = r.region ?? "Unknown";
    regionMap.set(key, [...(regionMap.get(key) ?? []), r]);
  }
  return {
    id: g.id,
    displayName: g.displayName,
    platform: g.platform,
    party: g.party,
    missingSince: g.missingSince,
    regions: [...regionMap]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([region, rows]) => ({ region, rows: rows.sort(byRevisionDesc) })),
    past: revisions.filter((r) => !r.isCurrent).sort((a, b) => (a.revisionNumber ?? -1) - (b.revisionNumber ?? -1)),
    notes: notes.map((n) => ({ kind: n.kind, data: JSON.parse(n.dataJson) })),
  };
}

export interface ChangeListItem {
  id: number;
  gameId: number;
  gameName: string;
  platform: Platform;
  region: string;
  kind: "new_revision" | "new_region";
  revisionNumber: number | null;
  completeOnCart: boolean;
  createdAt: number;
}

const changeColumns = {
  id: changeEvent.id,
  gameId: changeEvent.gameId,
  gameName: game.displayName,
  platform: game.platform,
  region: changeEvent.region,
  kind: changeEvent.kind,
  revisionNumber: changeEvent.revisionNumber,
  completeOnCart: changeEvent.completeOnCart,
  createdAt: changeEvent.createdAt,
};

export async function recentChanges(db: Db, limit: number): Promise<ChangeListItem[]> {
  return db
    .select(changeColumns)
    .from(changeEvent)
    .innerJoin(game, eq(game.id, changeEvent.gameId))
    .orderBy(desc(changeEvent.createdAt), desc(changeEvent.id))
    .limit(limit);
}

/** Changes to games the user owns or watches (any region), newest first. */
export async function recentChangesForUser(db: Db, userId: string, limit: number): Promise<ChangeListItem[]> {
  const follows = sql`(exists (select 1 from ${ownedCart} where ${ownedCart.userId} = ${userId} and ${ownedCart.gameId} = ${changeEvent.gameId})
    or exists (select 1 from ${watch} where ${watch.userId} = ${userId} and ${watch.gameId} = ${changeEvent.gameId}))`;
  return db
    .select(changeColumns)
    .from(changeEvent)
    .innerJoin(game, eq(game.id, changeEvent.gameId))
    .where(follows)
    .orderBy(desc(changeEvent.createdAt), desc(changeEvent.id))
    .limit(limit);
}

export async function lastSync(db: Db): Promise<{ finishedAt: number; status: string } | null> {
  const [r] = await db
    .select({ finishedAt: syncRun.finishedAt, status: syncRun.status })
    .from(syncRun)
    .where(eq(syncRun.status, "ok"))
    .orderBy(desc(syncRun.id))
    .limit(1);
  return r?.finishedAt ? { finishedAt: r.finishedAt, status: r.status } : null;
}
