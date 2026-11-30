import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { game } from "@/lib/db/schema";
import { getGame, lastSync, recentChanges, recentChangesForUser, searchGames } from "@/lib/collection/queries";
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
    expect(games.map((g) => g.displayName)).toEqual(["Kirby Air Riders", "Kirby and the Forgotten Land – Nintendo Switch 2 Edition + Star-Crossed World"]);
  });
  test("an ASCII hyphen matches an en dash in the sheet", async () => {
    const { total } = await searchGames(t.db, { text: "forgotten land - nintendo switch 2", page: 1 });
    expect(total).toBe(1);
  });
  test("words match independently, ignoring punctuation and order", async () => {
    const names = async (text: string) => (await searchGames(t.db, { text, page: 1 })).games.map((g) => g.displayName);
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
    expect(s2.games.every((g) => g.platform === "switch2" && g.party === "first")).toBe(true);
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
  test("pages are 50 long and ordered by name", async () => {
    const p1 = await searchGames(t.db, { page: 1 });
    expect(p1.games).toHaveLength(50);
    const names = p1.games.map((g) => g.displayName.toLowerCase());
    expect([...names].sort()).toEqual(names);
    expect(p1.total).toBeGreaterThan(50);
    const p2 = await searchGames(t.db, { page: 2 });
    expect(p2.games.length).toBe(p1.total - 50);
    expect(p2.games[0].displayName.toLowerCase() >= names[49]).toBe(true);
    expect((await searchGames(t.db, { page: 99 })).games).toEqual([]);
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
