import { and, countDistinct, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { cartRevision, game } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import { imageKeysFor } from "@/lib/images/queries";
import { rankFamilies } from "@/lib/search/fuzzy";
import { loadSearchEntries } from "@/lib/search/index";
import { shortVersions, versionLabel } from "@/lib/sheet/family";
import { cleanDownloadSize, cleanVersionOnCart, formatRevision } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";

import type { GameListItem } from "./queries";

export interface FinderGame {
  id: number;
  title: string;
  platform: Platform;
  versionLabel: string;
  region: string;
  regions: string[];
  cartCode: string;
  latestRevision: string | null;
  completeOnCart: boolean;
  keyCardOnly: boolean;
  boxImage: string | null;
}

export interface ShowcaseCart {
  gameId: number;
  title: string;
  platform: Platform;
  cartImage: string;
}

export interface FinderResult {
  games: FinderGame[];
  total: number;
}

const REGION_PRIORITY = ["USA", "EUR", "JPN", "AUS", "ASIA", "KOR", "CHT"];

/** Extracts the 5-character Nintendo product code from Switch 1 (LA-H-XXXXX) or Switch 2 (LB-XXXXX) cart codes. */
export function extractCartProductCode(cartCode: string): string | null {
  const m = /^(?:LA-H-|LB-)([A-Z0-9]{5})\b/i.exec(cartCode.trim());
  return m ? m[1].toUpperCase() : null;
}

/**
 * Scores how well a cartridge code matches an alphanumeric-only uppercase query.
 * Returns 0 for non-matches or queries too short to avoid matching generic prefixes like "LA-H" or "USA".
 */
export function scoreCartCodeMatch(cartCode: string, compactQuery: string): number {
  if (!cartCode || cartCode === "???" || compactQuery.length < 4) return 0;
  const codeCompact = cartCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!codeCompact) return 0;
  if (codeCompact === compactQuery) return 3.0;

  const product = extractCartProductCode(cartCode);
  if (product) {
    if (compactQuery === product) return 2.8;
    if (compactQuery.includes(product)) return codeCompact.includes(compactQuery) ? 2.9 : 2.5;
    if (product.startsWith(compactQuery)) return 2.2;
  }

  // Require at least 5 characters for substring matching so "LAH" / "USA" never match every cart.
  if (compactQuery.length >= 5 && codeCompact.includes(compactQuery)) return 2.0;
  return 0;
}

function regionRank(region: string | null | undefined): number {
  if (!region) return REGION_PRIORITY.length;
  const idx = REGION_PRIORITY.indexOf(region);
  return idx === -1 ? REGION_PRIORITY.length : idx;
}

/** The region to show first when the visitor hasn't picked one: USA, then EUR, JPN, … */
export function preferredRegion(regions: string[]): string {
  for (const r of REGION_PRIORITY) {
    if (regions.includes(r)) return r;
  }
  return regions[0] ?? "";
}

type HydrateTarget = { gameId: number; matchedRegion?: string; matchedCartCode?: string };

