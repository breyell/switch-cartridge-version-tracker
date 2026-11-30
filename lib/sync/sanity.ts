import { CURRENT_TABS } from "@/lib/sheet/sources";
import type { Snapshot } from "@/lib/sheet/types";

/** Below this fraction of last good row count, a tab is treated as broken. */
const MIN_ROW_RATIO = 0.8;

export function checkSanity(
  next: Snapshot,
  prevCounts: Record<string, number> | null,
): { ok: true } | { ok: false; reason: string } {
  for (const { gid } of CURRENT_TABS) {
    const now = next.rowCounts[gid] ?? 0;
    if (now === 0) return { ok: false, reason: `tab ${gid} has no rows` };
    const before = prevCounts?.[gid];
    if (before && now < before * MIN_ROW_RATIO) {
      return { ok: false, reason: `tab ${gid} dropped from ${before} to ${now} rows (>20%)` };
    }
  }
  return { ok: true };
}
