import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { cartRevision, game } from "@/lib/db/schema";
import { clampPage, firstParam, looksLikeFullCartCode, parseBrowseParams } from "@/lib/collection/browse-params";
import { addOwnedCart, enrichCollectionForLedger, getCollection } from "@/lib/collection/collection";
import { enrichBrowseGames } from "@/lib/collection/finder";
import { initialRegion } from "@/lib/collection/initial-region";
import { enrichChangeEvents, recentChanges, searchGames } from "@/lib/collection/queries";
import { suggestGames } from "@/lib/collection/suggest";
import type { Db } from "@/lib/db/types";
import { createTestDb, type TestDb } from "../helpers/db";
import { seedEvent, seedUser } from "../helpers/seed";

type Rev = { region: string | null; rev: number | null; code?: string; complete?: boolean; key?: boolean; version?: string; size?: string; current?: boolean };

async function seedVersion(db: Db, name: string, familyKey: string, platform: "switch1" | "switch2", revs: Rev[], party: "first" | "third" = "first") {
  const [g] = await db
    .insert(game)
    .values({ platform, party, nameKey: name.toLowerCase(), displayName: name, familyKey, firstSeenAt: 0, lastSeenAt: 0 })
    .returning();
  for (const r of revs) {
    await db.insert(cartRevision).values({
      gameId: g.id,
      region: r.region,
      revisionNumber: r.rev,
      cartCode: r.code ?? "",
      completeOnCart: r.complete ?? false,
      isKeyCard: r.key ?? false,
      versionOnCart: r.version ?? "",
      downloadSize: r.size ?? "",
      sourceGid: "0",
      isCurrent: r.current ?? true,
    });
  }
  return g.id;
}

let t: TestDb;
const ids: Record<string, number> = {};

beforeAll(async () => {
  t = await createTestDb();
  const db = t.db;
  ids.botw1 = await seedVersion(db, "The Legend of Zelda: Breath of the Wild", "botw", "switch1", [
    { region: "USA", rev: 3, code: "LA-H-AAAAA-USA" },
    { region: "EUR", rev: 3, code: "LA-H-AAAAA-EUR" },
    { region: "JPN", rev: 3, code: "LA-H-AAAAA-JPN" },
  ]);
  ids.botw2 = await seedVersion(db, "The Legend of Zelda: Breath of the Wild – Nintendo Switch 2 Edition", "botw", "switch2", [
    { region: "USA", rev: 0, code: "LN-AAAAH-USA-0" },
    { region: "EUR", rev: 1, code: "LN-AAAAH-EUR-0" },
  ]);
  ids.bayo = await seedVersion(db, "Bayonetta 3", "bayonetta 3", "switch1", [
    { region: "USA", rev: 0, code: "LA-H-AXB7A-USA" },
    { region: "MSE", rev: 2, code: "LA-H-AXB7A-USA", complete: true },
    { region: "EUR", rev: 1, code: "LA-H-AXB7A-EUR" },
  ]);
  ids.messenger = await seedVersion(db, "The Messenger", "the messenger", "switch1", [
    { region: "USA", rev: 0, code: "LA-H-AQ7PE-USA", complete: true, version: "1.0.0", size: "N/A" },
    { region: "USA", rev: 1, code: "LA-H-AQ7PA-USA", version: "1.1.0", size: "350 MB" },
    { region: "EUR", rev: 0, code: "LA-H-AQ7PE-EUR", complete: true, version: "1.0.0", size: "N/A" },
  ], "third");
  ids.zeldaJpn = await seedVersion(db, "Zelda Japan Only", "zelda japan only", "switch1", [{ region: "JPN", rev: 0, code: "LA-H-ZZZZZ-JPN" }]);
});
afterAll(async () => t.dispose());

