import type { Db } from "@/lib/db/types";
import { shortVersions } from "@/lib/sheet/family";
import type { Party, Platform } from "@/lib/sheet/types";
import { enrichBrowseGames } from "./finder";
import { browseRowHref } from "./links";
import { searchGames } from "./queries";

export type Suggestion = {
  id: number;
  title: string;
  versions: string;
  /** The game page on the edition and region the suggestion describes, as Browse links it. */
  href: string;
  region: string;
  /** The cart code that matched, when the text was a cart code. */
  cartCode: string;
};

export type SuggestFilters = { platform?: Platform; party?: Party; region?: string; hasComplete?: boolean };

/**
 * The best few games for what's been typed so far: Browse's first results for the same text and
 * filters (titles forgiving of typos, and cart codes), each linked to the edition and region shown.
 */
export async function suggestGames(db: Db, q: string, filters: SuggestFilters = {}, limit = 8): Promise<Suggestion[]> {
  const text = q.trim();
  if (text.length < 2) return [];
  const { games } = await searchGames(db, { text, ...filters, page: 1, pageSize: limit });
  const rows = await enrichBrowseGames(db, games, filters);
  return rows.map((g) => ({
    id: g.primaryId,
    title: g.title,
    versions: shortVersions(g.versions.map((v) => v.label)),
    href: browseRowHref(g),
    region: g.shownRegion,
    cartCode: g.match?.cartCode ?? "",
  }));
}
