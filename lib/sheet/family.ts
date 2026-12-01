import type { Platform } from "./types";

/** Names too different to match by rule, keyed by their rule-based family key. */
const ALIASES: Record<string, string> = {
  "dave the diver anniversary edition": "dave the diver",
  "dave the diver complete edition": "dave the diver",
  "rune factory guardians of azuma earth dancer edition": "rune factory guardians of azuma",
};

const SWITCH2_EDITION = /[\s:-]*(nintendo\s+)?switch\s*2\s+edition\b.*$/;

/**
 * Groups versions of one game: the Switch 1 cart, its Switch 2 Edition and any
 * "Switch 2 Edition + DLC" bundle share a key. Takes a `normalizeName` key.
 * Only text after "Switch 2 Edition" is treated as DLC — "+" alone is part of many titles.
 */
export function familyKey(nameKey: string): string {
  const key = nameKey
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(SWITCH2_EDITION, "")
    .replace(/[^\p{L}\p{N}+]+/gu, " ")
    .trim();
  return ALIASES[key] ?? key;
}

/** Section heading for one version, e.g. "Nintendo Switch 2 Edition + Star-Crossed World". */
export function versionLabel(platform: Platform, displayName: string): string {
  if (platform === "switch1") return "Nintendo Switch";
  const m = /(?:nintendo\s+)?switch\s+2\s+edition(.*)$/i.exec(displayName);
  if (!m) return "Nintendo Switch 2";
  const rest = m[1].replace(/\s+/g, " ").trim();
  return rest ? `Nintendo Switch 2 Edition ${rest}` : "Nintendo Switch 2 Edition";
}

/** Versions for a one-line list: "Switch · Switch 2 Edition" (DLC bundles fold into their edition). */
export function shortVersions(labels: string[]): string {
  return [...new Set(labels.map((l) => l.replace(/^Nintendo /, "").replace(/\s+\+.*$/, "")))].join(" · ");
}

/** A group's display title: its shortest name (usually the base game), ties broken alphabetically. */
export function groupTitle(names: string[]): string {
  return [...names].sort((a, b) => a.length - b.length || a.localeCompare(b))[0] ?? "";
}