describe("1. exact cart-code matches keep their edition and region", () => {
  test("a Switch 1 code opens the Switch 1 edition, not the family's Switch 2 edition", async () => {
    const { games } = await searchGames(t.db, { text: "LA-H-AAAAA-USA", region: "USA", page: 1 });
    expect(games[0].match).toMatchObject({ gameId: ids.botw1, region: "USA" });
    const [row] = await enrichBrowseGames(t.db, games, { region: "USA" });
    expect(row).toMatchObject({ primaryId: ids.botw1, primaryPlatform: "switch1", shownRegion: "USA", cartCode: "LA-H-AAAAA-USA", latestRevision: "003" });
  });

  test("with every region, a EUR code shows EUR", async () => {
    const { games } = await searchGames(t.db, { text: "LA-H-AAAAA-EUR", page: 1 });
    const [row] = await enrichBrowseGames(t.db, games, {});
    expect(row).toMatchObject({ primaryId: ids.botw1, shownRegion: "EUR", cartCode: "LA-H-AAAAA-EUR" });
  });

  test("a code from another region doesn't pass an explicit region filter", async () => {
    const { total } = await searchGames(t.db, { text: "LA-H-AAAAA-EUR", region: "USA", page: 1 });
    expect(total).toBe(0);
  });

  test("a pasted full cart code defaults Browse to every region", () => {
    expect(parseBrowseParams((k) => ({ q: "LA-H-AAAAA-EUR" })[k])).toMatchObject({ region: undefined, defaultRegion: "all" });
    expect(parseBrowseParams((k) => ({ q: "LB-AAACA-EUR-0" })[k]).region).toBeUndefined();
    expect(parseBrowseParams((k) => ({ q: "zelda" })[k])).toMatchObject({ region: "USA", defaultRegion: "USA" });
    // An explicit region still wins.
    expect(parseBrowseParams((k) => ({ q: "LA-H-AAAAA-EUR", region: "USA" })[k]).region).toBe("USA");
    expect(looksLikeFullCartCode("AAAAA")).toBe(false);
  });
});

describe("2. region and complete apply to the same row", () => {
  test("Bayonetta 3 isn't complete in USA just because MSE is", async () => {
    const { games, total } = await searchGames(t.db, { region: "USA", hasComplete: true, page: 1 });
    expect(total).toBe(1);
    expect(games.map((g) => g.title)).toEqual(["The Messenger"]);
    expect((await searchGames(t.db, { text: "bayonetta", region: "USA", hasComplete: true, page: 1 })).total).toBe(0);
  });

  test("complete alone shows the region that has the complete print", async () => {
    const { games } = await searchGames(t.db, { text: "bayonetta", hasComplete: true, page: 1 });
    const [row] = await enrichBrowseGames(t.db, games, { hasComplete: true });
    expect(row).toMatchObject({ primaryId: ids.bayo, shownRegion: "MSE", latestRevision: "002", shownComplete: true });
  });

  test("complete + region shows that region", async () => {
    const { games } = await searchGames(t.db, { region: "MSE", hasComplete: true, page: 1 });
    const [row] = await enrichBrowseGames(t.db, games, { region: "MSE", hasComplete: true });
    expect(row).toMatchObject({ primaryId: ids.bayo, shownRegion: "MSE" });
  });

  test("a code search with complete on matches only a complete row", async () => {
    const res = await searchGames(t.db, { text: "LA-H-AQ7PA-USA", hasComplete: true, page: 1 });
    expect(res.games.find((g) => g.match)).toBeUndefined();
  });
});

describe("4. ledger latest complete reflects the latest revision", () => {
  test("The Messenger USA: 000 complete, 001 not", async () => {
    await seedUser(t.db, "ledger");
    await addOwnedCart(t.db, "ledger", { gameId: ids.messenger, region: "USA", revision: { kind: "known", number: 0, extra: "" } });
    await addOwnedCart(t.db, "ledger", { gameId: ids.messenger, region: "EUR", revision: { kind: "known", number: 0, extra: "" } });
    const ledger = await enrichCollectionForLedger(t.db, await getCollection(t.db, "ledger"));
    const usa = ledger.find((c) => c.region === "USA")!;
    const eur = ledger.find((c) => c.region === "EUR")!;
    expect(usa).toMatchObject({
      latestRevision: 1,
      latestVersionOnCart: "1.1.0",
      latestDownloadSize: "350 MB",
      latestCompleteOnCart: false,
      ownedVersionOnCart: "1.0.0",
      ownedCompleteOnCart: true,
      ownedDownloadSize: "",
    });
    expect(eur).toMatchObject({
      latestRevision: 0,
      latestVersionOnCart: "1.0.0",
      latestDownloadSize: "",
      latestCompleteOnCart: true,
    });
  });
});