async function hydrateFinderGames(db: Db, targets: HydrateTarget[]): Promise<FinderGame[]> {
  if (!targets.length) return [];
  const ids = targets.map((t) => t.gameId);
  const [gameRows, revRows, images] = await Promise.all([
    db
      .select({
        id: game.id,
        displayName: game.displayName,
        platform: game.platform,
      })
      .from(game)
      .where(inArray(game.id, ids)),
    db
      .select({
        gameId: cartRevision.gameId,
        region: cartRevision.region,
        revisionNumber: cartRevision.revisionNumber,
        completeOnCart: cartRevision.completeOnCart,
        isKeyCard: cartRevision.isKeyCard,
        cartCode: cartRevision.cartCode,
      })
      .from(cartRevision)
      .where(and(eq(cartRevision.isCurrent, true), inArray(cartRevision.gameId, ids))),
    imageKeysFor(db, ids),
  ]);

  const gamesById = new Map(gameRows.map((g) => [g.id, g]));
  const revsByGame = new Map<number, typeof revRows>();
  for (const r of revRows) {
    const list = revsByGame.get(r.gameId);
    if (list) list.push(r);
    else revsByGame.set(r.gameId, [r]);
  }

  const out: FinderGame[] = [];
  for (const target of targets) {
    const g = gamesById.get(target.gameId);
    if (!g) continue;
    const rows = revsByGame.get(g.id) ?? [];
    const regionSet = [...new Set(rows.map((r) => r.region).filter((r): r is string => Boolean(r)))].sort();
    const chosenRegion =
      target.matchedRegion && regionSet.includes(target.matchedRegion) ? target.matchedRegion : preferredRegion(regionSet);

    const regionRows = chosenRegion ? rows.filter((r) => r.region === chosenRegion) : rows;
    const sortedRegionRows = [...regionRows].sort((a, b) => (b.revisionNumber ?? -1) - (a.revisionNumber ?? -1));
    const bestRow = sortedRegionRows[0];

    // Prefer the highest revision in the chosen region, falling back to any current row on this version.
    const bestRevNum =
      bestRow?.revisionNumber ??
      rows.reduce<number | null>((max, r) => (r.revisionNumber !== null && (max === null || r.revisionNumber > max) ? r.revisionNumber : max), null);

    const validCode = (c: string) => Boolean(c && c !== "???");
    const cartCode =
      (target.matchedCartCode && validCode(target.matchedCartCode) ? target.matchedCartCode : "") ||
      sortedRegionRows.find((r) => validCode(r.cartCode))?.cartCode ||
      rows.find((r) => validCode(r.cartCode))?.cartCode ||
      "";

    const keyCardOnly = rows.length > 0 && rows.every((r) => r.isKeyCard);
    const completeOnCart = regionRows.some((r) => r.completeOnCart) || (!regionRows.length && rows.some((r) => r.completeOnCart));

    out.push({
      id: g.id,
      title: g.displayName,
      platform: g.platform,
      versionLabel: shortVersions([versionLabel(g.platform, g.displayName)]),
      region: chosenRegion,
      regions: regionSet,
      cartCode,
      latestRevision: bestRevNum !== null ? formatRevision(bestRevNum, g.platform) : null,
      completeOnCart,
      keyCardOnly,
      boxImage: images.get(g.id)?.box ?? null,
    });
  }
  return out;
}

type DefaultCandidate = {
  id: number;
  familyKey: string;
  platform: Platform;
};

async function selectDefaultCandidates(db: Db, platform: Platform | undefined, limit: number): Promise<HydrateTarget[]> {
  const fetchForPlatform = async (p: Platform, take: number): Promise<DefaultCandidate[]> => {
    const { results } = await db.$client
      .prepare(
        `SELECT g.id AS id, g.family_key AS familyKey, g.platform AS platform
         FROM game g
         WHERE g.missing_since IS NULL AND g.platform = ?1
         ORDER BY
           EXISTS (SELECT 1 FROM version_image vi WHERE vi.game_id = g.id AND vi.kind = 'box' AND vi.status = 'found') DESC,
           (g.party = 'first') DESC,
           COALESCE((SELECT MAX(cr.revision_number) FROM cart_revision cr WHERE cr.game_id = g.id AND cr.is_current = 1), -1) DESC,
           g.display_name ASC
         LIMIT ?2`,
      )
      .bind(p, take * 3)
      .all<DefaultCandidate>();

    const seen = new Set<string>();
    const picked: DefaultCandidate[] = [];
    for (const row of results) {
      if (seen.has(row.familyKey)) continue;
      seen.add(row.familyKey);
      picked.push(row);
      if (picked.length >= take) break;
    }
    return picked;
  };

  if (platform) {
    return (await fetchForPlatform(platform, limit)).map((r) => ({ gameId: r.id }));
  }

  // Mix Switch 1 and Switch 2 so both revision formats (3-digit & 2-digit) are visible right away.
  const [s1, s2] = await Promise.all([fetchForPlatform("switch1", limit), fetchForPlatform("switch2", limit)]);
  const s2Target = Math.min(s2.length, Math.max(1, Math.floor(limit * 0.375)));
  const s1Target = Math.min(s1.length, limit - s2Target);

  const chosen: DefaultCandidate[] = [];
  const seenFamilies = new Set<string>();
  const pushUnique = (item: DefaultCandidate | undefined) => {
    if (!item || seenFamilies.has(item.familyKey)) return false;
    seenFamilies.add(item.familyKey);
    chosen.push(item);
    return true;
  };

  // Interleave Switch 1 and Switch 2 candidates cleanly.
  let i1 = 0;
  let i2 = 0;
  let added1 = 0;
  let added2 = 0;
  while (chosen.length < limit && (i1 < s1.length || i2 < s2.length)) {
    if (added1 < s1Target && i1 < s1.length) {
      if (pushUnique(s1[i1++])) added1++;
    } else if (i1 < s1.length && i2 >= s2.length) {
      if (pushUnique(s1[i1++])) added1++;
    }
    if (chosen.length >= limit) break;
    if (added2 < s2Target && i2 < s2.length) {
      if (pushUnique(s2[i2++])) added2++;
    } else if (i2 < s2.length && (added1 >= s1Target || i1 >= s1.length)) {
      if (pushUnique(s2[i2++])) added2++;
    }
    if (added1 >= s1Target && added2 >= s2Target) {
      // Backfill remaining slots if deduplication left room.
      if (i1 < s1.length) pushUnique(s1[i1++]);
      else if (i2 < s2.length) pushUnique(s2[i2++]);
      else break;
    }
  }

  return chosen.map((r) => ({ gameId: r.id }));
}

