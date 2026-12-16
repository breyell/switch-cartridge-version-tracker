import { afterEach, beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { game, ownedCart, watch } from "@/lib/db/schema";
import {
  CollectionError, addOwnedCart, getCollection, getWatchlist, relinkOwnedCart, removeOwnedCart, removeWatch, setWatch, updateOwnedCart,
} from "@/lib/collection/collection";
import { runSync } from "@/lib/sync/run";
import { createTestDb, type TestDb } from "../helpers/db";
import { seedUser } from "../helpers/seed";
import { fixtureTabs, sheetFetcher } from "../helpers/sheet";

let t: TestDb;
let ac: number; // Animal Crossing: New Horizons — EUR/JPN/USA, all rev 009, download needed
let switch12: number; // 1-2-Switch — EUR/USA rev 001, complete on cart
beforeEach(async () => {
  t = await createTestDb();
  await runSync(t.db, { fetcher: sheetFetcher(fixtureTabs()), now: 1000 });
  const id = async (k: string) => (await t.db.select({ id: game.id }).from(game).where(eq(game.nameKey, k)))[0].id;
  ac = await id("animal crossing: new horizons");
  switch12 = await id("1-2-switch");
  await seedUser(t.db, "me");
  await seedUser(t.db, "other");
});
afterEach(async () => t.dispose());

const known = (number: number) => ({ kind: "known" as const, number, extra: "" });

test("addOwnedCart rejects a region the game doesn't have", async () => {
  await expect(addOwnedCart(t.db, "me", { gameId: switch12, region: "JPN", revision: known(1) })).rejects.toThrow(CollectionError);
});

test("the same game can be owned in two regions, with statuses", async () => {
  await addOwnedCart(t.db, "me", { gameId: ac, region: "EUR", revision: known(5) });
  await addOwnedCart(t.db, "me", { gameId: ac, region: "JPN", revision: known(9) });
  await addOwnedCart(t.db, "me", { gameId: switch12, region: "USA", revision: { kind: "unknown" }, note: "from a car boot sale" });
  const mine = await getCollection(t.db, "me");
  expect(mine.map((c) => [c.gameName, c.region, c.status])).toEqual([
    ["1-2-Switch", "USA", "unknown_revision"],
    ["Animal Crossing: New Horizons", "EUR", "newer_available"],
    ["Animal Crossing: New Horizons", "JPN", "up_to_date"],
  ]);
  expect(mine[0]).toMatchObject({ note: "from a car boot sale", latestRevision: 1 });
  expect(await getCollection(t.db, "other")).toEqual([]);
});

test("key cards are stored as such", async () => {
  await addOwnedCart(t.db, "me", { gameId: ac, region: "EUR", revision: { kind: "key_card" } });
  expect((await getCollection(t.db, "me"))[0]).toMatchObject({ status: "key_card", isKeyCard: true, revisionNumber: null });
});

test("another user can't update, remove or relink my cart", async () => {
  const id = await addOwnedCart(t.db, "me", { gameId: ac, region: "EUR", revision: known(5) });
  expect(await updateOwnedCart(t.db, "other", id, { revision: known(9) })).toBe(false);
  expect(await removeOwnedCart(t.db, "other", id)).toBe(false);
  expect(await relinkOwnedCart(t.db, "other", id, switch12)).toBe(false);
  const [row] = await t.db.select().from(ownedCart).where(eq(ownedCart.id, id));
  expect(row).toMatchObject({ gameId: ac, revisionNumber: 5 });
});

test("update, relink and remove my own cart", async () => {
  const id = await addOwnedCart(t.db, "me", { gameId: ac, region: "EUR", revision: known(5) });
  expect(await updateOwnedCart(t.db, "me", id, { revision: known(9), note: "upgraded" })).toBe(true);
  expect((await getCollection(t.db, "me"))[0]).toMatchObject({ revisionNumber: 9, note: "upgraded", status: "up_to_date" });
  expect(await relinkOwnedCart(t.db, "me", id, switch12)).toBe(true);
  expect((await getCollection(t.db, "me"))[0].gameId).toBe(switch12);
  expect(await removeOwnedCart(t.db, "me", id)).toBe(true);
  expect(await getCollection(t.db, "me")).toEqual([]);
});

test("a game missing from the sheet shows as not_found", async () => {
  await addOwnedCart(t.db, "me", { gameId: ac, region: "EUR", revision: known(5) });
  await t.db.update(game).set({ missingSince: 5000 }).where(eq(game.id, ac));
  expect((await getCollection(t.db, "me"))[0].status).toBe("not_found");
});

test("setWatch upserts per game+region and removeWatch is owner-only", async () => {
  await setWatch(t.db, "me", { gameId: ac, region: "EUR", completeOnly: false });
  await setWatch(t.db, "me", { gameId: ac, region: "EUR", completeOnly: true });
  const list = await getWatchlist(t.db, "me");
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({
    gameName: "Animal Crossing: New Horizons",
    region: "EUR",
    completeOnly: true,
    latestRevision: 9,
    hasComplete: false,
    latestVersionOnCart: "1.8.0",
    latestDownloadSize: "4.3 GB",
    latestCompleteOnCart: false,
  });
  expect(await removeWatch(t.db, "other", list[0].id)).toBe(false);
  expect(await removeWatch(t.db, "me", list[0].id)).toBe(true);
  expect(await t.db.select().from(watch)).toHaveLength(0);
});

test("setWatch rejects a region the game doesn't have", async () => {
  await expect(setWatch(t.db, "me", { gameId: switch12, region: "KOR", completeOnly: false })).rejects.toThrow(CollectionError);
});

test("Switch 2 version of a cart appears above Switch 1 in collection", async () => {
  const [acSw2] = await t.db
    .select({ id: game.id })
    .from(game)
    .where(eq(game.nameKey, "animal crossing: new horizons - nintendo switch 2 edition"));
  await addOwnedCart(t.db, "me", { gameId: ac, region: "USA", revision: known(9) });
  await addOwnedCart(t.db, "me", { gameId: acSw2.id, region: "USA", revision: known(1) });
  const mine = await getCollection(t.db, "me");
  expect(mine.map((c) => c.platform)).toEqual(["switch2", "switch1"]);
});
