import { isNull } from "drizzle-orm";
import { game } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import { groupTitle, shortVersions, versionLabel } from "@/lib/sheet/family";
import { rankFamilies, type SearchEntry } from "./fuzzy";

const TTL_MS = 5 * 60_000;
// Keyed by the D1 binding, which stays the same object across requests in an isolate; the
// drizzle wrapper around it is created fresh for every request.
const cache = new WeakMap<object, { at: number; entries: SearchEntry[] }>();

/** Every version still on the sheet, as searched. Cached for 5 minutes per database (the sheet syncs daily). */
export async function loadSearchEntries(db: Db): Promise<SearchEntry[]> {
  const hit = cache.get(db.$client);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.entries;
  const entries = await db
    .select({ id: game.id, familyKey: game.familyKey, name: game.displayName, platform: game.platform })
    .from(game)
    .where(isNull(game.missingSince));
  cache.set(db.$client, { at: Date.now(), entries });
  return entries;
}

export type Suggestion = { id: number; title: string; versions: string };

/** The best few games for what's been typed so far: title and versions of each, linked by its best-matching version. */
export async function suggestGames(db: Db, q: string, limit = 8): Promise<Suggestion[]> {
  if (q.trim().length < 2) return [];
  const entries = await loadSearchEntries(db);
  return rankFamilies(entries, q)
    .slice(0, limit)
    .map((r) => {
      const versions = entries
        .filter((e) => e.familyKey === r.familyKey)
        .sort((a, b) => (a.platform === b.platform ? 0 : a.platform === "switch1" ? -1 : 1) || a.id - b.id);
      return { id: r.id, title: groupTitle(versions.map((v) => v.name)), versions: shortVersions(versions.map((v) => versionLabel(v.platform, v.name))) };
    });
}
