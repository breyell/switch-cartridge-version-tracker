import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { countDistinct, eq, isNull } from "drizzle-orm";
import { cartRevision, game, versionImage } from "@/lib/db/schema";
import { getGame, getGroup, groupTitle, versionChoices, lastSync, recentChanges, recentChangesForUser, searchGames } from "@/lib/collection/queries";
import { seedOwned, seedUser, seedWatch } from "./helpers/seed";
import { runSync } from "@/lib/sync/run";
import { createTestDb, type TestDb } from "./helpers/db";
import { fixtureTabs, sheetFetcher } from "./helpers/sheet";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
  const tabs = fixtureTabs();
  await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 1000 });
  tabs["0"] = tabs["0"].replace("1-2-Switch,001,1.1.0,No,N/A,EUR", "1-2-Switch,002,1.2.0,No,N/A,EUR");
  await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 2000 });
  tabs["0"] = tabs["0"].replace(/^(Astral Chain,)(\d+)/m, (_, a, n) => a + String(Number(n) + 1).padStart(3, "0"));
  await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 3000 });
});
afterAll(async () => t.dispose());

const idOf = async (nameKey: string) => (await t.db.select({ id: game.id }).from(game).where(eq(game.nameKey, nameKey)))[0].id;

describe("searchGames", () => {
  test("finds games by name, case-insensitively", async () => {
    const { games, total } = await searchGames(t.db, { text: "KIRBY", page: 1 });
    expect(total).toBe(2);
    expect(games.map((g) => g.title)).toEqual(["Kirby Air Riders", "Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World"]);
  });
  test("a typo still finds the game, best match first", async () => {
    const { games, total } = await searchGames(t.db, { text: "anmal crosing", page: 1 });
    expect(total).toBe(1);
    expect(games[0].title).toBe("Animal Crossing: New Horizons");
    const kirby = await searchGames(t.db, { text: "kirby forgoten", page: 1 });
    expect(kirby.games.map((g) => g.title)).toEqual(["Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World"]);
  });
  test("text and filters combine: the matching version must pass the filters", async () => {
    const both = await searchGames(t.db, { text: "animal crossing", platform: "switch2", page: 1 });
    expect(both.games.map((g) => g.title)).toEqual(["Animal Crossing: New Horizons"]);
    expect((await searchGames(t.db, { text: "kirby air riders", platform: "switch1", page: 1 })).total).toBe(0);
  });
  test("an ASCII hyphen matches an en dash in the sheet", async () => {
    const { total } = await searchGames(t.db, { text: "forgotten land - nintendo switch 2", page: 1 });
    expect(total).toBe(1);
  });
  test("words match independently, ignoring punctuation and order", async () => {
    const names = async (text: string) => (await searchGames(t.db, { text, page: 1 })).games.map((g) => g.title);
    expect(await names("animal crossing new horizons")).toContain("Animal Crossing: New Horizons");
    expect(await names("horizons animal")).toContain("Animal Crossing: New Horizons");
    expect(await names("mario kart world")).toEqual(["Mario Kart World"]);
    expect(await names("advance wars 1+2")).toEqual(["Advance Wars 1+2: Reboot Camp"]);
  });
  test("LIKE wildcards in the search text are literal", async () => {
    expect((await searchGames(t.db, { text: "%", page: 1 })).total).toBe(0);
    expect((await searchGames(t.db, { text: "_", page: 1 })).total).toBe(0);
  });
  test("filters by platform, party and region", async () => {
    const s2 = await searchGames(t.db, { platform: "switch2", party: "first", page: 1 });
    expect(s2.total).toBeGreaterThan(0);
    expect(s2.games.every((g) => g.versions.some((v) => v.platform === "switch2" && v.party === "first"))).toBe(true);
    const jpn = await searchGames(t.db, { region: "JPN", text: "donkey kong bananza", page: 1 });
    expect(jpn.games[0].regions).toEqual(["EUR", "JPN", "USA"]);
    expect((await searchGames(t.db, { region: "KOR", text: "donkey kong bananza", page: 1 })).total).toBe(0);
  });
  test("hasComplete keeps only games with a complete-on-cart current row", async () => {
    const all = await searchGames(t.db, { platform: "switch2", page: 1 });
    const complete = await searchGames(t.db, { platform: "switch2", hasComplete: true, page: 1 });
    expect(complete.total).toBeLessThan(all.total);
    expect(complete.games.every((g) => g.hasComplete)).toBe(true);
  });
  test("pages are 50 groups long and ordered by group key", async () => {
    const p1 = await searchGames(t.db, { page: 1 });
    expect(p1.games).toHaveLength(50);
    const keys = p1.games.map((g) => g.familyKey);
    expect([...keys].sort()).toEqual(keys);
    expect(p1.total).toBeGreaterThan(50);
    const p2 = await searchGames(t.db, { page: 2 });
    expect(p2.games.length).toBe(p1.total - 50);
    expect(p2.games[0].familyKey > keys[49]).toBe(true);
    expect((await searchGames(t.db, { page: 99 })).games).toEqual([]);
  });
});

