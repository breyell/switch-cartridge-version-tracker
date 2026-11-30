import { afterEach, expect, test } from "vitest";
import { notificationPref } from "@/lib/db/schema";
import { emailAlertsEnabled, setEmailEnabled } from "@/lib/notify/prefs";
import { createTestDb, type TestDb } from "../helpers/db";
import { seedUser } from "../helpers/seed";

let t: TestDb;
afterEach(async () => t?.dispose());

test("alerts default to on and setEmailEnabled upserts", async () => {
  t = await createTestDb();
  await seedUser(t.db, "u1");
  expect(await emailAlertsEnabled(t.db, "u1")).toBe(true);
  await setEmailEnabled(t.db, "u1", false);
  expect(await emailAlertsEnabled(t.db, "u1")).toBe(false);
  await setEmailEnabled(t.db, "u1", true);
  expect(await emailAlertsEnabled(t.db, "u1")).toBe(true);
  expect(await t.db.select().from(notificationPref)).toHaveLength(1);
});

test("setEmailEnabled for an unknown user is a no-op, not a crash", async () => {
  t = await createTestDb();
  await expect(setEmailEnabled(t.db, "ghost", false)).resolves.toBe(false);
});
