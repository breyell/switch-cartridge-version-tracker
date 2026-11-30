import type { CurrentRow, Snapshot } from "@/lib/sheet/types";

/** A current-tab row with sensible defaults, for building test snapshots. */
export function row(over: Partial<CurrentRow> = {}): CurrentRow {
  return {
    platform: "switch1",
    party: "first",
    nameKey: "test game",
    displayName: "Test Game",
    region: "EUR",
    revisionNumber: 1,
    revisionExtra: "",
    versionOnCart: "1.0.0",
    downloadAvailableRaw: "Yes",
    downloadSize: "1 GB",
    completeOnCart: false,
    isKeyCard: false,
    cartCode: "LA-H-TEST-EUR",
    comments: "",
    lastCheckedRaw: "",
    sourceGid: "0",
    ...over,
  };
}

export function snapshot(current: CurrentRow[], rowCounts?: Record<string, number>): Snapshot {
  const counts = rowCounts ?? { "0": 0, "1882179329": 0, "561582322": 0, "236361288": 0 };
  if (!rowCounts) for (const r of current) counts[r.sourceGid] = (counts[r.sourceGid] ?? 0) + 1;
  return { current, past: [], notes: [], warnings: [], rowCounts: counts };
}