describe("7. change events never borrow a newer print's version", () => {
  test("a superseded revision shows no version; an exact match does", async () => {
    await seedEvent(t.db, ids.messenger, { region: "USA", revisionNumber: 0, createdAt: 5000 });
    await seedEvent(t.db, ids.messenger, { region: "USA", revisionNumber: 1, createdAt: 6000 });
    await seedEvent(t.db, ids.messenger, { region: "USA", revisionNumber: 7, createdAt: 7000 });
    await seedEvent(t.db, ids.messenger, { region: "USA", kind: "new_region", revisionNumber: null, createdAt: 8000 });
    const enriched = await enrichChangeEvents(t.db, await recentChanges(t.db, 10));
    const by = (n: number | null) => enriched.find((c) => c.gameId === ids.messenger && c.revisionNumber === n)!;
    expect(by(1)).toMatchObject({ versionOnCart: "1.1.0", downloadSize: "350 MB" });
    expect(by(0)).toMatchObject({ versionOnCart: "1.0.0", downloadSize: "" }); // rev 000 is still a current USA row
    expect(by(7)).toMatchObject({ versionOnCart: "", downloadSize: "" });
    expect(by(null)).toMatchObject({ versionOnCart: "", downloadSize: "" });
  });
});

describe("8 & 9. Browse params tolerate repeats and junk", () => {
  test("repeated keys take the first value", () => {
    const raw: Record<string, string | string[]> = { q: ["zelda", "mario"], platform: ["switch2", "switch1"], page: ["2", "9"], complete: ["1", "0"] };
    expect(parseBrowseParams((k) => raw[k])).toMatchObject({ q: "zelda", platform: "switch2", page: 2, complete: true });
    expect(firstParam(undefined)).toBeUndefined();
    expect(firstParam(null)).toBeUndefined();
    expect(firstParam([])).toBeUndefined();
  });

  test("invalid pages become 1; huge ones are clamped to the last page", () => {
    const page = (v: string) => parseBrowseParams((k) => (k === "page" ? v : undefined)).page;
    for (const bad of ["abc", "0", "-4", "", "NaN", "Infinity"]) expect(page(bad)).toBe(1);
    expect(page("2.9")).toBe(2);
    expect(clampPage(999, 1830, 50)).toBe(37);
    expect(clampPage(3, 1830, 50)).toBe(3);
    expect(clampPage(5, 0, 50)).toBe(1);
  });

  test("junk regions search every region", () => {
    expect(parseBrowseParams((k) => ({ region: "<script>" })[k]).region).toBeUndefined();
    expect(parseBrowseParams((k) => ({ region: "all" })[k]).region).toBeUndefined();
  });
});

describe("10. suggestions match codes, respect filters and link to the shown print", () => {
  test("a cart code suggests its edition and region", async () => {
    const [s] = await suggestGames(t.db, "LA-H-AAAAA-EUR");
    expect(s).toMatchObject({ id: ids.botw1, href: `/games/${ids.botw1}?region=EUR`, region: "EUR", cartCode: "LA-H-AAAAA-EUR" });
  });

  test("titles link to the edition and region Browse would show", async () => {
    const [usa] = await suggestGames(t.db, "breath of the wild", { region: "USA" });
    expect(usa.href).toBe(`/games/${ids.botw2}?region=USA`);
    const [jpn] = await suggestGames(t.db, "breath of the wild", { region: "JPN" });
    expect(jpn.href).toBe(`/games/${ids.botw1}?region=JPN`);
  });

  test("filters narrow suggestions like Browse", async () => {
    const titles = async (q: string, f: Parameters<typeof suggestGames>[2]) => (await suggestGames(t.db, q, f)).map((s) => s.title);
    expect(await titles("zelda", { region: "USA" })).not.toContain("Zelda Japan Only");
    expect(await titles("zelda", { region: "JPN" })).toContain("Zelda Japan Only");
    expect(await titles("zelda", { platform: "switch2" })).toEqual(["The Legend of Zelda: Breath of the Wild"]);
    expect(await titles("messenger", { party: "first" })).toEqual([]);
    expect(await titles("bayonetta", { region: "USA", hasComplete: true })).toEqual([]);
    const [mse] = await suggestGames(t.db, "bayonetta", { hasComplete: true });
    expect(mse.href).toBe(`/games/${ids.bayo}?region=MSE`);
  });
});

test("5. add/watch forms start on the region the page shows", () => {
  expect(initialRegion(["EUR", "JPN", "USA"], "JPN")).toBe("JPN");
  expect(initialRegion(["EUR", "JPN", "USA"], "KOR")).toBe("USA");
  expect(initialRegion(["EUR", "JPN"])).toBe("EUR");
  expect(initialRegion([])).toBe("");
});
