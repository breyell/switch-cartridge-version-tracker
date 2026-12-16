import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { game, versionImage } from "@/lib/db/schema";
import { addOwnedCart, enrichCollectionForLedger, getCollection } from "@/lib/collection/collection";
import {
  enrichBrowseGames,
  extractCartProductCode,
  findFinderGames,
  getShowcaseCarts,
  scoreCartCodeMatch,
} from "@/lib/collection/finder";
import { enrichChangeEvents, recentChanges, searchGames } from "@/lib/collection/queries";
import { runSync } from "@/lib/sync/run";
import { createTestDb, type TestDb } from "../helpers/db";
import { seedUser } from "../helpers/seed";
import { fixtureTabs, sheetFetcher } from "../helpers/sheet";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
  await runSync(t.db, { fetcher: sheetFetcher(fixtureTabs()), now: 1000 });
});
afterAll(async () => t.dispose());

describe("cart code helpers", () => {
  test("extracts 5-character product codes from Switch 1 and Switch 2 codes", () => {
    expect(extractCartProductCode("LA-H-ACBAA-USA")).toBe("ACBAA");
    expect(extractCartProductCode("LB-AAACA-EUR-0")).toBe("AAACA");
    expect(extractCartProductCode("???")).toBeNull();
    expect(extractCartProductCode("")).toBeNull();
  });

  test("scores full and partial cart codes without matching generic prefixes", () => {
    expect(scoreCartCodeMatch("LA-H-ACBAA-USA", "LAHACBAAUSA")).toBe(3.0);
    expect(scoreCartCodeMatch("LA-H-ACBAA-USA", "ACBAA")).toBe(2.8);
    expect(scoreCartCodeMatch("LA-H-ACBAA-USA", "LAHACBAA")).toBe(2.9);
    expect(scoreCartCodeMatch("LB-AAACA-USA-0", "AAACA")).toBe(2.8);
    expect(scoreCartCodeMatch("LA-H-ACBAA-USA", "ACBA")).toBe(2.2);
    expect(scoreCartCodeMatch("LA-H-ACBAA-USA", "LAH")).toBe(0);
    expect(scoreCartCodeMatch("LA-H-ACBAA-USA", "USA")).toBe(0);
    expect(scoreCartCodeMatch("???", "ACBAA")).toBe(0);
  });
});

describe("findFinderGames", () => {
  test("default list mixes Switch 1 and Switch 2 with correct revision digit formatting", async () => {
    const res = await findFinderGames(t.db, { limit: 8 });
    expect(res.games).toHaveLength(8);
    expect(res.total).toBeGreaterThan(8);
    const s1 = res.games.filter((g) => g.platform === "switch1");
    const s2 = res.games.filter((g) => g.platform === "switch2");
    expect(s1.length).toBeGreaterThan(0);
    expect(s2.length).toBeGreaterThan(0);
    for (const g of s1) {
      if (g.latestRevision) expect(g.latestRevision).toMatch(/^\d{3}$/);
    }
    for (const g of s2) {
      if (g.latestRevision) expect(g.latestRevision).toMatch(/^\d{2}$/);
    }
  });

  test("platform filter limits both default browse and search results", async () => {
    const s2Only = await findFinderGames(t.db, { platform: "switch2", limit: 8 });
    expect(s2Only.games.length).toBeGreaterThan(0);
    expect(s2Only.games.every((g) => g.platform === "switch2")).toBe(true);

    const s1Only = await findFinderGames(t.db, { platform: "switch1", limit: 8 });
    expect(s1Only.games.length).toBeGreaterThan(0);
    expect(s1Only.games.every((g) => g.platform === "switch1")).toBe(true);
  });

  test("finds games by title including typos", async () => {
    const res = await findFinderGames(t.db, { q: "anmal crosing" });
    expect(res.total).toBe(1);
    expect(res.games[0].title).toBe("Animal Crossing: New Horizons");
    expect(res.games[0].latestRevision).toMatch(/^\d{3}$/);
  });

  test("finds a cartridge by its 5-character code or full front cart code", async () => {
    const byProduct = await findFinderGames(t.db, { q: "ACBAA" });
    expect(byProduct.games.length).toBeGreaterThan(0);
    expect(byProduct.games[0].title).toBe("Animal Crossing: New Horizons");
    expect(byProduct.games[0].cartCode).toContain("ACBAA");

    const byFullEur = await findFinderGames(t.db, { q: "LA-H-AACCA-EUR" });
    expect(byFullEur.games[0].title).toBe("1-2-Switch");
    expect(byFullEur.games[0].region).toBe("EUR");
    expect(byFullEur.games[0].cartCode).toBe("LA-H-AACCA-EUR");
  });

  test("prefers games with found box art and returns their R2 key", async () => {
    const [acnh] = await t.db
      .select({ id: game.id })
      .from(game)
      .where(eq(game.nameKey, "animal crossing: new horizons"));
    await t.db.insert(versionImage).values({
      gameId: acnh.id,
      kind: "box",
      status: "found",
      source: "gametdb",
      region: "US",
      r2Key: "gametdb/box/US/ACBAA.webp",
      rank: 0,
      checkedAt: 1000,
    });
    const res = await findFinderGames(t.db, { q: "ACBAA" });
    expect(res.games[0].boxImage).toBe("gametdb/box/US/ACBAA.webp");
  });
});

