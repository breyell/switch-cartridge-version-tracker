import type { Party, Platform } from "@/lib/sheet/types";

/** A query-string value as frameworks hand it over: repeated keys arrive as arrays. */
export type RawParam = string | string[] | null | undefined;

/** The first value of a possibly repeated query parameter (`?q=zelda&q=mario` → "zelda"). */
export function firstParam(v: RawParam): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === "string" ? s : undefined;
}

/** Full front-of-cart codes (LA-H-AAAAA-USA, LB-AAACA-EUR-0, LN-AAAAH-JPN-0), not bare product codes. */
export function looksLikeFullCartCode(q: string | undefined): boolean {
  return Boolean(q && /^\s*L[A-Z]\s*-\s*(?:H\s*-\s*)?[A-Z0-9]{5}\s*-\s*[A-Z]{3}/i.test(q));
}

export interface BrowseParams {
  q: string | undefined;
  platform: Platform | undefined;
  party: Party | undefined;
  /** The region as it should appear in links: "USA" is the default and stays out of the URL. */
  regionParam: string;
  /** The region filter applied, if any. */
  region: string | undefined;
  /** The region applied when the URL names none. */
  defaultRegion: string;
  complete: boolean;
  /** The page asked for: a whole number ≥ 1 (not yet clamped to the last page). */
  page: number;
}

/**
 * Browse's filters from its query string, shared with the search box's suggestions so both apply the
 * same defaults. Every parameter tolerates repeats, junk and absence.
 */
export function parseBrowseParams(get: (key: string) => RawParam): BrowseParams {
  const q = firstParam(get("q"));
  const platformRaw = firstParam(get("platform"));
  const partyRaw = firstParam(get("party"));
  const regionRaw = firstParam(get("region"));
  // Browse opens on USA; a pasted full cart code names its own region, so it searches them all.
  const defaultRegion = looksLikeFullCartCode(q) ? "all" : "USA";
  const regionParam = regionRaw === undefined ? defaultRegion : /^[A-Z]{2,5}$/.test(regionRaw) ? regionRaw : "all";
  const pageNum = Number(firstParam(get("page")));
  return {
    q,
    platform: platformRaw === "switch1" || platformRaw === "switch2" ? platformRaw : undefined,
    party: partyRaw === "first" || partyRaw === "third" ? partyRaw : undefined,
    regionParam,
    region: regionParam === "all" ? undefined : regionParam,
    defaultRegion,
    complete: firstParam(get("complete")) === "1",
    page: Number.isFinite(pageNum) && pageNum >= 1 ? Math.min(Math.floor(pageNum), 1_000_000) : 1,
  };
}

/** The page to show: the one asked for, or the last page when it asks for more than exist. */
export function clampPage(page: number, total: number, pageSize: number): number {
  return Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
}