/**
 * Queries the real catalog for the Switch Red Finder homepage.
 * Supports searching by fuzzy game title OR front cartridge code, plus platform filtering.
 */
export async function findFinderGames(
  db: Db,
  options: { q?: string; platform?: Platform; limit?: number } = {},
): Promise<FinderResult> {
  const limit = Math.max(1, Math.min(options.limit ?? 8, 25));
  const q = (options.q ?? "").trim().slice(0, 100);
  const platform = options.platform;

  if (!q) {
    const filters: SQL[] = [isNull(game.missingSince)];
    if (platform) filters.push(eq(game.platform, platform));
    const [[{ total }], targets] = await Promise.all([
      db.select({ total: countDistinct(game.familyKey) }).from(game).where(and(...filters)),
      selectDefaultCandidates(db, platform, limit),
    ]);
    return { games: await hydrateFinderGames(db, targets), total };
  }

  const compactQuery = q.toUpperCase().replace(/[^A-Z0-9]/g, "");

  const [entries, codeRows] = await Promise.all([
    loadSearchEntries(db),
    compactQuery.length >= 4
      ? db.$client
          .prepare(
            `SELECT cr.game_id AS gameId, g.family_key AS familyKey, cr.region AS region, cr.cart_code AS cartCode
             FROM cart_revision cr
             INNER JOIN game g ON g.id = cr.game_id
             WHERE cr.is_current = 1
               AND g.missing_since IS NULL
               AND cr.cart_code != ''
               AND cr.cart_code != '???'
               ${platform ? "AND g.platform = ?2" : ""}
               AND replace(replace(upper(cr.cart_code), '-', ''), ' ', '') LIKE ?1
             LIMIT 100`,
          )
          .bind(...(platform ? [`%${compactQuery}%`, platform] : [`%${compactQuery}%`]))
          .all<{ gameId: number; familyKey: string; region: string | null; cartCode: string }>()
          .then((r) => r.results)
      : Promise.resolve([]),
  ]);

  // Rank cart code matches (best score per family, preferring USA/EUR/JPN on ties).
  const codeMatches = new Map<string, { gameId: number; region?: string; cartCode: string; score: number }>();
  for (const row of codeRows) {
    const score = scoreCartCodeMatch(row.cartCode, compactQuery);
    if (score <= 0) continue;
    const prev = codeMatches.get(row.familyKey);
    const betterRegion = prev && score === prev.score && regionRank(row.region) < regionRank(prev.region);
    if (!prev || score > prev.score || betterRegion) {
      codeMatches.set(row.familyKey, {
        gameId: row.gameId,
        region: row.region ?? undefined,
        cartCode: row.cartCode,
        score,
      });
    }
  }

  const titleMatches = rankFamilies(entries, q, platform ? (e) => e.platform === platform : undefined);

  const combined = new Map<string, { gameId: number; matchedRegion?: string; matchedCartCode?: string; score: number }>();
  for (const [familyKey, m] of codeMatches) {
    combined.set(familyKey, {
      gameId: m.gameId,
      matchedRegion: m.region,
      matchedCartCode: m.cartCode,
      score: m.score + 10, // Direct cartridge code hits always surface first.
    });
  }
  for (const m of titleMatches) {
    if (!combined.has(m.familyKey)) {
      combined.set(m.familyKey, { gameId: m.id, score: m.score });
    }
  }

  const ordered = [...combined.values()].sort((a, b) => b.score - a.score);
  const slice = ordered.slice(0, limit).map(({ gameId, matchedRegion, matchedCartCode }) => ({
    gameId,
    matchedRegion,
    matchedCartCode,
  }));
  const games = await hydrateFinderGames(db, slice);
  return { games, total: ordered.length - (slice.length - games.length) };
}

