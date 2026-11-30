import { afterEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { notificationPref, notificationSent, ownedCart, session, user, watch } from "@/lib/db/schema";
import { deleteUserData } from "@/lib/account/delete";
import { createTestDb, type TestDb } from "./helpers/db";
import { seedEvent, seedGame, seedOwned, seedUser, seedWatch } from "./helpers/seed";

let t: TestDb;
afterEach(async () => t?.dispose());

test("deleteUserData removes the user and all their rows, leaving others intact", async () => {
  t = await createTestDb();
  const g = await seedGame(t.db);
  const e = await seedEvent(t.db, g.id);
  for (const id of ["gone", "kept"]) {
    await seedUser(t.db, id, { emailEnabled: true });
    await seedOwned(t.db, id, g.id);
    await seedWatch(t.db, id, g.id);
    await t.db.insert(notificationSent).values({ userId: id, changeEventId: e.id, channel: "email", sentAt: 1 });
    await t.db.insert(session).values({
      id: `s-${id}`, token: `tok-${id}`, userId: id, expiresAt: new Date(Date.now() + 60_000), createdAt: new Date(), updatedAt: new Date(),
    });
  }
  await deleteUserData(t.db, "gone");
  for (const [table, col] of [
    [user, user.id], [ownedCart, ownedCart.userId], [watch, watch.userId],
    [notificationPref, notificationPref.userId], [notificationSent, notificationSent.userId], [session, session.userId],
  ] as const) {
    expect(await t.db.select().from(table).where(eq(col, "gone"))).toHaveLength(0);
    expect(await t.db.select().from(table).where(eq(col, "kept"))).toHaveLength(1);
  }
});