describe("getShowcaseCarts", () => {
  test("returns found cartridge images only", async () => {
    const [acnh] = await t.db
      .select({ id: game.id })
      .from(game)
      .where(eq(game.nameKey, "animal crossing: new horizons"));
    await t.db.insert(versionImage).values({
      gameId: acnh.id,
      kind: "cart",
      status: "found",
      source: "gametdb",
      region: "US",
      r2Key: "gametdb/cart/US/ACBAA.webp",
      rank: 0,
      checkedAt: 1000,
    });
    const carts = await getShowcaseCarts(t.db, 3);
    expect(carts).toEqual([
      {
        gameId: acnh.id,
        title: "Animal Crossing: New Horizons",
        platform: "switch1",
        cartImage: "gametdb/cart/US/ACBAA.webp",
      },
    ]);
  });
});

describe("browse finder, ledger, and updates enrichment", () => {
  test("searchGames supports cartridge codes and enrichBrowseGames adds box art, cart code, latest rev, software version, and download size", async () => {
    const { games, total } = await searchGames(t.db, { text: "LA-H-AACCA-EUR", page: 1 });
    expect(total).toBeGreaterThan(0);
    expect(games[0].title).toBe("1-2-Switch");
    const enriched = await enrichBrowseGames(t.db, games, { region: "EUR" });
    expect(enriched[0].cartCode).toBe("LA-H-AACCA-EUR");
    expect(enriched[0].latestRevision).toBe("001");
    expect(enriched[0].shownVersion).toBe("1.1.0");
    expect(enriched[0].shownDownloadSize).toBe("");

    const ac = await searchGames(t.db, { text: "animal crossing new horizons", platform: "switch1", page: 1 });
    const [acRow] = await enrichBrowseGames(t.db, ac.games, { platform: "switch1", region: "USA" });
    expect(acRow).toMatchObject({ latestRevision: "009", shownVersion: "1.8.0", shownDownloadSize: "4.3 GB", shownComplete: false });

    const pokopia = await searchGames(t.db, { text: "pokemon pokopia", page: 1 });
    const [pokopiaRow] = await enrichBrowseGames(t.db, pokopia.games, { region: "JPN" });
    expect(pokopiaRow).toMatchObject({ shownKeyCards: "all", shownVersion: "", shownDownloadSize: "6.2 GB" });
  });

  test("enrichBrowseGames scopes the complete-on-cart badge to the region shown", async () => {
    // Same game, but the USA print now needs a download while EUR stays complete on cart.
    const own = await createTestDb();
    try {
      const tabs = fixtureTabs();
      tabs["0"] = tabs["0"].replace(
        "1-2-Switch,001,1.1.0,No,N/A,USA,LA-H-AACCA-USA,Complete on cart,",
        "1-2-Switch,001,1.0.0,Yes,1.3 GB,USA,LA-H-AACCA-USA,,",
      );
      await runSync(own.db, { fetcher: sheetFetcher(tabs), now: 1000 });
      const { games } = await searchGames(own.db, { text: "1-2-Switch", page: 1 });
      const [usa] = await enrichBrowseGames(own.db, games, { region: "USA" });
      const [eur] = await enrichBrowseGames(own.db, games, { region: "EUR" });
      expect(games[0].hasComplete).toBe(true);
      expect(usa).toMatchObject({ shownRegion: "USA", shownComplete: false, shownKeyCards: "none", shownVersion: "1.0.0", shownDownloadSize: "1.3 GB" });
      expect(eur).toMatchObject({ shownRegion: "EUR", shownComplete: true, shownVersion: "1.1.0", shownDownloadSize: "" });
    } finally {
      await own.dispose();
    }
  });

  test("enrichBrowseGames never borrows another region's revision", async () => {
    const own = await createTestDb();
    try {
      const tabs = fixtureTabs();
      tabs["0"] = tabs["0"].replace(
        "1-2-Switch,001,1.1.0,No,N/A,USA,LA-H-AACCA-USA,Complete on cart,",
        "1-2-Switch,???,1.0.0,Yes,1.3 GB,USA,???,,",
      );
      await runSync(own.db, { fetcher: sheetFetcher(tabs), now: 1000 });
      const { games } = await searchGames(own.db, { text: "1-2-Switch", page: 1 });
      const [usa] = await enrichBrowseGames(own.db, games, { region: "USA" });
      // EUR has Rev 001 and a cart code; USA's row records neither, and must say so.
      expect(usa).toMatchObject({ shownRegion: "USA", latestRevision: "?", cartCode: "", shownComplete: false });
    } finally {
      await own.dispose();
    }
  });

  test("enrichBrowseGames shows the edition sold in the filtered region", async () => {
    const { games } = await searchGames(t.db, { text: "animal crossing new horizons", page: 1 });
    const acnh = games.find((g) => g.title === "Animal Crossing: New Horizons")!;
    // The Switch 2 Edition is listed first but has no JPN print; the Switch version does.
    expect(acnh.versions[0].platform).toBe("switch2");
    const [jpn] = await enrichBrowseGames(t.db, [acnh], { region: "JPN" });
    expect(jpn).toMatchObject({ primaryPlatform: "switch1", shownRegion: "JPN", latestRevision: "009" });
    const [usa] = await enrichBrowseGames(t.db, [acnh], { region: "USA" });
    expect(usa.primaryPlatform).toBe("switch2");
  });

  test("enrichCollectionForLedger attaches box art and on-cart version info", async () => {
    const userId = "ledger-user";
    await seedUser(t.db, userId);
    const [acnh] = await t.db
      .select({ id: game.id })
      .from(game)
      .where(eq(game.nameKey, "animal crossing: new horizons"));
    await addOwnedCart(t.db, userId, {
      gameId: acnh.id,
      region: "USA",
      revision: { kind: "known", number: 0, extra: "" },
    });
    const base = await getCollection(t.db, userId);
    const ledger = await enrichCollectionForLedger(t.db, base);
    expect(ledger).toHaveLength(1);
    expect(ledger[0].boxImage).toBe("gametdb/box/US/ACBAA.webp");
    expect(ledger[0].latestVersionOnCart).toBe("1.8.0");
    expect(ledger[0].latestDownloadSize).toBe("4.3 GB");
    expect(ledger[0].ownedVersionOnCart).toBe("1.0.0");
    expect(ledger[0].ownedDownloadSize).toBe("");
  });

  test("enrichChangeEvents attaches box art, version on cart, and required download size", async () => {
    const tabs = fixtureTabs();
    tabs["0"] = tabs["0"].replace("1-2-Switch,001,1.1.0,No,N/A,EUR", "1-2-Switch,002,1.2.0,No,N/A,EUR");
    tabs["0"] = tabs["0"].replace("Animal Crossing: New Horizons,009,1.8.0,Yes,4.3 GB,EUR", "Animal Crossing: New Horizons,010,2.0.0,Yes,2.5 GB,EUR");
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 2000 });
    const raw = await recentChanges(t.db, 5);
    expect(raw.length).toBeGreaterThan(0);
    const enriched = await enrichChangeEvents(t.db, raw);
    const oneTwo = enriched.find((c) => c.gameName === "1-2-Switch");
    expect(oneTwo?.versionOnCart).toBe("1.2.0");
    expect(oneTwo?.downloadSize).toBe("");
    const ac = enriched.find((c) => c.gameName === "Animal Crossing: New Horizons");
    expect(ac?.versionOnCart).toBe("2.0.0");
    expect(ac?.downloadSize).toBe("2.5 GB");
  });
});