describe("game groups", () => {
  test("searchGames groups versions", async () => {
    const { games, total } = await searchGames(t.db, { text: "animal crossing new horizons", page: 1 });
    expect(total).toBe(1);
    expect(games[0].title).toBe("Animal Crossing: New Horizons");
    expect(games[0].versions.map((v) => v.label)).toEqual(["Nintendo Switch 2 Edition", "Nintendo Switch"]);
    expect(games[0].id).toBe(await idOf("animal crossing: new horizons - nintendo switch 2 edition"));
  });
  test("total counts groups", async () => {
    const [{ n }] = await t.db.select({ n: countDistinct(game.familyKey) }).from(game).where(isNull(game.missingSince));
    expect((await searchGames(t.db, { page: 1 })).total).toBe(n);
  });
  test("key card tag", async () => {
    const tag = async (text: string) => (await searchGames(t.db, { text, page: 1 })).games[0].keyCards;
    expect(await tag("bravely default flying fairy")).toBe("all");
    expect(await tag("1-2-switch")).toBe("none");
  });
  test("getGroup returns every version, Switch 2 first", async () => {
    const g = await getGroup(t.db, await idOf("animal crossing: new horizons - nintendo switch 2 edition"));
    expect(g?.title).toBe("Animal Crossing: New Horizons");
    expect(g?.versions.map((v) => [v.platform, v.label])).toEqual([["switch2", "Nintendo Switch 2 Edition"], ["switch1", "Nintendo Switch"]]);
    expect(await getGroup(t.db, 999_999)).toBeNull();
  });
  test("getGroup includes image keys", async () => {
    const s1 = await idOf("animal crossing: new horizons");
    await t.db.insert(versionImage).values({ gameId: s1, kind: "box", status: "found", source: "gametdb", region: "US", r2Key: "gametdb/box/US/ACBAA.jpg", rank: 0, checkedAt: 1 });
    try {
      const g = await getGroup(t.db, s1);
      expect(g?.versions.map((v) => v.images)).toEqual([{ box: null, cart: null }, { box: "gametdb/box/US/ACBAA.jpg", cart: null }]);
    } finally {
      await t.db.delete(versionImage);
    }
  });
  test("missing members are left out of Browse but stay on the page", async () => {
    const s2 = await idOf("animal crossing: new horizons - nintendo switch 2 edition");
    await t.db.update(game).set({ missingSince: 5000 }).where(eq(game.id, s2));
    try {
      const { games } = await searchGames(t.db, { text: "animal crossing new horizons", page: 1 });
      expect(games[0].versions.map((v) => v.label)).toEqual(["Nintendo Switch"]);
      expect((await getGroup(t.db, s2))?.versions).toHaveLength(2);
    } finally {
      await t.db.update(game).set({ missingSince: null }).where(eq(game.id, s2));
    }
  });
  test("same-console versions get labels told apart by region; the picker uses sheet names", async () => {
    const [extra] = await t.db.insert(game).values({
      platform: "switch1", party: "first", nameKey: "animal crossing - new horizons", displayName: "Animal Crossing - New Horizons",
      familyKey: "animal crossing new horizons", firstSeenAt: 0, lastSeenAt: 0,
    }).returning();
    await t.db.insert(cartRevision).values({ gameId: extra.id, region: "KOR", revisionNumber: 1, sourceGid: "0", isCurrent: true });
    try {
      const g = await getGroup(t.db, extra.id);
      expect(g?.versions.map((v) => v.label)).toEqual([
        "Nintendo Switch 2 Edition", "Nintendo Switch (EUR · JPN · USA)", "Nintendo Switch (KOR)",
      ]);
      const { games } = await searchGames(t.db, { text: "animal crossing new horizons", page: 1 });
      expect(versionChoices(games).map((c) => c.name)).toEqual([
        "Animal Crossing: New Horizons - Nintendo Switch 2 Edition (Nintendo Switch 2 Edition)",
        "Animal Crossing: New Horizons (Nintendo Switch)",
        "Animal Crossing - New Horizons (Nintendo Switch)",
      ]);
    } finally {
      await t.db.delete(cartRevision).where(eq(cartRevision.gameId, extra.id));
      await t.db.delete(game).where(eq(game.id, extra.id));
    }
  });
  test("versions that left the sheet come after current ones on the page", async () => {
    const s2 = await idOf("animal crossing: new horizons - nintendo switch 2 edition");
    await t.db.update(game).set({ missingSince: 5000 }).where(eq(game.id, s2));
    try {
      const g = await getGroup(t.db, s2);
      expect(g?.versions.map((v) => v.platform)).toEqual(["switch1", "switch2"]);
      expect(g?.title).toBe("Animal Crossing: New Horizons");
    } finally {
      await t.db.update(game).set({ missingSince: null }).where(eq(game.id, s2));
    }
  });
  test("versionChoices lists each version of each group for the re-link picker", async () => {
    const { games } = await searchGames(t.db, { text: "animal crossing new horizons", page: 1 });
    expect(versionChoices(games)).toEqual([
      { id: await idOf("animal crossing: new horizons - nintendo switch 2 edition"), name: "Animal Crossing: New Horizons - Nintendo Switch 2 Edition (Nintendo Switch 2 Edition)" },
      { id: await idOf("animal crossing: new horizons"), name: "Animal Crossing: New Horizons (Nintendo Switch)" },
    ]);
  });
  test("groupTitle picks the shortest name", () => {
    expect(groupTitle(["Kirby and the Forgotten Land – Nintendo Switch 2 Edition", "Kirby and the Forgotten Land"])).toBe("Kirby and the Forgotten Land");
    expect(groupTitle(["B", "A"])).toBe("A");
  });
});

