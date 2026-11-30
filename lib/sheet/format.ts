import type { Platform } from "./types";

/** Revision numbers as the sheet writes them: 3 digits on Switch 1, 2 on Switch 2. */
export function formatRevision(n: number, platform: Platform): string {
  return String(n).padStart(platform === "switch1" ? 3 : 2, "0");
}

export const PLATFORM_LABEL: Record<Platform, string> = { switch1: "Switch", switch2: "Switch 2" };
