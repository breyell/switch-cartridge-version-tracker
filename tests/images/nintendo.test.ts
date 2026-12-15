import { expect, test } from "vitest";
import { nintendoStoreBox, packShotUrl, physicalProducts, searchText } from "@/lib/images/nintendo";

/** A store page's product records, shaped (and escaped) like nintendo.com's embedded page data. */
function product(sku: string, name: string, opts: { nsuid: string | null; platform?: string; image: string }) {
  const nsuid = opts.nsuid === null ? "null" : `\\"${opts.nsuid}\\"`;
  return (
    `\\"Product:{\\"sku\\":\\"${sku}\\"}\\":{\\"__typename\\":\\"Product\\",\\"compatibility\\":null,\\"nsuid\\":${nsuid},` +
    `\\"name\\":\\"${name}\\",\\"platform\\":{\\"__typename\\":\\"Platform\\",\\"label\\":\\"x\\",\\"code\\":\\"${opts.platform ?? "NINTENDO_SWITCH_2"}\\"},` +
    `\\"productImage\\":{\\"__typename\\":\\"CloudinaryAsset\\",\\"publicId\\":\\"${opts.image}\\"},\\"sku\\":\\"${sku}\\"},`
  );
}

const PZA = "ncom/My Nintendo Store/EN-US/Nintendo Switch 2/Software/PZA/121587-pza-2000x2000";
const pzaPage =
  "<html><script>self.__next_f.push([1,\"" +
  product("7100000001", "Pokémon Legends: Z-A – Nintendo Switch 2 Edition", { nsuid: "70010000000001", image: "store/software/switch2/x/hero" }) +
  product("121587", "Pok\\u00e9mon\\u2122 Legends: Z-A \\u2013 Nintendo Switch\\u2122 2 Edition", { nsuid: null, image: PZA }) +
  product("120001", "Pokémon Legends: Z-A", { nsuid: null, platform: "NINTENDO_SWITCH", image: "ncom/My Nintendo Store/EN-US/Switch/pza-1" }) +
  "\"])</script></html>";

test("finds boxed Switch 2 products only, with names unescaped", () => {
  expect(physicalProducts(pzaPage)).toEqual([{ sku: "121587", name: "Pokémon™ Legends: Z-A – Nintendo Switch™ 2 Edition", image: PZA }]);
});

test("an image not named after its SKU is a promo, not a pack shot", () => {
  const promo = product("121999", "The Legend of Zelda™: Ocarina of Time", {
    nsuid: null, image: "ncom/My Nintendo Store/EN-US/Nintendo Switch 2/Software/The Legend of Zelda Ocarina of Time/1920x1080_Packshot_EN_1",
  });
  expect(physicalProducts(`<script>"${promo}"</script>`)).toEqual([]);
});

test("search text drops the edition and any DLC", () => {
  expect(searchText("Pokemon Legends Z-A - Nintendo Switch 2 Edition + Mega Dimensions")).toBe("Pokemon Legends Z-A");
  expect(searchText("Super Mario Party Jamboree – Nintendo Switch 2 Edition + Jamboree TV")).toBe("Super Mario Party Jamboree");
  expect(searchText("Sonic Racing: Crossworlds Switch 2 Edition")).toBe("Sonic Racing: Crossworlds");
  expect(searchText("Donkey Kong Bananza")).toBe("Donkey Kong Bananza");
});

test("pack shot URLs ask the CDN to trim and resize, with each path part encoded", () => {
  expect(packShotUrl("ncom/My Nintendo Store/EN-US/A + B/1-x")).toBe(
    "https://assets.nintendo.com/image/upload/e_trim/c_limit,w_640/f_jpg/q_auto/ncom/My%20Nintendo%20Store/EN-US/A%20%2B%20B/1-x",
  );
});

/** Store search and pages stub: records what was asked for. */
function store(hits: object[] | number, pages: Record<string, string | number>) {
  const asked: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = String(input);
    asked.push(url);
    if (url.includes("algolia.net")) return typeof hits === "number" ? new Response("", { status: hits }) : Response.json({ hits });
    const p = pages[new URL(url).pathname];
    if (p === undefined) return new Response("", { status: 404 });
    return typeof p === "number" ? new Response("", { status: p }) : new Response(p);
  }) as typeof fetch;
  return { fetcher, asked };
}

const hit = (title: string, url: string, editions = ["Digital", "Physical"]) => ({ title, url, editions, corePlatforms: ["Nintendo Switch 2"] });
const v = (displayName: string) => ({ id: 1, platform: "switch2" as const, displayName });

test("returns the boxed product's pack shot for an exact name match", async () => {
  const s = store([hit("Pokémon™ Legends: Z-A – Nintendo Switch™ 2 Edition", "/us/store/products/pza/")], { "/us/store/products/pza/": pzaPage });
  expect(await nintendoStoreBox(s.fetcher)(v("Pokemon Legends Z-A - Nintendo Switch 2 Edition"))).toEqual([
    { source: "nintendo", region: "US", url: packShotUrl(PZA), key: "nintendo/box/US/121587.webp", rank: 0 },
  ]);
});

test("a + DLC version never borrows the plain edition's box", async () => {
  const s = store([hit("Pokémon™ Legends: Z-A – Nintendo Switch™ 2 Edition", "/us/store/products/pza/")], { "/us/store/products/pza/": pzaPage });
  expect(await nintendoStoreBox(s.fetcher)(v("Pokemon Legends Z-A - Nintendo Switch 2 Edition + Mega Dimensions"))).toEqual([]);
});

test("listings without a physical edition, and Switch 1 versions, cost no page reads", async () => {
  const s = store([hit("Indie Game", "/us/store/products/indie/", ["Digital"])], {});
  expect(await nintendoStoreBox(s.fetcher)(v("Indie Game"))).toEqual([]);
  expect(await nintendoStoreBox(s.fetcher)({ id: 1, platform: "switch1", displayName: "Indie Game" })).toEqual([]);
  expect(s.asked.filter((u) => u.includes("nintendo.com"))).toEqual([]);
});

test("a search or page failure is an error; a page that's gone is skipped", async () => {
  expect(await nintendoStoreBox(store(503, {}).fetcher)(v("X"))).toBe("error");
  expect(await nintendoStoreBox(store([hit("X", "/us/store/products/x/")], { "/us/store/products/x/": 500 }).fetcher)(v("X"))).toBe("error");
  expect(await nintendoStoreBox(store([hit("X", "/us/store/products/x/")], {}).fetcher)(v("X"))).toEqual([]);
});