describe("getGame", () => {
  test("groups current revisions by region, newest first, with past revisions", async () => {
    const g = await getGame(t.db, await idOf("animal crossing: new horizons"));
    expect(g?.displayName).toBe("Animal Crossing: New Horizons");
    expect(g?.regions.map((r) => r.region)).toEqual(["EUR", "JPN", "USA"]);
    expect(g?.past.map((p) => p.revisionNumber)).toEqual([0, 1, 4, 5, 7]);
  });
  test("includes notes (DRM / Switch 2 compatibility)", async () => {
    const id = await idOf("animal crossing: new horizons");
    const g = await getGame(t.db, id);
    expect(Array.isArray(g?.notes)).toBe(true);
  });
  test("unknown id is null", async () => expect(await getGame(t.db, 999_999)).toBeNull());
});

test("recentChanges lists events newest first with game names", async () => {
  const changes = await recentChanges(t.db, 10);
  expect(changes.map((c) => c.gameName)).toEqual(["Astral Chain", "1-2-Switch"]);
  expect(changes[1]).toMatchObject({ region: "EUR", revisionNumber: 2, kind: "new_revision", createdAt: 2000, platform: "switch1" });
});

test("lastSync reports the latest successful run", async () => {
  expect(await lastSync(t.db)).toMatchObject({ finishedAt: 3000, status: "ok" });
});

test("recentChangesForUser only lists games the user owns or watches", async () => {
  await seedUser(t.db, "fan");
  await seedOwned(t.db, "fan", await idOf("1-2-switch"));
  expect((await recentChangesForUser(t.db, "fan", 10)).map((c) => c.gameName)).toEqual(["1-2-Switch"]);
  await seedWatch(t.db, "fan", await idOf("astral chain"));
  expect((await recentChangesForUser(t.db, "fan", 10)).map((c) => c.gameName)).toEqual(["Astral Chain", "1-2-Switch"]);
  expect(await recentChangesForUser(t.db, "nobody", 10)).toEqual([]);
});
