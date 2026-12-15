import type { Platform } from "@/lib/sheet/types";
import type { ImageCandidate, ImageKind } from "./candidates";
import { productKey } from "./match";

/** [kind, LaunchBox region name, file name], as scripts/launchbox-index.ts writes them. */
export type LaunchboxImage = [kind: ImageKind, region: string, file: string];
export type LaunchboxIndex = Record<Platform, Record<string, LaunchboxImage[]>>;

/** LaunchBox images rank after every GameTDB one, so they only fill gaps and never replace GameTDB art. */
export const LAUNCHBOX_RANK = 10_000;

/** LaunchBox region names as the two-letter codes stored in `version_image.region` and R2 keys. */
const REGION_CODES: Record<string, string> = {
  "North America": "US", "United States": "US", Canada: "CA",
  "United Kingdom": "EN", Europe: "EN", Australia: "AU", Oceania: "AU", World: "WO",
  Japan: "JA", Germany: "DE", France: "FR", Spain: "ES", Italy: "IT", "The Netherlands": "NL",
  Korea: "KO", China: "ZH", "Hong Kong": "ZH", Asia: "ZH", Russia: "RU",
};
/** Most preferred first, as with GameTDB: US, then English-speaking, then the rest; XX is any other region. */
const REGION_ORDER = ["US", "CA", "EN", "AU", "WO", "JA", "DE", "FR", "ES", "IT", "NL", "KO", "ZH", "RU", "XX"];

export type LaunchboxLookup = (version: { platform: Platform; displayName: string }, kind: ImageKind) => Promise<ImageCandidate[]>;

/**
 * Candidates from a LaunchBox index, matched by exact product name (see productKey). Switch 1 carts
 * are never taken from it: many there are mock-ups with made-up cart codes ("NX-X-SWITCH-USA"),
 * which mislead on a site about cart codes, and GameTDB has Switch 1 carts by product code anyway.
 */
export function launchboxLookup(load: () => Promise<LaunchboxIndex>): LaunchboxLookup {
  let byKey: Promise<Record<Platform, Map<string, LaunchboxImage[]>>> | null = null;
  return async (version, kind) => {
    if (version.platform === "switch1" && kind === "cart") return [];
    byKey ??= load().then((index) => ({ switch1: keyed(index.switch1, "switch1"), switch2: keyed(index.switch2, "switch2") }));
    const images = (await byKey)[version.platform].get(productKey(version.displayName, version.platform)) ?? [];
    return images
      .filter(([k]) => k === kind)
      .map(([, regionName, file], i) => {
        const region = REGION_CODES[regionName] ?? "XX";
        const stem = file.replace(/\.[a-z0-9]+$/i, "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 60);
        return {
          source: "launchbox" as const,
          region,
          url: `https://images.launchbox-app.com/${encodeURIComponent(file)}`,
          key: `launchbox/${kind}/${region}/${stem}.webp`,
          rank: LAUNCHBOX_RANK + REGION_ORDER.indexOf(region) * 100 + i,
        };
      })
      .filter((c) => /\/[a-z0-9_-]+\.webp$/.test(c.key));
  };
}

function keyed(names: Record<string, LaunchboxImage[]>, platform: Platform): Map<string, LaunchboxImage[]> {
  const map = new Map<string, LaunchboxImage[]>();
  for (const [name, images] of Object.entries(names)) {
    const key = productKey(name, platform);
    // Two LaunchBox entries with the same key (a game and its re-release) can't be told apart: use neither.
    // A game's alternate names carry copies of its own list, which is no conflict.
    const seen = map.get(key);
    map.set(key, seen && !sameImages(seen, images) ? [] : images);
  }
  return map;
}

const sameImages = (a: LaunchboxImage[], b: LaunchboxImage[]) => a.length === b.length && a.every((x, i) => x[2] === b[i][2]);

/** The index bundled with the app, loaded on first use so pages never pay for parsing it. */
export const launchboxCandidates: LaunchboxLookup = launchboxLookup(
  // JSON tuples are typed as plain arrays; the shape is the one scripts/launchbox-index.ts writes.
  async () => (await import("./launchbox-index.json")).default as unknown as LaunchboxIndex,
);
