import type { Platform } from "./types";

/** Revision numbers as the sheet writes them: 3 digits on Switch 1, 2 on Switch 2. */
export function formatRevision(n: number, platform: Platform): string {
  return String(n).padStart(platform === "switch1" ? 3 : 2, "0");
}

export const PLATFORM_LABEL: Record<Platform, string> = { switch1: "Switch", switch2: "Switch 2" };

const UNKNOWN_CELL = /^(?:-|n\/a|m\/a|na|\?+|unknown)$/i;

/** Strips blank or sentinel ("-", "N/A", "???", "Unknown") version cells from the sheet. */
export function cleanVersionOnCart(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  if (!v || UNKNOWN_CELL.test(v)) return "";
  return v;
}

/** Formats a software version for display ("1.8.0" -> "v1.8.0", "V1.2.21.1" -> "v1.2.21.1", "BUILD-010003" -> "BUILD-010003"). */
export function formatSoftwareVersion(raw: string | null | undefined): string | null {
  const v = cleanVersionOnCart(raw);
  if (!v) return null;
  if (/^\d/.test(v)) return `v${v}`;
  if (/^v\d/i.test(v)) return `v${v.slice(1)}`;
  return v;
}

/** Strips blank, sentinel, or non-numeric download-size cells from the sheet. */
export function cleanDownloadSize(raw: string | null | undefined): string {
  const v = (raw ?? "").trim();
  if (!v || UNKNOWN_CELL.test(v) || !/\d/.test(v)) return "";
  return v;
}
