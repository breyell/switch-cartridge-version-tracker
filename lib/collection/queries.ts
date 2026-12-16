import { and, asc, countDistinct, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { cartRevision, changeEvent, game, gameNote, ownedCart, syncRun, watch } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import { groupTitle, versionLabel } from "@/lib/sheet/family";
import { cleanDownloadSize, cleanVersionOnCart } from "@/lib/sheet/format";
import type { Party, Platform } from "@/lib/sheet/types";
import { imageKeysFor, type VersionImages } from "@/lib/images/queries";
import { rankFamilies } from "@/lib/search/fuzzy";
import { loadSearchEntries } from "@/lib/search/index";
import { matchCartCodeFamilies } from "./finder";

export const PAGE_SIZE = 50;

/** One Browse row: every present version of a game (Switch 2 first, then Switch 1). */
export interface GameListItem {
  /** The version the row links to (Switch 2 first). */
  id: number;
  familyKey: string;
  title: string;
  versions: { id: number; label: string; displayName: string; platform: Platform; party: Party }[];
  regions: string[];
  hasComplete: boolean;
  keyCards: "none" | "some" | "all";
  /** For a cart-code search: the version and region whose code matched, so the row shows that print. */
  match?: { gameId: number; region: string | null; cartCode: string };
}

export interface SearchQuery {
  text?: string;
  platform?: Platform;
  party?: Party;
  region?: string;
  hasComplete?: boolean;
  page: number;
  /** Rows per page; Browse uses PAGE_SIZE, the search box's suggestions fewer. */
  pageSize?: number;
}

const currentRowExists = (extra: SQL) =>
  sql`exists (select 1 from ${cartRevision} where ${cartRevision.gameId} = ${game.id} and ${cartRevision.isCurrent} = 1 and ${extra})`;

/** The condition one current row must meet for the region and complete-on-cart filters, if any. */
function currentRowFilter(q: { region?: string; hasComplete?: boolean }): SQL | null {
  const parts: SQL[] = [];
  if (q.region) parts.push(sql`${cartRevision.region} = ${q.region}`);
  if (q.hasComplete) parts.push(sql`${cartRevision.completeOnCart} = 1 and ${cartRevision.isKeyCard} = 0`);
  return parts.length ? sql.join(parts, sql` and `) : null;
}

export { groupTitle };

type Version = { id: number; platform: Platform; displayName: string };
const byVersion = (a: Version & { label: string }, b: Version & { label: string }) =>
  (a.platform === b.platform ? 0 : a.platform === "switch2" ? -1 : 1) || a.label.localeCompare(b.label) || a.id - b.id;

/**
 * Browse/search game groups still on the sheet. A group matches when any of its present versions
 * matches. With text, matching is forgiving (typos, accents, spacing; lib/search/fuzzy.ts) and
 * results come best match first; without, alphabetical.
 */
export async function searchGames(db: Db, q: SearchQuery): Promise<{ games: GameListItem[]; total: number }> {
  const filters: SQL[] = [isNull(game.missingSince)];
  if (q.platform) filters.push(eq(game.platform, q.platform));
  if (q.party) filters.push(eq(game.party, q.party));
  // Region and complete-on-cart describe one print: both must hold for the same current row.
  const rowFilter = currentRowFilter(q);
  if (rowFilter) filters.push(currentRowExists(rowFilter));
  const page = Math.max(1, Math.floor(q.page) || 1);
  const size = Math.max(1, Math.floor(q.pageSize ?? PAGE_SIZE));
  if (q.text?.trim()) {
    const entries = await loadSearchEntries(db);
    // Only versions passing the other filters may match; none set means every present version.
    const allowed = filters.length > 1 ? new Set((await db.select({ id: game.id }).from(game).where(and(...filters))).map((r) => r.id)) : null;
    const [codeRanked, titleRanked] = await Promise.all([
      matchCartCodeFamilies(db, q.text, allowed, { region: q.region, hasComplete: q.hasComplete }),
      Promise.resolve(rankFamilies(entries, q.text, allowed ? (e) => allowed.has(e.id) : undefined)),
    ]);
    const seen = new Set<string>();
    const ranked: { familyKey: string }[] = [];
    for (const r of [...codeRanked, ...titleRanked]) {
      if (seen.has(r.familyKey)) continue;
      seen.add(r.familyKey);
      ranked.push(r);
    }
    const keys = ranked.slice((page - 1) * size, page * size).map((r) => r.familyKey);
    // The name list is cached for a few minutes; a family that has since left the sheet has no rows.
    const matches = new Map(codeRanked.map((m) => [m.familyKey, { gameId: m.id, region: m.region, cartCode: m.cartCode }]));
    const games = (await familyRows(db, keys)).map((g) => {
      const match = matches.get(g.familyKey);
      return match ? { ...g, match } : g;
    });
    return { total: ranked.length - (keys.length - games.length), games };
  }
  const where = and(...filters);

  const [{ total }] = await db.select({ total: countDistinct(game.familyKey) }).from(game).where(where);
  const keys = (
    await db
      .selectDistinct({ k: game.familyKey })
      .from(game)
      .where(where)
      .orderBy(asc(game.familyKey))
      .limit(size)
      .offset((page - 1) * size)
  ).map((r) => r.k);
  return { total, games: await familyRows(db, keys) };
}

/** Browse rows for these families, in the given order. */
async function familyRows(db: Db, keys: string[]): Promise<GameListItem[]> {
  if (!keys.length) return [];
  const inPage = and(inArray(game.familyKey, keys), isNull(game.missingSince));
  const members = await db
    .select({ id: game.id, displayName: game.displayName, platform: game.platform, party: game.party, familyKey: game.familyKey })
    .from(game)
    .where(inPage);
  const facts = await db
    .select({
      familyKey: game.familyKey,
      regions: sql<string>`group_concat(distinct ${cartRevision.region})`,
      hasComplete: sql<number>`max(${cartRevision.completeOnCart})`,
      anyKey: sql<number>`max(${cartRevision.isKeyCard})`,
      allKey: sql<number>`min(${cartRevision.isKeyCard})`,
    })
    .from(cartRevision)
    .innerJoin(game, eq(game.id, cartRevision.gameId))
    .where(and(eq(cartRevision.isCurrent, true), inPage))
    .groupBy(game.familyKey);
  const factsByKey = new Map(facts.map((f) => [f.familyKey, f]));

  return keys.flatMap((familyKey) => {
      const versions = members
        .filter((m) => m.familyKey === familyKey)
        .map((m) => ({ ...m, label: versionLabel(m.platform, m.displayName) }))
        .sort(byVersion);
      if (!versions.length) return [];
      const f = factsByKey.get(familyKey);
      return {
        id: versions[0].id,
        familyKey,
        title: groupTitle(versions.map((v) => v.displayName)),
        versions: versions.map(({ id, label, displayName, platform, party }) => ({ id, label, displayName, platform, party })),
        regions: (f?.regions ?? "").split(",").filter(Boolean).sort(),
        hasComplete: Boolean(f?.hasComplete),
        keyCards: !f?.anyKey ? "none" : f.allKey ? "all" : "some",
      };
    });
}

/** Flattens Browse groups into one pickable entry per version (the re-link picker needs a specific version). */
export function versionChoices(games: GameListItem[]): { id: number; name: string }[] {
  return games.flatMap((g) => g.versions.map((v) => ({ id: v.id, name: `${v.displayName} (${v.label})` })));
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

export interface GameGroup {
  title: string;
  /** Every version, including ones that have dropped off the sheet; Switch 2 first. */
  versions: (GameDetail & { label: string; images: VersionImages })[];
}

/** The game with this id plus every other version of it. */
export async function getGroup(db: Db, id: number): Promise<GameGroup | null> {
  const [g] = await db.select({ familyKey: game.familyKey }).from(game).where(eq(game.id, id));
  if (!g) return null;
  const ids = g.familyKey
    ? (await db.select({ id: game.id }).from(game).where(eq(game.familyKey, g.familyKey))).map((m) => m.id)
    : [id];
  const details = (await Promise.all(ids.map((m) => getGame(db, m)))).filter((d): d is GameDetail => d !== null);
  const images = await imageKeysFor(db, details.map((d) => d.id));
  const labelled = details.map((d) => ({ ...d, label: versionLabel(d.platform, d.displayName), images: images.get(d.id)! }));
  // The sheet sometimes spells one game two ways on the same console; tell those sections apart by region.
  const uses = new Map<string, number>();
  for (const v of labelled) uses.set(v.label, (uses.get(v.label) ?? 0) + 1);
  for (const v of labelled) {
    if ((uses.get(v.label) ?? 0) > 1 && v.regions.length) v.label = `${v.label} (${v.regions.map((r) => r.region).join(" · ")})`;
  }
  // Versions that left the sheet (usually renamed) go after the current ones.
  const versions = labelled.sort((a, b) => Number(a.missingSince !== null) - Number(b.missingSince !== null) || byVersion(a, b));
  const present = versions.filter((v) => v.missingSince === null);
  return { title: groupTitle((present.length ? present : versions).map((v) => v.displayName)), versions };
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

export interface EnrichedChangeItem extends ChangeListItem {
  boxImage: string | null;
  versionOnCart: string;
  downloadSize: string;
}

/** Enriches change events with box art, software version, and required download size for the Updates feed. */
export async function enrichChangeEvents(db: Db, changes: ChangeListItem[]): Promise<EnrichedChangeItem[]> {
  if (!changes.length) return [];
  const gameIds = [...new Set(changes.map((c) => c.gameId))];
  const [images, revRows] = await Promise.all([
    imageKeysFor(db, gameIds),
    db
      .select({
        gameId: cartRevision.gameId,
        region: cartRevision.region,
        revisionNumber: cartRevision.revisionNumber,
        versionOnCart: cartRevision.versionOnCart,
        downloadSize: cartRevision.downloadSize,
        completeOnCart: cartRevision.completeOnCart,
      })
      .from(cartRevision)
      .where(and(eq(cartRevision.isCurrent, true), inArray(cartRevision.gameId, gameIds))),
  ]);

  const byKey = new Map<string, typeof revRows>();
  for (const r of revRows) {
    if (!r.region) continue;
    const key = `${r.gameId}|${r.region}`;
    const list = byKey.get(key);
    if (list) list.push(r);
    else byKey.set(key, [r]);
  }

  return changes.map((c) => {
    const rows = byKey.get(`${c.gameId}|${c.region}`) ?? [];
    // Only the reported print's own row says what's on that cart. Without one (the revision has since
    // been superseded, or wasn't recorded), show nothing rather than a newer print's version.
    const row = c.revisionNumber !== null ? rows.find((r) => r.revisionNumber === c.revisionNumber) : undefined;
    return {
      ...c,
      boxImage: images.get(c.gameId)?.box ?? null,
      versionOnCart: row ? cleanVersionOnCart(row.versionOnCart) : "",
      downloadSize: row && !row.completeOnCart ? cleanDownloadSize(row.downloadSize) : "",
    };
  });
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
