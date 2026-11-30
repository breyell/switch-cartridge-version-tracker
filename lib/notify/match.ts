export interface MatchEvent {
  id: number;
  gameId: number;
  region: string;
  kind: "new_revision" | "new_region";
  revisionNumber: number | null;
  completeOnCart: boolean;
  createdAt: number;
}

export interface MatchOwned {
  userId: string;
  gameId: number;
  region: string;
  revisionNumber: number | null;
  isKeyCard: boolean;
  createdAt: number;
}

export interface MatchWatch {
  userId: string;
  gameId: number;
  region: string;
  completeOnly: boolean;
  createdAt: number;
}

export interface DigestItem {
  eventId: number;
  gameId: number;
  region: string;
  revisionNumber: number;
  completeOnCart: boolean;
  reason: "owned" | "owned_unknown" | "watch";
}

const PRIORITY: Record<DigestItem["reason"], number> = { owned: 0, owned_unknown: 1, watch: 2 };

/**
 * Decides which change events each user should hear about. Only new revisions
 * alert; carts/watches added after an event don't alert for it; a
 * (user, event) pair appears at most once and never if already sent
 * (`alreadySent` holds "userId:eventId").
 */
export function matchEvents(
  events: MatchEvent[],
  owned: MatchOwned[],
  watches: MatchWatch[],
  alreadySent: Set<string>,
): Map<string, DigestItem[]> {
  const best = new Map<string, DigestItem>();
  const offer = (userId: string, e: MatchEvent, reason: DigestItem["reason"]) => {
    const key = `${userId}:${e.id}`;
    if (alreadySent.has(key)) return;
    const prev = best.get(key);
    if (prev && PRIORITY[prev.reason] <= PRIORITY[reason]) return;
    best.set(key, {
      eventId: e.id, gameId: e.gameId, region: e.region, revisionNumber: e.revisionNumber!, completeOnCart: e.completeOnCart, reason,
    });
  };

  for (const e of events) {
    if (e.kind !== "new_revision" || e.revisionNumber === null) continue;
    const applies = (x: { gameId: number; region: string; createdAt: number }) =>
      x.gameId === e.gameId && x.region === e.region && x.createdAt <= e.createdAt;
    for (const o of owned) {
      if (!applies(o) || o.isKeyCard) continue;
      if (o.revisionNumber === null) offer(o.userId, e, "owned_unknown");
      else if (e.revisionNumber > o.revisionNumber) offer(o.userId, e, "owned");
    }
    for (const w of watches) {
      if (applies(w) && (!w.completeOnly || e.completeOnCart)) offer(w.userId, e, "watch");
    }
  }

  const byUser = new Map<string, DigestItem[]>();
  for (const [key, item] of best) {
    const userId = key.slice(0, key.lastIndexOf(":"));
    byUser.set(userId, [...(byUser.get(userId) ?? []), item]);
  }
  return byUser;
}
