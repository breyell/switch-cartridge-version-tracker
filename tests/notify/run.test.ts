import { afterEach, expect, test } from "vitest";
import { notificationSent } from "@/lib/db/schema";
import type { NotificationChannel } from "@/lib/notify/channel";
import { sendDigests } from "@/lib/notify/run";
import { createTestDb, type TestDb } from "../helpers/db";
import { seedEvent, seedGame, seedOwned, seedUser, seedWatch } from "../helpers/seed";

let t: TestDb;
afterEach(async () => t?.dispose());

const DAY = 86_400_000;
const opts = { appUrl: "https://cr.example", unsubscribeSecret: "u".repeat(32), now: 2000 };

function fakeChannel(failFor: string[] = []) {
  const calls: { to: string; subject: string; text: string; unsubscribeUrl: string }[] = [];
  const failing = new Set(failFor);
  const channel: NotificationChannel = {
    name: "email",
    async send(to, msg) {
      if (failing.delete(to.email)) throw new Error("smtp down");
      calls.push({ to: to.email, subject: msg.subject, text: msg.text, unsubscribeUrl: msg.unsubscribeUrl });
    },
  };
  return { channel, calls };
}

test("a verified owner of an older revision gets exactly one digest, once", async () => {
  t = await createTestDb();
  const g = await seedGame(t.db, "Animal Crossing");
  await seedEvent(t.db, g.id);
  await seedUser(t.db, "u1");
  await seedOwned(t.db, "u1", g.id);
  const { channel, calls } = fakeChannel();
  expect(await sendDigests(t.db, channel, opts)).toEqual({ sent: 1, failed: 0 });
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ to: "u1@example.com" });
  expect(calls[0].text).toContain("Animal Crossing");
  expect(calls[0].unsubscribeUrl).toMatch(/^https:\/\/cr\.example\/api\/unsubscribe\?token=/);
  expect(await sendDigests(t.db, channel, opts)).toEqual({ sent: 0, failed: 0 });
  expect(calls).toHaveLength(1);
});

test("one digest per user even with several matching events", async () => {
  t = await createTestDb();
  const a = await seedGame(t.db, "A");
  const b = await seedGame(t.db, "B");
  await seedEvent(t.db, a.id);
  await seedEvent(t.db, b.id);
  await seedUser(t.db, "u1");
  await seedOwned(t.db, "u1", a.id);
  await seedWatch(t.db, "u1", b.id);
  const { channel, calls } = fakeChannel();
  await sendDigests(t.db, channel, opts);
  expect(calls).toHaveLength(1);
  expect((await t.db.select().from(notificationSent)).length).toBe(2);
});

test("unverified users and users with alerts off get nothing", async () => {
  t = await createTestDb();
  const g = await seedGame(t.db);
  await seedEvent(t.db, g.id);
  await seedUser(t.db, "unverified", { verified: false });
  await seedUser(t.db, "off", { emailEnabled: false });
  await seedOwned(t.db, "unverified", g.id);
  await seedOwned(t.db, "off", g.id);
  const { channel, calls } = fakeChannel();
  expect(await sendDigests(t.db, channel, opts)).toEqual({ sent: 0, failed: 0 });
  expect(calls).toHaveLength(0);
});

test("events older than 7 days are not considered", async () => {
  t = await createTestDb();
  const g = await seedGame(t.db);
  await seedEvent(t.db, g.id, { createdAt: 0 });
  await seedUser(t.db, "u1");
  await seedOwned(t.db, "u1", g.id);
  const { channel, calls } = fakeChannel();
  await sendDigests(t.db, channel, { ...opts, now: 8 * DAY });
  expect(calls).toHaveLength(0);
});

test("sendDigests continues after a channel failure and retries next run", async () => {
  t = await createTestDb();
  const g = await seedGame(t.db);
  await seedEvent(t.db, g.id);
  await seedUser(t.db, "a");
  await seedUser(t.db, "b");
  await seedOwned(t.db, "a", g.id);
  await seedOwned(t.db, "b", g.id);
  const { channel, calls } = fakeChannel(["a@example.com"]);
  expect(await sendDigests(t.db, channel, opts)).toEqual({ sent: 1, failed: 1 });
  expect(calls.map((c) => c.to)).toEqual(["b@example.com"]);
  const sent = await t.db.select().from(notificationSent);
  expect(sent.map((s) => s.userId)).toEqual(["b"]);
  expect(await sendDigests(t.db, channel, opts)).toEqual({ sent: 1, failed: 0 });
  expect(calls.map((c) => c.to)).toEqual(["b@example.com", "a@example.com"]);
});

test("a failed sent-record insert for one user doesn't stop the run", async () => {
  t = await createTestDb();
  const g = await seedGame(t.db);
  await seedEvent(t.db, g.id);
  for (const u of ["a", "b"]) {
    await seedUser(t.db, u);
    await seedOwned(t.db, u, g.id);
  }
  await t.db.$client
    .prepare("CREATE TRIGGER fail_a BEFORE INSERT ON notification_sent WHEN NEW.user_id = 'a' BEGIN SELECT RAISE(ABORT, 'boom'); END")
    .run();
  const { channel, calls } = fakeChannel();
  const result = await sendDigests(t.db, channel, opts);
  expect(calls.map((c) => c.to).sort()).toEqual(["a@example.com", "b@example.com"]);
  expect(result).toEqual({ sent: 2, failed: 0 });
  expect((await t.db.select().from(notificationSent)).map((r) => r.userId)).toEqual(["b"]);
});

test("recipients beyond the per-run cap are left for the next run", async () => {
  t = await createTestDb();
  const g = await seedGame(t.db);
  await seedEvent(t.db, g.id);
  for (const u of ["a", "b", "c"]) {
    await seedUser(t.db, u);
    await seedOwned(t.db, u, g.id);
  }
  const { channel, calls } = fakeChannel();
  expect(await sendDigests(t.db, channel, { ...opts, maxRecipients: 2 })).toEqual({ sent: 2, failed: 0 });
  expect(await sendDigests(t.db, channel, { ...opts, maxRecipients: 2 })).toEqual({ sent: 1, failed: 0 });
  expect(calls.map((c) => c.to).sort()).toEqual(["a@example.com", "b@example.com", "c@example.com"]);
});
