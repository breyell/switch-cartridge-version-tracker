import { afterEach, describe, expect, test } from "vitest";
import { and, count, eq } from "drizzle-orm";
import { cartRevision, changeEvent, game, syncRun } from "@/lib/db/schema";
import { runSync } from "@/lib/sync/run";
import { createTestDb, type TestDb } from "../helpers/db";
import { fixtureTabs, sheetFetcher } from "../helpers/sheet";

let t: TestDb;
afterEach(async () => t?.dispose());

const countOf = async (table: typeof cartRevision | typeof changeEvent) =>
  (await t.db.select({ n: count() }).from(table))[0].n;
const gameRow = async (nameKey: string) => (await t.db.select().from(game).where(eq(game.nameKey, nameKey)))[0];

describe("runSync", () => {
  test("first run stores a baseline with no change events", async () => {
    t = await createTestDb();
    const r = await runSync(t.db, { fetcher: sheetFetcher(fixtureTabs()), now: 1000 });
    expect(r.status).toBe("ok");
    expect(r.eventIds).toEqual([]);
    expect(await countOf(changeEvent)).toBe(0);
    const current = await t.db.select({ n: count() }).from(cartRevision).where(eq(cartRevision.isCurrent, true));
    expect(current[0].n).toBe(30 * 3 + 30);
    expect(await gameRow("1-2-switch")).toBeDefined();
  });

  test("versions of one game share a family key", async () => {
    t = await createTestDb();
    await runSync(t.db, { fetcher: sheetFetcher(fixtureTabs()), now: 1000 });
    const s1 = await gameRow("animal crossing: new horizons");
    const s2 = await gameRow("animal crossing: new horizons - nintendo switch 2 edition");
    expect(s1.familyKey).toBe("animal crossing new horizons");
    expect(s2.familyKey).toBe(s1.familyKey);
  });

  test("key-card rows are flagged", async () => {
    t = await createTestDb();
    await runSync(t.db, { fetcher: sheetFetcher(fixtureTabs()), now: 1000 });
    const flags = async (nameKey: string) =>
      (await t.db.select({ k: cartRevision.isKeyCard }).from(cartRevision)
        .innerJoin(game, eq(game.id, cartRevision.gameId))
        .where(and(eq(game.nameKey, nameKey), eq(cartRevision.isCurrent, true)))).map((r) => r.k);
    expect(await flags("bravely default: flying fairy hd remaster")).toEqual([true, true, true]);
    expect(new Set(await flags("1-2-switch"))).toEqual(new Set([false]));
  });

  test("a display name re-spelled on the sheet is updated", async () => {
    t = await createTestDb();
    const tabs = fixtureTabs();
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 1000 });
    tabs["0"] = tabs["0"].replaceAll("1-2-Switch,", "1-2-SWITCH,");
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 2000 });
    expect((await gameRow("1-2-switch")).displayName).toBe("1-2-SWITCH");
  });

  test("a bumped revision creates one event and keeps the game id", async () => {
    t = await createTestDb();
    const tabs = fixtureTabs();
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 1000 });
    const before = await gameRow("1-2-switch");
    tabs["0"] = tabs["0"].replace("1-2-Switch,001,1.1.0,No,N/A,EUR", "1-2-Switch,002,1.2.0,No,N/A,EUR");
    const r = await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 2000 });
    expect(r.status).toBe("ok");
    expect(r.eventIds).toHaveLength(1);
    const [ev] = await t.db.select().from(changeEvent);
    expect(ev).toMatchObject({ gameId: before.id, region: "EUR", kind: "new_revision", revisionNumber: 2, completeOnCart: true, createdAt: 2000 });
    expect((await gameRow("1-2-switch")).id).toBe(before.id);
  });

  test("a game missing from the sheet is marked, never deleted, and recovers", async () => {
    t = await createTestDb();
    const tabs = fixtureTabs();
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 1000 });
    const id = (await gameRow("1-2-switch")).id;
    const without = { ...tabs, "0": tabs["0"].split("\n").filter((l) => !l.startsWith("1-2-Switch,")).join("\n") };
    await runSync(t.db, { fetcher: sheetFetcher(without), now: 2000 });
    expect(await gameRow("1-2-switch")).toMatchObject({ id, missingSince: 2000 });
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 3000 });
    expect(await gameRow("1-2-switch")).toMatchObject({ id, missingSince: null, lastSeenAt: 3000 });
    expect(await countOf(changeEvent)).toBe(0);
  });

  test("a failed fetch records a failed run and changes nothing", async () => {
    t = await createTestDb();
    const tabs = fixtureTabs();
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 1000 });
    const rowsBefore = await countOf(cartRevision);
    const r = await runSync(t.db, { fetcher: sheetFetcher(tabs, ["1882179329"]), now: 2000 });
    expect(r.status).toBe("failed");
    expect(await countOf(cartRevision)).toBe(rowsBefore);
    expect(await countOf(changeEvent)).toBe(0);
    const runs = await t.db.select().from(syncRun).where(eq(syncRun.id, r.syncRunId));
    expect(runs[0]).toMatchObject({ status: "failed", finishedAt: 2000 });
    expect(runs[0].error).toContain("1882179329");
  });

  test("a >20% row drop aborts and writes only the sync_run row", async () => {
    t = await createTestDb();
    const tabs = fixtureTabs();
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 1000 });
    const lines = tabs["0"].split("\n");
    const shrunk = { ...tabs, "0": [...lines.slice(0, 11), ...lines.slice(30)].join("\n") };
    const shrunkBumped = { ...shrunk, "561582322": tabs["561582322"].replace("Donkey Kong Bananza,03,3.2.0,No,N/A,EUR", "Donkey Kong Bananza,04,3.3.0,No,N/A,EUR") };
    const r = await runSync(t.db, { fetcher: sheetFetcher(shrunkBumped), now: 2000 });
    expect(r.status).toBe("aborted");
    expect(r.reason).toContain("tab 0");
    expect(await countOf(changeEvent)).toBe(0);
    expect((await t.db.select({ n: count() }).from(cartRevision).where(and(eq(cartRevision.sourceGid, "0"))))[0].n).toBeGreaterThan(20);
  });

  test("a game name containing | still alerts as new_revision", async () => {
    t = await createTestDb();
    const tabs = fixtureTabs();
    tabs["0"] += "\nFoo | Bar,001,1.0.0,No,N/A,EUR,LA-H-FOO-EUR,Complete on cart,";
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 1000 });
    tabs["0"] = tabs["0"].replace("Foo | Bar,001", "Foo | Bar,002");
    await runSync(t.db, { fetcher: sheetFetcher(tabs), now: 2000 });
    const events = await t.db.select().from(changeEvent);
    expect(events.map((e) => [e.kind, e.revisionNumber])).toEqual([["new_revision", 2]]);
  });

  test("handles a real-sized sheet (D1 bound-parameter limits)", async () => {
    t = await createTestDb();
    const tabs = fixtureTabs();
    const header = tabs["1882179329"].split("\n")[0];
    const big = Array.from({ length: 4300 }, (_, i) => `Synthetic Game ${i},00${i % 3},1.0.${i},No,N/A,${["USA", "EUR", "JPN"][i % 3]},LA-H-S${i}-USA,Complete on cart,,`);
    const r = await runSync(t.db, { fetcher: sheetFetcher({ ...tabs, "1882179329": [header, ...big].join("\n") }), now: 1000 });
    expect(r.status).toBe("ok");
    expect((await t.db.select({ n: count() }).from(cartRevision).where(eq(cartRevision.sourceGid, "1882179329")))[0].n).toBe(4300);
  });
});
