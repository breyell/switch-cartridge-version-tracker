import { normalizeName } from "@/lib/sheet/normalize";
import type { Platform } from "@/lib/sheet/types";

/** "Nintendo Switch 2 Edition", or just "Nintendo Switch 2" as some boxed products put it. */
const SWITCH2_EDITION = /(?:nintendo\s+)?switch\s*2(?:\s+edition)?\b/g;

/**
 * Key for matching a version to another site's product by name, exact product only: case, accents,
 * ™ and punctuation don't count, but every word does, including a "+ DLC" bundle's extra. On
 * Switch 2 the words "Nintendo Switch 2 (Edition)" are dropped, since a Switch 2 product is that
 * edition whether or not its name says so; the DLC after them still has to match.
 */
export function productKey(name: string, platform: Platform): string {
  let key = normalizeName(name).normalize("NFD").replace(/\p{M}/gu, "").replace(/&/g, " and ");
  if (platform === "switch2") key = key.replace(SWITCH2_EDITION, " ");
  return key.replace(/[^a-z0-9+]+/g, "");
}
