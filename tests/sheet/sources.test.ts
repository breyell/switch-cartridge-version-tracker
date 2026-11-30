import { expect, test } from "vitest";
import { CURRENT_TABS, DRM_GID, PAST_TABS, SW2_COMPAT_GID, csvUrl, fetchAllTabs } from "@/lib/sheet/sources";

const allGids = [...CURRENT_TABS.map((t) => t.gid), ...PAST_TABS.map((t) => t.gid), SW2_COMPAT_GID, DRM_GID];

function stubFetch(over: (gid: string) => Response | undefined = () => undefined): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const gid = new URL(String(input)).searchParams.get("gid")!;
    return over(gid) ?? new Response(`csv for ${gid}`, { headers: { "content-type": "text/csv; charset=utf-8" } });
  }) as typeof fetch;
}

test("csvUrl targets the sheet's CSV export for a gid", () => {
  expect(csvUrl("0")).toBe(
    "https://docs.google.com/spreadsheets/d/1CEABCBrPv1tWf89hSZqUunK0JW-sQo8XpxuvZhdtHQs/export?format=csv&gid=0",
  );
});

test("fetchAllTabs returns every tab keyed by gid", async () => {
  const tabs = await fetchAllTabs(stubFetch());
  expect(Object.keys(tabs).sort()).toEqual([...allGids].sort());
  expect(tabs["0"]).toBe("csv for 0");
});

test("fetchAllTabs rejects when one tab fails", async () => {
  await expect(fetchAllTabs(stubFetch((g) => (g === "0" ? new Response("x", { status: 500 }) : undefined)))).rejects.toThrow(/0/);
});

test("fetchAllTabs rejects non-CSV content-type", async () => {
  const html = (g: string) =>
    g === "1882179329" ? new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } }) : undefined;
  await expect(fetchAllTabs(stubFetch(html))).rejects.toThrow(/content-type/);
});
