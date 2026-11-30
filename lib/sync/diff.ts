import type { ChangeEventDraft, CurrentRow, Platform } from "@/lib/sheet/types";

/** ASCII unit separator: can't occur in a name key (normalizeName strips control characters). */
export const KEY_SEP = "\u001f";

export function regionKey(platform: Platform, nameKey: string, region: string): string {
  return [platform, nameKey, region].join(KEY_SEP);
}

/** null sorts below every revision number (a key-card-only region). */
const higher = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));

/**
 * Compares the sheet against the highest revision ever seen per game+region.
 * Using a high-water mark (not yesterday's snapshot) means a revision that is
 * lowered by mistake and later restored never alerts twice.
 */
export function diffSnapshot(
  highWater: Map<string, number | null> | null,
  next: CurrentRow[],
): { events: ChangeEventDraft[]; highWater: Map<string, number | null> } {
  const groups = new Map<string, CurrentRow[]>();
  for (const r of next) {
    if (!r.region) continue;
    const key = regionKey(r.platform, r.nameKey, r.region);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  const events: ChangeEventDraft[] = [];
  const updated = new Map(highWater ?? []);
  for (const [key, rows] of groups) {
    const max = rows.reduce<number | null>((m, r) => higher(m, r.revisionNumber), null);
    const { platform, nameKey, region } = rows[0];
    const completeOnCart = rows.some((r) => r.revisionNumber === max && r.completeOnCart);
    if (highWater) {
      if (!highWater.has(key)) {
        events.push({ platform, nameKey, region: region!, kind: "new_region", revisionNumber: max, completeOnCart });
      } else {
        const prev = highWater.get(key) ?? null;
        if (max !== null && (prev === null || max > prev)) {
          events.push({ platform, nameKey, region: region!, kind: "new_revision", revisionNumber: max, completeOnCart });
        }
      }
    }
    updated.set(key, updated.has(key) ? higher(updated.get(key) ?? null, max) : max);
  }
  return { events, highWater: updated };
}
