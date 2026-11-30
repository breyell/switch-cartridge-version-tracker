import { afterEach, expect, test } from "vitest";
import { emailAlertsEnabled } from "@/lib/notify/prefs";
import { signUnsubscribeToken } from "@/lib/notify/unsubscribe";
import { handleUnsubscribe } from "@/lib/notify/unsubscribe-route";
import { createTestDb, type TestDb } from "../helpers/db";
import { seedUser } from "../helpers/seed";

let t: TestDb;
afterEach(async () => t?.dispose());
const SECRET = "u".repeat(32);

async function req(method: string, token: string) {
  return new Request(`https://cr.example/api/unsubscribe?token=${encodeURIComponent(token)}`, {
    method,
    ...(method === "POST" ? { body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } } : {}),
  });
}

test("GET (e.g. a link scanner) does not unsubscribe; it sends people to a confirm page", async () => {
  t = await createTestDb();
  await seedUser(t.db, "u1");
  const token = await signUnsubscribeToken("u1", SECRET);
  const res = await handleUnsubscribe(t.db, SECRET, await req("GET", token));
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe(`https://cr.example/unsubscribe?token=${encodeURIComponent(token)}`);
  expect(await emailAlertsEnabled(t.db, "u1")).toBe(true);
});

test("one-click POST with a valid token unsubscribes", async () => {
  t = await createTestDb();
  await seedUser(t.db, "u1");
  const res = await handleUnsubscribe(t.db, SECRET, await req("POST", await signUnsubscribeToken("u1", SECRET)));
  expect(res.status).toBe(200);
  expect(await emailAlertsEnabled(t.db, "u1")).toBe(false);
});

test("POST with a forged token is rejected and changes nothing", async () => {
  t = await createTestDb();
  await seedUser(t.db, "u1");
  const res = await handleUnsubscribe(t.db, SECRET, await req("POST", await signUnsubscribeToken("u1", "x".repeat(32))));
  expect(res.status).toBe(400);
  expect(await emailAlertsEnabled(t.db, "u1")).toBe(true);
});