/** Up to 3 real cartridge images for the Finder hero fan, prioritizing recognizable first-party titles. */
export async function getShowcaseCarts(db: Db, limit = 3): Promise<ShowcaseCart[]> {
  const { results } = await db.$client
    .prepare(
      `SELECT g.id AS gameId, g.display_name AS title, g.platform AS platform, vi.r2_key AS cartImage
       FROM version_image vi
       INNER JOIN game g ON g.id = vi.game_id
       WHERE vi.kind = 'cart' AND vi.status = 'found' AND vi.r2_key IS NOT NULL AND g.missing_since IS NULL
       ORDER BY
         (g.party = 'first') DESC,
         COALESCE((SELECT MAX(cr.revision_number) FROM cart_revision cr WHERE cr.game_id = g.id AND cr.is_current = 1), -1) DESC,
         g.display_name ASC
       LIMIT ?1`,
    )
    .bind(limit)
    .all<ShowcaseCart>();
  return results;
}

/**
 * Matching family keys for a cartridge code query (e.g. "ACBAA", "LA-H-AYL8A-USA", "LB-AAACA"), best
 * match first, with the version and region whose code matched. With `region` or `hasComplete`, only
 * a current row in that region (and complete on the cart) can match, as Browse's filters require.
 */
export async function matchCartCodeFamilies(
  db: Db,
  query: string,
  allowedIds?: Set<number> | null,
  rowFilter: { region?: string; hasComplete?: boolean } = {},
): Promise<{ familyKey: string; id: number; region: string | null; cartCode: string; score: number }[]> {
  const compactQuery = query.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compactQuery.length < 4) return [];
  const binds: unknown[] = [`%${compactQuery}%`];
  let extra = "";
  if (rowFilter.region) {
    binds.push(rowFilter.region);
    extra += ` AND cr.region = ?${binds.length}`;
  }
  if (rowFilter.hasComplete) extra += " AND cr.complete_on_cart = 1 AND cr.is_key_card = 0";
  const { results } = await db.$client
    .prepare(
      `SELECT cr.game_id AS gameId, g.family_key AS familyKey, cr.region AS region, cr.cart_code AS cartCode
       FROM cart_revision cr
       INNER JOIN game g ON g.id = cr.game_id
       WHERE cr.is_current = 1
         AND g.missing_since IS NULL
         AND cr.cart_code != ''
         AND cr.cart_code != '???'
         AND replace(replace(upper(cr.cart_code), '-', ''), ' ', '') LIKE ?1${extra}
       LIMIT 200`,
    )
    .bind(...binds)
    .all<{ gameId: number; familyKey: string; region: string | null; cartCode: string }>();

  const best = new Map<string, { id: number; region: string | null; cartCode: string; score: number }>();
  for (const row of results) {
    if (allowedIds && !allowedIds.has(row.gameId)) continue;
    const score = scoreCartCodeMatch(row.cartCode, compactQuery);
    if (score <= 0) continue;
    const prev = best.get(row.familyKey);
    const betterRegion = prev && score === prev.score && regionRank(row.region) < regionRank(prev.region);
    if (!prev || score > prev.score || betterRegion) {
      best.set(row.familyKey, { id: row.gameId, region: row.region, cartCode: row.cartCode, score });
    }
  }
  return [...best.entries()]
    .sort(([, a], [, b]) => b.score - a.score)
    .map(([familyKey, m]) => ({ familyKey, ...m }));
}

export interface BrowseFinderRow extends GameListItem {
  primaryId: number;
  primaryPlatform: Platform;
  boxImage: string | null;
  cartCode: string;
  latestRevision: string | null;
  /** The region the row describes: the filtered one when this version has it, else the preferred one. */
  shownRegion: string;
  /** Whether the revision shown (the newest in `shownRegion`) is complete on the cart. */
  shownComplete: boolean;
  /** Key-card status of the shown version's listings in `shownRegion`. */
  shownKeyCards: "none" | "some" | "all";
  /** Cleaned software version on cart for the shown revision (empty when unrecorded). */
  shownVersion: string;
  /** Cleaned download size required for the shown revision (empty when complete on cart or unrecorded). */
  shownDownloadSize: string;
}

/**
 * Enriches Browse page rows with box art, representative cart code, and formatted latest revision.
 * Each row describes one edition in one region: the one whose cart code matched a code search, else
 * the first edition with a current row passing the region and complete-on-cart filters.
 */
