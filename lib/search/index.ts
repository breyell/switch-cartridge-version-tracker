import { isNull } from "drizzle-orm";
import { game } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import type { SearchEntry } from "./fuzzy";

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
