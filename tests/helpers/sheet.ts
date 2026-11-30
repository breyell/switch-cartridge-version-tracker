import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_GIDS } from "@/lib/sheet/sources";

/** The fixture CSV for every tab the sync reads, keyed by gid. */
export function fixtureTabs(): Record<string, string> {
  return Object.fromEntries(ALL_GIDS.map((g) => [g, readFileSync(join(import.meta.dirname, "../fixtures", `${g}.csv`), "utf8")]));
}

/** A fetch stub serving `tabs` as CSV; gids listed in `fail` return 500. */
export function sheetFetcher(tabs: Record<string, string>, fail: string[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const gid = new URL(String(input)).searchParams.get("gid")!;
    if (fail.includes(gid)) return new Response("boom", { status: 500 });
    return new Response(tabs[gid], { headers: { "content-type": "text/csv" } });
  }) as typeof fetch;
}
