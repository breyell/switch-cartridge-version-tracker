import { getDb } from "@/lib/db/client";
import { suggestGames } from "@/lib/search/index";

/** Suggestions for the search box: GET /api/search?q=zleda → [{ id, title, versions }]. */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 100);
  return Response.json(await suggestGames(getDb(), q), { headers: { "cache-control": "public, max-age=60" } });
}
