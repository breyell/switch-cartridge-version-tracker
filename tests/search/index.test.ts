import { afterEach, expect, test } from "vitest";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { searchGames } from "@/lib/collection/queries";
import { game } from "@/lib/db/schema";
import type { Db } from "@/lib/db/types";
import { suggestGames } from "@/lib/collection/suggest";
import { createTestDb, type TestDb } from "../helpers/db";

let t: TestDb;
afterEach(async () => t?.dispose());

async function seed(db: Db, name: string, familyKey: string, platform: "switch1" | "switch2" = "switch1", missing = false) {
  const [g] = await db
    .insert(game)
    .values({ platform, party: "first", nameKey: name.toLowerCase(), displayName: name, familyKey, firstSeenAt: 0, lastSeenAt: 0, missingSince: missing ? 5 : null })
    .returning();
  return g.id;
}

test("suggestions find a game despite a typo, with its title and versions", async () => {
  t = await createTestDb();
  await seed(t.db, "Animal Crossing: New Horizons", "animal crossing new horizons");
  const s2 = await seed(t.db, "Animal Crossing: New Horizons - Nintendo Switch 2 Edition", "animal crossing new horizons", "switch2");
  await seed(t.db, "Astral Chain", "astral chain");
  expect(await suggestGames(t.db, "anmal crosing")).toEqual([
    { id: s2, title: "Animal Crossing: New Horizons", versions: "Switch 2 Edition · Switch", href: `/games/${s2}`, region: "", cartCode: "" },
  ]);
});

test("suggestions need 2 characters and skip games gone from the sheet", async () => {
  t = await createTestDb();
  await seed(t.db, "Arms", "arms");
  await seed(t.db, "Armello", "armello", "switch1", true);
  expect(await suggestGames(t.db, "a")).toEqual([]);
  expect((await suggestGames(t.db, "arm")).map((s) => s.title)).toEqual(["Arms"]);
});

test("suggestions are capped", async () => {
  t = await createTestDb();
  for (let i = 1; i <= 12; i++) await seed(t.db, `Mario Game ${i}`, `mario ${i}`);
  expect(await suggestGames(t.db, "mario")).toHaveLength(8);
  expect(await suggestGames(t.db, "mario", {}, 3)).toHaveLength(3);
});

test("the name list is cached per database binding, not per query-builder object", async () => {
  t = await createTestDb();
  await seed(t.db, "Arms", "arms");
  const fresh = () => drizzle(t.db.$client, { schema }) as typeof t.db; // production makes one per request
  expect(await suggestGames(fresh(), "arms")).toHaveLength(1);
  await seed(t.db, "Arms Deluxe", "arms deluxe");
  expect(await suggestGames(fresh(), "arms")).toHaveLength(1); // served from the cache
});

test("a family that left the sheet after the list was cached doesn't break Browse", async () => {
  t = await createTestDb();
  const id = await seed(t.db, "Arms", "arms");
  await seed(t.db, "Armello", "armello");
  expect((await searchGames(t.db, { text: "arm", page: 1 })).total).toBe(2);
  await t.db.update(game).set({ missingSince: 9 }).where(eq(game.id, id));
  const { games } = await searchGames(t.db, { text: "arm", page: 1 });
  expect(games.map((g) => g.title)).toEqual(["Armello"]);
});
