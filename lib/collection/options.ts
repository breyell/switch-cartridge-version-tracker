import { cleanDownloadSize, formatRevision, formatSoftwareVersion } from "@/lib/sheet/format";
import type { Platform } from "@/lib/sheet/types";
import type { RevisionChoice } from "./collection";
import type { RevisionRow } from "./queries";

export interface RevisionOption {
  value: string;
  label: string;
}

type GameForOptions = { platform: Platform; regions: { region: string; rows: RevisionRow[] }[]; past: RevisionRow[] };

/**
 * Choices for "which revision do you own?" in a region: that region's current
 * revisions, then older revisions (the sheet doesn't say which region those were),
 * then "I don't know", plus "Game-key card" when the region has one (first when
 * the region has nothing else).
 */
export function revisionOptions(game: GameForOptions, region: string): RevisionOption[] {
  const current = game.regions.find((r) => r.region === region)?.rows ?? [];
  const seen = new Set<string>();
  const opts: RevisionOption[] = [];
  const add = (r: RevisionRow, suffix: string, includeDownload: boolean) => {
    if (r.revisionNumber === null || r.isKeyCard) return;
    const value = `known:${r.revisionNumber}:${r.revisionExtra}`;
    if (seen.has(value)) return;
    seen.add(value);
    const extra = r.revisionExtra ? ` ${r.revisionExtra}` : "";
    const formattedVersion = formatSoftwareVersion(r.versionOnCart);
    const version = formattedVersion ? `, ${formattedVersion}` : "";
    const size = includeDownload && !r.completeOnCart ? cleanDownloadSize(r.downloadSize) : "";
    const download = includeDownload ? (r.completeOnCart ? ", complete on cart" : size ? `, ${size} download` : "") : "";
    opts.push({ value, label: `Rev ${formatRevision(r.revisionNumber, game.platform)}${extra}${version}${download}${suffix}` });
  };
  [...current].sort((a, b) => (b.revisionNumber ?? -1) - (a.revisionNumber ?? -1)).forEach((r) => add(r, "", true));
  [...game.past].sort((a, b) => (b.revisionNumber ?? -1) - (a.revisionNumber ?? -1)).forEach((r) => add(r, " (earlier print)", false));
  opts.push({ value: "unknown", label: "I don’t know my revision" });
  const keyCardSize = current.filter((r) => r.isKeyCard).map((r) => cleanDownloadSize(r.downloadSize)).find(Boolean) ?? "";
  const keyCard = { value: "key_card", label: keyCardSize ? `Game-key card (${keyCardSize} download)` : "Game-key card" };
  // Where the region only has key cards, that's what the user owns: make it the default choice.
  if (current.length && current.every((r) => r.isKeyCard)) opts.unshift(keyCard);
  else if (current.some((r) => r.isKeyCard)) opts.push(keyCard);
  return opts;
}

/** Strict parser for the option values above — server actions never trust form input. */
export function parseRevisionChoice(value: string): RevisionChoice | null {
  if (value === "unknown") return { kind: "unknown" };
  if (value === "key_card") return { kind: "key_card" };
  // Print codes are copied from the sheet as written, punctuation included ("59G", "- 51B", "/  00 5X6"):
  // any printable ASCII, capped. They're stored and shown as text, never interpreted.
  const m = /^known:(\d{1,4}):([\x20-\x7E]{0,16})$/.exec(value);
  if (!m) return null;
  return { kind: "known", number: Number(m[1]), extra: m[2] };
}

/** The option value matching what the user owns now, so editing a note never changes the revision. */
export function currentRevisionChoice(cart: { isKeyCard: boolean; revisionNumber: number | null; revisionExtra: string }): string {
  if (cart.isKeyCard) return "key_card";
  if (cart.revisionNumber === null) return "unknown";
  return `known:${cart.revisionNumber}:${cart.revisionExtra}`;
}
