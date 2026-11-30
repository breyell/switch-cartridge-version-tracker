import { afterEach, expect, test } from "vitest";
import { syncRun } from "@/lib/db/schema";
import { createTestDb, type TestDb } from "./helpers/db";

let t: TestDb | undefined;
afterEach(async () => t?.dispose());

test("createTestDb applies migrations to an in-memory D1", async () => {
  t = await createTestDb();
  await t.db.insert(syncRun).values({ startedAt: 1, status: "running" });
  const rows = await t.db.select().from(syncRun);
  expect(rows).toHaveLength(1);
});
