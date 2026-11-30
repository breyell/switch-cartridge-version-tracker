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
