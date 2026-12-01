import { afterEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { game } from "@/lib/db/schema";
import type { NotificationChannel } from "@/lib/notify/channel";
import { runScheduled } from "@/lib/scheduled";
import { createTestDb, type TestDb } from "./helpers/db";
import { seedOwned, seedUser } from "./helpers/seed";
import { fixtureTabs, sheetFetcher } from "./helpers/sheet";

let t: TestDb;
afterEach(async () => t?.dispose());

function recorder() {
  const calls: string[] = [];
  const channel: NotificationChannel = { name: "email", send: async (to) => void calls.push(to.email) };
  return { channel, calls };
}

const deps = (db: TestDb["db"], channel: NotificationChannel, tabs: Record<string, string>, now: number) => ({
  db, channel, fetcher: sheetFetcher(tabs), appUrl: "https://cr.example", unsubscribeSecret: "u".repeat(32), now,
});

async function baselineWithOwner() {
  t = await createTestDb();
  const tabs = fixtureTabs();
  const { channel, calls } = recorder();
  await runScheduled(deps(t.db, channel, tabs, 1000));
  const [g] = await t.db.select().from(game).where(eq(game.nameKey, "1-2-switch"));
  await seedUser(t.db, "owner");
  await seedOwned(t.db, "owner", g.id, { revisionNumber: 1, createdAt: 1500 });
  return { tabs, channel, calls };
}

test("an ok sync with a relevant new revision emails the owner", async () => {
  const { tabs, channel, calls } = await baselineWithOwner();
  tabs["0"] = tabs["0"].replace("1-2-Switch,001,1.1.0,No,N/A,EUR", "1-2-Switch,002,1.2.0,No,N/A,EUR");
  await runScheduled(deps(t.db, channel, tabs, 2000));
  expect(calls).toEqual(["owner@example.com"]);
});

test("an aborted sync sends nothing", async () => {
  const { tabs, channel, calls } = await baselineWithOwner();
  const lines = tabs["0"].replace("1-2-Switch,001,1.1.0,No,N/A,EUR", "1-2-Switch,002,1.2.0,No,N/A,EUR").split("\n");
  await runScheduled(deps(t.db, channel, { ...tabs, "0": [...lines.slice(0, 11), ...lines.slice(30)].join("\n") }, 2000));
  expect(calls).toEqual([]);
});

test("with email disabled the sync still runs but no digests are sent", async () => {
  const { tabs, channel, calls } = await baselineWithOwner();
  tabs["0"] = tabs["0"].replace("1-2-Switch,001,1.1.0,No,N/A,EUR", "1-2-Switch,002,1.2.0,No,N/A,EUR");
  const result = await runScheduled({ ...deps(t.db, channel, tabs, 2000), emailEnabled: false });
  expect(result.sync.status).toBe("ok");
  expect(result.sync.eventIds).toHaveLength(1);
  expect(result.digests).toBeNull();
  expect(calls).toEqual([]);
});

test("image failure doesn't break the daily job", async () => {
  t = await createTestDb();
  const { channel } = recorder();
  const bucket = { put: async () => { throw new Error("R2 down"); }, delete: async () => {} } as unknown as R2Bucket;
  const fetcher = (async () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0, 0]), { headers: { "content-type": "image/jpeg" } })) as typeof fetch;
  const result = await runScheduled({ ...deps(t.db, channel, fixtureTabs(), 1000), images: { bucket, fetcher, limit: 3, shrink: async (image) => image } });
  expect(result.sync.status).toBe("ok");
  expect(result.images && "errors" in result.images && result.images.errors).toBeGreaterThan(0);
});
