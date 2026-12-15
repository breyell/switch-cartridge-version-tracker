import { parseBrowseParams } from "@/lib/collection/browse-params";
import { suggestGames } from "@/lib/collection/suggest";
import { getDb } from "@/lib/db/client";

/**
 * Suggestions for the search box: GET /api/search?q=zleda → [{ id, title, versions, href, … }]. Takes
 * Browse's filters (platform, party, region, complete) with Browse's defaults, so a suggestion is
 * always one of the results the search would show, linked the same way.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const p = parseBrowseParams((k) => params.get(k));
  const q = (p.q ?? "").slice(0, 100);
  const suggestions = await suggestGames(getDb(), q, {
    platform: p.platform,
    party: p.party,
    region: p.region,
    hasComplete: p.complete,
  });
  return Response.json(suggestions, { headers: { "cache-control": "public, max-age=60" } });
}
