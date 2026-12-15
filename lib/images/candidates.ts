import type { Platform } from "@/lib/sheet/types";

export type ImageKind = "box" | "cart";

/** One place an image might be found. Lower `rank` is better. */
export interface ImageCandidate {
  source: "gametdb" | "nintendo" | "launchbox" | "igdb";
  region: string;
  url: string;
  /** Where the image is stored in R2. */
  key: string;
  rank: number;
}

/** GameTDB region folders, most preferred first: US, then English-speaking, then the rest. */
export const GAMETDB_REGIONS = ["US", "CA", "EN", "AU", "JA", "DE", "FR", "ES", "IT", "NL", "KO", "ZH", "RU", "MX", "SA"] as const;

/** Sheet regions whose cart codes are tried right after the USA one. */
const ENGLISH_SHEET_REGIONS = new Set(["EUR", "AUS", "UKV", "CAN"]);

/** The 5-character product code in a Switch 1 cart code (`LA-H-ACBAA-USA` → `ACBAA`). Switch 2 codes don't match. */
export function productCode(cartCode: string): string | null {
  return /^LA-H-([A-Z0-9]{5})-/.exec(cartCode)?.[1] ?? null;
}

/** A version's distinct product codes: the USA row's first, then English regions', then the rest. */
export function orderedCodes(rows: { region: string | null; cartCode: string }[]): string[] {
  const tier = (region: string | null) => (region === "USA" ? 0 : region && ENGLISH_SHEET_REGIONS.has(region) ? 1 : 2);
  const codes: string[] = [];
  for (const row of [...rows].sort((a, b) => tier(a.region) - tier(b.region))) {
    const code = productCode(row.cartCode);
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

/** Every GameTDB URL to try for these codes, best first. Region outweighs code, so US art of any code beats JA art. */
export function gametdbCandidates(kind: ImageKind, codes: string[]): ImageCandidate[] {
  // coverM (about 350×570) is big enough to shrink to the stored width; `cover` is only 160 wide.
  const folder = kind === "box" ? "coverM" : "cart";
  const ext = kind === "box" ? "jpg" : "png";
  // Stored as WebP at STORED_WIDTH (shrink.ts). A key's bytes never change, so a new size needs new keys.
  const out: ImageCandidate[] = [];
  GAMETDB_REGIONS.forEach((region, r) => {
    codes.forEach((code, c) => {
      out.push({
        source: "gametdb",
        region,
        url: `https://art.gametdb.com/switch/${folder}/${region}/${code}.${ext}`,
        key: `gametdb/${kind}/${region}/${code}.webp`,
        rank: r * 100 + c,
      });
    });
  });
  return out;
}

/**
 * GameTDB candidates for a version. Switch 2 versions get none: GameTDB has no Switch 2 art and
 * their codes collide with Switch 1 ones (`LB-AAACA` is DK Bananza, GameTDB's `AAACA` is Mario Odyssey).
 */
export function candidatesFor(
  version: { platform: Platform; rows: { region: string | null; cartCode: string }[] },
  kind: ImageKind,
): ImageCandidate[] {
  if (version.platform !== "switch1") return [];
  return gametdbCandidates(kind, orderedCodes(version.rows));
}
