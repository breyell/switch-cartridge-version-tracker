import { desc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { familyKey } from "@/lib/sheet/family";
import type { ChangeEventDraft, Snapshot } from "@/lib/sheet/types";
import { KEY_SEP, regionKey } from "./diff";

import type { Db } from "@/lib/db/types";

/** Rows per JSON-chunked statement; keeps each bound JSON value well under D1's 2 MB cap. */
const CHUNK = 400;

const chunks = <T>(items: T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) => items.slice(i * CHUNK, (i + 1) * CHUNK));

/** `json_extract` shorthand for the json_each value column. */
const j = (field: string) => `json_extract(j.value, '$.${field}')`;
const GAME_JOIN = `JOIN game g ON g.platform = ${j("platform")} AND g.name_key = ${j("nameKey")}`;

export async function loadSyncState(
  db: Db,
): Promise<{ prevCounts: Record<string, number> | null; highWater: Map<string, number | null> | null }> {
  const [lastOk] = await db
    .select({ rowCountsJson: schema.syncRun.rowCountsJson })
    .from(schema.syncRun)
    .where(eq(schema.syncRun.status, "ok"))
    .orderBy(desc(schema.syncRun.id))
    .limit(1);
  if (!lastOk) return { prevCounts: null, highWater: null };
  const rows = await db
    .select({
      platform: schema.game.platform,
      nameKey: schema.game.nameKey,
      region: schema.revisionHighWater.region,
      max: schema.revisionHighWater.maxRevisionNumber,
    })
    .from(schema.revisionHighWater)
    .innerJoin(schema.game, eq(schema.game.id, schema.revisionHighWater.gameId));
  return {
    prevCounts: lastOk.rowCountsJson ? JSON.parse(lastOk.rowCountsJson) : null,
    highWater: new Map(rows.map((r) => [regionKey(r.platform, r.nameKey, r.region), r.max])),
  };
}

/**
 * Writes the whole snapshot in ONE D1 batch (atomic). Rows travel as JSON
 * chunks expanded by json_each, so ~4k rows need only a few statements and
 * each row resolves its game_id by join. Games are upserted, never deleted.
 * Returns the ids of the inserted change events.
 */
export async function writeSnapshot(
  db: Db,
  snapshot: Snapshot,
  drafts: ChangeEventDraft[],
  highWater: Map<string, number | null>,
  syncRunId: number,
  now: number,
): Promise<number[]> {
  const d1 = db.$client;
  const stmts: D1PreparedStatement[] = [];

  const games = new Map<string, { platform: string; party: string; nameKey: string; displayName: string; familyKey: string }>();
  for (const r of snapshot.current) {
    const key = `${r.platform}|${r.nameKey}`;
    if (!games.has(key)) games.set(key, { platform: r.platform, party: r.party, nameKey: r.nameKey, displayName: r.displayName, familyKey: familyKey(r.nameKey) });
  }
  for (const part of chunks([...games.values()])) {
    stmts.push(
      d1
        .prepare(
          `INSERT INTO game (platform, party, name_key, display_name, family_key, first_seen_at, last_seen_at, missing_since)
           SELECT ${j("platform")}, ${j("party")}, ${j("nameKey")}, ${j("displayName")}, ${j("familyKey")}, ?2, ?2, NULL
           FROM json_each(?1) j WHERE true
           ON CONFLICT (platform, name_key) DO UPDATE SET last_seen_at = excluded.last_seen_at, missing_since = NULL,
             display_name = excluded.display_name, family_key = excluded.family_key`,
        )
        .bind(JSON.stringify(part), now),
    );
  }
  stmts.push(d1.prepare(`UPDATE game SET missing_since = ?1 WHERE last_seen_at < ?1 AND missing_since IS NULL`).bind(now));

  stmts.push(d1.prepare(`DELETE FROM cart_revision`));
  const revisionInsert = `INSERT INTO cart_revision (game_id, region, revision_number, revision_extra, version_on_cart,
      download_available_raw, download_size, complete_on_cart, is_key_card, cart_code, comments, last_checked_raw, source_gid, is_current)
    SELECT g.id, ${j("region")}, ${j("revisionNumber")}, ${j("revisionExtra")}, ${j("versionOnCart")},
      ${j("downloadAvailableRaw")}, ${j("downloadSize")}, ${j("completeOnCart")}, ${j("isKeyCard")}, ${j("cartCode")}, ${j("comments")},
      ${j("lastCheckedRaw")}, ${j("sourceGid")}, ?2
    FROM json_each(?1) j ${GAME_JOIN}`;
  for (const part of chunks(snapshot.current)) {
    stmts.push(d1.prepare(revisionInsert).bind(JSON.stringify(part.map((r) => ({ ...r, completeOnCart: r.completeOnCart ? 1 : 0, isKeyCard: r.isKeyCard ? 1 : 0 }))), 1));
  }
  const past = snapshot.past.map((r) => ({
    ...r, region: null, downloadAvailableRaw: "", downloadSize: "", completeOnCart: 0, isKeyCard: 0, cartCode: "", lastCheckedRaw: "",
  }));
  for (const part of chunks(past)) stmts.push(d1.prepare(revisionInsert).bind(JSON.stringify(part), 0));

  stmts.push(d1.prepare(`DELETE FROM game_note`));
  for (const part of chunks(snapshot.notes.map((n) => ({ ...n, dataJson: JSON.stringify(n.data) })))) {
    stmts.push(
      d1
        .prepare(
          `INSERT INTO game_note (game_id, kind, data_json)
           SELECT g.id, ${j("kind")}, ${j("dataJson")} FROM json_each(?1) j
           JOIN game g ON g.name_key = ${j("nameKey")} AND (${j("platform")} IS NULL OR g.platform = ${j("platform")})`,
        )
        .bind(JSON.stringify(part)),
    );
  }

  const hw = [...highWater].map(([key, max]) => {
    const [platform, nameKey, region] = key.split(KEY_SEP);
    return { platform, nameKey, region, max };
  });
  for (const part of chunks(hw)) {
    stmts.push(
      d1
        .prepare(
          `INSERT INTO revision_high_water (game_id, region, max_revision_number)
           SELECT g.id, ${j("region")}, ${j("max")} FROM json_each(?1) j ${GAME_JOIN} WHERE true
           ON CONFLICT (game_id, region) DO UPDATE SET max_revision_number = excluded.max_revision_number`,
        )
        .bind(JSON.stringify(part)),
    );
  }

  const eventStmtIndexes: number[] = [];
  for (const part of chunks(drafts.map((d) => ({ ...d, completeOnCart: d.completeOnCart ? 1 : 0 })))) {
    eventStmtIndexes.push(stmts.length);
    stmts.push(
      d1
        .prepare(
          `INSERT INTO change_event (sync_run_id, game_id, region, kind, revision_number, complete_on_cart, created_at)
           SELECT ?2, g.id, ${j("region")}, ${j("kind")}, ${j("revisionNumber")}, ${j("completeOnCart")}, ?3
           FROM json_each(?1) j ${GAME_JOIN} RETURNING id`,
        )
        .bind(JSON.stringify(part), syncRunId, now),
    );
  }

  stmts.push(
    d1
      .prepare(`UPDATE sync_run SET status = 'ok', finished_at = ?2, row_counts_json = ?3, warnings_json = ?4 WHERE id = ?1`)
      .bind(syncRunId, now, JSON.stringify(snapshot.rowCounts), JSON.stringify(snapshot.warnings)),
  );

  const results = await d1.batch<{ id: number }>(stmts);
  return eventStmtIndexes.flatMap((i) => results[i].results.map((r: { id: number }) => r.id));
}
