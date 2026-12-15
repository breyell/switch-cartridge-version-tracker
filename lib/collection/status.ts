export type CartStatus =
  | "up_to_date"
  | "newer_available"
  | "complete_available"
  | "unknown_revision"
  | "not_found"
  | "key_card";

/** Where an owned cart stands against the sheet's revisions for its region. */
export function cartStatus(input: {
  ownedRevision: number | null;
  isKeyCard: boolean;
  gameMissing: boolean;
  regionRows: { revisionNumber: number | null; completeOnCart: boolean }[];
}): CartStatus {
  if (input.gameMissing) return "not_found";
  if (input.isKeyCard) return "key_card";
  const owned = input.ownedRevision;
  if (owned === null) return "unknown_revision";
  const newer = input.regionRows.filter((r) => r.revisionNumber !== null && r.revisionNumber > owned);
  if (newer.some((r) => r.completeOnCart)) return "complete_available";
  return newer.length ? "newer_available" : "up_to_date";
}

export const isBehind = (s: CartStatus) => s === "newer_available" || s === "complete_available";

const UNCHECKED_ONE: Partial<Record<CartStatus, string>> = {
  unknown_revision: "Add your cart’s revision to check it against the latest.",
  key_card: "Your game-key card has no revision to check.",
  not_found: "Your cart’s game is no longer on the sheet.",
};

/**
 * One-line summary of a collection, e.g. "2 of your 3 carts have a newer revision." Only carts with a
 * known revision of a listed game count as up to date: unknown revisions, game-key cards and games
 * gone from the sheet can't be compared, and the summary says so rather than calling them current.
 */
export function collectionSummary(carts: { status: CartStatus }[]): string {
  const total = carts.length;
  if (total === 0) return "You haven’t added any carts yet.";
  const behind = carts.filter((c) => isBehind(c.status)).length;
  const upToDate = carts.filter((c) => c.status === "up_to_date").length;
  const unchecked = total - behind - upToDate;
  if (behind > 0) {
    if (total === 1) return "Your cart has a newer revision.";
    return `${behind} of your ${total} carts ${behind === 1 ? "has" : "have"} a newer revision.`;
  }
  if (unchecked === 0) {
    return total === 1 ? "Your cart is on the latest revision we know of." : `All ${total} of your carts are on the latest revision we know of.`;
  }
  if (total === 1) return UNCHECKED_ONE[carts[0].status] ?? "We can’t check your cart against the latest revision.";
  const cant = `${unchecked} can’t be checked`;
  if (upToDate === 0) return `None of your ${total} carts can be checked against the latest revision.`;
  return `${upToDate} of your ${total} carts ${upToDate === 1 ? "is" : "are"} on the latest revision we know of; ${cant}.`;
}