export async function enrichBrowseGames(
  db: Db,
  games: GameListItem[],
  options: { platform?: Platform; region?: string; hasComplete?: boolean } = {},
): Promise<BrowseFinderRow[]> {
  if (!games.length) return [];
  // Every version that passes the platform filter is a candidate; which one the row shows depends
  // on whether it has the filtered region, so load all their rows first.
  const candidatesOf = (g: GameListItem) => {
    const matching = options.platform ? g.versions.filter((x) => x.platform === options.platform) : [];
    return matching.length ? matching : g.versions;
  };
  const ids = [...new Set(games.flatMap((g) => candidatesOf(g).map((v) => v.id)))];
  const [revRows, images] = await Promise.all([
    db
      .select({
        gameId: cartRevision.gameId,
        region: cartRevision.region,
        revisionNumber: cartRevision.revisionNumber,
        cartCode: cartRevision.cartCode,
        versionOnCart: cartRevision.versionOnCart,
        downloadSize: cartRevision.downloadSize,
        completeOnCart: cartRevision.completeOnCart,
        isKeyCard: cartRevision.isKeyCard,
      })
      .from(cartRevision)
      .where(and(eq(cartRevision.isCurrent, true), inArray(cartRevision.gameId, ids))),
    imageKeysFor(db, ids),
  ]);

  const revsByGame = new Map<number, typeof revRows>();
  for (const r of revRows) {
    const list = revsByGame.get(r.gameId);
    if (list) list.push(r);
    else revsByGame.set(r.gameId, [r]);
  }

  const validCode = (c: string) => Boolean(c && c !== "???");
  const filtered = Boolean(options.region || options.hasComplete);
  // A current row that passes the region and complete-on-cart filters (the same row must pass both).
  const fits = (r: (typeof revRows)[number]) =>
    Boolean(r.region) &&
    (!options.region || r.region === options.region) &&
    (!options.hasComplete || (r.completeOnCart && !r.isKeyCard));

  return games.map((g) => {
    const candidates = candidatesOf(g);
    const matched = g.match ? candidates.find((c) => c.id === g.match!.gameId) : undefined;
    const v =
      matched ||
      (filtered && candidates.find((c) => (revsByGame.get(c.id) ?? []).some(fits))) ||
      candidates[0];
    const primaryId = v.id;
    const primaryPlatform = v.platform;
    const rows = revsByGame.get(primaryId) ?? [];
    const regionSet = [...new Set(rows.map((r) => r.region).filter((r): r is string => Boolean(r)))].sort();
    const fitting = [...new Set(rows.filter(fits).map((r) => r.region as string))];
    const matchedRegion = matched && g.match!.region && regionSet.includes(g.match!.region) ? g.match!.region : "";
    const targetRegion =
      matchedRegion || (filtered && fitting.length ? preferredRegion(fitting) : "") || preferredRegion(regionSet);
    const regionRows = targetRegion ? rows.filter((r) => r.region === targetRegion) : rows;

    // Every fact on the row comes from the shown region's newest print, never from another region
    // or an older print, so the revision and its badges always describe the same cartridge. A
    // region whose revisions aren't recorded shows "Rev ?" rather than borrowing another's.
    const known = regionRows.filter((r) => r.revisionNumber !== null);
    const bestRevNum = known.length ? Math.max(...known.map((r) => r.revisionNumber as number)) : null;
    const shownRows = bestRevNum === null ? regionRows : regionRows.filter((r) => r.revisionNumber === bestRevNum);
    const cartCode =
      shownRows.find((r) => validCode(r.cartCode))?.cartCode || regionRows.find((r) => validCode(r.cartCode))?.cartCode || "";
    const keyRows = shownRows.filter((r) => r.isKeyCard).length;
    const shownComplete = shownRows.some((r) => r.completeOnCart && !r.isKeyCard);
    const realShown = shownRows.filter((r) => !r.isKeyCard);
    const factRows = realShown.length ? realShown : shownRows;
    const shownVersion = factRows.map((r) => cleanVersionOnCart(r.versionOnCart)).find(Boolean) ?? "";
    const shownDownloadSize = shownComplete ? "" : factRows.map((r) => cleanDownloadSize(r.downloadSize)).find(Boolean) ?? "";

    return {
      ...g,
      primaryId,
      primaryPlatform,
      boxImage: images.get(primaryId)?.box ?? null,
      cartCode,
      latestRevision: bestRevNum !== null ? formatRevision(bestRevNum, primaryPlatform) : shownRows.length ? "?" : null,
      shownRegion: targetRegion,
      shownComplete,
      shownKeyCards: keyRows === 0 ? "none" : keyRows === shownRows.length ? "all" : "some",
      shownVersion,
      shownDownloadSize,
    };
  });
}
