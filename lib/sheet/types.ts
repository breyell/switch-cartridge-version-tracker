export type Platform = "switch1" | "switch2";
export type Party = "first" | "third";

export interface CurrentRow {
  platform: Platform;
  party: Party;
  nameKey: string;
  displayName: string;
  region: string | null;
  revisionNumber: number | null;
  revisionExtra: string;
  versionOnCart: string;
  downloadAvailableRaw: string;
  downloadSize: string;
  completeOnCart: boolean;
  /** Game-key card: the cart only unlocks a download. */
  isKeyCard: boolean;
  cartCode: string;
  comments: string;
  lastCheckedRaw: string;
  sourceGid: string;
}

export interface PastRow {
  platform: Platform;
  nameKey: string;
  displayName: string;
  revisionNumber: number | null;
  revisionExtra: string;
  versionOnCart: string;
  comments: string;
  sourceGid: string;
}

export interface GameNote {
  platform: Platform | null;
  nameKey: string;
  kind: "sw2_compat" | "drm";
  data: Record<string, string>;
}

export interface Snapshot {
  current: CurrentRow[];
  past: PastRow[];
  notes: GameNote[];
  warnings: string[];
  rowCounts: Record<string, number>;
}

export interface ChangeEventDraft {
  platform: Platform;
  nameKey: string;
  region: string;
  kind: "new_revision" | "new_region";
  revisionNumber: number | null;
  completeOnCart: boolean;
}

/** The sheet's shape changed in a way we can't safely interpret. */
export class SheetFormatError extends Error {
  override name = "SheetFormatError";
}
