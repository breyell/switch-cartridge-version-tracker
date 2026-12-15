import type { ImageCandidate } from "./candidates";
import { productKey } from "./match";
import type { BoxFinder } from "./run";

/**
 * The search nintendo.com's own store pages use (Algolia, with the public search-only key embedded
 * in those pages). Undocumented: if Nintendo changes it, lookups return "error" and are retried daily.
 */
const SEARCH_URL = "https://u3b6gr4ua3-dsn.algolia.net/1/indexes/store_game_en_us/query";
const SEARCH_HEADERS = { "x-algolia-application-id": "U3B6GR4UA3", "x-algolia-api-key": "a29c6927638bfd8cee23993e51e721c9" };
/** Store listings whose pages are read per version, best title match first. */
const MAX_PAGES = 2;
/** Outbound requests one lookup can make: the search plus its pages. */
export const NINTENDO_LOOKUP_COST = 1 + MAX_PAGES;

type Hit = { title: string; url: string; editions?: string[]; corePlatforms?: string[] };

/**
 * Switch 2 box art from the US My Nintendo Store: the boxed ("Physical Edition") product's pack
 * shot, front-on with its white margin trimmed by Nintendo's image CDN. Exact product only: the
 * boxed product's own name must match the version's, so a "+ DLC" bundle never borrows the plain
 * edition's box. "error" means the store couldn't be read; try again the next day.
 */
export function nintendoStoreBox(fetcher: typeof fetch): BoxFinder {
  return async (version) => {
    if (version.platform !== "switch2") return [];
    const want = productKey(version.displayName, "switch2");
    const hits = await search(fetcher, searchText(version.displayName));
    if (hits === "error") return "error";
    const listings = hits
      .filter((h) => h.corePlatforms?.includes("Nintendo Switch 2") && h.editions?.includes("Physical") && h.url?.startsWith("/us/store/products/"))
      .sort((a, b) => Number(productKey(b.title, "switch2") === want) - Number(productKey(a.title, "switch2") === want))
      .slice(0, MAX_PAGES);
    for (const listing of listings) {
      const html = await page(fetcher, listing.url);
      if (html === "error") return "error";
      if (html === "gone") continue;
      const boxed = physicalProducts(html).find((p) => productKey(p.name, "switch2") === want);
      if (boxed) {
        return [{
          source: "nintendo",
          region: "US",
          url: packShotUrl(boxed.image),
          key: `nintendo/box/US/${boxed.sku}.webp`,
          rank: 0,
        } satisfies ImageCandidate];
      }
    }
    return [];
  };
}

/** What to type into the store search: the name without "Nintendo Switch 2 Edition" or its DLC. */
export function searchText(displayName: string): string {
  return displayName.split(/\s+[-–—]?\s*(?:nintendo\s+)?switch\s*2\s+edition/i)[0].split(/\s\+\s/)[0].trim();
}

/** Boxed products on a store page: no eShop id, a My Nintendo Store image, Switch 2. */
export function physicalProducts(html: string): { sku: string; name: string; image: string }[] {
  const text = html.replace(/\\"/g, '"');
  const out: { sku: string; name: string; image: string }[] = [];
  const starts = [...text.matchAll(/"Product:\{"sku":"(\d+)"\}":\{"__typename":"Product"/g)];
  starts.forEach((m, i) => {
    const body = text.slice(m.index, starts[i + 1]?.index ?? m.index + 20_000);
    const name = /"name":"((?:[^"\\]|\\.)*)"/.exec(body)?.[1];
    const image = /"productImage":\{"__typename":"CloudinaryAsset","publicId":"(ncom\/My Nintendo Store\/[^"]+)"/.exec(body)?.[1];
    // The product's own fields come first in its record, so the first match is its own.
    const physical = /"nsuid":(null|"[^"]*")/.exec(body)?.[1] === "null" && /"platform":\{"__typename":"Platform","label":"[^"]*","code":"([A-Z0-9_]+)"/.exec(body)?.[1] === "NINTENDO_SWITCH_2";
    // Pack shots are named after their SKU ("121485-…-2000x2000"); anything else, such as a 16:9
    // "1920x1080_Packshot" promo with award badges, is not a box photo.
    const packShot = image !== undefined && unescape(image).split("/").pop()!.startsWith(`${m[1]}-`);
    if (name && image && physical && packShot && !out.some((p) => p.sku === m[1])) out.push({ sku: m[1], name: unescape(name), image: unescape(image) });
  });
  return out;
}

/** Nintendo's CDN trims the pack shot's white margin and sends a JPEG twice the stored width. */
export function packShotUrl(publicId: string): string {
  return `https://assets.nintendo.com/image/upload/e_trim/c_limit,w_640/f_jpg/q_auto/${publicId.split("/").map(encodeURIComponent).join("/")}`;
}

const unescape = (s: string) => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(Number.parseInt(h, 16))).replace(/\\(.)/g, "$1");

async function search(fetcher: typeof fetch, query: string): Promise<Hit[] | "error"> {
  try {
    const res = await fetcher(SEARCH_URL, {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: { ...SEARCH_HEADERS, "content-type": "application/json" },
      body: JSON.stringify({ query, hitsPerPage: 10, facetFilters: [["corePlatforms:Nintendo Switch 2"]] }),
    });
    if (res.status !== 200) return logged("search", `HTTP ${res.status}`);
    const json = (await res.json()) as { hits?: Hit[] };
    return Array.isArray(json.hits) ? json.hits : logged("search", "no hits array");
  } catch (e) {
    return logged("search", String(e));
  }
}

/** A store page's HTML; "gone" when the listing no longer exists. */
async function page(fetcher: typeof fetch, path: string): Promise<string | "gone" | "error"> {
  try {
    const res = await fetcher(`https://www.nintendo.com${path}`, {
      signal: AbortSignal.timeout(20_000),
      headers: { "user-agent": "cart-revisions-image-cache" },
    });
    if (res.status === 404 || res.status === 410) {
      await res.body?.cancel().catch(() => {});
      return "gone";
    }
    if (res.status !== 200) return logged(path, `HTTP ${res.status}`);
    return await res.text();
  } catch (e) {
    return logged(path, String(e));
  }
}

function logged(what: string, reason: string): "error" {
  console.warn(JSON.stringify({ event: "nintendo_store_error", what, reason }));
  return "error";
}
