import type { Party, Platform } from "./types";

export const SHEET_ID = "1CEABCBrPv1tWf89hSZqUunK0JW-sQo8XpxuvZhdtHQs";
export const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/htmlview`;

export const CURRENT_TABS: { gid: string; platform: Platform; party: Party }[] = [
  { gid: "0", platform: "switch1", party: "first" },
  { gid: "1882179329", platform: "switch1", party: "third" },
  { gid: "561582322", platform: "switch2", party: "first" },
  { gid: "236361288", platform: "switch2", party: "third" },
];

export const PAST_TABS: { gid: string; platform: Platform }[] = [
  { gid: "609274111", platform: "switch1" },
  { gid: "1855432644", platform: "switch2" },
];

export const SW2_COMPAT_GID = "1502445119";
export const DRM_GID = "644096094";

export const ALL_GIDS = [...CURRENT_TABS.map((t) => t.gid), ...PAST_TABS.map((t) => t.gid), SW2_COMPAT_GID, DRM_GID];

export function csvUrl(gid: string): string {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
}

/**
 * Downloads every tab we use. Rejects if any tab fails or isn't CSV — a private
 * sheet or Google error page comes back as HTML with status 200.
 */
export async function fetchAllTabs(fetcher: typeof fetch = fetch): Promise<Record<string, string>> {
  const entries = await Promise.all(
    ALL_GIDS.map(async (gid) => {
      const res = await fetcher(csvUrl(gid), { redirect: "follow" });
      if (!res.ok) throw new Error(`tab ${gid}: HTTP ${res.status}`);
      const type = res.headers.get("content-type") ?? "";
      if (!type.includes("text/csv")) throw new Error(`tab ${gid}: unexpected content-type "${type}"`);
      return [gid, await res.text()] as const;
    }),
  );
  return Object.fromEntries(entries);
}
